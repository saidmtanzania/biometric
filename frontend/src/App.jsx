import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock3,
  Coffee,
  Command,
  Database,
  Download,
  Filter,
  Fingerprint,
  Info,
  KeyRound,
  LogIn,
  LogOut,
  MonitorCog,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Terminal,
  Trash2,
  UserCog,
  UserRound,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import {
  getAttendanceEvents,
  getCommandState,
  getDeviceEvents,
  getDeviceCapabilities,
  getDevices,
  getSystemStatus,
  getUserState,
  recoverCommand,
  queueCommand,
  queueUserConfiguration,
} from "./api/client";
import { connectRealtime } from "./api/realtime";
import {
  actionLabel,
  deriveAttendance,
  formatDeviceTimestamp,
  formatDuration,
  getAttendanceAction,
  getAttendanceDirection,
  isUserAttendanceEvent,
} from "./api/attendance";
import { categoryLabels, commandParameterDefinitions, commandPresets, credentialCountTypes, deviceTypes, enrollmentCredentialTypes, userCommandCatalog } from "./api/eventCatalog";

const DEVICE_STORAGE_KEY = "biometric-control-room-device";

const defaultDevice = {
  deviceType: "7",
  serialNo: "64694e36b7e7",
};

const EVENT_PAGE_SIZE = 15;
const initialEventPagination = {
  page: 1,
  pageSize: EVENT_PAGE_SIZE,
  total: 0,
  totalPages: 1,
};

const tabs = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "events", label: "Event stream", icon: Fingerprint },
  { id: "users", label: "Users", icon: Users },
  { id: "operations", label: "Operations", icon: MonitorCog },
];

function readStoredDevice() {
  try {
    const value = JSON.parse(localStorage.getItem(DEVICE_STORAGE_KEY));
    if (value?.deviceType && value?.serialNo) return value;
  } catch {
    // Ignore malformed local state and use the known sample device.
  }

  return defaultDevice;
}

function eventTimestampValue(event) {
  const value = formatDeviceTimestamp(event);
  return Number.isNaN(Date.parse(value.replace(" ", "T"))) ? 0 : Date.parse(value.replace(" ", "T"));
}

