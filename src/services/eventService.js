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

function getDeviceKey({ deviceType, serialNo }) {
	return `${deviceType}:${serialNo}`;
}

function getEventValue(params, field) {
	return params[field] === undefined ? undefined : String(params[field]);
}

function isIntegerInRange(value, minimum, maximum) {
	return /^\d+$/.test(String(value)) && Number(value) >= minimum && Number(value) <= maximum;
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

module.exports = {
	getEvents,
	recordEvent,
	validateEvent,
};