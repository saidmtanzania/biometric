ALTER TABLE device_operations
ADD COLUMN IF NOT EXISTS params_hash TEXT;

UPDATE device_operations
SET params_hash = md5(params::text)
WHERE params_hash IS NULL;

ALTER TABLE device_operations
ALTER COLUMN params_hash SET NOT NULL;

ALTER TABLE device_operations
DROP CONSTRAINT IF EXISTS device_operations_device_id_operation_key_params_key;

DROP INDEX IF EXISTS idx_device_operations_active_dedupe;

CREATE UNIQUE INDEX IF NOT EXISTS idx_device_operations_active_hash_dedupe
ON device_operations (device_id, operation_key, params_hash)
WHERE state IN ('queued', 'in-flight');

ALTER TABLE device_configuration_jobs
ADD COLUMN IF NOT EXISTS params_hash TEXT;

UPDATE device_configuration_jobs
SET params_hash = md5(params::text)
WHERE params_hash IS NULL;

ALTER TABLE device_configuration_jobs
ALTER COLUMN params_hash SET NOT NULL;

ALTER TABLE device_configuration_jobs
DROP CONSTRAINT IF EXISTS device_configuration_jobs_device_id_configuration_key_params_key;

DROP INDEX IF EXISTS idx_device_configuration_jobs_active_dedupe;

CREATE UNIQUE INDEX IF NOT EXISTS idx_device_configuration_jobs_active_hash_dedupe
ON device_configuration_jobs (device_id, configuration_key, params_hash)
WHERE state IN ('queued', 'in-flight');
