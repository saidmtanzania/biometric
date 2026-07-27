const configurationQueues = new Map();
const inFlightConfigurations = new Map();
const completedConfigurations = [];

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

function queueConfiguration(deviceIdentity, params) {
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

function hasQueuedConfiguration(deviceIdentity) {
	return getQueue(deviceIdentity).length > 0;
}

function takeNextConfiguration(deviceIdentity) {
	const deviceKey = getDeviceKey(deviceIdentity);
	const configuration = getQueue(deviceIdentity).shift();

	if (configuration) {
		inFlightConfigurations.set(deviceKey, { ...configuration, sentAt: new Date().toISOString() });
	}

	return inFlightConfigurations.get(deviceKey);
}

function completeConfiguration(deviceIdentity, result) {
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

function getState(deviceIdentity) {
	const deviceKey = getDeviceKey(deviceIdentity);

	return {
		deviceType: deviceIdentity.deviceType,
		serialNo: deviceIdentity.serialNo,
		queued: getQueue(deviceIdentity).length,
		inFlight: inFlightConfigurations.get(deviceKey) || null,
		completed: completedConfigurations.filter((item) => item.deviceType === deviceIdentity.deviceType && item.serialNo === deviceIdentity.serialNo).length,
	};
}

module.exports = {
	completeConfiguration,
	getState,
	hasQueuedConfiguration,
	queueConfiguration,
	takeNextConfiguration,
};