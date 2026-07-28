const { WebSocketServer, WebSocket } = require("ws");
const { isValidDeviceIdentity } = require("../services/cosecService");

let activeHub;

function sameDevice(left, right) {
	return Boolean(left && right && left.deviceType === right.deviceType && left.serialNo === right.serialNo);
}

function send(socket, message) {
	if (socket.readyState === WebSocket.OPEN) {
		socket.send(JSON.stringify(message));
	}
}

function parseMessage(rawMessage) {
	try {
		const message = JSON.parse(String(rawMessage));
		return message && typeof message === "object" ? message : undefined;
	} catch {
		return undefined;
	}
}

function createRealtimeHub(httpServer) {
	const clients = new Set();
	const webSocketServer = new WebSocketServer({ server: httpServer, path: "/ws" });

	webSocketServer.on("connection", (socket) => {
		const client = { socket, device: undefined };
		clients.add(client);

		send(socket, { type: "realtime.ready", at: new Date().toISOString() });

		socket.on("message", (rawMessage) => {
			const message = parseMessage(rawMessage);

			if (!message) {
				return send(socket, { type: "realtime.error", error: "Messages must be valid JSON." });
			}

			if (message.type === "ping") {
				return send(socket, { type: "pong", at: new Date().toISOString() });
			}

			if (message.type === "subscribe") {
				if (!isValidDeviceIdentity(message.device || {})) {
					return send(socket, { type: "realtime.error", error: "A valid deviceType and serialNo are required to subscribe." });
				}

				client.device = {
					deviceType: String(message.device.deviceType),
					serialNo: String(message.device.serialNo),
				};

				return send(socket, { type: "realtime.subscribed", device: client.device, at: new Date().toISOString() });
			}

			if (message.type === "unsubscribe") {
				client.device = undefined;
				return send(socket, { type: "realtime.unsubscribed", at: new Date().toISOString() });
			}

			return send(socket, { type: "realtime.error", error: `Unsupported message type: ${message.type || "unknown"}.` });
		});

		socket.on("close", () => clients.delete(client));
		socket.on("error", () => clients.delete(client));
	});

	const hub = {
		publish(type, device, data = {}) {
			const message = JSON.stringify({ type, device, data, at: new Date().toISOString() });

			for (const client of clients) {
				if (device && !sameDevice(client.device, device)) continue;
				if (client.socket.readyState === WebSocket.OPEN) client.socket.send(message);
			}
		},
		close() {
			return new Promise((resolve) => webSocketServer.close(resolve));
		},
	};

	activeHub = hub;
	return hub;
}

function publishRealtime(type, device, data) {
	activeHub?.publish(type, device, data);
}

module.exports = {
	createRealtimeHub,
	publishRealtime,
};