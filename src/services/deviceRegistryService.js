const devicesByKey = new Map();
const { isDatabaseConfigured } = require("../db");
const deviceRepository = require("../repositories/deviceRepository");

function getDeviceKey({ deviceType, serialNo }) {
	return `${deviceType}:${serialNo}`;
}

async function registerDevice(deviceIdentity, metadata = {}) {
	const key = getDeviceKey(deviceIdentity);
	const now = new Date().toISOString();
	const existing = devicesByKey.get(key);
	const { requestType, ...deviceMetadata } = metadata;
	const device = {
		...(existing || {
			...deviceIdentity,
			firstSeenAt: now,
		}),
		...deviceMetadata,
		lastSeenAt: now,
		lastRequestType: requestType || existing?.lastRequestType || "unknown",
	};

	devicesByKey.set(key, device);

	if (!isDatabaseConfigured()) {
		return device;
	}

	const persisted = await deviceRepository.upsertDevice(deviceIdentity, metadata);
	const merged = { ...device, ...persisted };
	devicesByKey.set(key, merged);

	return merged;
}

async function getDevice(deviceIdentity) {
	if (isDatabaseConfigured()) {
		return (await deviceRepository.getDevice(deviceIdentity)) || devicesByKey.get(getDeviceKey(deviceIdentity));
	}

	return devicesByKey.get(getDeviceKey(deviceIdentity));
}

async function getDevices() {
	if (isDatabaseConfigured()) {
		return deviceRepository.getDevices();
	}

	return [...devicesByKey.values()].sort((left, right) => right.lastSeenAt.localeCompare(left.lastSeenAt));
}

module.exports = {
	getDevice,
	getDevices,
	getDeviceKey,
	registerDevice,
};