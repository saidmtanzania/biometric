const { query } = require("../db");

function mapDevice(row) {
	if (!row) return undefined;

	return {
		deviceType: row.device_type,
		serialNo: row.serial_no,
		firstSeenAt: new Date(row.first_seen_at).toISOString(),
		connectorId: row.connector_id,
		vendor: row.vendor,
		protocol: row.protocol,
		lastSeenAt: new Date(row.last_seen_at).toISOString(),
		lastRequestType: row.last_request_type || "unknown",
	};
}

async function upsertDevice(deviceIdentity, metadata = {}) {
	const result = await query(
		`INSERT INTO devices (device_type, serial_no, connector_id, vendor, protocol, last_request_type, metadata)
		 VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
		 ON CONFLICT (device_type, serial_no) DO UPDATE SET
			connector_id = EXCLUDED.connector_id,
			vendor = EXCLUDED.vendor,
			protocol = EXCLUDED.protocol,
			last_seen_at = NOW(),
			last_request_type = EXCLUDED.last_request_type,
			metadata = EXCLUDED.metadata,
			updated_at = NOW()
		 RETURNING *`,
		[
			deviceIdentity.deviceType,
			deviceIdentity.serialNo,
			metadata.connectorId || "unknown",
			metadata.vendor || "unknown",
			metadata.protocol || "unknown",
			metadata.requestType || null,
			JSON.stringify(metadata.metadata || {}),
		],
	);

	return mapDevice(result.rows[0]);
}

async function ensureDeviceRecord(deviceIdentity) {
	await query(
		`INSERT INTO devices (device_type, serial_no)
		 VALUES ($1, $2)
		 ON CONFLICT (device_type, serial_no) DO NOTHING`,
		[deviceIdentity.deviceType, deviceIdentity.serialNo],
	);

	const result = await query("SELECT * FROM devices WHERE device_type = $1 AND serial_no = $2", [deviceIdentity.deviceType, deviceIdentity.serialNo]);
	return result.rows[0];
}

async function getDevice(deviceIdentity) {
	const result = await query("SELECT * FROM devices WHERE device_type = $1 AND serial_no = $2", [deviceIdentity.deviceType, deviceIdentity.serialNo]);
	return mapDevice(result.rows[0]);
}

async function getDevices() {
	const result = await query("SELECT * FROM devices ORDER BY last_seen_at DESC");
	return result.rows.map(mapDevice);
}

module.exports = {
	ensureDeviceRecord,
	getDevice,
	getDevices,
	mapDevice,
	upsertDevice,
};