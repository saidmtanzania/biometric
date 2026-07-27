const express = require("express");
const {
	commandToResponse,
	configurationToResponse,
	getDeviceIdentity,
	isValidDeviceIdentity,
	isValidLoginRequest,
	validateCommandParams,
	validateUpdateResult,
	validateUserConfiguration,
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
const {
	completeConfiguration,
	getState: getConfigurationState,
	hasQueuedConfiguration,
	queueConfiguration,
	takeNextConfiguration,
} = require("../services/configurationQueueService");
const { getAttendanceEvents, getEvents, recordEvent, validateEvent } = require("../services/eventService");

const router = express.Router();
const loginRoutes = ["/matrix/login", "/login"];
const pollRoutes = ["/matrix/poll", "/poll"];
const getCommandRoutes = ["/matrix/getcmd", "/matrix/get-command", "/getcmd", "/get-command"];
const updateCommandRoutes = ["/matrix/updatecmd", "/matrix/update-command", "/updatecmd", "/update-command"];
const getConfigurationRoutes = ["/matrix/getconfig", "/getconfig"];
const updateConfigurationRoutes = ["/matrix/updateconfig", "/updateconfig"];
const setEventRoutes = ["/matrix/setevent", "/setevent"];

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

function getUserConfigurationParams(req) {
	if (req.body.params && typeof req.body.params === "object" && !Array.isArray(req.body.params)) {
		return req.body.params;
	}

	const reservedFields = new Set(["deviceType", "device-type", "serialNo", "serial-no", "params"]);
	return Object.fromEntries(Object.entries({ ...req.query, ...req.body }).filter(([key]) => !reservedFields.has(key)));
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

router.post(["/admin/users", "/admin/configurations"], (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "User configuration is only available from localhost." });
	}

	const deviceIdentity = getAdminDeviceIdentity(req);

	if (!isValidDeviceIdentity(deviceIdentity)) {
		return res.status(400).json({ error: "deviceType and serialNo are required and must identify a valid device." });
	}

	const validation = validateUserConfiguration(getUserConfigurationParams(req));

	if (!validation.valid) {
		return res.status(400).json({ error: "User configuration failed validation.", errors: validation.errors });
	}

	return res.status(201).json({
		...deviceIdentity,
		...queueConfiguration(deviceIdentity, validation.params),
	});
});

router.all(pollRoutes, (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.pollFailure);
	}

	const deviceIdentity = getDeviceIdentity(req);
	const commandAvailable = hasQueuedCommand(deviceIdentity);
	const configurationAvailable = hasQueuedConfiguration(deviceIdentity);
	let payload = responses.pollIdle;

	if (commandAvailable && configurationAvailable) payload = responses.pollCommandAndConfigurationAvailable;
	else if (commandAvailable) payload = responses.pollCommandAvailable;
	else if (configurationAvailable) payload = responses.pollConfigurationAvailable;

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

router.all(getConfigurationRoutes, (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.configurationFailure);
	}

	const deviceIdentity = getDeviceIdentity(req);
	const configuration = takeNextConfiguration(deviceIdentity);

	return sendText(res, configuration ? 200 : 404, configurationToResponse(configuration));
});

router.all(updateConfigurationRoutes, (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.configurationFailure);
	}

	const deviceIdentity = getDeviceIdentity(req);
	const configId = req.query["config-id"] ?? req.body["config-id"];
	const status = req.query.status ?? req.body.status;

	if (String(configId) !== "10" || !/^[01]$/.test(String(status))) {
		return sendText(res, 400, responses.configurationFailure);
	}

	const completed = completeConfiguration(deviceIdentity, {
		configId: String(configId),
		status: String(status),
		params: { ...req.query, ...req.body },
	});

	if (!completed) {
		return sendText(res, 404, responses.configurationFailure);
	}

	const payload = hasQueuedConfiguration(deviceIdentity) ? responses.updateConfigurationAvailable : responses.updateConfigurationIdle;

	return sendText(res, 200, payload);
});

router.all(setEventRoutes, (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.eventFailure);
	}

	const deviceIdentity = getDeviceIdentity(req);
	const params = { ...req.query, ...req.body };
	const validation = validateEvent(params);

	if (!validation.valid) {
		console.warn(`[setevent-validation] ${deviceIdentity.deviceType}:${deviceIdentity.serialNo}`, validation.errors);
		return sendText(res, 400, responses.eventFailure);
	}

	const event = recordEvent(deviceIdentity, params);

	console.log(`[event-recorded] ${deviceIdentity.deviceType}:${deviceIdentity.serialNo} evt_id=${event.eventId} seq-no=${event.seqNo}`);
	return sendText(res, 200, responses.eventSuccess);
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

router.get("/admin/users/:deviceType/:serialNo", (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "User configuration is only available from localhost." });
	}

	const deviceIdentity = { deviceType: req.params.deviceType, serialNo: req.params.serialNo };

	if (!isValidDeviceIdentity(deviceIdentity)) {
		return res.status(400).json({ error: "Invalid deviceType or serialNo." });
	}

	return res.json(getConfigurationState(deviceIdentity));
});

router.get("/admin/events/:deviceType/:serialNo", (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "Event tracking is only available from localhost." });
	}

	const deviceIdentity = { deviceType: req.params.deviceType, serialNo: req.params.serialNo };

	if (!isValidDeviceIdentity(deviceIdentity)) {
		return res.status(400).json({ error: "Invalid deviceType or serialNo." });
	}

	return res.json({
		...deviceIdentity,
		events: getEvents(deviceIdentity),
	});
});

router.get("/admin/attendance/:deviceType/:serialNo", (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "Attendance tracking is only available from localhost." });
	}

	const deviceIdentity = { deviceType: req.params.deviceType, serialNo: req.params.serialNo };

	if (!isValidDeviceIdentity(deviceIdentity)) {
		return res.status(400).json({ error: "Invalid deviceType or serialNo." });
	}

	return res.json({
		...deviceIdentity,
		events: getAttendanceEvents(deviceIdentity),
	});
});

router.use((req, res) => {
	const payload = responseForPath(req.path);

	console.log(`[catch-all] ${req.method} ${req.originalUrl} matched fallback response=${payload}`);
	return sendText(res, 200, payload);
});

module.exports = { router };