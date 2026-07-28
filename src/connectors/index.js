const registry = require("./connectorRegistry");
const matrixCosecPushConnector = require("./matrixCosecPushConnector");

registry.registerConnector(matrixCosecPushConnector);

module.exports = registry;