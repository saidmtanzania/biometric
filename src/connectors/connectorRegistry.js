const connectors = new Map();

function registerConnector(connector) {
	if (!connector || typeof connector.id !== "string" || typeof connector.supports !== "function" || typeof connector.getCapabilities !== "function") {
		throw new TypeError("A connector must define id, supports(), and getCapabilities().");
	}

	if (connectors.has(connector.id)) {
		throw new Error(`Connector already registered: ${connector.id}`);
	}

	connectors.set(connector.id, connector);
	return connector;
}

function getConnector(connectorId) {
	return connectors.get(connectorId);
}

function resolveConnector(deviceIdentity) {
	return [...connectors.values()].find((connector) => connector.supports(deviceIdentity));
}

function listConnectors() {
	return [...connectors.values()].map(({ id, vendor, protocol, displayName }) => ({ id, vendor, protocol, displayName }));
}

module.exports = {
	getConnector,
	listConnectors,
	registerConnector,
	resolveConnector,
};