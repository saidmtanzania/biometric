const { createApplicationServer } = require("./server/createApplicationServer");
const { host, port } = require("./config");
const { getLanUrls } = require("./utils/network");

const { app, server } = createApplicationServer();

if (require.main === module) {
	server.listen(port, host, () => {
		console.log(`COSEC PUSH API server listening on ${host}:${port}`);
		console.log(`Realtime admin channel: ws://localhost:${port}/ws`);
		console.log(`Local login endpoint: http://localhost:${port}/matrix/login`);

		for (const lanUrl of getLanUrls(port)) {
			console.log(`LAN login endpoint: ${lanUrl}/matrix/login`);
		}
	});
}

module.exports = app;
