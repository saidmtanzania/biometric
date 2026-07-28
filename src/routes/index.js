const express = require("express");
const multer = require("multer");
const { getDatabaseStatus } = require("../db");
const {
	commandToResponse,
	configurationToResponse,
	getDeviceIdentity,
	isValidDeviceIdentity,
	isValidLoginRequest,
	validateConfiguration,
	normalizeUpdateResult,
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
	recoverCommand,
	takeNextCommand,
} = require("../services/commandQueueService");
const {
	completeConfiguration,
	getState: getConfigurationState,
	hasQueuedConfiguration,
	queueConfiguration,
	takeNextConfiguration,
} = require("../services/configurationQueueService");
const { getStoredAttendanceEvents, getStoredEventPage, getStoredEventsForExport, persistEvent, recordEvent, serializeEventsCsv, validateEvent } = require("../services/eventService");
const { listConnectors, resolveConnector } = require("../connectors");
const { getDevices, registerDevice } = require("../services/deviceRegistryService");
const { getKnownUsers } = require("../services/userDirectoryService");
const { publishRealtime } = require("../realtime/webSocketHub");

const router = express.Router();
const photoUpload = multer({
	storage: multer.memoryStorage(),
	limits: { fileSize: 50 * 1024 },
	fileFilter: (req, file, callback) => {
		if (["image/jpeg", "image/png", "image/bmp", "image/x-ms-bmp"].includes(file.mimetype)) {
			return callback(null, true);
		}

		return callback(new Error("Only JPEG, PNG, and BMP images are supported."));
	},
});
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

function getPhotoFormat(file) {
	if (file.mimetype === "image/png") return "2";
	if (file.mimetype === "image/bmp" || file.mimetype === "image/x-ms-bmp") return "3";

	return file.originalname.toLowerCase().endsWith(".jpg") ? "1" : "0";
}

async function rememberDeviceRequest(deviceIdentity, requestType) {
	const connector = resolveConnector(deviceIdentity);
	const device = await registerDevice(deviceIdentity, {
		connectorId: connector?.id || "unknown",
		vendor: connector?.vendor || "unknown",
		protocol: connector?.protocol || "unknown",
		requestType,
	});

	publishRealtime("device.updated", deviceIdentity, { device });
	return device;
}

router.all(loginRoutes, async (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.loginFailure);
	}

	await rememberDeviceRequest(getDeviceIdentity(req), "login");
	return sendText(res, 200, responses.loginSuccess);
});

router.post("/admin/commands", async (req, res) => {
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

	const queued = await queueCommand(deviceIdentity, { cmdId, params: validation.params });
	const state = await getState(deviceIdentity);
	publishRealtime("command.updated", deviceIdentity, { state });

	return res.status(201).json({
		...deviceIdentity,
		...queued,
	});
});

router.post("/admin/photo-data", (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "Photo uploads are only available from localhost." });
	}

	return photoUpload.single("image")(req, res, (error) => {
		if (error) {
			const message = error.code === "LIMIT_FILE_SIZE"
				? "Image must be 50 KB or smaller."
				: error.message || "Image upload failed.";
			return res.status(400).json({ error: message });
		}

		if (!req.file) {
			return res.status(400).json({ error: "An image file is required." });
		}

		const data = req.file.buffer.toString("base64");

		if (data.length > 70000) {
			return res.status(400).json({ error: "The converted image exceeds the 70000-character COSEC limit." });
		}

		return res.json({
			data,
			filename: req.file.originalname,
			photoFormat: getPhotoFormat(req.file),
			size: req.file.size,
		});
	});
});

router.post(["/admin/users", "/admin/configurations"], async (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "User configuration is only available from localhost." });
	}

	const deviceIdentity = getAdminDeviceIdentity(req);

	if (!isValidDeviceIdentity(deviceIdentity)) {
		return res.status(400).json({ error: "deviceType and serialNo are required and must identify a valid device." });
	}

	const configurationParams = getUserConfigurationParams(req);
	const validation = req.path === "/admin/users" ? validateUserConfiguration(configurationParams) : validateConfiguration(configurationParams);

	if (!validation.valid) {
		return res.status(400).json({ error: "User configuration failed validation.", errors: validation.errors });
	}

	const queued = await queueConfiguration(deviceIdentity, validation.params);
	publishRealtime("configuration.updated", deviceIdentity, { state: await getConfigurationState(deviceIdentity) });

	return res.status(201).json({
		...deviceIdentity,
		...queued,
	});
});

router.get("/admin/connectors", (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "Connector discovery is only available from localhost." });
	}

	return res.json({ connectors: listConnectors() });
});

router.get("/admin/status", async (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "Platform status is only available from localhost." });
	}

	return res.json({ database: await getDatabaseStatus() });
});

router.get("/admin/devices", async (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "Device discovery is only available from localhost." });
	}

	return res.json({ devices: await getDevices() });
});

