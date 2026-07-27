const allowedDeviceTypes = new Set(["0", "1", "2", "3", "5", "7"]);

const responses = Object.freeze({
	loginSuccess: "poll-interval=10 poll-duration=5 poll-count=3 status=1 format=0",
	loginFailure: "status=0 format=0",
	pollIdle: "cmd-avlbl=0 cnfg-avlbl=0 status=1",
	pollCommandAvailable: "cmd-avlbl=1 cnfg-avlbl=0 status=1",
	pollFailure: "cmd-avlbl=0 cnfg-avlbl=0 status=0",
	commandIdle: "status=0",
	updateCommandIdle: "cmd-avlbl=0 status=1",
	updateCommandAvailable: "cmd-avlbl=1 status=1",
	commandFailure: "status=0",
	configIdle: "cnfg-avlbl=0 status=1",
	success: "status=1",
});

function getRequestValue(req, name) {
	const value = req.query[name] ?? (req.body && req.body[name]);

	if (typeof value === "string") return value;
	if (typeof value === "number") return String(value);

	return undefined;
}

function isValidLoginRequest(req) {
	return isValidDeviceIdentity(getDeviceIdentity(req));
}

function isValidDeviceIdentity({ deviceType, serialNo }) {
	return allowedDeviceTypes.has(deviceType) && typeof serialNo === "string" && /^[A-Za-z0-9]{1,12}$/.test(serialNo);
}

function getDeviceIdentity(req) {
	return {
		deviceType: getRequestValue(req, "device-type"),
		serialNo: getRequestValue(req, "serial-no"),
	};
}

function serializeText(fields) {
	return Object.entries(fields)
		.filter(([, value]) => value !== undefined && value !== null && value !== "")
		.map(([key, value]) => `${key}=${value}`)
		.join(" ");
}

function commandToResponse(command) {
	if (!command) {
		return responses.success;
	}

	return serializeText({ "cmd-id": command.cmdId, ...command.params });
}

function responseForPath(pathname) {
	const path = pathname.toLowerCase();

	if (path.includes("login")) return responses.loginSuccess;
	if (path.includes("poll")) return responses.pollIdle;
	if (path.includes("command") || path.includes("cmd")) return responses.commandIdle;
	if (path.includes("config") || path.includes("cnfg")) return responses.configIdle;

	return responses.success;
}

function sendText(res, statusCode, payload) {
	return res.status(statusCode).type("text/html").send(payload);
}

module.exports = {
	responses,
	commandToResponse,
	getDeviceIdentity,
	isValidDeviceIdentity,
	isValidLoginRequest,
	responseForPath,
	sendText,
	serializeText,
};