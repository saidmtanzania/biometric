const inCodes = new Set(["1", "5", "11"]);
const outCodes = new Set(["2", "6", "12"]);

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
  const code = String(event.specialFunctionCode ?? "");

  if (inCodes.has(code)) return "in";
  if (outCodes.has(code)) return "out";
  if (code === "7") return "break-end";
  if (code === "8") return "break-start";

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
    const recordKey = `${userId}:${date}`;
    const record = records.get(recordKey) || createRecord(userId, date);
    const timestamp = timestampValue(event);

    record.events.push({ ...event, action, timestamp });

    if (action === "in") {
      record.entries.push({ event, timestamp });
      if (!record.clockIn) {
        record.clockIn = timestamp;
      } else if (!record.issue) {
        record.issue = "Repeated entry punch";
      }
      record.status = "inside";
    }

    if (action === "out") {
      record.exits.push({ event, timestamp });
      if (!record.clockIn) {
        record.issue = "Exit without entry";
        record.status = "unknown";
      } else {
        record.clockOut = timestamp;
        record.status = "complete";
      }
    }

    if (action === "break-start") {
      const openBreak = record.breaks.find((currentBreak) => !currentBreak.end);
      if (!openBreak) record.breaks.push({ start: timestamp, end: null });
      record.status = "on-break";
    }

    if (action === "break-end") {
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
    "break-start": "Break start",
    "break-end": "Break end",
    unknown: "Unclassified",
  }[action] || action;
}
