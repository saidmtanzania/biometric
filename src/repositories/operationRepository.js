const { query, withTransaction } = require("../db");
const { ensureDeviceRecord } = require("./deviceRepository");

function mapOperation(row) {
	if (!row) return undefined;

	return {
		id: String(row.id),
		deviceType: row.device_type,
		serialNo: row.serial_no,
		cmdId: String(row.protocol_command_id),
		params: row.params || {},
		queuedAt: new Date(row.queued_at).toISOString(),
		sentAt: row.claimed_at ? new Date(row.claimed_at).toISOString() : undefined,
		completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : undefined,
		state: row.state,
		attempts: row.attempts,
		result: row.result || undefined,
	};
}

async function recoverStaleCountOperations(deviceId) {
	await query(
		`UPDATE device_operations
		 SET state = 'failed', completed_at = NOW(), result = $2::jsonb
		 WHERE device_id = $1
		   AND state = 'in-flight'
		   AND protocol_command_id IN ('6', '22')
		   AND claimed_at < NOW() - INTERVAL '90 seconds'`,
		[deviceId, JSON.stringify({ status: "0", error: "Device acknowledgement timed out after command claim." })],
	);
}

async function getOperation(deviceIdentity, operationId) {
	const result = await query(
		`SELECT device_operations.*, devices.device_type, devices.serial_no
		 FROM device_operations
		 JOIN devices ON devices.id = device_operations.device_id
		 WHERE devices.device_type = $1 AND devices.serial_no = $2 AND device_operations.id = $3`,
		[deviceIdentity.deviceType, deviceIdentity.serialNo, operationId],
	);

	return mapOperation(result.rows[0]);
}

async function queueOperation(deviceIdentity, command) {
	const device = await ensureDeviceRecord(deviceIdentity);
	const params = command.params || {};
	const insert = await query(
		`INSERT INTO device_operations (device_id, operation_key, protocol_command_id, params, params_hash)
			 VALUES ($1, $2, $3, $4::jsonb, md5($4::jsonb::text))
		 ON CONFLICT DO NOTHING
		 RETURNING id`,
		[device.id, String(command.cmdId || "18"), String(command.cmdId || "18"), JSON.stringify(params)],
	);
	const operationId = insert.rows[0]?.id;
	const existing = await query(
		`SELECT device_operations.*, devices.device_type, devices.serial_no
		 FROM device_operations
		 JOIN devices ON devices.id = device_operations.device_id
		 WHERE device_operations.id = $1 OR (
			devices.id = $2 AND device_operations.operation_key = $3 AND device_operations.params = $4::jsonb
			AND device_operations.params_hash = md5($4::jsonb::text)
		 )
		 ORDER BY device_operations.id DESC
		 LIMIT 1`,
		[operationId || 0, device.id, String(command.cmdId || "18"), JSON.stringify(params)],
	);
	const operation = mapOperation(existing.rows[0]);
	const queuedResult = await query("SELECT COUNT(*)::integer AS count FROM device_operations WHERE device_id = $1 AND state = 'queued'", [device.id]);

	return {
		operation,
		deduped: !operationId,
		queueDepth: queuedResult.rows[0].count,
	};
}

async function hasQueuedOperation(deviceIdentity) {
	const device = await ensureDeviceRecord(deviceIdentity);
	const result = await query("SELECT EXISTS (SELECT 1 FROM device_operations WHERE device_id = $1 AND state = 'queued') AS available", [device.id]);
	return result.rows[0].available;
}

async function claimNextOperation(deviceIdentity) {
	const device = await ensureDeviceRecord(deviceIdentity);

	return withTransaction(async (client) => {
		const inFlight = await client.query(
			`SELECT device_operations.*, devices.device_type, devices.serial_no
			 FROM device_operations
			 JOIN devices ON devices.id = device_operations.device_id
			 WHERE device_operations.device_id = $1 AND device_operations.state = 'in-flight'
			 ORDER BY device_operations.claimed_at ASC
			 LIMIT 1`,
			[device.id],
		);

		if (inFlight.rows[0]) return mapOperation(inFlight.rows[0]);

		const queued = await client.query(
			`SELECT device_operations.*, devices.device_type, devices.serial_no
			 FROM device_operations
			 JOIN devices ON devices.id = device_operations.device_id
			 WHERE device_operations.device_id = $1 AND device_operations.state = 'queued'
			 ORDER BY device_operations.queued_at ASC, device_operations.id ASC
			 FOR UPDATE SKIP LOCKED
			 LIMIT 1`,
			[device.id],
		);

		if (!queued.rows[0]) return undefined;

		const updated = await client.query(
			`UPDATE device_operations
			 SET state = 'in-flight', claimed_at = NOW(), attempts = attempts + 1
			 WHERE id = $1
			 RETURNING device_operations.*`,
			[queued.rows[0].id],
		);

		return mapOperation({ ...updated.rows[0], device_type: device.device_type, serial_no: device.serial_no });
	});
}

