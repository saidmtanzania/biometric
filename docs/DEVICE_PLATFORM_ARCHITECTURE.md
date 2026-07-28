# Biometric Device Platform

## Goal

Build one application that manages biometric and access-control devices from multiple vendors while keeping vendor protocols behind connector adapters.

The current Matrix COSEC PUSH API implementation is the first connector. It should remain useful on its own, but it must not become the domain model for every future vendor.

## Project decisions

As of 2026-07-27, the target is:

- Initial vendors: Matrix COSEC, Hikvision, and Morpho Sigma Lite series.
- Deployment: on-premises in the device LAN.
- Organization model: one organization with multiple devices and sites as the platform grows.
- Persistence: PostgreSQL, including biometric templates and photos, protected by explicit access controls.
- First release scope: attendance/events, user and credential management, and door operations, with the full COSEC capability surface exposed through audited workflows.

Hikvision and Morpho adapters must remain pending until their exact device models, firmware versions, communication mode, and official API/SDK documentation are supplied. Their protocol behavior must not be guessed from the Matrix contract.

## Current COSEC protocol inventory

The bundled `COSEC_DEVICES_PUSH_API_GUIDE.pdf` documents a device-initiated HTTP(S) polling protocol. The device calls the server, so the server must expose a reachable URL and respond within the device's poll timeout.

Supported device types in this guide:

| Type | Device |
| --- | --- |
| `0` | Door V3 |
| `1` | PVR Door |
| `2` | Vega Controller |
| `3` | Door FMX |
| `5` | ARC DC 200 |
| `7` | ARGO |

The device sends its type and serial number with every request. The serial number is the device MAC address without colon separators.

### Device-facing endpoints

The guide documents these endpoint groups. The deployed device also uses `/matrix/...` aliases, which the current server supports.

| Endpoint | Direction | Purpose | Current coverage |
| --- | --- | --- | --- |
| `/login` | Device -> server | Establish poll interval, timeout, count, response format, and status | Implemented as text response; response format is not negotiated |
| `/poll` | Device -> server | Advertise queued command/configuration work and device connectivity | Implemented |
| `/getcmd` | Device -> server | Claim the next command for the device | Implemented |
| `/updatecmd` | Device -> server | Acknowledge command success/failure | Implemented; validation is strongest for command `1` only |
| `/getconfig` | Device -> server | Claim the next device configuration | Implemented for date/time `config-id=1` and user configuration `config-id=10` |
| `/updateconfig` | Device -> server | Acknowledge configuration success/failure | Implemented for `config-id=1` and `config-id=10` |
| `/setevent` | Device -> server | Push user, door, system, enrollment, and configuration events | Implemented for text payloads |

The guide permits plain HTTP or HTTPS, query/form arguments, and text or XML responses. The current server accepts JSON and URL-encoded forms through Express, but it only emits the documented text response format and does not verify the `Authorization` header seen in the device logs.

### Command capabilities

The COSEC command table defines command IDs `1` through `22`:

| ID | Normalized operation |
| ---: | --- |
| `1` | Enroll credential |
| `2` | Delete credential |
| `3` | Get credential |
| `4` | Set credential |
| `5` | Delete all credentials |
| `6` | Get credential count |
| `7` | Delete user |
| `8` | Get user photo |
| `9` | Set user photo |
| `10` | Clear alarm |
| `11` | Acknowledge alarm |
| `12` | Lock door |
| `13` | Unlock door |
| `14` | Normalize door |
| `15` | Open door |
| `16` | Get current event sequence number |
| `17` | Default device |
| `18` | Reboot device |
| `19` | Activate auxiliary relay |
| `20` | Deactivate auxiliary relay |
| `21` | Firmware upgrade |
| `22` | Get user count |

The platform should expose normalized operations such as `enrollCredential`, `openDoor`, `rebootDevice`, and `getUserCount`. The COSEC connector should translate those operations into command IDs and validate vendor-specific parameters.

### Configuration capabilities

The COSEC configuration table defines configuration IDs `1` through `11`:

| ID | Configuration |
| ---: | --- |
| `1` | Date and time |
| `2` | Device basic configuration |
| `3` | Function key configuration |
| `4` | Enrollment options |
| `5` | Reader parameters |
| `6` | Finger reader parameters |
| `7` | Palm reader parameters |
| `8` | Door features |
| `9` | System timers |
| `10` | User configuration |
| `11` | FTP server |

The current implementation queues and acknowledges date/time `config-id=1` and user `config-id=10`. Date/time configuration supports manual local clock values, automatic predefined or user-defined NTP synchronization, and the guide's universal timezone index. Configuration must become a versioned job with a schema per configuration type, a device capability check, and an acknowledgement state.

### Event capabilities

