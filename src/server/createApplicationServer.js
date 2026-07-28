const http = require("http");
const { createRealtimeHub } = require("../realtime/webSocketHub");
const { createServer } = require("./createServer");

function createApplicationServer() {
	const app = createServer();
	const server = http.createServer(app);

	createRealtimeHub(server);

	return { app, server };
}

module.exports = { createApplicationServer };