const eventsByDevice = new Map();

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

const specialFunctionNames = Object.freeze({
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

function getDeviceKey({ deviceType, serialNo }) {
	return `${deviceType}:${serialNo}`;
}

function getEventValue(params, field) {
	return params[field] === undefined ? undefined : String(params[field]);
}

function isIntegerInRange(value, minimum, maximum) {
	return /^\d+$/.test(String(value)) && Number(value) >= minimum && Number(value) <= maximum;
}

function classifyAttendance(eventId, params) {
	if (String(eventId) !== "101") {
		return undefined;
	}

	const specialFunctionCode = getEventValue(params, "field-2");
	const entryExit = getEventValue(params, "field-4");

	if (specialFunctionCode === "8") return "mid-break-out";
	if (specialFunctionCode === "7") return "mid-break-in";
	if (["1", "5"].includes(specialFunctionCode)) return "office-in";
	if (["2", "6"].includes(specialFunctionCode)) return "office-out";
	if (entryExit === "0") return "office-in";
	if (entryExit === "1") return "office-out";

	return "user-allowed";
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
	];

	for (const [field, minimum, maximum] of ranges) {
		const value = getEventValue(params, field);

		if (value !== undefined && !isIntegerInRange(value, minimum, maximum)) {
			errors.push(`${field} must be an integer between ${minimum} and ${maximum}.`);
		}
	}

	return { valid: errors.length === 0, errors };
}

function recordEvent(deviceIdentity, params) {
	const key = getDeviceKey(deviceIdentity);
	const event = {
		...deviceIdentity,
		seqNo: getEventValue(params, "seq-no"),
		eventId: getEventValue(params, "evt_id"),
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
		userId: getEventValue(params, "field-1"),
		specialFunctionCode: getEventValue(params, "field-2"),
		specialFunction: specialFunctionNames[getEventValue(params, "field-2")] || "none",
		entryExit: getEventValue(params, "field-4"),
		attendanceType: classifyAttendance(getEventValue(params, "evt_id"), params),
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

module.exports = {
	classifyAttendance,
	getAttendanceEvents,
	getEvents,
	recordEvent,
	validateEvent,
};