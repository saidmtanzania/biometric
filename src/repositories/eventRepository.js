const crypto = require("crypto");
const { query } = require("../db");
const { ensureDeviceRecord } = require("./deviceRepository");

function pad(value) {
	return String(value ?? "").padStart(2, "0");
}

function getDeviceDate(event) {
	return `${event.date.year}-${pad(event.date.month)}-${pad(event.date.day)}`;
}

function getDeviceTime(event) {
	return `${pad(event.time.hour)}:${pad(event.time.minute)}:${pad(event.time.second)}`;
}

function getDedupeKey(deviceIdentity, event) {
	const source = JSON.stringify({
		deviceIdentity,
		seqNo: event.seqNo,
		eventId: event.eventId,
		date: event.date,
		time: event.time,
		fields: event.fields,
	});

	return crypto.createHash("sha256").update(source).digest("hex");
}

function pad(value) {
	return String(value).padStart(2, "0");
}

function formatDatabaseDate(value) {
	if (value instanceof Date) {
		return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
	}

	return String(value);
}

function formatDatabaseTime(value) {
	if (value instanceof Date) {
		return `${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
	}

	return String(value).split(".")[0];
}

const storedSpecialFunctionNames = Object.freeze({
	"1": "official-work-in",
	"2": "official-work-out",
	"3": "short-leave-in",
	"4": "short-leave-out",
	"5": "regular-in",
	"6": "regular-out",
	"7": "break-end",
	"8": "break-start",
	"9": "overtime-in",
	"10": "overtime-out",
	"11": "late-in-allowed",
	"12": "early-out-allowed",
	"98": "smart-identification",
	"99": "degrade-mode",
});

const storedAttendanceSpecialFunctions = new Set([
	"official-work-in",
	"official-work-out",
	"short-leave-in",
	"short-leave-out",
	"regular-in",
	"regular-out",
	"break-end",
	"break-start",
	"overtime-in",
	"overtime-out",
	"late-in-allowed",
	"early-out-allowed",
]);

const storedUserEventIds = new Set(["101", "105", "151", "154", "157", "158", "162", "164", "172"]);

function getStoredAttendanceType(row) {
	if (String(row.event_id) !== "101") return undefined;

	const specialFunctionCode = row.special_function_code == null ? "" : String(row.special_function_code);
	const specialFunction = storedSpecialFunctionNames[specialFunctionCode];

	return storedAttendanceSpecialFunctions.has(specialFunction) ? specialFunction : undefined;
}

function mapEvent(row) {
	const isUserEvent = storedUserEventIds.has(String(row.event_id));
	const deviceDate = formatDatabaseDate(row.device_date);
	const deviceTime = formatDatabaseTime(row.device_time);
	const [year, month, day] = deviceDate.split("-");
	const [hour, minute, second] = deviceTime.split(":");

	return {
		deviceType: row.device_type,
		serialNo: row.serial_no,
		seqNo: String(row.sequence_no),
		eventId: String(row.event_id),
		eventDescription: row.event_description,
		eventCategory: row.event_category,
		date: { day, month, year },
		time: { hour, minute, second },
		fields: row.fields || {},
		userId: isUserEvent ? row.user_id || undefined : undefined,
		specialFunctionCode: isUserEvent ? row.special_function_code || undefined : undefined,
		specialFunction: isUserEvent ? row.special_function || "unknown" : "not-applicable",
		credentialFlags: isUserEvent ? row.credential_flags || [] : [],
		entryExit: row.entry_exit || undefined,
		attendanceType: getStoredAttendanceType(row),
		receivedAt: new Date(row.received_at).toISOString(),
	};
}

async function insertEvent(deviceIdentity, event, rawPayload) {
	const device = await ensureDeviceRecord(deviceIdentity);
	const deviceDate = getDeviceDate(event);
	const deviceTime = getDeviceTime(event);
	const dedupeKey = getDedupeKey(deviceIdentity, event);
	const result = await query(
		`INSERT INTO access_events (
			device_id, sequence_no, event_id, event_description, event_category,
			device_date, device_time, device_timestamp, user_id,
			special_function_code, special_function, credential_flags, entry_exit,
			attendance_type, fields, raw_payload, dedupe_key
		) VALUES (
			$1, $2, $3, $4, $5, $6::date, $7::time, $6::date + $7::time, $8,
			$9, $10, $11::jsonb, $12, $13, $14::jsonb, $15::jsonb, $16
		)
		ON CONFLICT (dedupe_key) DO UPDATE SET received_at = NOW()
		RETURNING access_events.*`,
		[
			device.id,
			Number(event.seqNo),
			Number(event.eventId),
			event.eventDescription,
			event.eventCategory,
			deviceDate,
			deviceTime,
			event.userId || null,
			event.specialFunctionCode || null,
			event.specialFunction || null,
			JSON.stringify(event.credentialFlags || []),
			event.entryExit || null,
			event.attendanceType || null,
			JSON.stringify(event.fields || {}),
			JSON.stringify(rawPayload || {}),
			dedupeKey,
		],
	);

	const stored = await query(
		`SELECT access_events.*, devices.device_type, devices.serial_no
		 FROM access_events
		 JOIN devices ON devices.id = access_events.device_id
		 WHERE access_events.id = $1`,
		[result.rows[0].id],
	);

	return mapEvent(stored.rows[0]);
}

async function getEventPage(deviceIdentity, page = 1, pageSize = 50) {
	const result = await Promise.all([
		query(
			`SELECT COUNT(*)::integer AS total
			 FROM access_events
			 JOIN devices ON devices.id = access_events.device_id
			 WHERE devices.device_type = $1 AND devices.serial_no = $2`,
			[deviceIdentity.deviceType, deviceIdentity.serialNo],
		),
		query(
			`SELECT access_events.*, devices.device_type, devices.serial_no
			 FROM access_events
			 JOIN devices ON devices.id = access_events.device_id
			 WHERE devices.device_type = $1
			   AND devices.serial_no = $2
			 ORDER BY access_events.device_timestamp DESC, access_events.id DESC
			 LIMIT $3 OFFSET $4`,
			[deviceIdentity.deviceType, deviceIdentity.serialNo, pageSize, (page - 1) * pageSize],
		),
	]);
	const total = result[0].rows[0].total;

	return {
		events: result[1].rows.map(mapEvent),
		pagination: {
			page,
			pageSize,
			total,
			totalPages: Math.max(1, Math.ceil(total / pageSize)),
		},
	};
}

async function getAllEvents(deviceIdentity) {
	const result = await query(
		`SELECT access_events.*, devices.device_type, devices.serial_no
		 FROM access_events
		 JOIN devices ON devices.id = access_events.device_id
		 WHERE devices.device_type = $1 AND devices.serial_no = $2
		 ORDER BY access_events.device_timestamp DESC, access_events.id DESC`,
		[deviceIdentity.deviceType, deviceIdentity.serialNo],
	);

	return result.rows.map(mapEvent);
}

async function getEvents(deviceIdentity, attendanceOnly = false) {
	const result = await query(
		`SELECT access_events.*, devices.device_type, devices.serial_no
		 FROM access_events
		 JOIN devices ON devices.id = access_events.device_id
		 WHERE devices.device_type = $1
		   AND devices.serial_no = $2
			   AND ($3::boolean = FALSE OR (
				   access_events.event_id = 101
				   AND access_events.special_function_code IN ('1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12')
			   ))
		 ORDER BY access_events.device_timestamp DESC, access_events.id DESC
		 LIMIT 5000`,
		[deviceIdentity.deviceType, deviceIdentity.serialNo, attendanceOnly],
	);

	return result.rows.map(mapEvent);
}

module.exports = {
	formatDatabaseDate,
	formatDatabaseTime,
	getStoredAttendanceType,
	getDedupeKey,
	getAllEvents,
	getEventPage,
	getEvents,
	insertEvent,
	mapEvent,
};