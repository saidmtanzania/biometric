const parsedPort = Number.parseInt(process.env.PORT || "8081", 10);
const configuredCredentialType = process.env.COSEC_CREDENTIAL_TYPE;
const enrollmentCredentialType = /^[1-4]$/.test(configuredCredentialType || "") ? configuredCredentialType : undefined;

module.exports = {
	enrollmentCredentialType,
	host: process.env.HOST || "0.0.0.0",
	port: Number.isNaN(parsedPort) ? 8081 : parsedPort,
};