router.all(pollRoutes, async (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.pollFailure);
	}

	const deviceIdentity = getDeviceIdentity(req);
	await rememberDeviceRequest(deviceIdentity, "poll");
	const commandAvailable = await hasQueuedCommand(deviceIdentity);
	const configurationAvailable = await hasQueuedConfiguration(deviceIdentity);
	let payload = responses.pollIdle;

	if (commandAvailable && configurationAvailable) payload = responses.pollCommandAndConfigurationAvailable;
	else if (commandAvailable) payload = responses.pollCommandAvailable;
	else if (configurationAvailable) payload = responses.pollConfigurationAvailable;

	return sendText(res, 200, payload);
});

router.all(getCommandRoutes, async (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.commandFailure);
	}

	const deviceIdentity = getDeviceIdentity(req);
	await rememberDeviceRequest(deviceIdentity, "get-command");
	const command = await takeNextCommand(deviceIdentity);
	publishRealtime("command.updated", deviceIdentity, { state: await getState(deviceIdentity) });

	return sendText(res, command ? 200 : 404, commandToResponse(command));
});

router.all(updateCommandRoutes, async (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.commandFailure);
	}

	const deviceIdentity = getDeviceIdentity(req);
	await rememberDeviceRequest(deviceIdentity, "update-command");
	const cmdId = req.query["cmd-id"] ?? req.body["cmd-id"];
	const status = req.query.status ?? req.body.status;

	if (!/^(1|[2-9]|1[0-9]|2[0-2])$/.test(String(cmdId)) || !/^[01]$/.test(String(status))) {
		return sendText(res, 400, responses.commandFailure);
	}

	const result = normalizeUpdateResult({
		...deviceIdentity,
		cmdId,
		status,
		params: { ...req.query, ...req.body },
	});
	const validation = validateUpdateResult(cmdId, result);

	if (!validation.valid) {
		console.warn(`[updatecmd-validation] ${deviceIdentity.deviceType}:${deviceIdentity.serialNo}`, validation.errors);
	}

	const completedCommand = await completeCommand(deviceIdentity, result);

	if (!completedCommand) {
		return sendText(res, 404, responses.commandFailure);
	}

	const payload = (await hasQueuedCommand(deviceIdentity)) ? responses.updateCommandAvailable : responses.updateCommandIdle;
	publishRealtime("command.updated", deviceIdentity, { state: await getState(deviceIdentity) });

	console.log(
		`[command-complete] ${deviceIdentity.deviceType}:${deviceIdentity.serialNo} ${completedCommand ? serializeText({ "cmd-id": completedCommand.cmdId, status: result.status }) : "no in-flight command"}`,
	);

	return sendText(res, 200, payload);
});

router.all(getConfigurationRoutes, async (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.configurationFailure);
	}

	const deviceIdentity = getDeviceIdentity(req);
	await rememberDeviceRequest(deviceIdentity, "get-configuration");
	const configuration = await takeNextConfiguration(deviceIdentity);
	publishRealtime("configuration.updated", deviceIdentity, { state: await getConfigurationState(deviceIdentity) });

	return sendText(res, configuration ? 200 : 404, configurationToResponse(configuration));
});

router.all(updateConfigurationRoutes, async (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.configurationFailure);
	}

	const deviceIdentity = getDeviceIdentity(req);
	await rememberDeviceRequest(deviceIdentity, "update-configuration");
	const configId = req.query["config-id"] ?? req.body["config-id"];
	const status = req.query.status ?? req.body.status;

	if (!/^(1|10)$/.test(String(configId)) || !/^[01]$/.test(String(status))) {
		return sendText(res, 400, responses.configurationFailure);
	}

	const completed = await completeConfiguration(deviceIdentity, {
		configId: String(configId),
		status: String(status),
		params: { ...req.query, ...req.body },
	});

	if (!completed) {
		return sendText(res, 404, responses.configurationFailure);
	}

	const payload = (await hasQueuedConfiguration(deviceIdentity)) ? responses.updateConfigurationAvailable : responses.updateConfigurationIdle;
	publishRealtime("configuration.updated", deviceIdentity, { state: await getConfigurationState(deviceIdentity) });

	return sendText(res, 200, payload);
});

router.all(setEventRoutes, async (req, res) => {
	if (!isValidLoginRequest(req)) {
		return sendText(res, 400, responses.eventFailure);
	}

	const deviceIdentity = getDeviceIdentity(req);
	await rememberDeviceRequest(deviceIdentity, "set-event");
	const params = { ...req.query, ...req.body };
	const validation = validateEvent(params);

	if (!validation.valid) {
		console.warn(`[setevent-validation] ${deviceIdentity.deviceType}:${deviceIdentity.serialNo}`, validation.errors);
		return sendText(res, 400, responses.eventFailure);
	}

	const event = recordEvent(deviceIdentity, params);
	const storedEvent = await persistEvent(deviceIdentity, event, params);
	publishRealtime("event.created", deviceIdentity, { event: storedEvent });

	console.log(`[event-recorded] ${deviceIdentity.deviceType}:${deviceIdentity.serialNo} evt_id=${event.eventId} seq-no=${event.seqNo}`);
	return sendText(res, 200, responses.eventSuccess);
});

