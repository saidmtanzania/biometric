const { Pool } = require("pg");
const { databasePoolMax, databaseRequired, databaseSsl, databaseUrl } = require("../config");

let pool;

function isDatabaseConfigured() {
	return Boolean(databaseUrl);
}

function assertDatabaseConfiguration() {
	if (databaseRequired && !databaseUrl) {
		throw new Error("DB_REQUIRED=true but DATABASE_URL is not configured.");
	}
}

function getPool() {
	if (!databaseUrl) {
		return undefined;
	}

	if (!pool) {
		pool = new Pool({
			connectionString: databaseUrl,
			max: databasePoolMax,
			ssl: databaseSsl ? { rejectUnauthorized: false } : undefined,
		});
		pool.on("error", (error) => {
			console.error(`[db-pool] ${error.message}`);
		});
	}

	return pool;
}

async function query(text, params) {
	const currentPool = getPool();

	if (!currentPool) {
		throw new Error("DATABASE_URL is not configured.");
	}

	return currentPool.query(text, params);
}

async function withTransaction(callback) {
	const currentPool = getPool();

	if (!currentPool) {
		throw new Error("DATABASE_URL is not configured.");
	}

	const client = await currentPool.connect();

	try {
		await client.query("BEGIN");
		const result = await callback(client);
		await client.query("COMMIT");
		return result;
	} catch (error) {
		await client.query("ROLLBACK");
		throw error;
	} finally {
		client.release();
	}
}

async function closeDatabase() {
	if (pool) {
		await pool.end();
		pool = undefined;
	}
}

async function getDatabaseStatus() {
	const status = {
		mode: databaseUrl ? "postgresql" : "memory",
		configured: Boolean(databaseUrl),
		required: databaseRequired,
		available: false,
		schemaReady: false,
	};

	if (!databaseUrl) {
		return status;
	}

	try {
		const result = await query("SELECT to_regclass('public.devices') AS devices_table");
		const schemaReady = Boolean(result.rows[0].devices_table);
		return schemaReady ? { ...status, available: true, schemaReady: true } : { ...status, error: "Database is connected but migrations have not run." };
	} catch (error) {
		return { ...status, error: error.message };
	}
}

module.exports = {
	closeDatabase,
	getPool,
	getDatabaseStatus,
	assertDatabaseConfiguration,
	isDatabaseConfigured,
	query,
	withTransaction,
};