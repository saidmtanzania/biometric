const { enrollmentCredentialType } = require("../config");

const allowedDeviceTypes = new Set(["0", "1", "2", "3", "5", "7"]);
const credentialTypes = new Set(["1", "2", "3", "4"]);
const credentialCountTypes = new Set(["1", "2", "3"]);
const userCommandIds = new Set(["1", "2", "3", "4", "5", "6", "7", "8", "9", "22"]);
const userCommandsRequiringId = new Set(["1", "2", "3", "4", "6", "7", "8", "9"]);
const credentialTypeRequiredCommands = new Set(["2", "3", "4", "5"]);
const enrollmentFlagValues = new Set(["0", "1"]);
const enrollmentStringFields = new Set(["name", "designation", "branch", "department", "contact", "medical-history"]);
const smartCardFlags = new Set([
	"w-ref-user-id",
	"w-name",
	"w-asc",
	"w-fc",
	"w-designation",
	"w-branch",
	"w-department",
	"w-bg",
	"w-contact",
	"w-medical-history",
]);
const enrollmentDataFields = Array.from({ length: 10 }, (_, index) => `data-${index + 1}`);
const userConfigurationFlags = new Set([
	"user-active",
	"vip",
	"validity-enable",
	"by-pass-finger",
	"by-pass-palm",
	"dob-enable",
]);
const userConfigurationFields = new Set(["name", "user-pin", "card1", "card2"]);
const dateTimeUpdateModes = new Set(["0", "1"]);
const dateTimeNtpServerTypes = new Set(["0", "1"]);
const dateTimeNtpServers = new Set(["0", "1", "2"]);
const dateTimeTimeZones = new Set(Array.from({ length: 75 }, (_, index) => String(index)));

const responses = Object.freeze({
	loginSuccess: "poll-interval=10 poll-duration=5 poll-count=3 status=1 format=0",
	loginFailure: "status=0 format=0",
	pollIdle: "cmd-avlbl=0 cnfg-avlbl=0 status=1",
	pollCommandAvailable: "cmd-avlbl=1 cnfg-avlbl=0 status=1",
	pollConfigurationAvailable: "cmd-avlbl=0 cnfg-avlbl=1 status=1",
	pollCommandAndConfigurationAvailable: "cmd-avlbl=1 cnfg-avlbl=1 status=1",
	pollFailure: "cmd-avlbl=0 cnfg-avlbl=0 status=0",
	commandIdle: "status=0",
	updateCommandIdle: "cmd-avlbl=0 status=1",
	updateCommandAvailable: "cmd-avlbl=1 status=1",
	commandFailure: "status=0",
	configIdle: "cnfg-avlbl=0 status=1",
	updateConfigurationIdle: "cnfg-avlbl=0 status=1",
	updateConfigurationAvailable: "cnfg-avlbl=1 status=1",
	configurationFailure: "cnfg-avlbl=0 status=0",
	eventSuccess: "status=1",
	eventFailure: "status=0",
	success: "status=1",
});

function getRequestValue(req, name) {
	const value = req.query[name] ?? (req.body && req.body[name]);

	if (typeof value === "string") return value;
	if (typeof value === "number") return String(value);

	return undefined;
}

function isValidLoginRequest(req) {
	return isValidDeviceIdentity(getDeviceIdentity(req));
}

function isValidDeviceIdentity({ deviceType, serialNo }) {
	return allowedDeviceTypes.has(deviceType) && typeof serialNo === "string" && /^[A-Za-z0-9]{1,12}$/.test(serialNo);
}

function isUnsigned64(value) {
	if (!/^\d+$/.test(String(value))) return false;

	return BigInt(value) <= 18446744073709551615n;
}

function getDeviceIdentity(req) {
	return {
		deviceType: getRequestValue(req, "device-type"),
		serialNo: getRequestValue(req, "serial-no"),
	};
}

function serializeText(fields) {
	return Object.entries(fields)
		.filter(([, value]) => value !== undefined && value !== null && value !== "")
		.map(([key, value]) => `${key}=${value}`)
		.join(" ");
}

