const { enrollmentCredentialType } = require("../config");

const allowedDeviceTypes = new Set(["0", "1", "2", "3", "5", "7"]);
const credentialTypes = new Set(["1", "2", "3", "4"]);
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

const responses = Object.freeze({
	loginSuccess: "poll-interval=10 poll-duration=5 poll-count=3 status=1 format=0",
	loginFailure: "status=0 format=0",
	pollIdle: "cmd-avlbl=0 cnfg-avlbl=0 status=1",
	pollCommandAvailable: "cmd-avlbl=1 cnfg-avlbl=0 status=1",
	pollFailure: "cmd-avlbl=0 cnfg-avlbl=0 status=0",
	commandIdle: "status=0",
	updateCommandIdle: "cmd-avlbl=0 status=1",
	updateCommandAvailable: "cmd-avlbl=1 status=1",
	commandFailure: "status=0",
	configIdle: "cnfg-avlbl=0 status=1",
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

	for (const [key, value] of Object.entries(command.params)) {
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

function validateCommandParams(cmdId, params = {}) {
	if (String(cmdId) !== "1") {
		return { valid: true, errors: [], params };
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
	getDeviceIdentity,
	isValidDeviceIdentity,
	isValidLoginRequest,
	normalizeEnrollmentParams,
	responseForPath,
	sendText,
	serializeText,
	validateCommandParams,
	validateUpdateResult,
};