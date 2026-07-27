const express = require("express");
const { isValidLoginRequest, responseForPath, responses, sendText } = require("../services/cosecService");

const router = express.Router();

router.all("/matrix/login", (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.loginFailure);
	}

	return sendText(res, 200, responses.loginSuccess);
});

router.use((req, res) => {
	const payload = responseForPath(req.path);

	console.log(`[catch-all] ${req.method} ${req.originalUrl} matched fallback response=${payload}`);
	return sendText(res, 200, payload);
});

module.exports = { router };