function commandToResponse(command) {
	if (!command) {
		return responses.success;
	}

	const fields = { "cmd-id": command.cmdId };

	if (String(command.cmdId) === "1") {
		for (const field of ["cred-type", "user-id", "finger-no", "card", "palm-no"]) {
			if (command.params[field] !== undefined) {
				fields[field] = command.params[field];
			}
		}
	}

	if (String(command.cmdId) === "6") {
		for (const field of ["cred-type", "user-id"]) {
			if (command.params[field] !== undefined) {
				fields[field] = command.params[field];
			}
		}
	}

	for (const [key, value] of Object.entries(command.params)) {
		if (fields[key] === undefined) {
			fields[key] = value;
		}
	}

	return serializeText(fields);
}

function configurationToResponse(configuration) {
	if (!configuration) {
		return responses.success;
	}

	const fields = { "config-id": configuration.configId };

	for (const field of ["ref-user-id", "user-index", "user-id", "name", "user-active", "vip", "validity-enable", "validity-date-dd", "validity-date-mm", "validity-date-yyyy", "user-pin", "by-pass-finger", "by-pass-palm", "card1", "card2", "dob-enable", "dob-dd", "dob-mm", "dob-yyyy", "user-group"]) {
		if (configuration.params[field] !== undefined) {
			fields[field] = configuration.params[field];
		}
	}

	for (const [key, value] of Object.entries(configuration.params)) {
		if (fields[key] === undefined) {
			fields[key] = value;
		}
	}

	return serializeText(fields);
}

function normalizeEnrollmentParams(params = {}) {
	const normalized = { ...params };
	const aliases = {
		cardNo: "card",
		"card-no": "card",
		credType: "cred-type",
		fingerNo: "finger-no",
		palmNo: "palm-no",
		userId: "user-id",
	};

	for (const [alias, field] of Object.entries(aliases)) {
		if (normalized[field] === undefined && normalized[alias] !== undefined) {
			normalized[field] = normalized[alias];
		}

		delete normalized[alias];
	}

	if (normalized["cred-type"] === undefined && enrollmentCredentialType !== undefined) {
		normalized["cred-type"] = enrollmentCredentialType;
	}

	return normalized;
}

function normalizeUserConfiguration(params = {}) {
	const normalized = { ...params };
	const aliases = {
		configId: "config-id",
		refUserId: "ref-user-id",
		userIndex: "user-index",
		userId: "user-id",
		userActive: "user-active",
		validityEnable: "validity-enable",
		validityDateDd: "validity-date-dd",
		validityDateMm: "validity-date-mm",
		validityDateYyyy: "validity-date-yyyy",
		userPin: "user-pin",
		byPassFinger: "by-pass-finger",
		byPassPalm: "by-pass-palm",
		dobEnable: "dob-enable",
		dobDd: "dob-dd",
		dobMm: "dob-mm",
		dobYyyy: "dob-yyyy",
		userGroup: "user-group",
	};

	for (const [alias, field] of Object.entries(aliases)) {
		if (normalized[field] === undefined && normalized[alias] !== undefined) {
			normalized[field] = normalized[alias];
		}

		delete normalized[alias];
	}

	normalized["config-id"] = normalized["config-id"] || "10";

	return normalized;
}

