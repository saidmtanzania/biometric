const allowedDeviceTypes = new Set(["0", "1", "2", "3", "5", "7"]);

const responses = Object.freeze({
	loginSuccess: "poll-interval=10&poll-duration=5&poll-count=3&status=1&format=0",
	loginFailure: "poll-interval=10&poll-duration=5&poll-count=3&status=0&format=0",
	pollIdle: "cmd-avlbl=0&cnfg-avlbl=0&status=1",
	commandIdle: "cmd-avlbl=0&status=1",
	configIdle: "cnfg-avlbl=0&status=1",
	success: "status=1",
});

function getRequestValue(req, name) {
	const value = req.query[name] ?? (req.body && req.body[name]);

	if (typeof value === "string") return value;
	if (typeof value === "number") return String(value);

	return undefined;
}

function isValidLoginRequest(req) {
	const deviceType = getRequestValue(req, "device-type");
	const serialNo = getRequestValue(req, "serial-no");

	return allowedDeviceTypes.has(deviceType) && typeof serialNo === "string" && /^[A-Za-z0-9]{1,12}$/.test(serialNo);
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
	return res.status(statusCode).type("text/plain").send(payload);
}

module.exports = {
	responses,
	isValidLoginRequest,
	responseForPath,
	sendText,
};