async function completeOperation(deviceIdentity, commandId, result) {
	const device = await ensureDeviceRecord(deviceIdentity);
	const status = String(result.status) === "1" ? "succeeded" : "failed";
	const updated = await query(
		`UPDATE device_operations
		 SET state = $1, completed_at = NOW(), result = $2::jsonb
		 WHERE device_id = $3 AND state = 'in-flight' AND protocol_command_id = $4
		 RETURNING id`,
		[status, JSON.stringify(result), device.id, String(commandId)],
	);

	return updated.rows[0] ? getOperation(deviceIdentity, updated.rows[0].id) : undefined;
}

async function recoverInFlightOperation(deviceIdentity, operationId) {
	const device = await ensureDeviceRecord(deviceIdentity);
	const updated = await query(
		`UPDATE device_operations
		 SET state = 'failed', completed_at = NOW(), result = $1::jsonb
		 WHERE id = $2 AND device_id = $3 AND state = 'in-flight'
		 RETURNING id`,
		[JSON.stringify({ status: "0", error: "Manually released after device acknowledgement timeout." }), operationId, device.id],
	);

	return updated.rows[0] ? getOperation(deviceIdentity, updated.rows[0].id) : undefined;
}

async function getState(deviceIdentity) {
	const device = await ensureDeviceRecord(deviceIdentity);
	await recoverStaleCountOperations(device.id);
	const [queued, inFlight, completed, lastCompleted, lastEnrollment, lastUserOperation, lastUserCount, lastCredentialCount] = await Promise.all([
		query("SELECT COUNT(*)::integer AS count FROM device_operations WHERE device_id = $1 AND state = 'queued'", [device.id]),
		query(
			`SELECT device_operations.*, devices.device_type, devices.serial_no
			 FROM device_operations JOIN devices ON devices.id = device_operations.device_id
			 WHERE device_operations.device_id = $1 AND device_operations.state = 'in-flight'
			 ORDER BY claimed_at ASC LIMIT 1`,
			[device.id],
		),
		query("SELECT COUNT(*)::integer AS count FROM device_operations WHERE device_id = $1 AND state IN ('succeeded', 'failed')", [device.id]),
		query(
			`SELECT device_operations.*, devices.device_type, devices.serial_no
			 FROM device_operations JOIN devices ON devices.id = device_operations.device_id
			 WHERE device_operations.device_id = $1 AND device_operations.state IN ('succeeded', 'failed')
			 ORDER BY completed_at DESC, device_operations.id DESC LIMIT 1`,
			[device.id],
		),
		query(
			`SELECT device_operations.*, devices.device_type, devices.serial_no
			 FROM device_operations JOIN devices ON devices.id = device_operations.device_id
			 WHERE device_operations.device_id = $1 AND device_operations.protocol_command_id = '1'
				AND device_operations.state IN ('succeeded', 'failed')
			 ORDER BY completed_at DESC, device_operations.id DESC LIMIT 1`,
			[device.id],
		),
		query(
			`SELECT device_operations.*, devices.device_type, devices.serial_no
			 FROM device_operations JOIN devices ON devices.id = device_operations.device_id
			 WHERE device_operations.device_id = $1
				AND device_operations.protocol_command_id IN ('1', '2', '3', '4', '5', '6', '7', '8', '9', '22')
				AND device_operations.state IN ('succeeded', 'failed')
			 ORDER BY completed_at DESC, device_operations.id DESC LIMIT 1`,
			[device.id],
		),
		query(
			`SELECT device_operations.*, devices.device_type, devices.serial_no
			 FROM device_operations JOIN devices ON devices.id = device_operations.device_id
			 WHERE device_operations.device_id = $1 AND device_operations.protocol_command_id = '22'
				AND device_operations.state IN ('succeeded', 'failed')
			 ORDER BY completed_at DESC, device_operations.id DESC LIMIT 1`,
			[device.id],
		),
		query(
			`SELECT device_operations.*, devices.device_type, devices.serial_no
			 FROM device_operations JOIN devices ON devices.id = device_operations.device_id
			 WHERE device_operations.device_id = $1 AND device_operations.protocol_command_id = '6'
				AND device_operations.state IN ('succeeded', 'failed')
			 ORDER BY completed_at DESC, device_operations.id DESC LIMIT 1`,
			[device.id],
		),
	]);

	return {
		deviceType: deviceIdentity.deviceType,
		serialNo: deviceIdentity.serialNo,
		queued: queued.rows[0].count,
		inFlight: mapOperation(inFlight.rows[0]) || null,
		completed: completed.rows[0].count,
		lastCompleted: mapOperation(lastCompleted.rows[0]) || null,
		lastEnrollment: mapOperation(lastEnrollment.rows[0]) || null,
		lastUserOperation: mapOperation(lastUserOperation.rows[0]) || null,
		lastUserCount: mapOperation(lastUserCount.rows[0]) || null,
		lastCredentialCount: mapOperation(lastCredentialCount.rows[0]) || null,
	};
}

module.exports = {
	completeOperation,
	getState,
	hasQueuedOperation,
	claimNextOperation,
	mapOperation,
	queueOperation,
	recoverInFlightOperation,
};