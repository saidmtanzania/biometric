const { isDatabaseConfigured } = require("../db");
const eventService = require("./eventService");
const userRepository = require("../repositories/userRepository");

function getMemoryUsers(deviceIdentity) {
	const users = new Map();
	const events = eventService.getEvents(deviceIdentity);

	for (const event of events) {
		const userId = event.userId || event.fields?.["field-1"];
		if (!userId) continue;

		const key = String(userId);
		const current = users.get(key) || {
			userId: key,
			sources: [],
			eventCount: 0,
			lastSeenAt: undefined,
			profile: {},
		};

		if (!current.sources.includes("event")) current.sources.push("event");
		current.eventCount += 1;
		if (!current.lastSeenAt || String(event.receivedAt || "") > current.lastSeenAt) current.lastSeenAt = event.receivedAt;
		users.set(key, current);
	}

	const knownUsers = [...users.values()].sort((left, right) => String(right.lastSeenAt || "").localeCompare(String(left.lastSeenAt || "")) || left.userId.localeCompare(right.userId, undefined, { numeric: true }));

	return {
		users: knownUsers.filter((user) => user.sources.includes("profile") || user.sources.includes("registry")),
		eventOnlyUsers: knownUsers.filter((user) => !user.sources.includes("profile") && !user.sources.includes("registry")),
	};
}

async function getKnownUsers(deviceIdentity) {
	if (isDatabaseConfigured()) return userRepository.getKnownUsers(deviceIdentity);
	return getMemoryUsers(deviceIdentity);
}

module.exports = {
	getKnownUsers,
};