function validateUserConfiguration(params = {}) {
	const normalized = normalizeUserConfiguration(params);
	const errors = [];

	if (normalized["config-id"] !== "10") {
		errors.push("config-id must be 10 for user registration.");
	}

	if (!/^\d{8}$/.test(String(normalized["ref-user-id"] || ""))) {
		errors.push("ref-user-id is required and must contain exactly 8 digits.");
	}

	if (!/^\d+$/.test(String(normalized["user-index"] || ""))) {
		errors.push("user-index is required and must contain digits.");
	}

	if (!/^[A-Za-z0-9]{1,15}$/.test(String(normalized["user-id"] || ""))) {
		errors.push("user-id is required and must be alphanumeric with a maximum of 15 characters.");
	}

	for (const field of userConfigurationFlags) {
		if (normalized[field] !== undefined && normalized[field] !== "" && !enrollmentFlagValues.has(String(normalized[field]))) {
			errors.push(`${field} must be 0 or 1.`);
		}
	}

	for (const field of userConfigurationFields) {
		if (normalized[field] !== undefined && typeof normalized[field] !== "string") {
			errors.push(`${field} must be a text value.`);
		}
	}

	for (const field of ["name", "user-pin"]) {
		if (normalized[field] !== undefined && String(normalized[field]).length > 15) {
			errors.push(`${field} must be no more than 15 characters.`);
		}
	}

	for (const [field, maximum] of [["validity-date-dd", 31], ["validity-date-mm", 12], ["validity-date-yyyy", 2037], ["dob-dd", 31], ["dob-mm", 12], ["dob-yyyy", 2037], ["user-group", 999]]) {
		if (normalized[field] !== undefined && normalized[field] !== "" && (!/^\d+$/.test(String(normalized[field])) || Number(normalized[field]) < 0 || Number(normalized[field]) > maximum)) {
			errors.push(`${field} is outside its documented range.`);
		}
	}

	if (normalized["user-pin"] !== undefined && normalized["user-pin"] !== "" && !/^\d{1,6}$/.test(String(normalized["user-pin"]))) {
		errors.push("user-pin must contain 1 to 6 digits.");
	}

	for (const field of ["card1", "card2"]) {
		if (normalized[field] !== undefined && normalized[field] !== "" && !isUnsigned64(normalized[field])) {
			errors.push(`${field} must be an unsigned 64-bit decimal value.`);
		}
	}

	return { valid: errors.length === 0, errors, params: normalized };
}

function normalizeDateTimeConfiguration(params = {}) {
	const normalized = { ...params };
	const aliases = {
		configId: "config-id",
		timeZone: "time-zone",
		updateMode: "update-mode",
		timeFormat: "time-format",
		ntpServerType: "ntp-server-type",
		ntpServer: "ntp-server",
		userDefinedNtp: "user-defined-ntp",
	};

	for (const [alias, field] of Object.entries(aliases)) {
		if (normalized[field] === undefined && normalized[alias] !== undefined) {
			normalized[field] = normalized[alias];
		}

		delete normalized[alias];
	}

	normalized["config-id"] = normalized["config-id"] || "1";

	for (const field of ["year", "month", "date", "hour", "minute", "second", "time-format", "time-zone", "update-mode", "ntp-server-type", "ntp-server"]) {
		if (normalized[field] !== undefined && normalized[field] !== "") {
			normalized[field] = String(normalized[field]);
		}
	}

	for (const field of ["month", "date", "hour", "minute", "second"]) {
		if (/^\d$/.test(String(normalized[field] || ""))) {
			normalized[field] = `0${normalized[field]}`;
		}
	}

	return normalized;
}

function isIntegerInRange(value, minimum, maximum) {
	return /^\d+$/.test(String(value)) && Number(value) >= minimum && Number(value) <= maximum;
}

function validateDateTimeConfiguration(params = {}) {
	const normalized = normalizeDateTimeConfiguration(params);
	const errors = [];

	if (normalized["config-id"] !== "1") {
		errors.push("config-id must be 1 for date and time configuration.");
	}

	for (const [field, minimum, maximum] of [["year", 2000, 2037], ["month", 1, 12], ["date", 1, 31], ["hour", 0, 23], ["minute", 0, 59], ["second", 0, 59]]) {
		if (normalized[field] !== undefined && normalized[field] !== "" && !isIntegerInRange(normalized[field], minimum, maximum)) {
			errors.push(`${field} must be between ${minimum} and ${maximum}.`);
		}
	}

	if (!dateTimeTimeZones.has(String(normalized["time-zone"] || ""))) {
		errors.push("time-zone must be a documented universal timezone index from 0 to 74.");
	}

	if (!dateTimeUpdateModes.has(String(normalized["update-mode"] || ""))) {
		errors.push("update-mode must be 0 (Auto) or 1 (Manual).");
	}

	if (normalized["time-format"] !== undefined && normalized["time-format"] !== "" && !/^[01]$/.test(normalized["time-format"])) {
		errors.push("time-format must be 0 (24 hour) or 1 (12 hour).");
	}

	if (normalized["update-mode"] === "1") {
		for (const field of ["year", "month", "date", "hour", "minute", "second"]) {
			if (!isIntegerInRange(normalized[field], field === "year" ? 2000 : field === "month" || field === "date" ? 1 : 0, field === "year" ? 2037 : field === "month" ? 12 : field === "date" ? 31 : field === "hour" ? 23 : 59)) {
				errors.push(`${field} is required when update-mode is Manual.`);
			}
		}
	}

	if (normalized["update-mode"] === "0") {
		if (!dateTimeNtpServerTypes.has(String(normalized["ntp-server-type"] || ""))) {
			errors.push("ntp-server-type is required when update-mode is Auto.");
		} else if (normalized["ntp-server-type"] === "0" && !dateTimeNtpServers.has(String(normalized["ntp-server"] || ""))) {
			errors.push("ntp-server must be 0, 1, or 2 for a predefined NTP server.");
		} else if (normalized["ntp-server-type"] === "1" && (!normalized["user-defined-ntp"] || String(normalized["user-defined-ntp"]).length > 40 || /[^\x20-\x7E]/.test(String(normalized["user-defined-ntp"])))) {
			errors.push("user-defined-ntp is required and must be printable ASCII with a maximum of 40 characters.");
		}
	}

	if (normalized["user-defined-ntp"] !== undefined && String(normalized["user-defined-ntp"]).length > 40) {
		errors.push("user-defined-ntp must be no more than 40 characters.");
	}

	return { valid: errors.length === 0, errors, params: normalized };
}

