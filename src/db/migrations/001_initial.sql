CREATE TABLE IF NOT EXISTS devices (
	id BIGSERIAL PRIMARY KEY,
	device_type TEXT NOT NULL,
	serial_no TEXT NOT NULL,
	connector_id TEXT NOT NULL DEFAULT 'unknown',
	vendor TEXT NOT NULL DEFAULT 'unknown',
	protocol TEXT NOT NULL DEFAULT 'unknown',
	first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	last_request_type TEXT,
	metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	UNIQUE (device_type, serial_no)
);

CREATE TABLE IF NOT EXISTS platform_users (
	id BIGSERIAL PRIMARY KEY,
	external_user_id TEXT NOT NULL UNIQUE,
	display_name TEXT,
	ref_user_id TEXT,
	metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS device_users (
	id BIGSERIAL PRIMARY KEY,
	device_id BIGINT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
	platform_user_id BIGINT REFERENCES platform_users(id) ON DELETE SET NULL,
	device_user_id TEXT NOT NULL,
	device_user_index TEXT,
	profile JSONB NOT NULL DEFAULT '{}'::JSONB,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	UNIQUE (device_id, device_user_id)
);

CREATE TABLE IF NOT EXISTS credentials (
	id BIGSERIAL PRIMARY KEY,
	device_id BIGINT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
	platform_user_id BIGINT REFERENCES platform_users(id) ON DELETE SET NULL,
	device_user_id TEXT NOT NULL,
	credential_type TEXT NOT NULL,
	credential_slot TEXT,
	template_format TEXT,
	template_data BYTEA,
	status TEXT NOT NULL DEFAULT 'active',
	metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS access_events (
	id BIGSERIAL PRIMARY KEY,
	device_id BIGINT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
	sequence_no INTEGER NOT NULL,
	event_id INTEGER NOT NULL,
	event_description TEXT NOT NULL,
	event_category TEXT NOT NULL,
	device_date DATE NOT NULL,
	device_time TIME NOT NULL,
	device_timestamp TIMESTAMP NOT NULL,
	user_id TEXT,
	special_function_code TEXT,
	special_function TEXT,
	credential_flags JSONB NOT NULL DEFAULT '[]'::JSONB,
	entry_exit TEXT,
	attendance_type TEXT,
	fields JSONB NOT NULL DEFAULT '{}'::JSONB,
	raw_payload JSONB NOT NULL DEFAULT '{}'::JSONB,
	dedupe_key TEXT NOT NULL UNIQUE,
	received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendance_sessions (
	id BIGSERIAL PRIMARY KEY,
	device_id BIGINT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
	platform_user_id BIGINT REFERENCES platform_users(id) ON DELETE SET NULL,
	user_id TEXT NOT NULL,
	work_date DATE NOT NULL,
	status TEXT NOT NULL DEFAULT 'unknown',
	clock_in TIMESTAMP,
	clock_out TIMESTAMP,
	breaks JSONB NOT NULL DEFAULT '[]'::JSONB,
	worked_minutes INTEGER,
	overtime_minutes INTEGER,
	issue TEXT,
	source_event_ids JSONB NOT NULL DEFAULT '[]'::JSONB,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	UNIQUE (device_id, user_id, work_date)
);

CREATE TABLE IF NOT EXISTS device_operations (
	id BIGSERIAL PRIMARY KEY,
	device_id BIGINT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
	operation_key TEXT NOT NULL,
	protocol_command_id TEXT NOT NULL,
	params JSONB NOT NULL DEFAULT '{}'::JSONB,
	state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'in-flight', 'succeeded', 'failed')),
	attempts INTEGER NOT NULL DEFAULT 0,
	queued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	claimed_at TIMESTAMPTZ,
	completed_at TIMESTAMPTZ,
	result JSONB,
	UNIQUE (device_id, operation_key, params)
);

CREATE TABLE IF NOT EXISTS device_configuration_jobs (
	id BIGSERIAL PRIMARY KEY,
	device_id BIGINT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
	configuration_key TEXT NOT NULL,
	protocol_config_id TEXT NOT NULL,
	params JSONB NOT NULL DEFAULT '{}'::JSONB,
	state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'in-flight', 'succeeded', 'failed')),
	attempts INTEGER NOT NULL DEFAULT 0,
	queued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	claimed_at TIMESTAMPTZ,
	completed_at TIMESTAMPTZ,
	result JSONB,
	UNIQUE (device_id, configuration_key, params)
);

CREATE TABLE IF NOT EXISTS audit_logs (
	id BIGSERIAL PRIMARY KEY,
	actor_type TEXT NOT NULL,
	actor_id TEXT,
	device_id BIGINT REFERENCES devices(id) ON DELETE SET NULL,
	action TEXT NOT NULL,
	details JSONB NOT NULL DEFAULT '{}'::JSONB,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_devices_last_seen ON devices (last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_access_events_device_time ON access_events (device_id, device_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_access_events_user_time ON access_events (user_id, device_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_sessions_date ON attendance_sessions (work_date DESC, user_id);
CREATE INDEX IF NOT EXISTS idx_device_operations_queue ON device_operations (device_id, state, queued_at);
CREATE INDEX IF NOT EXISTS idx_configuration_jobs_queue ON device_configuration_jobs (device_id, state, queued_at);