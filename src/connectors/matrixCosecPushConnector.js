const { isValidDeviceIdentity } = require("../services/cosecService");
const { eventDefinitions } = require("../services/eventService");
const { commandCatalog, configurationCatalog, deviceTypes } = require("./matrixCosecCatalog");

function supports(deviceIdentity) {
	return isValidDeviceIdentity(deviceIdentity);
}

function getCapabilities(deviceIdentity) {
	if (!supports(deviceIdentity)) {
		return undefined;
	}

	return {
		attendance: true,
		credentialManagement: true,
		accessControl: true,
		alarms: true,
		auxiliaryRelay: true,
		firmwareManagement: true,
		deviceConfiguration: true,
		deviceTypes,
		commands: commandCatalog,
		configurations: configurationCatalog,
		events: Object.entries(eventDefinitions).map(([id, definition]) => ({ id, ...definition })),
	};
}

module.exports = Object.freeze({
	id: "matrix-cosec-push",
	vendor: "Matrix",
	protocol: "http-push",
	displayName: "Matrix COSEC PUSH API",
	supports,
	getCapabilities,
});