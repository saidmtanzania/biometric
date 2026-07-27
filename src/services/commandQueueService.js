const commandQueues = new Map();
const inFlightCommands = new Map();
const completedCommands = [];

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

function queueCommand(deviceIdentity, command) {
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

function hasQueuedCommand(deviceIdentity) {
	return getQueue(deviceIdentity).length > 0;
}

function takeNextCommand(deviceIdentity) {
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

function completeCommand(deviceIdentity, result) {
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

function getState(deviceIdentity) {
	const deviceKey = getDeviceKey(deviceIdentity);

	return {
		deviceType: deviceIdentity.deviceType,
		serialNo: deviceIdentity.serialNo,
		queued: getQueue(deviceIdentity).length,
		inFlight: inFlightCommands.get(deviceKey) || null,
		completed: completedCommands.filter((command) => command.deviceType === deviceIdentity.deviceType && command.serialNo === deviceIdentity.serialNo).length,
	};
}

module.exports = {
	completeCommand,
	getDeviceKey,
	getState,
	hasQueuedCommand,
	queueCommand,
	takeNextCommand,
};