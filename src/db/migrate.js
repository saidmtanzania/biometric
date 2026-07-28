const fs = require("fs");
const path = require("path");
const { closeDatabase, getPool, isDatabaseConfigured } = require("./");

async function migrate() {
	if (!isDatabaseConfigured()) {
		throw new Error("DATABASE_URL is required to run database migrations.");
	}

	const client = await getPool().connect();
	const migrationDirectory = path.join(__dirname, "migrations");
	const migrationFiles = fs.readdirSync(migrationDirectory).filter((file) => file.endsWith(".sql")).sort();

	try {
		await client.query("BEGIN");
		await client.query(`
			CREATE TABLE IF NOT EXISTS schema_migrations (
				filename TEXT PRIMARY KEY,
				applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
			)
		`);

		const appliedResult = await client.query("SELECT filename FROM schema_migrations");
		const applied = new Set(appliedResult.rows.map((row) => row.filename));

		for (const filename of migrationFiles) {
			if (applied.has(filename)) {
				continue;
			}

			const sql = fs.readFileSync(path.join(migrationDirectory, filename), "utf8");
			await client.query(sql);
			await client.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [filename]);
			console.log(`[db-migrate] applied ${filename}`);
		}

		await client.query("COMMIT");
	} catch (error) {
		await client.query("ROLLBACK");
		throw error;
	} finally {
		client.release();
	}
}

if (require.main === module) {
	migrate()
		.then(async () => {
			console.log("[db-migrate] complete");
			await closeDatabase();
		})
		.catch(async (error) => {
			console.error(`[db-migrate] ${error.message}`);
			await closeDatabase();
			process.exitCode = 1;
		});
}

module.exports = { migrate };