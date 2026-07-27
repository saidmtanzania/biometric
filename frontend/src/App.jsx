import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock3,
  Coffee,
  Command,
  Database,
  Filter,
  Fingerprint,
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
  getUserState,
  queueCommand,
  queueUserConfiguration,
} from "./api/client";
import {
  actionLabel,
  deriveAttendance,
  formatDeviceTimestamp,
  formatDuration,
} from "./api/attendance";
import { categoryLabels, commandPresets, deviceTypes } from "./api/eventCatalog";

const DEVICE_STORAGE_KEY = "biometric-control-room-device";
const REFRESH_INTERVAL = 10000;

const defaultDevice = {
  deviceType: "7",
  serialNo: "64694e36b7e7",
};

const tabs = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "events", label: "Event stream", icon: Fingerprint },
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
    "break-start": { icon: Coffee, label: "Break start", tone: "warning" },
    "break-end": { icon: Check, label: "Break end", tone: "positive" },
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

function DeviceHeader({ device, draftDevice, onDraftChange, onApply, syncing, connected, lastUpdated }) {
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
        <input value={draftDevice.serialNo} onChange={(event) => onDraftChange({ ...draftDevice, serialNo: event.target.value })} aria-label="Device serial number" placeholder="Serial number" maxLength={12} />
        <button className="button button--compact" type="button" onClick={onApply} disabled={!draftDevice.serialNo || syncing}>
          {syncing ? <RefreshCw className="spin" size={15} /> : <ChevronRight size={15} />}
          Connect
        </button>
      </div>

      <div className="topbar-meta">
        <span className="sync-status"><span className={`signal-icon ${connected ? "is-live" : ""}`}>{connected ? <Wifi size={15} /> : <WifiOff size={15} />}</span>{formatRefreshTime(lastUpdated)}</span>
        <span className="topbar-divider" />
        <span className="device-id">{device.deviceType}:{device.serialNo}</span>
      </div>
    </header>
  );
}

function Navigation({ activeTab, onTabChange }) {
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
      <span className="memory-note"><Database size={13} /> In-memory session</span>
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
  const action = event.attendanceType === "office-out" ? "out" : event.attendanceType === "office-in" ? "in" : "unknown";
  return <div className="punch-row"><EventAction action={action} /><div className="punch-row__main"><strong>User {event.userId || "--"}</strong><span>{formatDeviceTimestamp(event)}</span></div><span className="punch-seq">#{event.seqNo}</span></div>;
}

function LoadingRows({ rows = 4, compact = false }) {
  return <div className={`loading-rows ${compact ? "loading-rows--compact" : ""}`}>{Array.from({ length: rows }, (_, index) => <div className="loading-row" key={index}><span /><span /><span /></div>)}</div>;
}

