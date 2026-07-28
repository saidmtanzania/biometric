ALTER TABLE device_operations
DROP CONSTRAINT IF EXISTS device_operations_device_id_operation_key_params_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_device_operations_active_dedupe
ON device_operations (device_id, operation_key, params)
WHERE state IN ('queued', 'in-flight');

ALTER TABLE device_configuration_jobs
DROP CONSTRAINT IF EXISTS device_configuration_jobs_device_id_configuration_key_params_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_device_configuration_jobs_active_dedupe
ON device_configuration_jobs (device_id, configuration_key, params)
WHERE state IN ('queued', 'in-flight');