The event catalog currently represented in `src/services/eventService.js` covers:

- User allowed and denied events: `101`, `105`, `151`, `154`, `157`, `158`, `162`, `164`, `172`.
- Door and auxiliary events: `201`, `204`, `205`, `206`, `207`, `208`, `209`, `406`, `407`.
- Enrollment and credential events: `405`, `409`.
- Configuration and system events: `451`, `452`, `453`, `454`, `455`, `456`, `457`.

For user events, the connector must preserve the raw fields and decode the documented values:

- `field-1`: user ID.
- `field-2`: special function (`1` through `12`, `98`, or `99`).
- `field-3`: credential mask (`PIN=1`, `Card=2`, `Finger=4`, `Palm=8`, `Group=16`, `API=32`, `Face=64`, `BLE=128`).
- `field-4`: entry/exit direction where supplied.
- `field-5`: event-specific detail.

Attendance must trust explicit direction. A repeated entry must remain a repeated entry and require review; the platform must not manufacture an exit by alternating punches.

## What the current code does

The current Express server has the correct first-protocol shape, but it is still a prototype:

- Device identity is a string key made from `deviceType:serialNo`.
- Commands and configurations are held in process memory.
- Events are held in process memory and are not idempotent or durable.
- Attendance is derived from received events and is not stored as a durable session ledger.
- There is no device registry, onboarding workflow, vendor registry, or device discovery.
- There is no user directory linking one person to accounts on multiple devices.
- Admin routes are localhost-only and have no application authentication or roles.
- The server does not verify device credentials or authorization headers.
- Only COSEC text responses are implemented; XML negotiation is not implemented.
- Date/time `config-id=1` and user configuration `config-id=10` are supported by the configuration queue; the other catalogued configuration IDs remain pending.
- The command queue accepts IDs broadly, but command-specific schemas are implemented mainly for enrollment.
- Online/offline state is not persisted even though the device's login/poll cadence provides the signal.
- The frontend currently selects a device manually because there is no registry or discovery endpoint.

These are architecture gaps, not frontend gaps. Adding more pages on top of the current maps will make the system harder to migrate.

## Implemented platform slice

The current code now includes a first connector boundary:

- `src/connectors/connectorRegistry.js` registers protocol adapters.
- `src/connectors/matrixCosecPushConnector.js` describes the Matrix connector and exposes vendor-neutral capability metadata.
- `src/connectors/matrixCosecCatalog.js` catalogs all 22 commands and 11 configuration types from the guide.
- `src/services/deviceRegistryService.js` records devices observed through valid device traffic.
- `GET /admin/connectors` lists registered connectors.
- `GET /admin/devices` lists devices observed by the running process.
- `GET /admin/devices/:deviceType/:serialNo/capabilities` returns the resolved connector and device capability catalog.

When `DATABASE_URL` is configured, the registry and repositories use PostgreSQL. Without it, the registry intentionally falls back to memory for local development. Durable production onboarding still requires migrations, authentication, and database operations monitoring.

## Local PostgreSQL setup

The repository includes `docker-compose.yml` for a local PostgreSQL instance. With Docker Desktop running:

```text
docker compose up -d postgres
copy .env.example .env
npm run db:migrate
npm start
```

Set `DB_REQUIRED=true` in production. With that setting, the server refuses to start if `DATABASE_URL` is missing. For local development without Docker, leave `DB_REQUIRED=false` and the existing in-memory fallback remains available.

## Target architecture

### 1. Core domain

The core application owns vendor-neutral records:

- `Organization`, `Site`, and `User`.
- `Device` with vendor, model, protocol, serial number, site, timezone, connection state, and capabilities.
- `Credential` with user, device, type, slot, status, and vendor reference.
- `AccessEvent` with raw payload, normalized event type, user/device references, device time, server time, sequence, and idempotency key.
- `AttendanceSession` with date, user, entries, exits, breaks, status, and calculated duration.
- `DeviceOperation` with a normalized operation, parameters, queue state, attempts, acknowledgement, and audit actor.
- `DeviceConfigurationJob` with configuration type, version, payload, queue state, and device acknowledgement.
- `AuditLog` for administrative actions and device responses.

### 2. Connector contract

Each vendor/protocol adapter should implement a small contract similar to:

```text
connectorId
supports(deviceIdentity)
capabilities(device)
handleInboundRequest(requestContext)
claimOperation(device)
serializeOperation(operation, device)
recordOperationResult(device, result)
claimConfiguration(device)
recordConfigurationResult(device, result)
normalizeEvent(device, rawPayload)
```

The COSEC connector owns `/login`, `/poll`, `/getcmd`, `/updatecmd`, `/getconfig`, `/updateconfig`, `/setevent`, text/XML serialization, command IDs, configuration IDs, and event field decoding. A future vendor connector must not modify attendance, users, audit, or the frontend.