function EventsView({ events, loading }) {
  const [category, setCategory] = useState("all");
  const [direction, setDirection] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedEvent, setSelectedEvent] = useState(null);

  const filteredEvents = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return [...events]
      .sort((left, right) => eventTimestampValue(right) - eventTimestampValue(left))
      .filter((event) => category === "all" || event.eventCategory === category)
      .filter((event) => direction === "all" || (direction === "in" ? event.entryExit === "0" : event.entryExit === "1"))
      .filter((event) => !normalizedQuery || [event.eventId, event.eventDescription, event.userId, event.specialFunction, event.seqNo, ...(event.credentialFlags || [])].some((value) => String(value ?? "").toLowerCase().includes(normalizedQuery)))
      .slice(0, 250);
  }, [category, direction, events, query]);

  useEffect(() => {
    if (selectedEvent && !events.includes(selectedEvent)) setSelectedEvent(null);
  }, [events, selectedEvent]);

  return (
    <div className="view-stack">
      <SectionHeading eyebrow="Event telemetry" title="Everything the controller reports" detail={`${events.length} received events · newest first`} action={<span className="live-badge"><span /> Live polling</span>} />
      <section className="panel event-panel">
        <div className="filter-bar">
          <label className="search-box"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search user, event, sequence..." /></label>
          <label className="select-control"><Filter size={14} /><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">All categories</option>{Object.entries(categoryLabels).filter(([key]) => key !== "unknown").map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label className="select-control"><SlidersHorizontal size={14} /><select value={direction} onChange={(event) => setDirection(event.target.value)}><option value="all">Any direction</option><option value="in">Entry</option><option value="out">Exit</option></select></label>
          <span className="filter-result">{filteredEvents.length} shown</span>
        </div>
        <div className="event-layout">
          <div className="table-scroll event-table-scroll">
            {loading && !events.length ? <LoadingRows rows={8} /> : filteredEvents.length ? <table className="data-table event-table"><thead><tr><th>Event</th><th>User</th><th>Device time</th><th>Action</th><th>Credential</th><th>Seq</th></tr></thead><tbody>
              {filteredEvents.map((event) => <tr className={selectedEvent === event ? "is-selected" : ""} key={`${event.seqNo}-${event.receivedAt}`} onClick={() => setSelectedEvent(event)}><td><div className="event-name"><span className={`event-id event-id--${event.eventCategory}`}>{event.eventId}</span><div><strong>{event.eventDescription}</strong><small>{categoryLabels[event.eventCategory] || event.eventCategory}</small></div></div></td><td className="mono-cell">{event.userId || "--"}</td><td className="mono-cell">{formatDeviceTimestamp(event)}</td><td><EventAction action={event.entryExit === "0" ? "in" : event.entryExit === "1" ? "out" : "unknown"} /></td><td><span className="credential-list">{event.credentialFlags?.length ? event.credentialFlags.join(" + ") : "--"}</span></td><td className="mono-cell seq-cell">#{event.seqNo}</td></tr>)}
            </tbody></table> : <EmptyState icon={Search} title="No matching events" detail="Try widening the filters or wait for another device signal." />}
          </div>
          <EventInspector event={selectedEvent} />
        </div>
      </section>
    </div>
  );
}

function EventInspector({ event }) {
  if (!event) return <aside className="inspector inspector--empty"><Fingerprint size={26} /><strong>Select an event</strong><span>Choose a row to inspect its raw fields and decoded values.</span></aside>;
  return <aside className="inspector"><div className="inspector__header"><div><span className="eyebrow">Event detail</span><h3>{event.eventDescription}</h3></div><span className="event-id event-id--large">{event.eventId}</span></div><div className="inspector__time"><Clock3 size={15} /> {formatDeviceTimestamp(event)} <span>seq #{event.seqNo}</span></div><div className="detail-grid"><Detail label="User ID" value={event.userId || "Not supplied"} /><Detail label="Category" value={categoryLabels[event.eventCategory] || event.eventCategory} /><Detail label="Special function" value={`${event.specialFunction} (${event.specialFunctionCode ?? "--"})`} /><Detail label="Credential" value={event.credentialFlags?.join(" + ") || "Not supplied"} /><Detail label="Entry / exit" value={event.entryExit === "0" ? "Entry" : event.entryExit === "1" ? "Exit" : "Not supplied"} /><Detail label="Server received" value={event.receivedAt ? new Date(event.receivedAt).toLocaleTimeString() : "--"} /></div><div className="raw-fields"><span className="eyebrow">Raw event fields</span>{["field-1", "field-2", "field-3", "field-4", "field-5"].map((field) => <div className="raw-field" key={field}><span>{field}</span><code>{event.fields?.[field] === "" ? "empty" : event.fields?.[field] ?? "not supplied"}</code></div>)}</div></aside>;
}

function Detail({ label, value }) {
  return <div className="detail-item"><span>{label}</span><strong>{value}</strong></div>;
}

function OperationsView({ device, commandState, userState, onCommandQueued, onConfigurationQueued, actionError }) {
  const [commandId, setCommandId] = useState("18");
  const [commandParams, setCommandParams] = useState({});
  const [userParams, setUserParams] = useState({ "ref-user-id": "", "user-index": "", "user-id": "", name: "" });
  const [submitting, setSubmitting] = useState("");
  const [formMessage, setFormMessage] = useState(null);

  const submitCommand = async (event) => {
    event.preventDefault();
    setSubmitting("command");
    setFormMessage(null);
    try {
      await queueCommand({ device, cmdId: commandId, params: commandParams });
      setFormMessage({ tone: "success", text: "Command added to the device queue." });
      onCommandQueued();
    } catch (error) {
      setFormMessage({ tone: "error", text: error.message });
    } finally {
      setSubmitting("");
    }
  };

  const submitUser = async (event) => {
    event.preventDefault();
    setSubmitting("user");
    setFormMessage(null);
    try {
      await queueUserConfiguration({ device, params: userParams });
      setFormMessage({ tone: "success", text: "User configuration added to the queue." });
      onConfigurationQueued();
    } catch (error) {
      setFormMessage({ tone: "error", text: error.message });
    } finally {
      setSubmitting("");
    }
  };

  const selectedPreset = commandPresets.find((preset) => preset.id === commandId);

  return (
    <div className="view-stack">
      <SectionHeading eyebrow="Device operations" title="Queue work for the controller" detail="Commands are delivered on the device's next poll cycle." action={<span className="local-only"><ShieldAlert size={13} /> Local admin only</span>} />
      {(actionError || formMessage) && <div className={`notice notice--${formMessage?.tone || "error"}`}>{formMessage?.tone === "success" ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}<span>{formMessage?.text || actionError}</span>{formMessage && <button type="button" onClick={() => setFormMessage(null)}><X size={14} /></button>}</div>}
      <div className="operation-grid">
        <QueueStatus title="Command queue" icon={Command} state={commandState} type="command" />
        <QueueStatus title="User configuration" icon={Users} state={userState} type="configuration" />
      </div>
      <div className="forms-grid">
        <section className="panel form-panel"><div className="panel-heading"><div><span className="eyebrow">Command pipeline</span><h3>Send a device command</h3></div><Terminal size={17} className="panel-icon" /></div><form onSubmit={submitCommand}><label className="field-label">Command<select value={commandId} onChange={(event) => { setCommandId(event.target.value); setCommandParams({}); }}>{commandPresets.map((preset) => <option key={preset.id} value={preset.id}>{preset.id} · {preset.label}</option>)}</select></label><p className="field-help">{selectedPreset?.description}</p>{commandId === "1" && <div className="form-fields"><FormField label="Credential type" value={commandParams["cred-type"] || ""} placeholder="1 - 4" onChange={(value) => setCommandParams({ ...commandParams, "cred-type": value })} /><FormField label="User ID" value={commandParams["user-id"] || ""} placeholder="e.g. 00000005" onChange={(value) => setCommandParams({ ...commandParams, "user-id": value })} /><FormField label="Finger no." value={commandParams["finger-no"] || ""} placeholder="1 - 10" onChange={(value) => setCommandParams({ ...commandParams, "finger-no": value })} /></div>}<button className="button button--primary" type="submit" disabled={submitting === "command"}><Send size={15} />{submitting === "command" ? "Queueing..." : "Queue command"}</button></form></section>
        <section className="panel form-panel"><div className="panel-heading"><div><span className="eyebrow">User registry</span><h3>Queue a user profile</h3></div><UserRound size={17} className="panel-icon" /></div><form onSubmit={submitUser}><div className="form-fields form-fields--two"><FormField label="Reference user ID" value={userParams["ref-user-id"]} placeholder="8 digits" onChange={(value) => setUserParams({ ...userParams, "ref-user-id": value })} /><FormField label="User index" value={userParams["user-index"]} placeholder="Device index" onChange={(value) => setUserParams({ ...userParams, "user-index": value })} /><FormField label="User ID" value={userParams["user-id"]} placeholder="Up to 15 chars" onChange={(value) => setUserParams({ ...userParams, "user-id": value })} /><FormField label="Name" value={userParams.name} placeholder="Display name" onChange={(value) => setUserParams({ ...userParams, name: value })} /></div><p className="field-help">The backend requires reference ID, index, and user ID. Additional enrollment fields can be added after this first profile.</p><button className="button button--primary" type="submit" disabled={submitting === "user"}><Send size={15} />{submitting === "user" ? "Queueing..." : "Queue user profile"}</button></form></section>
      </div>
    </div>
  );
}

function FormField({ label, value, placeholder, onChange }) {
  return <label className="field-label">{label}<input value={value || ""} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} /></label>;
}

