const { assertDatabaseConfiguration, closeDatabase, query, isDatabaseConfigured } = require("./");

async function check() {
	assertDatabaseConfiguration();

	if (!isDatabaseConfigured()) {
		console.log("[db-check] DATABASE_URL is not configured; application will use memory mode unless DB_REQUIRED=true.");
		return;
	}

	const result = await query("SELECT NOW() AS now, to_regclass('public.devices') AS devices_table");

	if (!result.rows[0].devices_table) {
		throw new Error("Database is reachable but migrations have not run. Execute npm run db:migrate.");
	}

	console.log(`[db-check] connected and migrated at ${result.rows[0].now.toISOString()}`);
}

if (require.main === module) {
	check()
		.catch((error) => {
			console.error(`[db-check] ${error.message}`);
			process.exitCode = 1;
		})
		.finally(() => closeDatabase());
}

module.exports = { check };