### 3. Adapter routing

Inbound device traffic should resolve a connector using the route family plus device identity. The route layer should only perform transport concerns: body parsing, request correlation, authentication, rate limiting, and response writing. It should delegate protocol decisions to the connector.

For future vendors, support both common shapes:

- Device-push connectors: devices call the platform, as COSEC does.
- Server-pull connectors: a scheduled connector polls a vendor REST API, SDK, or cloud service and feeds the same normalized event/operation pipeline.

### 4. Persistence and reliability

Move state from `Map` objects to a durable database before onboarding more than a proof-of-concept device. At minimum, event ingestion needs a unique key such as `(connector, device, sequence)` plus raw payload retention. Queue processing needs transactions, leases, retries, timeouts, and recovery after process restart.

The first production deployment should use PostgreSQL. SQLite is suitable for local development, but the multi-device server will need concurrent writes, reporting, and durable job processing.

### 5. Security and operations

- Store device credentials and vendor API tokens as secrets, never in event payloads or logs.
- Add application authentication, organization/site roles, and an audit trail before removing the localhost-only admin guard.
- Authenticate device callbacks using the configured device credentials, network allowlists, mTLS, or signed requests where the vendor supports it.
- Redact `Authorization`, passwords, FTP credentials, templates, and photo data in request logs.
- Add correlation IDs, structured logs, health checks, metrics, and dead-letter operation handling.
- Treat firmware upgrade, default device, delete-all-credentials, and door unlock as privileged operations requiring confirmation and audit.

## Delivery phases

### Phase 0: protocol contract and test fixtures

Extract the COSEC schemas into connector catalogs and fixtures. Add contract tests for all seven endpoint groups, the 22 commands, the 11 configurations, text responses, malformed input, timeouts, and event decoding. Use the real sample device payloads as fixtures.

### Phase 1: durable single-connector platform

Keep COSEC as the only connector, but introduce the device registry, persistent events, normalized operations, attendance sessions, user directory, authentication, and audit records. Migrate the current dashboard to the platform API without changing the device-facing routes.

### Phase 2: complete COSEC capability coverage

Implement all command IDs and configuration IDs behind capability-aware forms. Add device online/offline state, event rollover handling, user/credential synchronization, time configuration, door actions, firmware workflow, and operation retries.

### Phase 3: second vendor connector

Choose one additional vendor and implement it against the connector contract. The acceptance criterion is that the attendance, event, user, operations, and audit screens require no vendor-specific branching.

### Phase 4: fleet operations

Add sites, bulk operations, device groups, health monitoring, firmware campaigns, reports, exports, webhooks, and role-based administration.

## Decisions required before Phase 1

1. Which vendors and exact device models must be supported after Matrix COSEC? Include whether each vendor offers push, pull, SDK, or cloud APIs.
2. Where will the platform run: on-premises in the device LAN, a cloud server reachable by devices, or both through VPN/relay?
3. Is this one organization or a multi-tenant product with sites, roles, and separate administrators?
4. Should attendance and access control be stored in PostgreSQL from the first durable phase?
5. Which actions are in scope for the first release: attendance, user enrollment, credential sync, door control, alarms, firmware, device configuration, or all of them?
6. What are the retention and privacy rules for biometric templates, photos, event history, and audit logs?

## Recommended first code slice

Do not add more vendor-specific routes to `src/routes/index.js`. The next implementation slice should:

1. Add a `DeviceConnector` contract and a `CosecPushConnector` that wraps the current handlers.
2. Add protocol catalogs for all COSEC command/configuration/event IDs.
3. Add a normalized operation model and capability checks while retaining the current admin endpoints as a compatibility facade.
4. Add persistent storage behind repositories, beginning with devices, events, operations, and attendance sessions.
5. Add connector contract tests before implementing a second vendor.

This preserves the working device integration while creating the boundary needed for the larger fleet-management application.

## Realtime control-room channel

The device protocol remains HTTP(S) because that is what COSEC devices support. The browser control room uses a separate WebSocket channel at `/ws` for live synchronization.

The browser sends a device subscription:

```json
{
	"type": "subscribe",
	"device": {
		"deviceType": "7",
		"serialNo": "64694e36b7e7"
	}
}
```

The server publishes device-scoped messages for:

- `device.updated` when a device logs in, polls, or calls another device API.
- `event.created` when an event is accepted and persisted.
- `command.updated` when a command is queued, claimed, or acknowledged.
- `configuration.updated` when a configuration job is queued, claimed, or acknowledged.

The frontend performs one REST snapshot on startup and after reconnect, then merges these messages into the selected-device state. The periodic browser polling loop has been removed. Vite proxies `/ws` to the backend during development.