const eventsByDevice = new Map();
const { isDatabaseConfigured } = require("../db");
const eventRepository = require("../repositories/eventRepository");

const requiredEventFields = [
	"seq-no",
	"evt_id",
	"date-dd",
	"date-mm",
	"date-yyyy",
	"time-hh",
	"time-mm",
	"time-ss",
];

const eventDefinitions = Object.freeze({
	"101": { description: "User Allowed", category: "user-allowed" },
	"105": { description: "User Allowed - Door Not Open", category: "user-allowed" },
	"151": { description: "User Denied - User Invalid", category: "user-denied" },
	"154": { description: "User Denied - Time Out", category: "user-denied" },
	"157": { description: "User Denied - Disabled User", category: "user-denied" },
	"158": { description: "User Denied - Blocked User", category: "user-denied" },
	"162": { description: "User Denied - Door Lock", category: "user-denied" },
	"164": { description: "User Denied - Validity Date Expired", category: "user-denied" },
	"172": { description: "User Denied - FP Sensor Busy", category: "user-denied" },
	"201": { description: "Door Status Changed", category: "door" },
	"204": { description: "Aux Input Status Changed", category: "auxiliary" },
	"205": { description: "Aux Output Status Changed", category: "auxiliary" },
	"206": { description: "Door Sense Input Status", category: "door" },
	"207": { description: "Door Controller Communication Status", category: "controller" },
	"208": { description: "Door Open/Close", category: "door" },
	"209": { description: "Lock Open/Close Changed", category: "door" },
	"405": { description: "Enrollment", category: "enrollment" },
	"406": { description: "Master Alarm Sense Input Status", category: "auxiliary" },
	"407": { description: "Master Aux Output Status", category: "auxiliary" },
	"409": { description: "Credentials Deleted", category: "credential" },
	"451": { description: "Configuration Change", category: "configuration" },
	"452": { description: "Roll Over of Events", category: "system" },
	"453": { description: "Master Controller Power On", category: "system" },
	"454": { description: "Configuration Defaulted", category: "configuration" },
	"455": { description: "Soft Override", category: "system" },
	"456": { description: "Backup and Update", category: "system" },
	"457": { description: "Default System", category: "system" },
});

