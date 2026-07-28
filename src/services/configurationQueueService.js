const configurationQueues = new Map();
const inFlightConfigurations = new Map();
const completedConfigurations = [];
const { isDatabaseConfigured } = require("../db");
const configurationRepository = require("../repositories/configurationRepository");

function getDeviceKey({ deviceType, serialNo }) {
	return `${deviceType}:${serialNo}`;
}

function getQueue(deviceIdentity) {
	const deviceKey = getDeviceKey(deviceIdentity);

	if (!configurationQueues.has(deviceKey)) {
		configurationQueues.set(deviceKey, []);
	}

	return configurationQueues.get(deviceKey);
}

async function queueConfiguration(deviceIdentity, params) {
	if (isDatabaseConfigured()) {
		return configurationRepository.queueConfiguration(deviceIdentity, {
			configId: params["config-id"] || "10",
			params: Object.fromEntries(Object.entries(params).filter(([key]) => key !== "config-id")),
		});
	}

	const deviceKey = getDeviceKey(deviceIdentity);
	const queue = getQueue(deviceIdentity);
	const configuration = {
		id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
		deviceType: deviceIdentity.deviceType,
		serialNo: deviceIdentity.serialNo,
		configId: String(params["config-id"] || "10"),
		params: Object.fromEntries(Object.entries(params).filter(([key]) => key !== "config-id")),
		queuedAt: new Date().toISOString(),
	};

	const existing = queue.find((item) => JSON.stringify(item.params) === JSON.stringify(configuration.params));

	if (existing) {
		return { configuration: existing, deduped: true, queueDepth: queue.length };
	}

	if (inFlightConfigurations.has(deviceKey)) {
		return { configuration: inFlightConfigurations.get(deviceKey), deduped: true, queueDepth: queue.length };
	}

	queue.push(configuration);

	return { configuration, deduped: false, queueDepth: queue.length };
}

async function hasQueuedConfiguration(deviceIdentity) {
	if (isDatabaseConfigured()) {
		return configurationRepository.hasQueuedConfiguration(deviceIdentity);
	}

	return getQueue(deviceIdentity).length > 0;
}

async function takeNextConfiguration(deviceIdentity) {
	if (isDatabaseConfigured()) {
		return configurationRepository.claimNextConfiguration(deviceIdentity);
	}

	const deviceKey = getDeviceKey(deviceIdentity);
	const configuration = getQueue(deviceIdentity).shift();

	if (configuration) {
		inFlightConfigurations.set(deviceKey, { ...configuration, sentAt: new Date().toISOString() });
	}

	return inFlightConfigurations.get(deviceKey);
}

async function completeConfiguration(deviceIdentity, result) {
	if (isDatabaseConfigured()) {
		return configurationRepository.completeConfiguration(deviceIdentity, result.configId, result);
	}

	const deviceKey = getDeviceKey(deviceIdentity);
	const configuration = inFlightConfigurations.get(deviceKey);

	if (!configuration) {
		return undefined;
	}

	const completed = { ...configuration, completedAt: new Date().toISOString(), result };
	inFlightConfigurations.delete(deviceKey);
	completedConfigurations.push(completed);

	return completed;
}

async function getState(deviceIdentity) {
	if (isDatabaseConfigured()) {
		return configurationRepository.getState(deviceIdentity);
	}

	const deviceKey = getDeviceKey(deviceIdentity);
	const deviceCompletedConfigurations = completedConfigurations.filter((item) => item.deviceType === deviceIdentity.deviceType && item.serialNo === deviceIdentity.serialNo);
	const lastCompleted = [...deviceCompletedConfigurations]
		.sort((left, right) => String(right.completedAt || "").localeCompare(String(left.completedAt || "")))[0] || null;

	return {
		deviceType: deviceIdentity.deviceType,
		serialNo: deviceIdentity.serialNo,
		queued: getQueue(deviceIdentity).length,
		inFlight: inFlightConfigurations.get(deviceKey) || null,
		completed: deviceCompletedConfigurations.length,
		lastCompleted,
	};
}

module.exports = {
	completeConfiguration,
	getState,
	hasQueuedConfiguration,
	queueConfiguration,
	takeNextConfiguration,
};