function formatRefreshTime(value) {
  if (!value) return "Waiting for first sync";
  return `Updated ${value.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
}

function deviceTypeLabel(value) {
  return deviceTypes.find((device) => device.value === String(value))?.label || `Type ${value}`;
}

function eventKey(event) {
  return `${event.deviceType || ""}:${event.serialNo || ""}:${event.seqNo}:${event.eventId}`;
}

function mergeEvent(events, event) {
  return [event, ...events.filter((currentEvent) => eventKey(currentEvent) !== eventKey(event))]
    .sort((left, right) => eventTimestampValue(right) - eventTimestampValue(left))
    .slice(0, 5000);
}

function mergeDevice(devices, device) {
  return [device, ...devices.filter((currentDevice) => !(currentDevice.deviceType === device.deviceType && currentDevice.serialNo === device.serialNo))]
    .sort((left, right) => String(right.lastSeenAt || "").localeCompare(String(left.lastSeenAt || "")));
}

function statusLabel(status) {
  return {
    inside: "Inside",
    "on-break": "On break",
    complete: "Complete",
    unknown: "Needs review",
  }[status] || status;
}

function shortDate(value) {
  if (!value || value === "Unknown time") return "Unknown date";
  return value.split(" ")[0];
}

function StatCard({ label, value, detail, tone = "neutral", icon: Icon }) {
  return (
    <article className={`stat-card stat-${tone}`}>
      <div className="stat-card__topline">
        <span>{label}</span>
        <Icon size={16} strokeWidth={1.8} />
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

function StatusPill({ status, children }) {
  return <span className={`status-pill status-pill--${status}`}>{children || statusLabel(status)}</span>;
}

function EventAction({ action }) {
  const config = {
    in: { icon: LogIn, label: "Office in", tone: "positive" },
    out: { icon: LogOut, label: "Office out", tone: "warning" },
    "official-work-in": { icon: LogIn, label: "Official work IN", tone: "info" },
    "official-work-out": { icon: LogOut, label: "Official work OUT", tone: "info" },
    "short-leave-in": { icon: ArrowDownLeft, label: "Short leave IN", tone: "warning" },
    "short-leave-out": { icon: ArrowUpRight, label: "Short leave OUT", tone: "warning" },
    "regular-in": { icon: LogIn, label: "Regular IN", tone: "positive" },
    "regular-out": { icon: LogOut, label: "Regular OUT", tone: "warning" },
    "break-start": { icon: Coffee, label: "Break start", tone: "warning" },
    "break-end": { icon: Check, label: "Break end", tone: "positive" },
    "overtime-in": { icon: Clock3, label: "Overtime IN", tone: "info" },
    "overtime-out": { icon: Clock3, label: "Overtime OUT", tone: "info" },
    "late-in-allowed": { icon: LogIn, label: "Late IN allowed", tone: "warning" },
    "early-out-allowed": { icon: LogOut, label: "Early OUT allowed", tone: "warning" },
    "smart-identification": { icon: Fingerprint, label: "Smart identification", tone: "info" },
    "degrade-mode": { icon: ShieldAlert, label: "Degrade mode", tone: "warning" },
    "not-applicable": { icon: Circle, label: "Not applicable", tone: "neutral" },
    unknown: { icon: Circle, label: "Unclassified", tone: "neutral" },
  }[action] || { icon: Circle, label: action, tone: "neutral" };
  const Icon = config.icon;

  return (
    <span className={`event-action event-action--${config.tone}`}>
      <Icon size={13} /> {config.label}
    </span>
  );
}

function EmptyState({ icon: Icon = Database, title, detail }) {
  return (
    <div className="empty-state">
      <Icon size={21} />
      <strong>{title}</strong>
      <span>{detail}</span>
    </div>
  );
}

function SectionHeading({ eyebrow, title, detail, action }) {
  return (
    <div className="section-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
        {detail && <p>{detail}</p>}
      </div>
      {action}
    </div>
  );
}

function DeviceHeader({ device, draftDevice, devices, capabilities, onDraftChange, onApply, syncing, connected, realtimeConnected, lastUpdated }) {
  return (
    <header className="topbar">
      <div className="brand-lockup">
        <div className="brand-mark"><Fingerprint size={20} /></div>
        <div>
          <span className="brand-kicker">COSEC / PUSH API</span>
          <h1>Control room</h1>
        </div>
      </div>

      <div className="device-control">
        <div className="device-control__label"><span className={`connection-dot ${connected ? "is-live" : ""}`} /><span>{connected ? "Live device" : "Awaiting device"}</span></div>
        <select value={draftDevice.deviceType} onChange={(event) => onDraftChange({ ...draftDevice, deviceType: event.target.value })} aria-label="Device type">
          {deviceTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
        </select>
        <input list="known-devices" value={draftDevice.serialNo} onChange={(event) => onDraftChange({ ...draftDevice, serialNo: event.target.value })} aria-label="Device serial number" placeholder="Serial number" maxLength={12} />
        <datalist id="known-devices">{devices.map((knownDevice) => <option key={`${knownDevice.deviceType}:${knownDevice.serialNo}`} value={knownDevice.serialNo}>{`${deviceTypeLabel(knownDevice.deviceType)} / ${knownDevice.vendor || "Unknown vendor"}`}</option>)}</datalist>
        <button className="button button--compact" type="button" onClick={onApply} disabled={!draftDevice.serialNo || syncing}>
          {syncing ? <RefreshCw className="spin" size={15} /> : <ChevronRight size={15} />}
          Connect
        </button>
      </div>

      <div className="topbar-meta">
        <span className="sync-status"><span className={`signal-icon ${connected ? "is-live" : ""}`}>{connected ? <Wifi size={15} /> : <WifiOff size={15} />}</span>{formatRefreshTime(lastUpdated)}</span>
        <span className={`realtime-link ${realtimeConnected ? "is-live" : ""}`}><span />{realtimeConnected ? "Realtime sync" : "Reconnecting"}</span>
        <span className="topbar-divider" />
        <span className="device-id">{capabilities?.connector?.displayName || `${device.deviceType}:${device.serialNo}`}</span>
      </div>
    </header>
  );
}

function Navigation({ activeTab, onTabChange, systemStatus }) {
  const database = systemStatus?.database;
  const persistenceLabel = database?.available ? "PostgreSQL persistence" : database?.configured ? "PostgreSQL setup needed" : "In-memory session";

  return (
    <nav className="tab-nav" aria-label="Dashboard sections">
      <div className="tab-nav__inner">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button key={id} className={`tab-button ${activeTab === id ? "is-active" : ""}`} type="button" onClick={() => onTabChange(id)}>
            <Icon size={16} /> {label}
            {activeTab === id && <span className="tab-button__line" />}
          </button>
        ))}
      </div>
      <span className={`memory-note ${database?.available ? "memory-note--persistent" : database?.configured ? "memory-note--pending" : ""}`}><Database size={13} /> {persistenceLabel}</span>
    </nav>
  );
}

function Overview({ records, events, loading, onGoToEvents }) {
  const metrics = useMemo(() => {
    const inside = records.filter((record) => record.status === "inside" || record.status === "on-break").length;
    const complete = records.filter((record) => record.status === "complete").length;
    const review = records.filter((record) => record.issue || record.status === "unknown").length;
    const dates = [...new Set(records.map((record) => record.date).filter(Boolean))];
    return { people: records.length, inside, complete, review, date: dates[0] || "No device date" };
  }, [records]);

  const recentEvents = useMemo(() => [...events].sort((left, right) => eventTimestampValue(right) - eventTimestampValue(left)).slice(0, 6), [events]);

  return (
    <div className="view-stack">
      <SectionHeading
        eyebrow="Attendance / daily pulse"
        title="Who is in the building?"
        detail={`${metrics.date} · derived from explicit device direction`}
        action={<button className="text-button" type="button" onClick={onGoToEvents}>View raw events <ArrowUpRight size={14} /></button>}
      />

      <div className="stats-grid">
        <StatCard label="People seen" value={metrics.people} detail="Unique user / date records" icon={Users} tone="cyan" />
        <StatCard label="Inside now" value={metrics.inside} detail="Open entry sessions" icon={LogIn} tone="lime" />
        <StatCard label="Completed" value={metrics.complete} detail="With an explicit exit" icon={CheckCircle2} tone="neutral" />
        <StatCard label="Needs review" value={metrics.review} detail="Repeated or unmatched punch" icon={AlertTriangle} tone={metrics.review ? "amber" : "neutral"} />
      </div>

      <div className="overview-grid">
        <section className="panel attendance-panel">
          <div className="panel-heading">
            <div><span className="eyebrow">Live roster</span><h3>Attendance records</h3></div>
            <span className="row-count">{records.length} records</span>
          </div>
          {loading && !records.length ? <LoadingRows rows={4} /> : records.length ? (
            <div className="table-scroll">
              <table className="data-table attendance-table">
                <thead><tr><th>User</th><th>First entry</th><th>Last exit</th><th>Breaks</th><th>Worked</th><th>Status</th></tr></thead>
                <tbody>
                  {records.map((record) => (
                    <tr key={record.key}>
                      <td><div className="user-cell"><span className="avatar"><UserRound size={14} /></span><strong>{record.userId}</strong></div><small>{record.events.length} punch{record.events.length === 1 ? "" : "es"}</small></td>
                      <td className="mono-cell">{record.clockIn ? formatTimeValue(record.clockIn) : "--"}</td>
                      <td className="mono-cell">{record.clockOut ? formatTimeValue(record.clockOut) : <span className="muted-value">Open</span>}</td>
                      <td>{record.breaks.length ? `${record.breaks.length} · ${formatBreaks(record.breaks)}` : <span className="muted-value">None</span>}</td>
                      <td className="mono-cell">{formatDuration(record.workedMinutes)}</td>
                      <td><StatusPill status={record.status} />{record.issue && <span className="issue-note"><AlertTriangle size={12} /> {record.issue}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState icon={Users} title="No attendance yet" detail="Accepted user punches will appear here." />}
        </section>

        <section className="panel recent-panel">
          <div className="panel-heading"><div><span className="eyebrow">Latest signals</span><h3>Recent punches</h3></div><Activity size={17} className="panel-icon" /></div>
          {loading && !recentEvents.length ? <LoadingRows rows={5} compact /> : recentEvents.length ? <div className="punch-list">
            {recentEvents.map((event) => <PunchRow key={`${event.seqNo}-${event.receivedAt}`} event={event} />)}
          </div> : <EmptyState icon={Activity} title="No events received" detail="The stream will populate when the device posts." />}
        </section>
      </div>

      <div className="explainer-strip"><ShieldAlert size={17} /><div><strong>Direction is device-authored.</strong><span>If two punches both say entry, the dashboard keeps both entries and flags the session instead of guessing a logout.</span></div></div>
    </div>
  );
}

function formatTimeValue(timestamp) {
  return new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatBreaks(breaks) {
  const complete = breaks.filter((currentBreak) => currentBreak.start && currentBreak.end);
  const total = complete.reduce((sum, currentBreak) => sum + Math.max(0, Math.round((currentBreak.end - currentBreak.start) / 60000)), 0);
  return total ? formatDuration(total) : "open";
}

function PunchRow({ event }) {
  const action = getAttendanceAction(event);
  return <div className="punch-row"><EventAction action={action} /><div className="punch-row__main"><strong>User {event.userId || "--"}</strong><span>{formatDeviceTimestamp(event)}</span></div><span className="punch-seq">#{event.seqNo}</span></div>;
}

function LoadingRows({ rows = 4, compact = false }) {
  return <div className={`loading-rows ${compact ? "loading-rows--compact" : ""}`}>{Array.from({ length: rows }, (_, index) => <div className="loading-row" key={index}><span /><span /><span /></div>)}</div>;
}

function CategoryFilter({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const options = [["all", "All categories"], ...Object.entries(categoryLabels)];
  const selectedLabel = options.find(([key]) => key === value)?.[1] || "All categories";

  useEffect(() => {
    function closeMenu(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) setOpen(false);
    }

    document.addEventListener("mousedown", closeMenu);
    return () => document.removeEventListener("mousedown", closeMenu);
  }, []);

  return (
    <div className={`category-filter category-filter--${value}`} ref={menuRef}>
      <button className="filter-menu-button" type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <Filter size={14} />
        <span className={`category-swatch category-swatch--${value}`} />
        <span>{selectedLabel}</span>
        <ChevronDown className={`filter-menu-chevron ${open ? "is-open" : ""}`} size={14} />
      </button>
      {open && <div className="category-menu" role="menu">{options.map(([key, label]) => <button className={`category-option category-option--${key} ${value === key ? "is-selected" : ""}`} key={key} type="button" role="menuitemradio" aria-checked={value === key} onClick={() => { onChange(key); setOpen(false); }}><span className={`category-swatch category-swatch--${key}`} /><span>{label}</span>{value === key && <Check size={14} />}</button>)}</div>}
    </div>
  );
}

function DirectionFilter({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const options = [["all", "Any direction"], ["in", "Entry"], ["out", "Exit"]];
  const selectedLabel = options.find(([key]) => key === value)?.[1] || "Any direction";

  useEffect(() => {
    function closeMenu(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) setOpen(false);
    }

    document.addEventListener("mousedown", closeMenu);
    return () => document.removeEventListener("mousedown", closeMenu);
  }, []);

  return (
    <div className={`direction-filter direction-filter--${value}`} ref={menuRef}>
      <button className="filter-menu-button" type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <SlidersHorizontal size={14} />
        <span className={`category-swatch direction-swatch--${value}`} />
        <span>{selectedLabel}</span>
        <ChevronDown className={`filter-menu-chevron ${open ? "is-open" : ""}`} size={14} />
      </button>
      {open && <div className="category-menu direction-menu" role="menu">{options.map(([key, label]) => <button className={`category-option direction-option direction-option--${key} ${value === key ? "is-selected" : ""}`} key={key} type="button" role="menuitemradio" aria-checked={value === key} onClick={() => { onChange(key); setOpen(false); }}><span className={`category-swatch direction-swatch--${key}`} /><span>{label}</span>{value === key && <Check size={14} />}</button>)}</div>}
    </div>
  );
}

function EventsView({ device, events, eventPagination, loading, onPageChange }) {
  const [category, setCategory] = useState("all");
  const [direction, setDirection] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedEvent, setSelectedEvent] = useState(null);
  const currentPage = eventPagination?.page || 1;
  const totalPages = eventPagination?.totalPages || 1;
  const totalEvents = eventPagination?.total ?? events.length;

  const filteredEvents = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return [...events]
      .sort((left, right) => eventTimestampValue(right) - eventTimestampValue(left))
      .filter((event) => category === "all" || event.eventCategory === category)
      .filter((event) => direction === "all" || (direction === "in" ? getAttendanceDirection(event) === "in" : getAttendanceDirection(event) === "out"))
        .filter((event) => !normalizedQuery || [event.eventId, event.eventDescription, event.userId, event.specialFunction, event.seqNo, ...(event.credentialFlags || [])].some((value) => String(value ?? "").toLowerCase().includes(normalizedQuery)));
  }, [category, direction, events, query]);

  useEffect(() => {
    if (selectedEvent && !events.includes(selectedEvent)) setSelectedEvent(null);
  }, [events, selectedEvent]);

  function exportLogs() {
    const link = document.createElement("a");
    link.href = `/admin/events/${encodeURIComponent(device.deviceType)}/${encodeURIComponent(device.serialNo)}/export`;
    link.download = `events-${device.deviceType}-${device.serialNo}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  return (
    <div className="view-stack">
      <SectionHeading eyebrow="Event telemetry" title="Everything the controller reports" detail={`${totalEvents} stored events · page ${currentPage} of ${totalPages}`} action={<div className="event-heading-actions"><span className="live-badge"><span /> Live polling</span><button className="button button--compact" type="button" onClick={exportLogs} title="Download all stored event logs"><Download size={14} /> Export logs</button></div>} />
      <section className="panel event-panel">
        <div className="filter-bar">
          <label className="search-box"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search user, event, sequence..." /></label>
          <CategoryFilter value={category} onChange={setCategory} />
          <DirectionFilter value={direction} onChange={setDirection} />
          <span className="filter-result">{filteredEvents.length} shown</span>
        </div>
        <div className="event-layout">
          <div className="table-scroll event-table-scroll">
            {loading && !events.length ? <LoadingRows rows={8} /> : filteredEvents.length ? <table className="data-table event-table"><thead><tr><th>Event</th><th>User</th><th>Device time</th><th>Action</th><th>Credential</th><th>Seq</th></tr></thead><tbody>
              {filteredEvents.map((event) => <tr className={selectedEvent === event ? "is-selected" : ""} key={`${event.seqNo}-${event.receivedAt}`} onClick={() => setSelectedEvent(event)}><td><div className="event-name"><span className={`event-id event-id--${event.eventCategory}`}>{event.eventId}</span><div><strong>{event.eventDescription}</strong><small className={`event-category event-category--${event.eventCategory}`}>{categoryLabels[event.eventCategory] || event.eventCategory}</small></div></div></td><td className="mono-cell">{event.userId || "--"}</td><td className="mono-cell">{formatDeviceTimestamp(event)}</td><td><EventAction action={getAttendanceAction(event)} /></td><td><span className="credential-list">{event.credentialFlags?.length ? event.credentialFlags.join(" + ") : "--"}</span></td><td className="mono-cell seq-cell">#{event.seqNo}</td></tr>)}
            </tbody></table> : <EmptyState icon={Search} title="No matching events" detail="Try widening the filters or wait for another device signal." />}
          </div>
          <EventInspector event={selectedEvent} />
        </div>
        <div className="event-pagination">
          <span className="event-pagination__summary">{filteredEvents.length} shown on this page · {totalEvents} total</span>
          <div className="event-pagination__controls">
            <button className="icon-button" type="button" onClick={() => onPageChange(currentPage - 1)} disabled={loading || currentPage <= 1} aria-label="Previous event page" title="Previous event page"><ChevronLeft size={15} /></button>
            <span className="event-pagination__page">Page {currentPage} / {totalPages}</span>
            <button className="icon-button" type="button" onClick={() => onPageChange(currentPage + 1)} disabled={loading || currentPage >= totalPages} aria-label="Next event page" title="Next event page"><ChevronRight size={15} /></button>
          </div>
        </div>
      </section>
    </div>
  );
}

function EventInspector({ event }) {
  if (!event) return <aside className="inspector inspector--empty"><Fingerprint size={26} /><strong>Select an event</strong><span>Choose a row to inspect its raw fields and decoded values.</span></aside>;
  const action = getAttendanceAction(event);
  const direction = getAttendanceDirection(event);
  const specialFunctionLabel = !isUserAttendanceEvent(event) ? "Not applicable" : event.specialFunctionCode === "0" ? "None" : actionLabel(action);

  return <aside className="inspector"><div className="inspector__header"><div><span className="eyebrow">Event detail</span><h3>{event.eventDescription}</h3></div><span className="event-id event-id--large">{event.eventId}</span></div><div className="inspector__time"><Clock3 size={15} /> {formatDeviceTimestamp(event)} <span>seq #{event.seqNo}</span></div><div className="detail-grid"><Detail label="User ID" value={event.userId || "Not supplied"} /><Detail label="Category" value={categoryLabels[event.eventCategory] || event.eventCategory} /><Detail label="Special function" value={`${specialFunctionLabel} (${event.specialFunctionCode ?? "--"})`} /><Detail label="Credential" value={event.credentialFlags?.length ? event.credentialFlags.join(" + ") : "Not applicable"} /><Detail label="Entry / exit" value={direction === "in" ? "Entry" : direction === "out" ? "Exit" : isUserAttendanceEvent(event) ? actionLabel(action) : "Not applicable"} /><Detail label="Server received" value={event.receivedAt ? new Date(event.receivedAt).toLocaleTimeString() : "--"} /></div><div className="raw-fields"><span className="eyebrow">Raw event fields</span>{["field-1", "field-2", "field-3", "field-4", "field-5"].map((field) => <div className="raw-field" key={field}><span>{field}</span><code>{event.fields?.[field] === "" ? "empty" : event.fields?.[field] ?? "not supplied"}</code></div>)}</div></aside>;
}

function Detail({ label, value }) {
  return <div className="detail-item"><span>{label}</span><strong>{value}</strong></div>;
}

const userProfileDefaults = {
  "ref-user-id": "",
  "user-index": "",
  "user-id": "",
  name: "",
  "user-active": "1",
  vip: "0",
  "validity-enable": "0",
  "validity-date-dd": "",
  "validity-date-mm": "",
  "validity-date-yyyy": "",
  "user-pin": "",
  "by-pass-finger": "0",
  "by-pass-palm": "0",
  card1: "",
  card2: "",
  "dob-enable": "0",
  "dob-dd": "",
  "dob-mm": "",
  "dob-yyyy": "",
  "user-group": "0",
};

const userIdCommandIds = new Set(["1", "2", "3", "4", "6", "7", "8", "9"]);
const credentialTypeCommandIds = new Set(["1", "2", "3", "4"]);
const credentialSlotCommandIds = new Set(["1", "2", "3", "4"]);

function formatKnownUserDate(value) {
  return value ? new Date(value).toLocaleString() : "Not seen";
}

function getOperationResultValue(operation, keys) {
  const params = operation?.result?.params || {};

  for (const key of keys) {
    if (params[key] !== undefined && params[key] !== "") return params[key];
  }

  return undefined;
}

function formatCredentialCount(value, maximum) {
  const rawValue = String(value ?? "").trim();

  if (!rawValue) return "--";
  if (!/^\d+$/.test(rawValue) || Number(rawValue) > maximum) return "Unavailable";

  return rawValue;
}

function validateUserCommandForm(commandId, params) {
  if (commandId === "1") return validateEnrollmentForm(params);

  if (userIdCommandIds.has(commandId) && !/^[A-Za-z0-9]{1,15}$/.test(String(params["user-id"] || ""))) {
    return "User ID is required and must be 1 to 15 letters or numbers.";
  }

  if (commandId === "6") {
    return credentialCountTypes.some((type) => type.value === String(params["cred-type"] || ""))
      ? ""
      : "Command 6 requires credential type 1 (Card), 2 (Finger), or 3 (Palm).";
  }

  if (credentialTypeCommandIds.has(commandId)) {
    const credentialType = enrollmentCredentialTypes.find((type) => type.value === String(params["cred-type"] || ""));
    if (!credentialType) return "Select a credential type for this credential action.";

    if (!/^[12]$/.test(String(params.card || "")) && credentialType.field === "card") {
      return "Card slot must be 1 or 2.";
    }

    if (!/^(?:[1-9]|10)$/.test(String(params[credentialType.field] || ""))) {
      return `${credentialType.fieldLabel.replace("count", "slot")} must be between 1 and ${credentialType.field === "card" ? "2" : "10"}.`;
    }
  }

  if (commandId === "9" && !String(params.photo || "").trim()) {
    return "A photo payload is required for set-user-photo; use the JSON fields for another documented photo field.";
  }

  return "";
}

function UsersView({ device, capabilities, userState, commandState, onCommandQueued, onConfigurationQueued, actionError }) {
  const [userCommandId, setUserCommandId] = useState("22");
  const [userCommandParams, setUserCommandParams] = useState({});
  const [advancedParams, setAdvancedParams] = useState("");
  const [profileParams, setProfileParams] = useState(userProfileDefaults);
  const [confirmDestructive, setConfirmDestructive] = useState(false);
  const [submitting, setSubmitting] = useState("");
  const [formMessage, setFormMessage] = useState(null);
  const knownUsers = userState?.users || [];
  const eventOnlyUsers = userState?.eventOnlyUsers || [];
  const selectedCommand = userCommandCatalog.find((command) => command.id === userCommandId);
  const selectedCredentialTypes = enrollmentCredentialTypes;
  const selectedCredentialType = selectedCredentialTypes.find((type) => type.value === String(userCommandParams["cred-type"] || "3"));
  const needsUserId = userIdCommandIds.has(userCommandId);
  const needsCredential = credentialTypeCommandIds.has(userCommandId);
  const needsCredentialSlot = credentialSlotCommandIds.has(userCommandId);
  const destructive = ["5", "7"].includes(userCommandId);
  const deviceUserCount = getOperationResultValue(commandState?.lastUserCount, ["user-count", "user-count-no", "count", "total-users"]);
  const credentialCountCard = getOperationResultValue(commandState?.lastCredentialCount, ["cred-count-card"]);
  const credentialCountFinger = getOperationResultValue(commandState?.lastCredentialCount, ["cred-count-finger"]);
  const credentialCountPalm = getOperationResultValue(commandState?.lastCredentialCount, ["cred-count-palm"]);
  const credentialCountUser = commandState?.lastCredentialCount?.params?.["user-id"];
  const credentialCount = [credentialCountCard, credentialCountFinger, credentialCountPalm].some((value) => value !== undefined)
    ? `Card ${formatCredentialCount(credentialCountCard, 2)} · Finger ${formatCredentialCount(credentialCountFinger, 10)} · Palm ${formatCredentialCount(credentialCountPalm, 10)}`
    : undefined;

  function setUserCommandType(commandId) {
    const nextParams = userCommandParams["user-id"] ? { "user-id": userCommandParams["user-id"] } : {};
    if (credentialTypeCommandIds.has(commandId)) {
      nextParams["cred-type"] = "3";
      if (credentialSlotCommandIds.has(commandId)) nextParams["finger-no"] = "1";
    }
    setUserCommandId(commandId);
    setUserCommandParams(nextParams);
    setAdvancedParams("");
    setConfirmDestructive(false);
  }

  function setCredentialType(credentialType) {
    const nextParams = Object.fromEntries(Object.entries(userCommandParams).filter(([key]) => !["card", "finger-no", "palm-no"].includes(key)));
    nextParams["cred-type"] = credentialType;
    if (needsCredentialSlot) {
      if (["1", "2"].includes(credentialType)) nextParams.card = "1";
      if (credentialType === "3") nextParams["finger-no"] = "1";
      if (credentialType === "4") nextParams["palm-no"] = "1";
    }
    setUserCommandParams(nextParams);
  }

  function selectKnownUser(user) {
    setUserCommandParams((current) => ({ ...current, "user-id": user.userId }));
    setProfileParams({ ...userProfileDefaults, ...(user.profile || {}), "user-id": user.userId });
    setFormMessage({ tone: "info", text: `User ${user.userId} loaded into the action and profile forms.` });
  }

  async function queueUserAction(commandId, params) {
    setSubmitting("command");
    setFormMessage(null);

    try {
      await queueCommand({ device, cmdId: commandId, params });
      setUserCommandId(commandId);
      setUserCommandParams(params);
      setFormMessage({ tone: "success", text: `Device command ${commandId} added to the queue.` });
      onCommandQueued();
    } catch (error) {
      setFormMessage({ tone: "error", text: error.message });
    } finally {
      setSubmitting("");
    }
  }

  async function requestCount(commandId) {
    if (commandId === "22") {
      await queueUserAction(commandId, {});
      return;
    }

    const userId = userCommandParams["user-id"] || knownUsers[0]?.userId || eventOnlyUsers[0]?.userId || "";
    setUserCommandId("6");
    setUserCommandParams({ "user-id": userId, "cred-type": userCommandParams["cred-type"] || "3" });
    setAdvancedParams("");
    setFormMessage({ tone: "info", text: userId ? `Credential count needs a user and type. Review ${userId} and queue command 6.` : "Credential count needs a user ID and type. Select a user, then queue command 6." });
  }

  async function submitCredentialCount() {
    const params = {
      "user-id": userCommandParams["user-id"] || "",
      "cred-type": userCommandParams["cred-type"] || "3",
    };
    const validationMessage = validateUserCommandForm("6", params);

    if (validationMessage || !/^[A-Za-z0-9]{1,15}$/.test(params["user-id"])) {
      setFormMessage({ tone: "error", text: validationMessage || "User ID is required and must be 1 to 15 letters or numbers." });
      return;
    }

    await queueUserAction("6", params);
  }

  async function submitUserCommand(event) {
    event.preventDefault();
    let additionalParams = {};

    if (advancedParams.trim()) {
      try {
        additionalParams = JSON.parse(advancedParams);
      } catch {
        setFormMessage({ tone: "error", text: "Additional protocol fields must be valid JSON." });
        return;
      }

      if (!additionalParams || Array.isArray(additionalParams) || typeof additionalParams !== "object") {
        setFormMessage({ tone: "error", text: "Additional protocol fields must be a JSON object." });
        return;
      }
    }

    const params = Object.fromEntries(Object.entries({ ...userCommandParams, ...additionalParams }).filter(([, value]) => value !== "" && value !== undefined));
    const validationMessage = validateUserCommandForm(userCommandId, params);

    if (validationMessage) {
      setFormMessage({ tone: "error", text: validationMessage });
      return;
    }

    if (destructive && !confirmDestructive) {
      setFormMessage({ tone: "error", text: "Confirm the destructive device action before queueing it." });
      return;
    }

    await queueUserAction(userCommandId, params);
  }

  async function submitProfile(event) {
    event.preventDefault();
    const validationMessage = validateUserForm(profileParams);

    if (validationMessage) {
      setFormMessage({ tone: "error", text: validationMessage });
      return;
    }

    setSubmitting("profile");
    setFormMessage(null);

    try {
      const params = Object.fromEntries(Object.entries(profileParams).filter(([, value]) => value !== ""));
      await queueUserConfiguration({ device, params });
      setFormMessage({ tone: "success", text: "User profile added to the config queue." });
      onConfigurationQueued();
    } catch (error) {
      setFormMessage({ tone: "error", text: error.message });
    } finally {
      setSubmitting("");
    }
  }

  function loadOperation(operation) {
    setUserCommandId(operation.cmdId);
    setUserCommandParams({ ...(operation.params || {}) });
    setAdvancedParams("");
    setConfirmDestructive(false);
    setFormMessage({ tone: "info", text: `Command ${operation.cmdId} parameters loaded for review.` });
  }

  return (
    <div className="view-stack">
      <SectionHeading eyebrow="Device users" title="Users and credentials" detail={`${knownUsers.length} profile users · ${capabilities?.capabilities?.commands?.length || "--"} device commands · profile writes use config-id 10`} action={<span className="local-only"><UserCog size={13} /> Device administration</span>} />
      {(actionError || formMessage) && <div className={`notice notice--${formMessage?.tone || "error"}`}>{formMessage?.tone === "success" ? <CheckCircle2 size={16} /> : formMessage?.tone === "info" ? <Info size={16} /> : <AlertTriangle size={16} />}<span>{formMessage?.text || actionError}</span>{formMessage && <button type="button" onClick={() => setFormMessage(null)}><X size={14} /></button>}</div>}
      <div className="user-summary-grid">
        <article className="user-summary-card"><div><span className="eyebrow">Known users</span><strong>{knownUsers.length}</strong><small>Observed, registered, or configured by this platform</small></div><Users size={19} /></article>
        <article className="user-summary-card"><div><span className="eyebrow">Device user count</span><strong>{deviceUserCount ?? "--"}</strong><small>{commandState?.lastUserCount ? `Command 22 · ${commandState.lastUserCount.state}` : "Not requested from the device yet"}</small></div><button className="button button--compact" type="button" onClick={() => requestCount("22")} disabled={submitting === "command"}>Read count</button></article>
        <article className="user-summary-card"><div><span className="eyebrow">Credential count</span><strong>{credentialCount ?? "--"}</strong><small>{commandState?.lastCredentialCount ? `Command 6 · ${commandState.lastCredentialCount.state}${credentialCountUser ? ` · user ${credentialCountUser}` : ""}` : "Select a user and credential type"}</small></div><button className="button button--compact" type="button" onClick={() => requestCount("6")} disabled={submitting === "command"}>Set up count</button></article>
      </div>
      <div className="users-grid">
        <section className="panel user-directory-panel"><div className="panel-heading"><div><span className="eyebrow">User directory</span><h3>Profile users on this device</h3></div><Users size={17} className="panel-icon" /></div><div className="user-directory-note"><Info size={15} /><span>Showing users with a stored device profile or registry record. {eventOnlyUsers.length ? `${eventOnlyUsers.length} event-only ID${eventOnlyUsers.length === 1 ? " is" : "s are"} kept out of this profile list.` : "No event-only IDs are currently excluded."} COSEC PUSH provides a count command, not a documented user-list command.</span></div><div className="table-scroll user-table-scroll">{knownUsers.length ? <table className="data-table user-table"><thead><tr><th>User</th><th>Source</th><th>Events</th><th>Last seen</th><th /></tr></thead><tbody>{knownUsers.map((user) => <tr key={user.userId}><td><strong>{user.userId}</strong><small>{user.profile?.name || "No profile payload recorded"}</small></td><td><span className="user-source">{user.primarySource || "profile"}</span></td><td className="mono-cell">{user.eventCount}</td><td className="mono-cell">{formatKnownUserDate(user.lastSeenAt)}</td><td><button className="text-button user-row-action" type="button" onClick={() => selectKnownUser(user)}>Use user <ChevronRight size={13} /></button></td></tr>)}</tbody></table> : <EmptyState icon={Users} title="No profile users yet" detail="Queue a user profile or wait for a registry record from the device." />}</div></section>
        <section className="panel form-panel user-command-panel"><div className="panel-heading"><div><span className="eyebrow">Credential control</span><h3>Run a user action</h3></div><KeyRound size={17} className="panel-icon" /></div><form onSubmit={submitUserCommand}><label className="field-label">Device action<select value={userCommandId} onChange={(event) => setUserCommandType(event.target.value)}>{userCommandCatalog.map((command) => <option key={command.id} value={command.id}>{command.id} · {command.label}</option>)}</select></label><div className="user-command-meta"><span>{selectedCommand?.description}</span><span className={`risk-pill risk-pill--${selectedCommand?.risk}`}>{selectedCommand?.risk}</span></div>{commandState?.lastUserOperation && <UserCommandResult operation={commandState.lastUserOperation} onLoad={() => loadOperation(commandState.lastUserOperation)} />}{needsUserId && <FormField label="User ID (user-id)" value={userCommandParams["user-id"] || ""} placeholder="Up to 15 chars" onChange={(value) => setUserCommandParams({ ...userCommandParams, "user-id": value })} />}{needsCredential && <div className="form-fields form-fields--two"><FormSelect label="Credential type (cred-type)" value={userCommandParams["cred-type"] || "3"} options={enrollmentCredentialTypes.map((type) => [type.value, `${type.value} · ${type.label}`])} onChange={setCredentialType} />{(() => { const field = selectedCredentialType?.field || "finger-no"; const label = selectedCredentialType?.fieldLabel?.replace("count", "slot") || "Credential slot"; return <FormField label={label} value={userCommandParams[field] || "1"} placeholder={field === "card" ? "1 - 2" : "1 - 10"} onChange={(value) => setUserCommandParams({ ...userCommandParams, [field]: value })} />; })()}</div>}{userCommandId === "9" && <label className="field-label"><span>Photo payload (photo)</span><textarea value={userCommandParams.photo || ""} placeholder="Base64 or documented device photo payload" onChange={(event) => setUserCommandParams({ ...userCommandParams, photo: event.target.value })} /></label>}{["5", "6", "22"].includes(userCommandId) && <div className="user-command-empty"><Info size={14} /><span>This command has no required form fields. The device response will appear below after acknowledgement.</span></div>}<label className="field-label"><span>Additional protocol fields (JSON)</span><textarea value={advancedParams} placeholder='{"field-name":"value"}' onChange={(event) => setAdvancedParams(event.target.value)} /></label>{destructive && <label className="confirm-check"><input type="checkbox" checked={confirmDestructive} onChange={(event) => setConfirmDestructive(event.target.checked)} /> <span>{userCommandId === "5" ? "I understand this removes every credential on the device." : "I understand this removes the selected user from the device."}</span></label>}<button className={`button ${destructive ? "button--danger" : "button--primary"}`} type="submit" disabled={submitting === "command"}>{destructive ? <Trash2 size={15} /> : <Send size={15} />}{submitting === "command" ? "Queueing..." : "Queue device action"}</button></form></section>
      </div>
      {userCommandId === "6" && <section className="panel form-panel user-count-request-panel"><div className="panel-heading"><div><span className="eyebrow">Credential count request</span><h3>Count credentials for this user</h3></div><KeyRound size={17} className="panel-icon" /></div><form onSubmit={(event) => { event.preventDefault(); submitCredentialCount(); }}><FormSelect label="Credential type (cred-type)" value={userCommandParams["cred-type"] || "3"} options={credentialCountTypes.map((type) => [type.value, `${type.value} · ${type.label}`])} onChange={(value) => setUserCommandParams({ ...userCommandParams, "cred-type": value })} /><p className="field-help">COSEC command 6 requires the user ID above and one documented type: Card, Finger, or Palm.</p><button className="button button--primary" type="submit" disabled={submitting === "command"}><Send size={15} />{submitting === "command" ? "Queueing..." : "Queue credential count"}</button></form></section>}
      {userState?.lastCompleted && <ProfileResult operation={userState.lastCompleted} />}
      <section className="panel form-panel user-profile-panel"><div className="panel-heading"><div><span className="eyebrow">User profile</span><h3>Write config-id 10</h3></div><UserRound size={17} className="panel-icon" /></div><form onSubmit={submitProfile}><div className="form-fields form-fields--two"><FormField label="Reference user ID" value={profileParams["ref-user-id"]} placeholder="8 digits" onChange={(value) => setProfileParams({ ...profileParams, "ref-user-id": value })} /><FormField label="User index" value={profileParams["user-index"]} placeholder="Device index" onChange={(value) => setProfileParams({ ...profileParams, "user-index": value })} /><FormField label="User ID" value={profileParams["user-id"]} placeholder="Up to 15 chars" onChange={(value) => setProfileParams({ ...profileParams, "user-id": value })} /><FormField label="Name" value={profileParams.name} placeholder="Display name" onChange={(value) => setProfileParams({ ...profileParams, name: value })} /><FormSelect label="User active" value={profileParams["user-active"]} options={[["1", "Active"], ["0", "Inactive"]]} onChange={(value) => setProfileParams({ ...profileParams, "user-active": value })} /><FormSelect label="VIP" value={profileParams.vip} options={[["0", "No"], ["1", "Yes"]]} onChange={(value) => setProfileParams({ ...profileParams, vip: value })} /><FormSelect label="Validity enabled" value={profileParams["validity-enable"]} options={[["0", "Disabled"], ["1", "Enabled"]]} onChange={(value) => setProfileParams({ ...profileParams, "validity-enable": value })} /><FormField label="End date DD" value={profileParams["validity-date-dd"]} placeholder="DD" onChange={(value) => setProfileParams({ ...profileParams, "validity-date-dd": value })} /><FormField label="End date MM" value={profileParams["validity-date-mm"]} placeholder="MM" onChange={(value) => setProfileParams({ ...profileParams, "validity-date-mm": value })} /><FormField label="End date YYYY" value={profileParams["validity-date-yyyy"]} placeholder="YYYY" onChange={(value) => setProfileParams({ ...profileParams, "validity-date-yyyy": value })} /><FormField label="User PIN" value={profileParams["user-pin"]} placeholder="1 - 6 digits" onChange={(value) => setProfileParams({ ...profileParams, "user-pin": value })} /><FormSelect label="Bypass finger" value={profileParams["by-pass-finger"]} options={[["0", "Disabled"], ["1", "Enabled"]]} onChange={(value) => setProfileParams({ ...profileParams, "by-pass-finger": value })} /><FormSelect label="Bypass palm" value={profileParams["by-pass-palm"]} options={[["0", "Disabled"], ["1", "Enabled"]]} onChange={(value) => setProfileParams({ ...profileParams, "by-pass-palm": value })} /><FormField label="Card 1" value={profileParams.card1} placeholder="64-bit card value" onChange={(value) => setProfileParams({ ...profileParams, card1: value })} /><FormField label="Card 2" value={profileParams.card2} placeholder="64-bit card value" onChange={(value) => setProfileParams({ ...profileParams, card2: value })} /><FormSelect label="Date of birth enabled" value={profileParams["dob-enable"]} options={[["0", "Disabled"], ["1", "Enabled"]]} onChange={(value) => setProfileParams({ ...profileParams, "dob-enable": value })} /><FormField label="DOB DD" value={profileParams["dob-dd"]} placeholder="DD" onChange={(value) => setProfileParams({ ...profileParams, "dob-dd": value })} /><FormField label="DOB MM" value={profileParams["dob-mm"]} placeholder="MM" onChange={(value) => setProfileParams({ ...profileParams, "dob-mm": value })} /><FormField label="DOB YYYY" value={profileParams["dob-yyyy"]} placeholder="YYYY" onChange={(value) => setProfileParams({ ...profileParams, "dob-yyyy": value })} /><FormField label="User group" value={profileParams["user-group"]} placeholder="0 - 999" onChange={(value) => setProfileParams({ ...profileParams, "user-group": value })} /></div><p className="field-help">Profile fields map to COSEC config-id 10. Biometric templates remain separate credential commands, and additional vendor fields can be supplied through the action JSON.</p><button className="button button--primary" type="submit" disabled={submitting === "profile"}><Send size={15} />{submitting === "profile" ? "Queueing..." : "Queue user profile"}</button></form></section>
    </div>
  );
}

function UserCommandResult({ operation, onLoad }) {
  const command = userCommandCatalog.find((item) => item.id === operation.cmdId);
  const response = operation.result || {};

  return <div className={`user-command-result user-command-result--${operation.state}`}><div><span className="eyebrow">Last device user action</span><strong>{command?.label || `Command ${operation.cmdId}`} · {operation.state}</strong><small>Operation #{operation.id} · acknowledgement status {response.status ?? "--"}</small></div><button className="button button--compact" type="button" onClick={onLoad}>Load params</button><details><summary>Raw acknowledgement</summary><pre>{JSON.stringify(response, null, 2)}</pre></details></div>;
}

function ProfileResult({ operation }) {
  return <section className={`profile-result profile-result--${operation.state}`}><div><span className="eyebrow">Last user profile acknowledgement</span><strong>config-id {operation.configId} · {operation.state}</strong><small>User {operation.params?.["user-id"] || "--"} · operation #{operation.id} · device status {operation.result?.status ?? "--"}</small></div><details><summary>Raw acknowledgement</summary><pre>{JSON.stringify(operation.result || {}, null, 2)}</pre></details></section>;
}

function validateCommandForm(commandId, params) {
  const userIdCommands = new Set(["2", "3", "4", "6", "7", "8", "9"]);
  const credentialTypeCommands = new Set(["2", "3", "4", "5", "6"]);

  if (commandId === "1") return validateEnrollmentForm(params);
  if (userIdCommands.has(commandId) && !/^[A-Za-z0-9]{1,15}$/.test(String(params["user-id"] || ""))) {
    return "User ID is required and must be 1 to 15 letters or numbers.";
  }
  if (credentialTypeCommands.has(commandId) && !/^[123]$/.test(String(params["cred-type"] || ""))) {
    return "Credential type must be 1 (Card), 2 (Finger), or 3 (Palm).";
  }
  if (commandId === "3") {
    if (params["finger-no"] !== undefined && !/^(?:0|[1-9]|10)$/.test(String(params["finger-no"]))) return "Finger index must be between 0 and 10.";
    if (params["card-no"] !== undefined && !/^[012]$/.test(String(params["card-no"]))) return "Card index must be 0, 1, or 2.";
    if (params["palm-no"] !== undefined && !/^(?:0|[1-9]|10)$/.test(String(params["palm-no"]))) return "Palm index must be between 0 and 10.";
  }
  if (["4"].includes(commandId)) {
    if (params["finger-no"] !== undefined && !/^(?:[1-9]|10)$/.test(String(params["finger-no"]))) return "Finger index must be between 1 and 10.";
    if (params["palm-no"] !== undefined && !/^(?:[1-9]|10)$/.test(String(params["palm-no"]))) return "Palm index must be between 1 and 10.";
  }
  if (["8", "9"].includes(commandId) && !/^[0123]$/.test(String(params["photo-format"] || ""))) return "Photo format must be 0 (JPEG), 1 (JPG), 2 (PNG), or 3 (BMP).";
  if (commandId === "9" && !String(params.data || "").trim()) return "Photo data is required for set-user-photo.";

  return "";
}

function CommandParameterFields({ commandId, params, onChange }) {
  const fields = commandParameterDefinitions[commandId] || [];

  if (!fields.length) {
    return <div className="user-command-empty"><Info size={14} /><span>This command has no request fields. The device response will appear after acknowledgement.</span></div>;
  }

  return <div className="form-fields form-fields--two">{fields.map((field) => field.options ? <FormSelect key={field.key} label={field.label} value={params[field.key] || field.options[0][0]} options={field.options} onChange={(value) => onChange(field.key, value)} /> : field.multiline ? <label className="field-label" key={field.key}><span>{field.label}</span><textarea value={params[field.key] || ""} placeholder={field.placeholder} onChange={(event) => onChange(field.key, event.target.value)} /></label> : <FormField key={field.key} label={field.label} value={params[field.key] || ""} placeholder={field.placeholder} onChange={(value) => onChange(field.key, value)} />)}</div>;
}

function OperationsView({ device, devices, capabilities, commandState, userState, onCommandQueued, onConfigurationQueued, actionError }) {
  const [commandId, setCommandId] = useState("18");
  const [commandParams, setCommandParams] = useState({});
  const [advancedCommandParams, setAdvancedCommandParams] = useState("");
  const [confirmCommand, setConfirmCommand] = useState(false);
  const [userParams, setUserParams] = useState({
    "ref-user-id": "",
    "user-index": "",
    "user-id": "",
    name: "",
    "user-active": "1",
    vip: "0",
    "validity-enable": "0",
    "validity-date-dd": "",
    "validity-date-mm": "",
    "validity-date-yyyy": "",
    "user-pin": "",
    "by-pass-finger": "0",
    "by-pass-palm": "0",
    card1: "",
    card2: "",
    "user-group": "0",
  });
  const [submitting, setSubmitting] = useState("");
  const [formMessage, setFormMessage] = useState(null);

  const submitCommand = async (event) => {
    event.preventDefault();
    let extraParams = {};

    if (advancedCommandParams.trim()) {
      try {
        extraParams = JSON.parse(advancedCommandParams);
      } catch {
        setFormMessage({ tone: "error", text: "Additional command fields must be valid JSON." });
        return;
      }

      if (!extraParams || Array.isArray(extraParams) || typeof extraParams !== "object") {
        setFormMessage({ tone: "error", text: "Additional command fields must be a JSON object." });
        return;
      }
    }

    const params = Object.fromEntries(Object.entries({ ...commandParams, ...extraParams }).filter(([, value]) => value !== "" && value !== undefined));
    const validationMessage = validateCommandForm(commandId, params);

    if (validationMessage) {
      setFormMessage({ tone: "error", text: validationMessage });
      return;
    }

    if (selectedPreset?.requiresConfirmation && !confirmCommand) {
      setFormMessage({ tone: "error", text: "Confirm this destructive or disruptive device command before queueing it." });
      return;
    }

    setSubmitting("command");
    setFormMessage(null);
    try {
      await queueCommand({ device, cmdId: commandId, params });
      setFormMessage({ tone: "success", text: "Command added to the device queue." });
      onCommandQueued();
    } catch (error) {
      setFormMessage({ tone: "error", text: error.message });
    } finally {
      setSubmitting("");
    }
  };

  function setCommandType(commandValue) {
    setCommandId(commandValue);
    const defaults = Object.fromEntries((commandParameterDefinitions[commandValue] || []).filter((field) => field.options).map((field) => [field.key, field.options[0][0]]));
    setCommandParams(commandValue === "1" ? { "cred-type": "3", "finger-no": "1" } : defaults);
    setAdvancedCommandParams("");
    setConfirmCommand(false);
  }

  function setCredentialType(credentialType) {
    const nextParams = Object.fromEntries(Object.entries(commandParams).filter(([key]) => !["card", "finger-no", "palm-no"].includes(key)));
    nextParams["cred-type"] = credentialType;

    if (["1", "2"].includes(credentialType)) nextParams.card = "1";
    if (credentialType === "3") nextParams["finger-no"] = "1";
    if (credentialType === "4") nextParams["palm-no"] = "1";

    setCommandParams(nextParams);
  }

  const submitUser = async (event) => {
    event.preventDefault();
    const validationMessage = validateUserForm(userParams);

    if (validationMessage) {
      setFormMessage({ tone: "error", text: validationMessage });
      return;
    }

    setSubmitting("user");
    setFormMessage(null);
    try {
      const submissionParams = Object.fromEntries(Object.entries(userParams).filter(([, value]) => value !== ""));
      await queueUserConfiguration({ device, params: submissionParams });
      setFormMessage({ tone: "success", text: "User configuration added to the queue." });
      onConfigurationQueued();
    } catch (error) {
      setFormMessage({ tone: "error", text: error.message });
    } finally {
      setSubmitting("");
    }
  };

  const selectedPreset = commandPresets.find((preset) => preset.id === commandId);
  const lastEnrollment = commandState?.lastEnrollment || null;
  const deviceRecord = devices.find((knownDevice) => knownDevice.deviceType === device.deviceType && knownDevice.serialNo === device.serialNo);
  const lastDeviceSeenAt = deviceRecord?.lastSeenAt ? Date.parse(deviceRecord.lastSeenAt) : 0;
  const deviceRequestAge = lastDeviceSeenAt ? Date.now() - lastDeviceSeenAt : Number.POSITIVE_INFINITY;
  const pendingCommandCount = (commandState?.queued || 0) + (commandState?.inFlight ? 1 : 0);
  const devicePollingStale = Boolean(pendingCommandCount && (deviceRequestAge > 30000 || !["poll", "get-command", "update-command"].includes(deviceRecord?.lastRequestType)));

  async function releaseStuckCommand() {
    if (!commandState?.inFlight) return;

    setSubmitting("recover");
    setFormMessage(null);

    try {
      await recoverCommand({ device, operationId: commandState.inFlight.id });
      setFormMessage({ tone: "info", text: `Command #${commandState.inFlight.id} was released as failed. Restart/resume device polling before retrying it.` });
      onCommandQueued();
    } catch (error) {
      setFormMessage({ tone: "error", text: error.message });
    } finally {
      setSubmitting("");
    }
  }

  function loadFailedEnrollment() {
    setCommandId("1");
    setCommandParams({ ...(lastEnrollment?.params || {}) });
    setFormMessage({ tone: "info", text: "Failed enrollment loaded. Adjust the count or credential type, then queue it again." });
  }

  return (
    <div className="view-stack">
      <SectionHeading eyebrow="Device operations" title="Queue work for the controller" detail={`${capabilities?.capabilities?.commands?.length || "--"} commands · ${capabilities?.capabilities?.configurations?.length || "--"} configuration profiles · delivered on the next poll`} action={<span className="local-only"><ShieldAlert size={13} /> Local admin only</span>} />
      {(actionError || formMessage) && <div className={`notice notice--${formMessage?.tone || "error"}`}>{formMessage?.tone === "success" ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}<span>{formMessage?.text || actionError}</span>{formMessage && <button type="button" onClick={() => setFormMessage(null)}><X size={14} /></button>}</div>}
      {devicePollingStale && <div className="notice notice--info device-poll-warning"><WifiOff size={16} /><span>{commandState.inFlight ? `Command #${commandState.inFlight.cmdId} is in flight and awaiting acknowledgement. ` : `${commandState.queued} command${commandState.queued === 1 ? " is" : "s are"} waiting locally. `}The device last contacted the server {deviceRecord?.lastSeenAt ? `at ${formatKnownUserDate(deviceRecord.lastSeenAt)}` : "without a recorded poll"} via {deviceRecord?.lastRequestType || "unknown request"}; it must resume <code>/poll</code> requests before command processing can continue.</span>{commandState.inFlight && <button className="button button--compact" type="button" onClick={releaseStuckCommand} disabled={submitting === "recover"}>{submitting === "recover" ? "Releasing..." : "Release stuck command"}</button>}</div>}
      <div className="operation-grid">
        <QueueStatus title="Command queue" icon={Command} state={commandState} type="command" />
        <QueueStatus title="User configuration" icon={Users} state={userState} type="configuration" />
      </div>
      <div className="forms-grid">
        <section className="panel form-panel"><div className="panel-heading"><div><span className="eyebrow">Command pipeline</span><h3>Send a device command</h3></div><Terminal size={17} className="panel-icon" /></div><form onSubmit={submitCommand}><label className="field-label">Command<select value={commandId} onChange={(event) => setCommandType(event.target.value)}>{commandPresets.map((preset) => <option key={preset.id} value={preset.id}>{preset.id} · {preset.label}</option>)}</select></label><div className="user-command-meta"><span>{selectedPreset?.description}</span><span className={`risk-pill risk-pill--${selectedPreset?.risk}`}>{selectedPreset?.risk || "standard"}</span></div>{lastEnrollment && <EnrollmentResult operation={lastEnrollment} onLoadRetry={lastEnrollment.state === "failed" ? loadFailedEnrollment : undefined} />}{commandId === "1" ? <div className="form-fields form-fields--two"><FormSelect label="Enrollment type (cred-type)" value={commandParams["cred-type"] || "3"} options={enrollmentCredentialTypes.map((type) => [type.value, `${type.value} · ${type.label}`])} onChange={setCredentialType} /><FormField label="User ID (user-id)" value={commandParams["user-id"] || ""} placeholder="Up to 15 chars" onChange={(value) => setCommandParams({ ...commandParams, "user-id": value })} />{(() => { const selectedType = enrollmentCredentialTypes.find((type) => type.value === (commandParams["cred-type"] || "3")); return <FormField label={selectedType?.fieldLabel || "Enrollment count"} value={commandParams[selectedType?.field] || "1"} placeholder="1 - 10" onChange={(value) => setCommandParams({ ...commandParams, [selectedType?.field]: value })} />; })()}</div> : <CommandParameterFields commandId={commandId} params={commandParams} onChange={(key, value) => setCommandParams({ ...commandParams, [key]: value })} />}<label className="field-label"><span>Additional protocol fields (JSON)</span><textarea value={advancedCommandParams} placeholder='{"data-1":"template-or-vendor-field"}' onChange={(event) => setAdvancedCommandParams(event.target.value)} /></label>{selectedPreset?.requiresConfirmation && <label className="confirm-check"><input type="checkbox" checked={confirmCommand} onChange={(event) => setConfirmCommand(event.target.checked)} /> <span>I understand this command may alter access, door, firmware, alarm, or device state.</span></label>}<button className={`button ${selectedPreset?.requiresConfirmation ? "button--danger" : "button--primary"}`} type="submit" disabled={submitting === "command"}><Send size={15} />{submitting === "command" ? "Queueing..." : "Queue command"}</button></form></section>
        <section className="panel form-panel"><div className="panel-heading"><div><span className="eyebrow">User registry</span><h3>Queue a user profile</h3></div><UserRound size={17} className="panel-icon" /></div><form onSubmit={submitUser}><div className="form-fields form-fields--two"><FormField label="Reference user ID" value={userParams["ref-user-id"]} placeholder="8 digits" onChange={(value) => setUserParams({ ...userParams, "ref-user-id": value })} /><FormField label="User index" value={userParams["user-index"]} placeholder="Device index" onChange={(value) => setUserParams({ ...userParams, "user-index": value })} /><FormField label="User ID" value={userParams["user-id"]} placeholder="Up to 15 chars" onChange={(value) => setUserParams({ ...userParams, "user-id": value })} /><FormField label="Name" value={userParams.name} placeholder="Display name" onChange={(value) => setUserParams({ ...userParams, name: value })} /><FormSelect label="User active" value={userParams["user-active"]} options={[["1", "Active"], ["0", "Inactive"]]} onChange={(value) => setUserParams({ ...userParams, "user-active": value })} /><FormSelect label="VIP" value={userParams.vip} options={[["0", "No"], ["1", "Yes"]]} onChange={(value) => setUserParams({ ...userParams, vip: value })} /><FormSelect label="Validity enabled" value={userParams["validity-enable"]} options={[["0", "Disabled"], ["1", "Enabled"]]} onChange={(value) => setUserParams({ ...userParams, "validity-enable": value })} /><FormField label="End date DD" value={userParams["validity-date-dd"]} placeholder="DD" onChange={(value) => setUserParams({ ...userParams, "validity-date-dd": value })} /><FormField label="End date MM" value={userParams["validity-date-mm"]} placeholder="MM" onChange={(value) => setUserParams({ ...userParams, "validity-date-mm": value })} /><FormField label="End date YYYY" value={userParams["validity-date-yyyy"]} placeholder="YYYY" onChange={(value) => setUserParams({ ...userParams, "validity-date-yyyy": value })} /><FormField label="User PIN" value={userParams["user-pin"]} placeholder="1 - 6 digits" onChange={(value) => setUserParams({ ...userParams, "user-pin": value })} /><FormSelect label="Bypass finger" value={userParams["by-pass-finger"]} options={[["0", "Disabled"], ["1", "Enabled"]]} onChange={(value) => setUserParams({ ...userParams, "by-pass-finger": value })} /><FormSelect label="Bypass palm" value={userParams["by-pass-palm"]} options={[["0", "Disabled"], ["1", "Enabled"]]} onChange={(value) => setUserParams({ ...userParams, "by-pass-palm": value })} /><FormField label="Card 1" value={userParams.card1} placeholder="64-bit card value" onChange={(value) => setUserParams({ ...userParams, card1: value })} /><FormField label="Card 2" value={userParams.card2} placeholder="64-bit card value" onChange={(value) => setUserParams({ ...userParams, card2: value })} /><FormField label="User group" value={userParams["user-group"]} placeholder="0 - 999" onChange={(value) => setUserParams({ ...userParams, "user-group": value })} /></div><p className="field-help">This maps to COSEC config-id 10. Biometric templates are enrolled separately with command 1; visitor, holiday, absentee, and active-day fields are not documented for this device profile.</p><button className="button button--primary" type="submit" disabled={submitting === "user"}><Send size={15} />{submitting === "user" ? "Queueing..." : "Queue user profile"}</button></form></section>
      </div>
    </div>
  );
}

function validateUserForm(params) {
  if (!/^\d{8}$/.test(String(params["ref-user-id"] || ""))) {
    return "Reference user ID must contain exactly 8 digits.";
  }

  if (!/^\d+$/.test(String(params["user-index"] || ""))) {
    return "User index is required and must contain digits.";
  }

  if (!/^[A-Za-z0-9]{1,15}$/.test(String(params["user-id"] || ""))) {
    return "User ID is required and must be 1 to 15 letters or numbers.";
  }

  if (params["user-pin"] && !/^\d{1,6}$/.test(String(params["user-pin"]))) {
    return "User PIN must contain 1 to 6 digits.";
  }

  if (params["validity-enable"] === "1" && (!params["validity-date-dd"] || !params["validity-date-mm"] || !params["validity-date-yyyy"])) {
    return "A validity end date is required when validity is enabled.";
  }

  return "";
}

function validateEnrollmentForm(params) {
  const credentialType = String(params["cred-type"] || "");
  const selectedType = enrollmentCredentialTypes.find((type) => type.value === credentialType);

  if (!selectedType) {
    return "Select an enrollment type: Read Only Card, Smart Card, Finger, or Palm.";
  }

  if (!/^[A-Za-z0-9]{1,15}$/.test(String(params["user-id"] || ""))) {
    return "User ID is required and must be 1 to 15 letters or numbers.";
  }

  if (!/^(?:[1-9]|10)$/.test(String(params[selectedType.field] || ""))) {
    return `${selectedType.fieldLabel} must be between 1 and 10.`;
  }

  return "";
}

function EnrollmentResult({ operation, onLoadRetry }) {
  const credentialType = enrollmentCredentialTypes.find((type) => type.value === operation.params?.["cred-type"]);
  const countField = credentialType?.field;
  const requestedCount = countField ? operation.params?.[countField] : undefined;
  const returnedCount = operation.result?.params?.[countField];
  const deviceStatus = operation.result?.status ?? operation.result?.params?.status;
  const succeeded = operation.state === "succeeded";

  return <div className={`enrollment-result enrollment-result--${succeeded ? "success" : "failed"}`}><div><span className="eyebrow">Last enrollment</span><strong>{succeeded ? "Enrollment completed" : "Enrollment failed"}</strong><small>{credentialType?.label || "Credential"} · user {operation.params?.["user-id"] || "--"} · requested {requestedCount || "--"}{returnedCount !== undefined ? ` · device reported ${returnedCount}` : ""}{deviceStatus !== undefined ? ` · device status ${deviceStatus}` : ""}</small></div>{onLoadRetry && <button className="button button--compact" type="button" onClick={onLoadRetry}>Load failed retry</button>}</div>;
}

function FormField({ label, value, placeholder, onChange }) {
  return <label className="field-label">{label}<input value={value || ""} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} /></label>;
}

function FormSelect({ label, value, options, onChange }) {
  return <label className="field-label">{label}<select value={value} onChange={(event) => onChange(event.target.value)}>{options.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}</select></label>;
}

function QueueStatus({ title, icon: Icon, state, type }) {
  const inFlight = state?.inFlight;
  return <section className="queue-status"><div className="queue-status__head"><span className="queue-status__icon"><Icon size={16} /></span><div><span className="eyebrow">{type === "command" ? "Command channel" : "Config channel"}</span><h3>{title}</h3></div><span className={`queue-count ${state?.queued ? "has-items" : ""}`}>{state?.queued ?? 0}</span></div><div className="queue-status__body"><div><span>Queued</span><strong>{state?.queued ?? "--"}</strong></div><div><span>In flight</span><strong>{inFlight ? `#${inFlight.cmdId || inFlight.configId}` : "Idle"}</strong></div><div><span>Completed</span><strong>{state?.completed ?? "--"}</strong></div></div>{inFlight && <div className="in-flight"><RefreshCw className="spin" size={13} /> Awaiting device acknowledgement</div>}</section>;
}

export default function App() {
  const [device, setDevice] = useState(readStoredDevice);
  const [draftDevice, setDraftDevice] = useState(device);
  const [activeTab, setActiveTab] = useState("overview");
  const [eventPage, setEventPage] = useState(1);
  const [payload, setPayload] = useState({ events: [], eventPagination: initialEventPagination, attendanceEvents: [], commandState: null, userState: null, devices: [], capabilities: null, systemStatus: null });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [connected, setConnected] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  const sync = useCallback(async (showLoader = false) => {
    if (showLoader) setSyncing(true);
    try {
      const [eventResponse, attendanceResponse, commandResponse, userResponse, devicesResponse, capabilitiesResponse, systemStatus] = await Promise.all([
        getDeviceEvents(device, { page: eventPage, limit: EVENT_PAGE_SIZE }),
        getAttendanceEvents(device),
        getCommandState(device),
        getUserState(device),
        getDevices(),
        getDeviceCapabilities(device),
        getSystemStatus(),
      ]);
      setPayload({ events: eventResponse.events || [], eventPagination: eventResponse.pagination || initialEventPagination, attendanceEvents: attendanceResponse.events || [], commandState: commandResponse, userState: userResponse, devices: devicesResponse.devices || [], capabilities: capabilitiesResponse, systemStatus });
      setConnected(true);
      setError("");
      setLastUpdated(new Date());
    } catch (requestError) {
      setConnected(false);
      setError(requestError.message || "Unable to reach the local control API.");
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, [device, eventPage]);

  const handleRealtimeMessage = useCallback((message) => {
    if (message.device && (message.device.deviceType !== device.deviceType || message.device.serialNo !== device.serialNo)) {
      return;
    }

    const data = message.data || {};

    if (message.type === "event.created" && data.event) {
      const event = data.event;

      setPayload((current) => {
        const alreadyKnown = current.events.some((currentEvent) => eventKey(currentEvent) === eventKey(event));
        const total = alreadyKnown ? current.eventPagination.total : current.eventPagination.total + 1;

        return {
          ...current,
          events: eventPage === 1 ? mergeEvent(current.events, event).slice(0, EVENT_PAGE_SIZE) : current.events,
          eventPagination: { ...current.eventPagination, total, totalPages: Math.max(1, Math.ceil(total / current.eventPagination.pageSize)) },
          attendanceEvents: event.attendanceType ? mergeEvent(current.attendanceEvents, event) : current.attendanceEvents,
        };
      });
      setConnected(true);
      setError("");
      setLastUpdated(new Date(message.at || Date.now()));
    }

    if (message.type === "device.updated" && data.device) {
      setPayload((current) => ({ ...current, devices: mergeDevice(current.devices, data.device) }));
      setConnected(true);
      setLastUpdated(new Date(message.at || Date.now()));
    }

    if (message.type === "command.updated" && data.state) {
      setPayload((current) => ({ ...current, commandState: data.state }));
      setLastUpdated(new Date(message.at || Date.now()));
    }

    if (message.type === "configuration.updated" && data.state) {
      setPayload((current) => ({ ...current, userState: data.state }));
      setLastUpdated(new Date(message.at || Date.now()));
    }
  }, [device]);

  useEffect(() => {
    sync(true);
    return connectRealtime({
      device,
      onMessage: handleRealtimeMessage,
      onStatus: ({ state, reconnected }) => {
        setRealtimeConnected(state === "open");
        if (state === "open" && reconnected) sync(false);
      },
    });
  }, [device, handleRealtimeMessage, sync]);

  const records = useMemo(() => deriveAttendance(payload.attendanceEvents), [payload.attendanceEvents]);

  const applyDevice = () => {
    const serialNo = draftDevice.serialNo.trim();
    if (!/^[A-Za-z0-9]{1,12}$/.test(serialNo)) {
      setError("Serial number must be 1 to 12 letters or numbers.");
      return;
    }
    const nextDevice = { deviceType: draftDevice.deviceType, serialNo };
    localStorage.setItem(DEVICE_STORAGE_KEY, JSON.stringify(nextDevice));
    setEventPage(1);
    setPayload({ events: [], eventPagination: initialEventPagination, attendanceEvents: [], commandState: null, userState: null, devices: [], capabilities: null, systemStatus: null });
    setLoading(true);
    setDevice(nextDevice);
  };

  return (
    <div className="app-shell">
      <DeviceHeader device={device} draftDevice={draftDevice} devices={payload.devices} capabilities={payload.capabilities} onDraftChange={setDraftDevice} onApply={applyDevice} syncing={syncing} connected={connected} realtimeConnected={realtimeConnected} lastUpdated={lastUpdated} />
      <Navigation activeTab={activeTab} onTabChange={setActiveTab} systemStatus={payload.systemStatus} />
      <main className="main-content">
        {error && <div className="global-error"><WifiOff size={16} /><span>{error}</span><button type="button" onClick={() => sync(true)}><RefreshCw size={14} /> Retry</button></div>}
        {activeTab === "overview" && <Overview records={records} events={payload.events} loading={loading} onGoToEvents={() => setActiveTab("events")} />}
        {activeTab === "events" && <EventsView device={device} events={payload.events} eventPagination={payload.eventPagination} loading={loading || syncing} onPageChange={setEventPage} />}
        {activeTab === "users" && <UsersView device={device} capabilities={payload.capabilities} userState={payload.userState} commandState={payload.commandState} onCommandQueued={() => sync(true)} onConfigurationQueued={() => sync(true)} actionError={error} />}
        {activeTab === "operations" && <OperationsView device={device} devices={payload.devices} capabilities={payload.capabilities} commandState={payload.commandState} userState={payload.userState} onCommandQueued={() => sync(true)} onConfigurationQueued={() => sync(true)} actionError={error} />}
      </main>
      <footer className="app-footer"><span><span className="footer-dot" /> Local control plane</span><span>Auto-refresh every 10s</span><span>Device time is authoritative</span></footer>
    </div>
  );
}