const specialFunctionNames = Object.freeze({
	"0": "none",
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

const attendanceSpecialFunctions = new Set([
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

const credentialBitNames = Object.freeze({
	1: "pin",
	2: "card",
	4: "finger",
	8: "palm",
	16: "group",
	32: "api",
	64: "face",
	128: "ble",
});

const userEventIds = new Set(["101", "105", "151", "154", "157", "158", "162", "164", "172"]);

function getDeviceKey({ deviceType, serialNo }) {
	return `${deviceType}:${serialNo}`;
}

function getEventValue(params, field) {
	return params[field] === undefined ? undefined : String(params[field]);
}

function isIntegerInRange(value, minimum, maximum) {
	return /^\d+$/.test(String(value)) && Number(value) >= minimum && Number(value) <= maximum;
}

function getEventDefinition(eventId) {
	return eventDefinitions[String(eventId)] || { description: "Unknown event", category: "unknown" };
}

function isUserEvent(eventId) {
	return userEventIds.has(String(eventId));
}

function decodeCredentialBits(value) {
	if (!isIntegerInRange(value, 0, 65535)) {
		return [];
	}

	const bitmask = Number(value);

	return Object.entries(credentialBitNames)
		.filter(([value]) => (bitmask & Number(value)) === Number(value))
		.map(([, name]) => name);
}

function classifyAttendance(eventId, params) {
	if (String(eventId) !== "101") {
		return undefined;
	}

	const specialFunctionCode = getEventValue(params, "field-2");
	const specialFunction = specialFunctionNames[specialFunctionCode];

	return attendanceSpecialFunctions.has(specialFunction) ? specialFunction : undefined;
}

function validateEvent(params) {
	const errors = [];

	for (const field of requiredEventFields) {
		if (getEventValue(params, field) === undefined || getEventValue(params, field) === "") {
			errors.push(`${field} is required.`);
		}
	}

	const ranges = [
		["seq-no", 1, 500000],
		["evt_id", 1, 999],
		["date-dd", 0, 31],
		["date-mm", 0, 12],
		["date-yyyy", 2000, 2037],
		["time-hh", 0, 23],
		["time-mm", 0, 59],
		["time-ss", 0, 59],
		["field-3", 0, 65535],
	];

	for (const [field, minimum, maximum] of ranges) {
		const value = getEventValue(params, field);

		if (value !== undefined && value !== "" && !isIntegerInRange(value, minimum, maximum)) {
			errors.push(`${field} must be an integer between ${minimum} and ${maximum}.`);
		}
	}

	return { valid: errors.length === 0, errors };
}

function recordEvent(deviceIdentity, params) {
	const key = getDeviceKey(deviceIdentity);
	const eventId = getEventValue(params, "evt_id");
	const eventDefinition = getEventDefinition(eventId);
	const userEvent = isUserEvent(eventId);
	const specialFunctionCode = userEvent ? getEventValue(params, "field-2") : undefined;
	const event = {
		...deviceIdentity,
		seqNo: getEventValue(params, "seq-no"),
		eventId,
		eventDescription: eventDefinition.description,
		eventCategory: eventDefinition.category,
		date: {
			day: getEventValue(params, "date-dd"),
			month: getEventValue(params, "date-mm"),
			year: getEventValue(params, "date-yyyy"),
		},
		time: {
			hour: getEventValue(params, "time-hh"),
			minute: getEventValue(params, "time-mm"),
			second: getEventValue(params, "time-ss"),
		},
		fields: Object.fromEntries(
			["field-1", "field-2", "field-3", "field-4", "field-5"]
				.map((field) => [field, params[field]])
				.filter(([, value]) => value !== undefined),
		),
		userId: userEvent ? getEventValue(params, "field-1") : undefined,
		specialFunctionCode,
		specialFunction: userEvent ? specialFunctionNames[specialFunctionCode] || "unknown" : "not-applicable",
		credentialFlags: userEvent ? decodeCredentialBits(getEventValue(params, "field-3")) : [],
		entryExit: getEventValue(params, "field-4"),
		attendanceType: classifyAttendance(eventId, params),
		receivedAt: new Date().toISOString(),
	};

	if (!eventsByDevice.has(key)) {
		eventsByDevice.set(key, []);
	}

	eventsByDevice.get(key).push(event);

	return event;
}

function getEvents(deviceIdentity) {
	return eventsByDevice.get(getDeviceKey(deviceIdentity)) || [];
}

function getAttendanceEvents(deviceIdentity) {
	return getEvents(deviceIdentity).filter((event) => event.attendanceType);
}

async function persistEvent(deviceIdentity, event, rawPayload) {
	if (!isDatabaseConfigured()) {
		return event;
	}

	return eventRepository.insertEvent(deviceIdentity, event, rawPayload);
}

async function getStoredEvents(deviceIdentity) {
	if (!isDatabaseConfigured()) {
		return getEvents(deviceIdentity);
	}

	return eventRepository.getEvents(deviceIdentity);
}

function sortEvents(events) {
	return [...events].sort((left, right) => {
		const rightTimestamp = `${right.date?.year}-${right.date?.month}-${right.date?.day} ${right.time?.hour}:${right.time?.minute}:${right.time?.second}`;
		const leftTimestamp = `${left.date?.year}-${left.date?.month}-${left.date?.day} ${left.time?.hour}:${left.time?.minute}:${left.time?.second}`;
		return rightTimestamp.localeCompare(leftTimestamp) || String(right.seqNo).localeCompare(String(left.seqNo), undefined, { numeric: true });
	});
}

async function getStoredEventPage(deviceIdentity, page = 1, pageSize = 50) {
	if (isDatabaseConfigured()) {
		return eventRepository.getEventPage(deviceIdentity, page, pageSize);
	}

	const events = sortEvents(getEvents(deviceIdentity));
	const total = events.length;

	return {
		events: events.slice((page - 1) * pageSize, page * pageSize),
		pagination: {
			page,
			pageSize,
			total,
			totalPages: Math.max(1, Math.ceil(total / pageSize)),
		},
	};
}

async function getStoredEventsForExport(deviceIdentity) {
	if (!isDatabaseConfigured()) {
		return sortEvents(getEvents(deviceIdentity));
	}

	return eventRepository.getAllEvents(deviceIdentity);
}

function csvCell(value) {
	const text = String(value ?? "");
	const safeText = /^[=+\-@]/.test(text) ? `'${text}` : text;
	return `"${safeText.replace(/"/g, '""')}"`;
}

function serializeEventsCsv(events) {
	const headers = [
		"device_type",
		"serial_no",
		"sequence",
		"event_id",
		"event_description",
		"event_category",
		"user_id",
		"device_date",
		"device_time",
		"attendance_type",
		"special_function",
		"credential_flags",
		"entry_exit",
		"received_at",
		"field_1",
		"field_2",
		"field_3",
		"field_4",
		"field_5",
	];
	const rows = events.map((event) => [
		event.deviceType,
		event.serialNo,
		event.seqNo,
		event.eventId,
		event.eventDescription,
		event.eventCategory,
		event.userId,
		`${event.date?.year}-${event.date?.month}-${event.date?.day}`,
		`${event.time?.hour}:${event.time?.minute}:${event.time?.second}`,
		event.attendanceType,
		event.specialFunction,
		(event.credentialFlags || []).join(" + "),
		event.entryExit,
		event.receivedAt,
		event.fields?.["field-1"],
		event.fields?.["field-2"],
		event.fields?.["field-3"],
		event.fields?.["field-4"],
		event.fields?.["field-5"],
	].map(csvCell).join(","));

	return `\uFEFF${headers.map(csvCell).join(",")}\r\n${rows.join("\r\n")}\r\n`;
}

async function getStoredAttendanceEvents(deviceIdentity) {
	if (!isDatabaseConfigured()) {
		return getAttendanceEvents(deviceIdentity);
	}

	return eventRepository.getEvents(deviceIdentity, true);
}

module.exports = {
	classifyAttendance,
	decodeCredentialBits,
	eventDefinitions,
	getEventDefinition,
	isUserEvent,
	getAttendanceEvents,
	getEvents,
	getStoredEventPage,
	getStoredEventsForExport,
	getStoredAttendanceEvents,
	getStoredEvents,
	persistEvent,
	recordEvent,
	serializeEventsCsv,
	validateEvent,
};