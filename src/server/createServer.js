const express = require("express");
const { assertDatabaseConfiguration } = require("../db");
const { requestLogger } = require("../middleware/requestLogger");
const { router } = require("../routes");

function createServer() {
	assertDatabaseConfiguration();
	const app = express();

	app.use(express.json());
	app.use(express.urlencoded({ extended: false }));
	app.use(requestLogger);
	app.use(router);

	return app;
}

module.exports = { createServer };