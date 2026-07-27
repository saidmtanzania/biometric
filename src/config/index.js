const parsedPort = Number.parseInt(process.env.PORT || "8081", 10);

module.exports = {
	host: process.env.HOST || "0.0.0.0",
	port: Number.isNaN(parsedPort) ? 8081 : parsedPort,
};