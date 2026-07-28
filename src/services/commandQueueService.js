const commandQueues = new Map();
const inFlightCommands = new Map();
const completedCommands = [];
const { isDatabaseConfigured } = require("../db");
const operationRepository = require("../repositories/operationRepository");

function getDeviceKey({ deviceType, serialNo }) {
	return `${deviceType}:${serialNo}`;
}

function getQueue(deviceIdentity) {
	const deviceKey = getDeviceKey(deviceIdentity);

	if (!commandQueues.has(deviceKey)) {
		commandQueues.set(deviceKey, []);
	}

	return commandQueues.get(deviceKey);
}

function sameCommand(leftCommand, rightCommand) {
	return leftCommand.cmdId === rightCommand.cmdId && JSON.stringify(leftCommand.params || {}) === JSON.stringify(rightCommand.params || {});
}

async function queueCommand(deviceIdentity, command) {
	if (isDatabaseConfigured()) {
		return operationRepository.queueOperation(deviceIdentity, command);
	}

	const deviceKey = getDeviceKey(deviceIdentity);
	const queue = getQueue(deviceIdentity);
	const queuedCommand = {
		id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
		deviceType: deviceIdentity.deviceType,
		serialNo: deviceIdentity.serialNo,
		cmdId: String(command.cmdId || "18"),
		params: command.params || {},
		queuedAt: new Date().toISOString(),
	};

	const existingCommand = queue.find((queuedItem) => sameCommand(queuedItem, queuedCommand)) || (sameCommand(inFlightCommands.get(deviceKey) || {}, queuedCommand) ? inFlightCommands.get(deviceKey) : null);

	if (existingCommand) {
		return {
			command: existingCommand,
			deduped: true,
			queueDepth: queue.length,
		};
	}

	queue.push(queuedCommand);

	return {
		command: queuedCommand,
		deduped: false,
		queueDepth: queue.length,
	};
}

async function hasQueuedCommand(deviceIdentity) {
	if (isDatabaseConfigured()) {
		return operationRepository.hasQueuedOperation(deviceIdentity);
	}

	return getQueue(deviceIdentity).length > 0;
}

async function takeNextCommand(deviceIdentity) {
	if (isDatabaseConfigured()) {
		return operationRepository.claimNextOperation(deviceIdentity);
	}

	const deviceKey = getDeviceKey(deviceIdentity);
	const command = getQueue(deviceIdentity).shift();

	if (command) {
		inFlightCommands.set(deviceKey, {
			...command,
			sentAt: new Date().toISOString(),
		});
	}

	return inFlightCommands.get(deviceKey);
}

async function completeCommand(deviceIdentity, result) {
	if (isDatabaseConfigured()) {
		return operationRepository.completeOperation(deviceIdentity, result.cmdId, result);
	}

	const deviceKey = getDeviceKey(deviceIdentity);
	const command = inFlightCommands.get(deviceKey);

	if (!command) {
		return undefined;
	}

	const completedCommand = {
		...command,
		completedAt: new Date().toISOString(),
		result,
	};

	inFlightCommands.delete(deviceKey);
	completedCommands.push(completedCommand);

	return completedCommand;
}

async function recoverCommand(deviceIdentity, operationId) {
	if (isDatabaseConfigured()) {
		return operationRepository.recoverInFlightOperation(deviceIdentity, operationId);
	}

	const deviceKey = getDeviceKey(deviceIdentity);
	const command = inFlightCommands.get(deviceKey);

	if (!command || String(command.id) !== String(operationId)) return undefined;

	const recoveredCommand = {
		...command,
		completedAt: new Date().toISOString(),
		result: { cmdId: command.cmdId, status: "0", error: "Manually released after device acknowledgement timeout." },
	};

	inFlightCommands.delete(deviceKey);
	completedCommands.push(recoveredCommand);

	return recoveredCommand;
}

async function getState(deviceIdentity) {
	if (isDatabaseConfigured()) {
		return operationRepository.getState(deviceIdentity);
	}

	const deviceKey = getDeviceKey(deviceIdentity);
	const deviceCompletedCommands = completedCommands.filter((command) => command.deviceType === deviceIdentity.deviceType && command.serialNo === deviceIdentity.serialNo);
	const lastCompleted = [...deviceCompletedCommands]
		.filter((command) => command.deviceType === deviceIdentity.deviceType && command.serialNo === deviceIdentity.serialNo)
		.sort((left, right) => String(right.completedAt || "").localeCompare(String(left.completedAt || "")))[0] || null;
	const lastEnrollment = [...deviceCompletedCommands]
		.filter((command) => command.cmdId === "1")
		.sort((left, right) => String(right.completedAt || "").localeCompare(String(left.completedAt || "")))[0] || null;
	const userCommandIds = new Set(["1", "2", "3", "4", "5", "6", "7", "8", "9", "22"]);
	const lastUserOperation = [...deviceCompletedCommands]
		.filter((command) => userCommandIds.has(command.cmdId))
		.sort((left, right) => String(right.completedAt || "").localeCompare(String(left.completedAt || "")))[0] || null;
	const lastUserCount = [...deviceCompletedCommands]
		.filter((command) => command.cmdId === "22")
		.sort((left, right) => String(right.completedAt || "").localeCompare(String(left.completedAt || "")))[0] || null;
	const lastCredentialCount = [...deviceCompletedCommands]
		.filter((command) => command.cmdId === "6")
		.sort((left, right) => String(right.completedAt || "").localeCompare(String(left.completedAt || "")))[0] || null;

	return {
		deviceType: deviceIdentity.deviceType,
		serialNo: deviceIdentity.serialNo,
		queued: getQueue(deviceIdentity).length,
		inFlight: inFlightCommands.get(deviceKey) || null,
		completed: completedCommands.filter((command) => command.deviceType === deviceIdentity.deviceType && command.serialNo === deviceIdentity.serialNo).length,
		lastCompleted,
		lastEnrollment,
		lastUserOperation,
		lastUserCount,
		lastCredentialCount,
	};
}

module.exports = {
	completeCommand,
	getDeviceKey,
	getState,
	hasQueuedCommand,
	queueCommand,
	recoverCommand,
	takeNextCommand,
};