router.get("/admin/commands/:deviceType/:serialNo", async (req, res) => {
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

	return res.json(await getState(deviceIdentity));
});

router.post("/admin/commands/:deviceType/:serialNo/recover", async (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "Command recovery is only available from localhost." });
	}

	const deviceIdentity = {
		deviceType: req.params.deviceType,
		serialNo: req.params.serialNo,
	};
	const operationId = getAdminValue(req, "operationId", "operation-id");

	if (!isValidDeviceIdentity(deviceIdentity) || !/^[0-9]+$/.test(String(operationId || ""))) {
		return res.status(400).json({ error: "A valid device identity and in-flight operationId are required." });
	}

	const recovered = await recoverCommand(deviceIdentity, operationId);

	if (!recovered) {
		return res.status(409).json({ error: "That operation is no longer in flight." });
	}

	const state = await getState(deviceIdentity);
	publishRealtime("command.updated", deviceIdentity, { state });

	return res.json({ ...deviceIdentity, operation: recovered, state });
});

router.get("/admin/users/:deviceType/:serialNo", async (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "User configuration is only available from localhost." });
	}

	const deviceIdentity = { deviceType: req.params.deviceType, serialNo: req.params.serialNo };

	if (!isValidDeviceIdentity(deviceIdentity)) {
		return res.status(400).json({ error: "Invalid deviceType or serialNo." });
	}

	const directory = await getKnownUsers(deviceIdentity);

	return res.json({
		...(await getConfigurationState(deviceIdentity)),
		users: directory.users,
		eventOnlyUsers: directory.eventOnlyUsers,
		directory: {
			enumerationSupported: false,
			countCommandId: "22",
			knownUserSources: ["device registry", "user profile operations"],
			observedEventOnlyUsers: directory.eventOnlyUsers.length,
		},
	});
});

router.get("/admin/configurations/:deviceType/:serialNo", async (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "Device configuration state is only available from localhost." });
	}

	const deviceIdentity = {
		deviceType: req.params.deviceType,
		serialNo: req.params.serialNo,
	};

	if (!isValidDeviceIdentity(deviceIdentity)) {
		return res.status(400).json({ error: "Invalid deviceType or serialNo." });
	}

	return res.json(await getConfigurationState(deviceIdentity));
});

router.get("/admin/devices/:deviceType/:serialNo/capabilities", (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "Device capabilities are only available from localhost." });
	}

	const deviceIdentity = { deviceType: req.params.deviceType, serialNo: req.params.serialNo };
	const connector = resolveConnector(deviceIdentity);

	if (!connector) {
		return res.status(404).json({ error: "No connector supports this device." });
	}

	return res.json({
		...deviceIdentity,
		connector: {
			id: connector.id,
			vendor: connector.vendor,
			protocol: connector.protocol,
			displayName: connector.displayName,
		},
		capabilities: connector.getCapabilities(deviceIdentity),
	});
});

router.get("/admin/events/:deviceType/:serialNo/export", async (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "Event export is only available from localhost." });
	}

	const deviceIdentity = { deviceType: req.params.deviceType, serialNo: req.params.serialNo };

	if (!isValidDeviceIdentity(deviceIdentity)) {
		return res.status(400).json({ error: "Invalid deviceType or serialNo." });
	}

	const filename = `events-${deviceIdentity.deviceType}-${deviceIdentity.serialNo}.csv`;
	res.set({
		"Content-Disposition": `attachment; filename="${filename}"`,
		"Content-Type": "text/csv; charset=utf-8",
	});

	return res.send(serializeEventsCsv(await getStoredEventsForExport(deviceIdentity)));
});

router.get("/admin/events/:deviceType/:serialNo", async (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "Event tracking is only available from localhost." });
	}

	const deviceIdentity = { deviceType: req.params.deviceType, serialNo: req.params.serialNo };

	if (!isValidDeviceIdentity(deviceIdentity)) {
		return res.status(400).json({ error: "Invalid deviceType or serialNo." });
	}

	const page = Number(req.query.page || 1);
	const pageSize = Number(req.query.limit || 50);

	if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
		return res.status(400).json({ error: "page must be a positive integer and limit must be between 1 and 100." });
	}

	return res.json({
		...deviceIdentity,
		...(await getStoredEventPage(deviceIdentity, page, pageSize)),
	});
});

router.get("/admin/attendance/:deviceType/:serialNo", async (req, res) => {
	if (!isLocalhost(req)) {
		return res.status(403).json({ error: "Attendance tracking is only available from localhost." });
	}

	const deviceIdentity = { deviceType: req.params.deviceType, serialNo: req.params.serialNo };

	if (!isValidDeviceIdentity(deviceIdentity)) {
		return res.status(400).json({ error: "Invalid deviceType or serialNo." });
	}

	return res.json({
		...deviceIdentity,
		events: await getStoredAttendanceEvents(deviceIdentity),
	});
});

router.use((req, res) => {
	const payload = responseForPath(req.path);

	console.log(`[catch-all] ${req.method} ${req.originalUrl} matched fallback response=${payload}`);
	return sendText(res, 200, payload);
});

module.exports = { router };