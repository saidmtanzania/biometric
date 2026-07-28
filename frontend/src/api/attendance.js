const specialFunctionActions = Object.freeze({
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

const userEventIds = new Set(["101", "105", "151", "154", "157", "158", "162", "164", "172"]);
const inActions = new Set(["official-work-in", "short-leave-in", "regular-in", "overtime-in", "late-in-allowed"]);
const outActions = new Set(["official-work-out", "short-leave-out", "regular-out", "overtime-out", "early-out-allowed"]);

export function isUserAttendanceEvent(event) {
  return userEventIds.has(String(event.eventId ?? ""));
}

function pad(value) {
  return String(value ?? "").padStart(2, "0");
}

export function getDeviceTimestamp(event) {
  const date = event.date || {};
  const time = event.time || {};
  const datePart = `${date.year}-${pad(date.month)}-${pad(date.day)}`;
  const timePart = `${pad(time.hour)}:${pad(time.minute)}:${pad(time.second)}`;
  return `${datePart}T${timePart}`;
}

export function formatDeviceTimestamp(event, options = {}) {
  const timestamp = getDeviceTimestamp(event);
  if (!timestamp || timestamp.includes("undefined")) return "Unknown time";

  const [date, time] = timestamp.split("T");
  if (options.dateOnly) return date;
  if (options.timeOnly) return time;
  return `${date} ${time}`;
}

export function getAttendanceAction(event) {
  if (!isUserAttendanceEvent(event)) return "not-applicable";

  const code = String(event.specialFunctionCode ?? "");
  const specialAction = specialFunctionActions[code];

  if (specialAction) return specialAction;

  if (String(event.entryExit) === "0") return "in";
  if (String(event.entryExit) === "1") return "out";

  return "unknown";
}

export function getAttendanceDirection(event) {
  const action = getAttendanceAction(event);

  if (action === "not-applicable") return "unknown";

  if (inActions.has(action)) return "in";
  if (outActions.has(action)) return "out";
  if (action === "break-start" || action === "break-end") return action;

  if (String(event.entryExit) === "0") return "in";
  if (String(event.entryExit) === "1") return "out";

  return "unknown";
}

function timestampValue(event) {
  const value = getDeviceTimestamp(event);
  return Number.isNaN(Date.parse(value)) ? 0 : Date.parse(value);
}

function createRecord(userId, date) {
  return {
    key: `${userId}:${date}`,
    userId,
    date,
    events: [],
    entries: [],
    exits: [],
    breaks: [],
    clockIn: null,
    clockOut: null,
    status: "unknown",
    issue: null,
    workedMinutes: null,
  };
}

function minutesBetween(start, end) {
  if (!start || !end) return 0;
  return Math.max(0, Math.round((end - start) / 60000));
}

function calculateWorkedMinutes(record) {
  if (!record.clockIn || !record.clockOut) return null;

  const breakMinutes = record.breaks.reduce((total, currentBreak) => {
    if (!currentBreak.start || !currentBreak.end) return total;
    return total + minutesBetween(currentBreak.start, currentBreak.end);
  }, 0);

  return Math.max(0, minutesBetween(record.clockIn, record.clockOut) - breakMinutes);
}

export function deriveAttendance(events = []) {
  const records = new Map();
  const sortedEvents = [...events].sort((left, right) => timestampValue(left) - timestampValue(right));

  for (const event of sortedEvents) {
    const userId = event.userId || event.fields?.["field-1"] || "Unknown";
    const date = formatDeviceTimestamp(event, { dateOnly: true });
    const action = getAttendanceAction(event);
    const direction = getAttendanceDirection(event);
    const recordKey = `${userId}:${date}`;
    const record = records.get(recordKey) || createRecord(userId, date);
    const timestamp = timestampValue(event);

    record.events.push({ ...event, action, direction, timestamp });

    if (direction === "in") {
      record.entries.push({ event, timestamp });
      if (!record.clockIn) {
        record.clockIn = timestamp;
      } else if (!record.issue) {
        record.issue = "Repeated entry punch";
      }
      record.status = "inside";
    }

    if (direction === "out") {
      record.exits.push({ event, timestamp });
      if (!record.clockIn) {
        record.issue = "Exit without entry";
        record.status = "unknown";
      } else {
        record.clockOut = timestamp;
        record.status = "complete";
      }
    }

    if (direction === "break-start") {
      const openBreak = record.breaks.find((currentBreak) => !currentBreak.end);
      if (!openBreak) record.breaks.push({ start: timestamp, end: null });
      record.status = "on-break";
    }

    if (direction === "break-end") {
      const openBreak = [...record.breaks].reverse().find((currentBreak) => !currentBreak.end);
      if (openBreak) openBreak.end = timestamp;
      else record.issue = "Break end without break start";
      record.status = record.clockOut ? "complete" : "inside";
    }

    records.set(recordKey, record);
  }

  return [...records.values()]
    .map((record) => ({ ...record, workedMinutes: calculateWorkedMinutes(record) }))
    .sort((left, right) => right.date.localeCompare(left.date) || String(left.userId).localeCompare(String(right.userId), undefined, { numeric: true }));
}

export function formatDuration(minutes) {
  if (minutes === null || minutes === undefined) return "Open";
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours ? `${hours}h ${String(remainder).padStart(2, "0")}m` : `${remainder}m`;
}

export function actionLabel(action) {
  return {
    in: "Office in",
    out: "Office out",
    "official-work-in": "Official work IN",
    "official-work-out": "Official work OUT",
    "short-leave-in": "Short leave IN",
    "short-leave-out": "Short leave OUT",
    "regular-in": "Regular IN",
    "regular-out": "Regular OUT",
    "break-start": "Break start",
    "break-end": "Break end",
    "overtime-in": "Overtime IN",
    "overtime-out": "Overtime OUT",
    "late-in-allowed": "Late IN allowed",
    "early-out-allowed": "Early OUT allowed",
    "smart-identification": "Smart identification",
    "degrade-mode": "Degrade mode",
    "not-applicable": "Not applicable",
    unknown: "Unclassified",
  }[action] || action;
}
