const { createServer } = require("./server/createServer");
const { host, port } = require("./config");
const { getLanUrls } = require("./utils/network");

const app = createServer();

if (require.main === module) {
	app.listen(port, host, () => {
		console.log(`COSEC PUSH API server listening on ${host}:${port}`);
		console.log(`Local login endpoint: http://localhost:${port}/matrix/login`);

		for (const lanUrl of getLanUrls(port)) {
			console.log(`LAN login endpoint: ${lanUrl}/matrix/login`);
		}
	});
}

module.exports = app;
