const os = require("os");

function getLanUrls(port) {
	return Object.values(os.networkInterfaces())
		.flat()
		.filter((networkInterface) => {
			return networkInterface && networkInterface.family === "IPv4" && !networkInterface.internal;
		})
		.map((networkInterface) => `http://${networkInterface.address}:${port}`);
}

module.exports = { getLanUrls };