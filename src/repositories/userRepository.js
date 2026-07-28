const { query } = require("../db");
const { ensureDeviceRecord } = require("./deviceRepository");

function mapKnownUsers(rows) {
	const users = new Map();

	for (const row of rows) {
		const userId = String(row.device_user_id || "");
		if (!userId) continue;
		const source = String(row.source);

		const current = users.get(userId) || {
			userId,
			sources: [],
			primarySource: source,
			eventCount: 0,
			lastSeenAt: undefined,
			profile: {},
		};

		if (!current.sources.includes(source)) current.sources.push(source);
		if (source === "profile" || (source === "registry" && current.primarySource === "event")) current.primarySource = source;
		current.eventCount += Number(row.event_count || 0);
		if (row.profile && typeof row.profile === "object") current.profile = { ...current.profile, ...row.profile };
		if (row.last_seen_at && (!current.lastSeenAt || new Date(row.last_seen_at) > new Date(current.lastSeenAt))) {
			current.lastSeenAt = new Date(row.last_seen_at).toISOString();
		}

		users.set(userId, current);
	}

	return [...users.values()].sort((left, right) => {
		const rightTime = right.lastSeenAt || "";
		const leftTime = left.lastSeenAt || "";
		return rightTime.localeCompare(leftTime) || left.userId.localeCompare(right.userId, undefined, { numeric: true });
	});
}

async function getKnownUsers(deviceIdentity) {
	const device = await ensureDeviceRecord(deviceIdentity);
	const result = await query(
		`SELECT 'registry' AS source, device_user_id, updated_at AS last_seen_at, 0::integer AS event_count, profile
		 FROM device_users
		 WHERE device_id = $1
		 UNION ALL
		 SELECT 'event' AS source, user_id AS device_user_id, MAX(device_timestamp AT TIME ZONE 'UTC') AS last_seen_at, COUNT(*)::integer AS event_count, '{}'::jsonb AS profile
		 FROM access_events
		 WHERE device_id = $1 AND user_id IS NOT NULL AND user_id <> ''
		 GROUP BY user_id
		 UNION ALL
		 SELECT 'profile' AS source, params->>'user-id' AS device_user_id,
			MAX(COALESCE(completed_at, queued_at)) AS last_seen_at,
			0::integer AS event_count,
			(array_agg(params ORDER BY COALESCE(completed_at, queued_at) DESC))[1] AS profile
		 FROM device_configuration_jobs
		 WHERE device_id = $1
			AND protocol_config_id = '10'
			AND params->>'user-id' IS NOT NULL
			AND params->>'user-id' <> ''
		 GROUP BY params->>'user-id'
		 ORDER BY last_seen_at DESC NULLS LAST, device_user_id`,
		[device.id],
	);

	const users = mapKnownUsers(result.rows);
	const profileUsers = users.filter((user) => user.sources.includes("profile") || user.sources.includes("registry"));

	return {
		users: profileUsers,
		eventOnlyUsers: users.filter((user) => !profileUsers.includes(user)),
	};
}

module.exports = {
	getKnownUsers,
	mapKnownUsers,
};
