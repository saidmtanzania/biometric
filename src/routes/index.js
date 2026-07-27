const express = require("express");
const {
	commandToResponse,
	getDeviceIdentity,
	isValidDeviceIdentity,
	isValidLoginRequest,
	validateCommandParams,
	validateUpdateResult,
	responseForPath,
	responses,
	sendText,
	serializeText,
} = require("../services/cosecService");
const {
	completeCommand,
	getState,
	hasQueuedCommand,
	queueCommand,
	takeNextCommand,
} = require("../services/commandQueueService");

const router = express.Router();
const loginRoutes = ["/matrix/login", "/login"];
const pollRoutes = ["/matrix/poll", "/poll"];
const getCommandRoutes = ["/matrix/getcmd", "/matrix/get-command", "/getcmd", "/get-command"];
const updateCommandRoutes = ["/matrix/updatecmd", "/matrix/update-command", "/updatecmd", "/update-command"];

function isLocalhost(req) {
	return ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.ip);
}

function getAdminValue(req, ...names) {
	for (const name of names) {
		const value = req.body[name] ?? req.query[name];

		if (value !== undefined && value !== null && value !== "") {
			return String(value);
		}
	}

	return undefined;
}

function getCommandParams(req) {
	if (req.body.params && typeof req.body.params === "object" && !Array.isArray(req.body.params)) {
		return req.body.params;
	}

	const reservedFields = new Set(["deviceType", "device-type", "serialNo", "serial-no", "cmdId", "cmd-id", "params"]);
	const params = {};

	for (const [key, value] of Object.entries({ ...req.query, ...req.body })) {
		if (!reservedFields.has(key)) {
			params[key] = value;
		}
	}

	return params;
}

function getAdminDeviceIdentity(req) {
	return {
		deviceType: getAdminValue(req, "deviceType", "device-type"),
		serialNo: getAdminValue(req, "serialNo", "serial-no"),
	};
}

router.all(loginRoutes, (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.loginFailure);
	}

	return sendText(res, 200, responses.loginSuccess);
});

router.post("/admin/commands", (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "Admin command queue is only available from localhost." });
	}

	const deviceIdentity = getAdminDeviceIdentity(req);
	const cmdId = getAdminValue(req, "cmdId", "cmd-id") || "18";

	if (!isValidDeviceIdentity(deviceIdentity)) {
		return res.status(400).json({
			error: "deviceType and serialNo are required. deviceType must be one of 0, 1, 2, 3, 5, 7; serialNo must be alphanumeric with max 12 characters.",
		});
	}

	const validation = validateCommandParams(cmdId, getCommandParams(req));

	if (!validation.valid) {
		return res.status(400).json({ error: "Command parameters failed validation.", cmdId, errors: validation.errors });
	}

	const queued = queueCommand(deviceIdentity, { cmdId, params: validation.params });

	return res.status(201).json({
		...deviceIdentity,
		...queued,
	});
});

router.all(pollRoutes, (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.pollFailure);
	}

	const deviceIdentity = getDeviceIdentity(req);
	const payload = hasQueuedCommand(deviceIdentity) ? responses.pollCommandAvailable : responses.pollIdle;

	return sendText(res, 200, payload);
});

router.all(getCommandRoutes, (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.commandFailure);
	}

	const deviceIdentity = getDeviceIdentity(req);
	const command = takeNextCommand(deviceIdentity);

	return sendText(res, command ? 200 : 404, commandToResponse(command));
});

router.all(updateCommandRoutes, (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.commandFailure);
	}

	const deviceIdentity = getDeviceIdentity(req);
	const cmdId = req.query["cmd-id"] ?? req.body["cmd-id"];
	const status = req.query.status ?? req.body.status;

	if (!/^(1|[2-9]|1[0-9]|2[0-2])$/.test(String(cmdId)) || !/^[01]$/.test(String(status))) {
		return sendText(res, 400, responses.commandFailure);
	}

	const result = {
		...deviceIdentity,
		cmdId,
		status,
		params: { ...req.query, ...req.body },
	};
	const validation = validateUpdateResult(cmdId, result);

	if (!validation.valid) {
		console.warn(`[updatecmd-validation] ${deviceIdentity.deviceType}:${deviceIdentity.serialNo}`, validation.errors);
	}

	const completedCommand = completeCommand(deviceIdentity, result);

	if (!completedCommand) {
		return sendText(res, 404, responses.commandFailure);
	}

	const payload = hasQueuedCommand(deviceIdentity) ? responses.updateCommandAvailable : responses.updateCommandIdle;

	console.log(
		`[command-complete] ${deviceIdentity.deviceType}:${deviceIdentity.serialNo} ${completedCommand ? serializeText({ "cmd-id": completedCommand.cmdId, status: result.status }) : "no in-flight command"}`,
	);

	return sendText(res, 200, payload);
});

router.get("/admin/commands/:deviceType/:serialNo", (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "Admin command queue is only available from localhost." });
	}

	const deviceIdentity = {
		deviceType: req.params.deviceType,
		serialNo: req.params.serialNo,
	};

	if (!isValidDeviceIdentity(deviceIdentity)) {
		return res.status(400).json({ error: "Invalid deviceType or serialNo." });
	}

	return res.json(getState(deviceIdentity));
});

router.use((req, res) => {
	const payload = responseForPath(req.path);

	console.log(`[catch-all] ${req.method} ${req.originalUrl} matched fallback response=${payload}`);
	return sendText(res, 200, payload);
});

module.exports = { router };