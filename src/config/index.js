require("dotenv").config();

const parsedPort = Number.parseInt(process.env.PORT || "8081", 10);
const configuredCredentialType = process.env.COSEC_CREDENTIAL_TYPE;
const enrollmentCredentialType = /^[1-4]$/.test(configuredCredentialType || "") ? configuredCredentialType : undefined;
const databaseUrl = process.env.DATABASE_URL?.trim() || undefined;
const databasePoolMax = Number.parseInt(process.env.DATABASE_POOL_MAX || "10", 10);

module.exports = {
	databasePoolMax: Number.isNaN(databasePoolMax) ? 10 : databasePoolMax,
	databaseRequired: process.env.DB_REQUIRED === "true",
	databaseSsl: process.env.DATABASE_SSL === "true",
	databaseUrl,
	enrollmentCredentialType,
	host: process.env.HOST || "0.0.0.0",
	port: Number.isNaN(parsedPort) ? 8081 : parsedPort,
};