function validateConfiguration(params = {}) {
	const configId = String(params["config-id"] ?? params.configId ?? "10");

	if (configId === "1") return validateDateTimeConfiguration(params);
	if (configId === "10") return validateUserConfiguration(params);

	return { valid: false, errors: ["Only config-id 1 (date and time) and config-id 10 (user) are currently supported."], params };
}

function validateCommandParams(cmdId, params = {}) {
	const commandId = String(cmdId);

	if (commandId !== "1" && !userCommandIds.has(commandId)) {
		return { valid: true, errors: [], params };
	}

	if (commandId !== "1") {
		const normalized = normalizeEnrollmentParams(params);
		const errors = [];

		if (userCommandsRequiringId.has(commandId) && !/^[A-Za-z0-9]{1,15}$/.test(String(normalized["user-id"] || ""))) {
			errors.push("user-id is required and must be alphanumeric with a maximum of 15 characters.");
		}

		if (commandId === "6" && !credentialCountTypes.has(String(normalized["cred-type"] || ""))) {
			errors.push("command 6 requires cred-type 1 (Card), 2 (Finger), or 3 (Palm).");
		} else if (credentialTypeRequiredCommands.has(commandId) && !credentialCountTypes.has(String(normalized["cred-type"] || ""))) {
			errors.push(`command ${commandId} requires cred-type 1 (Card), 2 (Finger), or 3 (Palm).`);
		} else if (commandId !== "6" && normalized["cred-type"] !== undefined && !credentialTypes.has(String(normalized["cred-type"]))) {
			errors.push("cred-type must be 1, 2, 3, or 4 when provided.");
		}

		for (const field of ["finger-no", "palm-no"]) {
			const pattern = commandId === "3" ? /^(?:0|[1-9]|10)$/ : /^(?:[1-9]|10)$/;
			if (normalized[field] !== undefined && !pattern.test(String(normalized[field]))) {
				errors.push(`${field} must be between 1 and 10.`);
			}
		}

		if (commandId === "3" && normalized["card-no"] !== undefined && !/^[012]$/.test(String(normalized["card-no"]))) {
			errors.push("card-no must be 0, 1, or 2.");
		}

		if (normalized.card !== undefined && !/^[12]$/.test(String(normalized.card))) {
			errors.push("card must be 1 or 2 when provided.");
		}

		if (["8", "9"].includes(commandId) && !/^[0123]$/.test(String(normalized["photo-format"] || ""))) {
			errors.push(`command ${commandId} requires photo-format 0 (JPEG), 1 (JPG), 2 (PNG), or 3 (BMP).`);
		}

		if (commandId === "9" && (typeof normalized.data !== "string" || normalized.data.length === 0 || normalized.data.length > 70000)) {
			errors.push("command 9 requires photo data with a maximum encoded length of 70000 characters.");
		}

		return { valid: errors.length === 0, errors, params: normalized };
	}

	const normalized = normalizeEnrollmentParams(params);
	const errors = [];
	const credentialType = String(normalized["cred-type"] || "");
	const userId = normalized["user-id"];

	if (!credentialTypes.has(credentialType)) {
		errors.push("cred-type must be 1, 2, 3, or 4, or COSEC_CREDENTIAL_TYPE must be configured.");
	}

	if (typeof userId !== "string" || !/^[A-Za-z0-9]{1,15}$/.test(userId)) {
		errors.push("user-id is required and must be alphanumeric with a maximum of 15 characters.");
	}

	for (const field of ["finger-no", "palm-no"]) {
		if (normalized[field] !== undefined && !/^(?:[1-9]|10)$/.test(String(normalized[field]))) {
			errors.push(`${field} must be between 1 and 10.`);
		}
	}

	if (normalized.card !== undefined && !/^[12]$/.test(String(normalized.card))) {
		errors.push("card must be 1 or 2.");
	}

	for (const field of smartCardFlags) {
		if (normalized[field] !== undefined && !enrollmentFlagValues.has(String(normalized[field]))) {
			errors.push(`${field} must be 0 or 1.`);
		}
	}

	if (normalized["w-fp-template"] !== undefined && !/^[012]$/.test(String(normalized["w-fp-template"]))) {
		errors.push("w-fp-template must be 0, 1, or 2.");
	}

	for (const field of enrollmentStringFields) {
		if (normalized[field] !== undefined && (typeof normalized[field] !== "string" || normalized[field].length > 15 || /[^\x20-\x7E]/.test(normalized[field]))) {
			errors.push(`${field} must be printable ASCII with a maximum of 15 characters.`);
		}
	}

	if (normalized.bg !== undefined && !/^(?:A\+|A-|B\+|B-|AB\+|AB-|0\+|O-|A1-|A1\+|A1B-|A1B\+|A2-|A2\+|A2B-|A2B\+|B1\+)$/.test(String(normalized.bg))) {
		errors.push("bg is not a documented blood group value.");
	}

	return { valid: errors.length === 0, errors, params: normalized };
}