function QueueStatus({ title, icon: Icon, state, type }) {
  const inFlight = state?.inFlight;
  return <section className="queue-status"><div className="queue-status__head"><span className="queue-status__icon"><Icon size={16} /></span><div><span className="eyebrow">{type === "command" ? "Command channel" : "Config channel"}</span><h3>{title}</h3></div><span className={`queue-count ${state?.queued ? "has-items" : ""}`}>{state?.queued ?? 0}</span></div><div className="queue-status__body"><div><span>Queued</span><strong>{state?.queued ?? "--"}</strong></div><div><span>In flight</span><strong>{inFlight ? `#${inFlight.cmdId || inFlight.configId}` : "Idle"}</strong></div><div><span>Completed</span><strong>{state?.completed ?? "--"}</strong></div></div>{inFlight && <div className="in-flight"><RefreshCw className="spin" size={13} /> Awaiting device acknowledgement</div>}</section>;
}

export default function App() {
  const [device, setDevice] = useState(readStoredDevice);
  const [draftDevice, setDraftDevice] = useState(device);
  const [activeTab, setActiveTab] = useState("overview");
  const [payload, setPayload] = useState({ events: [], attendanceEvents: [], commandState: null, userState: null });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  const sync = useCallback(async (showLoader = false) => {
    if (showLoader) setSyncing(true);
    try {
      const [eventResponse, attendanceResponse, commandResponse, userResponse] = await Promise.all([
        getDeviceEvents(device),
        getAttendanceEvents(device),
        getCommandState(device),
        getUserState(device),
      ]);
      setPayload({ events: eventResponse.events || [], attendanceEvents: attendanceResponse.events || [], commandState: commandResponse, userState: userResponse });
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
  }, [device]);

  useEffect(() => {
    sync(true);
    const interval = window.setInterval(() => sync(false), REFRESH_INTERVAL);
    return () => window.clearInterval(interval);
  }, [sync]);

  const records = useMemo(() => deriveAttendance(payload.attendanceEvents), [payload.attendanceEvents]);

  const applyDevice = () => {
    const serialNo = draftDevice.serialNo.trim();
    if (!/^[A-Za-z0-9]{1,12}$/.test(serialNo)) {
      setError("Serial number must be 1 to 12 letters or numbers.");
      return;
    }
    const nextDevice = { deviceType: draftDevice.deviceType, serialNo };
    localStorage.setItem(DEVICE_STORAGE_KEY, JSON.stringify(nextDevice));
    setPayload({ events: [], attendanceEvents: [], commandState: null, userState: null });
    setLoading(true);
    setDevice(nextDevice);
  };

  return (
    <div className="app-shell">
      <DeviceHeader device={device} draftDevice={draftDevice} onDraftChange={setDraftDevice} onApply={applyDevice} syncing={syncing} connected={connected} lastUpdated={lastUpdated} />
      <Navigation activeTab={activeTab} onTabChange={setActiveTab} />
      <main className="main-content">
        {error && <div className="global-error"><WifiOff size={16} /><span>{error}</span><button type="button" onClick={() => sync(true)}><RefreshCw size={14} /> Retry</button></div>}
        {activeTab === "overview" && <Overview records={records} events={payload.events} loading={loading} onGoToEvents={() => setActiveTab("events")} />}
        {activeTab === "events" && <EventsView events={payload.events} loading={loading} />}
        {activeTab === "operations" && <OperationsView device={device} commandState={payload.commandState} userState={payload.userState} onCommandQueued={() => sync(true)} onConfigurationQueued={() => sync(true)} actionError={error} />}
      </main>
      <footer className="app-footer"><span><span className="footer-dot" /> Local control plane</span><span>Auto-refresh every 10s</span><span>Device time is authoritative</span></footer>
    </div>
  );
}
