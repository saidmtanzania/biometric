const { query, withTransaction } = require("../db");
const { ensureDeviceRecord } = require("./deviceRepository");

function mapConfiguration(row) {
	if (!row) return undefined;

	return {
		id: String(row.id),
		deviceType: row.device_type,
		serialNo: row.serial_no,
		configId: String(row.protocol_config_id),
		params: row.params || {},
		queuedAt: new Date(row.queued_at).toISOString(),
		sentAt: row.claimed_at ? new Date(row.claimed_at).toISOString() : undefined,
		completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : undefined,
		state: row.state,
		attempts: row.attempts,
		result: row.result || undefined,
	};
}

async function getConfiguration(deviceIdentity, configurationId) {
	const result = await query(
		`SELECT device_configuration_jobs.*, devices.device_type, devices.serial_no
		 FROM device_configuration_jobs
		 JOIN devices ON devices.id = device_configuration_jobs.device_id
		 WHERE devices.device_type = $1 AND devices.serial_no = $2 AND device_configuration_jobs.id = $3`,
		[deviceIdentity.deviceType, deviceIdentity.serialNo, configurationId],
	);

	return mapConfiguration(result.rows[0]);
}

async function queueConfiguration(deviceIdentity, configuration) {
	const device = await ensureDeviceRecord(deviceIdentity);
	const params = configuration.params || {};
	const configId = String(configuration.configId || "10");
	const insert = await query(
		`INSERT INTO device_configuration_jobs (device_id, configuration_key, protocol_config_id, params, params_hash)
			 VALUES ($1, $2, $3, $4::jsonb, md5($4::jsonb::text))
		 ON CONFLICT DO NOTHING
		 RETURNING id`,
		[device.id, configId, configId, JSON.stringify(params)],
	);
	const configurationId = insert.rows[0]?.id;
	const existing = await query(
		`SELECT device_configuration_jobs.*, devices.device_type, devices.serial_no
		 FROM device_configuration_jobs
		 JOIN devices ON devices.id = device_configuration_jobs.device_id
		 WHERE device_configuration_jobs.id = $1 OR (
			devices.id = $2 AND device_configuration_jobs.configuration_key = $3 AND device_configuration_jobs.params = $4::jsonb
			AND device_configuration_jobs.params_hash = md5($4::jsonb::text)
		 )
		 ORDER BY device_configuration_jobs.id DESC
		 LIMIT 1`,
		[configurationId || 0, device.id, configId, JSON.stringify(params)],
	);
	const stored = mapConfiguration(existing.rows[0]);
	const queuedResult = await query("SELECT COUNT(*)::integer AS count FROM device_configuration_jobs WHERE device_id = $1 AND state = 'queued'", [device.id]);

	return {
		configuration: stored,
		deduped: !configurationId,
		queueDepth: queuedResult.rows[0].count,
	};
}

async function hasQueuedConfiguration(deviceIdentity) {
	const device = await ensureDeviceRecord(deviceIdentity);
	const result = await query("SELECT EXISTS (SELECT 1 FROM device_configuration_jobs WHERE device_id = $1 AND state = 'queued') AS available", [device.id]);
	return result.rows[0].available;
}

async function claimNextConfiguration(deviceIdentity) {
	const device = await ensureDeviceRecord(deviceIdentity);

	return withTransaction(async (client) => {
		const inFlight = await client.query(
			`SELECT device_configuration_jobs.*, devices.device_type, devices.serial_no
			 FROM device_configuration_jobs
			 JOIN devices ON devices.id = device_configuration_jobs.device_id
			 WHERE device_configuration_jobs.device_id = $1 AND device_configuration_jobs.state = 'in-flight'
			 ORDER BY claimed_at ASC LIMIT 1`,
			[device.id],
		);

		if (inFlight.rows[0]) return mapConfiguration(inFlight.rows[0]);

		const queued = await client.query(
			`SELECT device_configuration_jobs.*, devices.device_type, devices.serial_no
			 FROM device_configuration_jobs
			 JOIN devices ON devices.id = device_configuration_jobs.device_id
			 WHERE device_configuration_jobs.device_id = $1 AND device_configuration_jobs.state = 'queued'
			 ORDER BY queued_at ASC, device_configuration_jobs.id ASC
			 FOR UPDATE SKIP LOCKED LIMIT 1`,
			[device.id],
		);

		if (!queued.rows[0]) return undefined;

		const updated = await client.query(
			`UPDATE device_configuration_jobs
			 SET state = 'in-flight', claimed_at = NOW(), attempts = attempts + 1
			 WHERE id = $1 RETURNING device_configuration_jobs.*`,
			[queued.rows[0].id],
		);

		return mapConfiguration({ ...updated.rows[0], device_type: device.device_type, serial_no: device.serial_no });
	});
}

async function completeConfiguration(deviceIdentity, configId, result) {
	const device = await ensureDeviceRecord(deviceIdentity);
	const status = String(result.status) === "1" ? "succeeded" : "failed";
	const updated = await query(
		`UPDATE device_configuration_jobs
		 SET state = $1, completed_at = NOW(), result = $2::jsonb
		 WHERE device_id = $3 AND state = 'in-flight' AND protocol_config_id = $4
		 RETURNING id`,
		[status, JSON.stringify(result), device.id, String(configId)],
	);

	return updated.rows[0] ? getConfiguration(deviceIdentity, updated.rows[0].id) : undefined;
}

async function getState(deviceIdentity) {
	const device = await ensureDeviceRecord(deviceIdentity);
	const [queued, inFlight, completed, lastCompleted] = await Promise.all([
		query("SELECT COUNT(*)::integer AS count FROM device_configuration_jobs WHERE device_id = $1 AND state = 'queued'", [device.id]),
		query(
			`SELECT device_configuration_jobs.*, devices.device_type, devices.serial_no
			 FROM device_configuration_jobs JOIN devices ON devices.id = device_configuration_jobs.device_id
			 WHERE device_configuration_jobs.device_id = $1 AND device_configuration_jobs.state = 'in-flight'
			 ORDER BY claimed_at ASC LIMIT 1`,
			[device.id],
		),
		query("SELECT COUNT(*)::integer AS count FROM device_configuration_jobs WHERE device_id = $1 AND state IN ('succeeded', 'failed')", [device.id]),
		query(
			`SELECT device_configuration_jobs.*, devices.device_type, devices.serial_no
			 FROM device_configuration_jobs JOIN devices ON devices.id = device_configuration_jobs.device_id
			 WHERE device_configuration_jobs.device_id = $1 AND device_configuration_jobs.state IN ('succeeded', 'failed')
			 ORDER BY completed_at DESC, device_configuration_jobs.id DESC LIMIT 1`,
			[device.id],
		),
	]);

	return {
		deviceType: deviceIdentity.deviceType,
		serialNo: deviceIdentity.serialNo,
		queued: queued.rows[0].count,
		inFlight: mapConfiguration(inFlight.rows[0]) || null,
		completed: completed.rows[0].count,
		lastCompleted: mapConfiguration(lastCompleted.rows[0]) || null,
	};
}

module.exports = {
	claimNextConfiguration,
	completeConfiguration,
	getState,
	hasQueuedConfiguration,
	mapConfiguration,
	queueConfiguration,
};