function validateUpdateResult(cmdId, result = {}) {
	if (String(cmdId) !== "1") {
		return { valid: true, errors: [] };
	}

	const errors = [];
	const status = String(result.status ?? "");
	const params = result.params || {};

	if (!/^[01]$/.test(status)) {
		errors.push("status must be 0 or 1.");
	}

	for (const field of ["finger-no", "palm-no"]) {
		if (params[field] !== undefined && !/^(?:[1-9]|10)$/.test(String(params[field]))) {
			errors.push(`${field} must be between 1 and 10 when provided.`);
		}
	}

	for (const field of ["card-1", "card-2", ...enrollmentDataFields]) {
		if (params[field] !== undefined && typeof params[field] !== "string") {
			errors.push(`${field} must be a text value when provided.`);
		}
	}

	return { valid: errors.length === 0, errors };
}

function normalizeUpdateResult(result = {}) {
	const params = { ...(result.params || {}) };

	for (const field of ["cred-count-card", "cred-count-finger", "cred-count-palm"]) {
		if (typeof params[field] === "string") {
			params[field] = params[field].replace(/^%d(\d+)$/, "$1");
		}
	}

	return { ...result, params };
}

function responseForPath(pathname) {
	const path = pathname.toLowerCase();

	if (path.includes("login")) return responses.loginSuccess;
	if (path.includes("poll")) return responses.pollIdle;
	if (path.includes("command") || path.includes("cmd")) return responses.commandIdle;
	if (path.includes("config") || path.includes("cnfg")) return responses.configIdle;

	return responses.success;
}

function sendText(res, statusCode, payload) {
	return res.status(statusCode).type("text/html").send(payload);
}

module.exports = {
	responses,
	commandToResponse,
	configurationToResponse,
	getDeviceIdentity,
	isValidDeviceIdentity,
	isValidLoginRequest,
	normalizeEnrollmentParams,
	normalizeDateTimeConfiguration,
	normalizeUpdateResult,
	normalizeUserConfiguration,
	responseForPath,
	sendText,
	serializeText,
	validateCommandParams,
	validateConfiguration,
	validateDateTimeConfiguration,
	validateUpdateResult,
	validateUserConfiguration,
};