const deviceTypes = Object.freeze([
	{ value: "0", label: "Door V3" },
	{ value: "1", label: "PVR Door" },
	{ value: "2", label: "Vega Controller" },
	{ value: "3", label: "Door FMX" },
	{ value: "5", label: "ARC DC 200" },
	{ value: "7", label: "ARGO" },
]);

const commandCatalog = Object.freeze([
	{ id: "1", operation: "enroll-credential", label: "Enroll credential", risk: "high" },
	{ id: "2", operation: "delete-credential", label: "Delete credential", risk: "high" },
	{ id: "3", operation: "get-credential", label: "Get credential", risk: "medium" },
	{ id: "4", operation: "set-credential", label: "Set credential", risk: "high" },
	{ id: "5", operation: "delete-all-credentials", label: "Delete all credentials", risk: "critical" },
	{ id: "6", operation: "get-credential-count", label: "Get credential count", risk: "low" },
	{ id: "7", operation: "delete-user", label: "Delete user", risk: "high" },
	{ id: "8", operation: "get-user-photo", label: "Get user photo", risk: "medium" },
	{ id: "9", operation: "set-user-photo", label: "Set user photo", risk: "high" },
	{ id: "10", operation: "clear-alarm", label: "Clear alarm", risk: "high" },
	{ id: "11", operation: "acknowledge-alarm", label: "Acknowledge alarm", risk: "medium" },
	{ id: "12", operation: "lock-door", label: "Lock door", risk: "high" },
	{ id: "13", operation: "unlock-door", label: "Unlock door", risk: "high" },
	{ id: "14", operation: "normalize-door", label: "Normalize door", risk: "medium" },
	{ id: "15", operation: "open-door", label: "Open door", risk: "critical" },
	{ id: "16", operation: "get-current-event-sequence", label: "Get current event sequence", risk: "low" },
	{ id: "17", operation: "default-device", label: "Default device", risk: "critical" },
	{ id: "18", operation: "reboot-device", label: "Reboot device", risk: "high" },
	{ id: "19", operation: "activate-aux-relay", label: "Activate auxiliary relay", risk: "high" },
	{ id: "20", operation: "deactivate-aux-relay", label: "Deactivate auxiliary relay", risk: "high" },
	{ id: "21", operation: "firmware-upgrade", label: "Firmware upgrade", risk: "critical" },
	{ id: "22", operation: "get-user-count", label: "Get user count", risk: "low" },
]);

const configurationCatalog = Object.freeze([
	{ id: "1", configuration: "date-time", label: "Date and time" },
	{ id: "2", configuration: "device-basic", label: "Device basic configuration" },
	{ id: "3", configuration: "function-keys", label: "Function key configuration" },
	{ id: "4", configuration: "enrollment-options", label: "Enrollment options" },
	{ id: "5", configuration: "reader-parameters", label: "Reader parameters" },
	{ id: "6", configuration: "finger-reader", label: "Finger reader parameters" },
	{ id: "7", configuration: "palm-reader", label: "Palm reader parameters" },
	{ id: "8", configuration: "door-features", label: "Door features" },
	{ id: "9", configuration: "system-timers", label: "System timers" },
	{ id: "10", configuration: "user", label: "User configuration" },
	{ id: "11", configuration: "ftp-server", label: "FTP server" },
]);

module.exports = {
	commandCatalog,
	configurationCatalog,
	deviceTypes,
};