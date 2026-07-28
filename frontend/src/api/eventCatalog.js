export const eventCategories = ["all", "user-allowed", "user-denied", "door", "auxiliary", "controller", "enrollment", "credential", "configuration", "system", "unknown"];

export const deviceTypes = [
  { value: "7", label: "ARGO" },
  { value: "0", label: "Door V3" },
  { value: "1", label: "PVR Door" },
  { value: "2", label: "Vega" },
  { value: "3", label: "Door FMX" },
  { value: "5", label: "ARC DC 200" },
];

export const commandPresets = [
  { id: "1", label: "Enroll credential", description: "Enroll a card, finger, or palm credential for a user.", risk: "high" },
  { id: "2", label: "Delete credential", description: "Delete a specific card, finger, or palm credential from a user.", risk: "high" },
  { id: "3", label: "Get credential", description: "Read credential data for a user from the device.", risk: "medium" },
  { id: "4", label: "Set credential", description: "Write credential data or templates for a user.", risk: "high" },
  { id: "5", label: "Delete all credentials", description: "Delete one credential type for every user on the device.", risk: "critical", requiresConfirmation: true },
  { id: "6", label: "Get credential count", description: "Read Card, Finger, or Palm count for one user.", risk: "low" },
  { id: "7", label: "Delete user", description: "Delete a user profile from the device.", risk: "high", requiresConfirmation: true },
  { id: "8", label: "Get user photo", description: "Read a user photo from the device.", risk: "medium" },
  { id: "9", label: "Set user photo", description: "Write a base64 user photo to the device.", risk: "high" },
  { id: "10", label: "Clear alarm", description: "Clear the active alarm on the device.", risk: "high" },
  { id: "11", label: "Acknowledge alarm", description: "Acknowledge the active alarm on the device.", risk: "medium" },
  { id: "12", label: "Lock door", description: "Lock the controlled door.", risk: "high", requiresConfirmation: true },
  { id: "13", label: "Unlock door", description: "Unlock the controlled door.", risk: "critical", requiresConfirmation: true },
  { id: "14", label: "Normalize door", description: "Return the door to its normalized state.", risk: "medium" },
  { id: "15", label: "Open door", description: "Open the door through relay operation.", risk: "critical", requiresConfirmation: true },
  { id: "16", label: "Get current event sequence", description: "Read the current event sequence and rollover count.", risk: "low" },
  { id: "17", label: "Default device", description: "Soft factory-default the device.", risk: "critical", requiresConfirmation: true },
  { id: "18", label: "Reboot device", description: "Restart the device.", risk: "high", requiresConfirmation: true },
  { id: "19", label: "Activate auxiliary relay", description: "Activate the auxiliary relay.", risk: "high", requiresConfirmation: true },
  { id: "20", label: "Deactivate auxiliary relay", description: "Deactivate the auxiliary relay.", risk: "high", requiresConfirmation: true },
  { id: "21", label: "Firmware upgrade", description: "Ask the device to download firmware from its configured FTP server.", risk: "critical", requiresConfirmation: true },
  { id: "22", label: "Get user count", description: "Read the total user count from the device.", risk: "low" },
];

export const commandParameterDefinitions = {
  "2": [
    { key: "user-id", label: "User ID (user-id)", placeholder: "Up to 15 chars" },
    { key: "cred-type", label: "Credential type (cred-type)", options: [["1", "1 · Card"], ["2", "2 · Finger"], ["3", "3 · Palm"]] },
  ],
  "3": [
    { key: "user-id", label: "User ID (user-id)", placeholder: "Up to 15 chars" },
    { key: "cred-type", label: "Credential type (cred-type)", options: [["1", "1 · Card"], ["2", "2 · Finger"], ["3", "3 · Palm"]] },
    { key: "finger-no", label: "Finger index (finger-no)", placeholder: "0 - 10; 0 = all" },
    { key: "card-no", label: "Card index (card-no)", placeholder: "0 - 2; 0 = all" },
    { key: "palm-no", label: "Palm index (palm-no)", placeholder: "0 - 10; 0 = all" },
  ],
  "4": [
    { key: "user-id", label: "User ID (user-id)", placeholder: "Up to 15 chars" },
    { key: "cred-type", label: "Credential type (cred-type)", options: [["1", "1 · Card"], ["2", "2 · Finger"], ["3", "3 · Palm"]] },
    { key: "finger-no", label: "Finger index (finger-no)", placeholder: "1 - 10" },
    { key: "palm-no", label: "Palm index (palm-no)", placeholder: "1 - 10" },
    { key: "card-1", label: "Card 1 value (card-1)", placeholder: "64-bit card value" },
    { key: "card-2", label: "Card 2 value (card-2)", placeholder: "64-bit card value" },
  ],
  "5": [
    { key: "cred-type", label: "Credential type (cred-type)", options: [["1", "1 · Card"], ["2", "2 · Finger"], ["3", "3 · Palm"]] },
  ],
  "6": [
    { key: "user-id", label: "User ID (user-id)", placeholder: "Up to 15 chars" },
    { key: "cred-type", label: "Credential type (cred-type)", options: [["1", "1 · Card"], ["2", "2 · Finger"], ["3", "3 · Palm"]] },
  ],
  "7": [
    { key: "user-id", label: "User ID (user-id)", placeholder: "Up to 15 chars" },
  ],
  "8": [
    { key: "user-id", label: "User ID (user-id)", placeholder: "Up to 15 chars" },
    { key: "photo-format", label: "Photo format (photo-format)", options: [["0", "0 · JPEG"], ["1", "1 · JPG"], ["2", "2 · PNG"], ["3", "3 · BMP"]] },
  ],
  "9": [
    { key: "user-id", label: "User ID (user-id)", placeholder: "Up to 15 chars" },
    { key: "photo-format", label: "Photo format (photo-format)", options: [["0", "0 · JPEG"], ["1", "1 · JPG"], ["2", "2 · PNG"], ["3", "3 · BMP"]] },
    { key: "data", label: "Photo data (data)", placeholder: "Base64 photo, max 50 KB", multiline: true },
  ],
};

export const enrollmentCredentialTypes = [
  { value: "1", label: "Read Only Card", field: "card", fieldLabel: "Card count (card)" },
  { value: "2", label: "Smart Card", field: "card", fieldLabel: "Card count (card)" },
  { value: "3", label: "Finger", field: "finger-no", fieldLabel: "Finger count (finger-no)" },
  { value: "4", label: "Palm", field: "palm-no", fieldLabel: "Palm count (palm-no)" },
];

export const credentialCountTypes = [
  { value: "1", label: "Card" },
  { value: "2", label: "Finger" },
  { value: "3", label: "Palm" },
];

export const userCommandCatalog = [
  { id: "1", label: "Enroll credential", risk: "high", description: "Enroll a finger, palm, read-only card, or smart card for a user." },
  { id: "2", label: "Delete credential", risk: "high", description: "Remove one credential slot from a user." },
  { id: "3", label: "Get credential", risk: "medium", description: "Ask the device for the selected user credential details." },
  { id: "4", label: "Set credential", risk: "high", description: "Write a documented credential payload to a user." },
  { id: "5", label: "Delete all credentials", risk: "critical", description: "Remove every credential stored on the device." },
  { id: "6", label: "Get credential count", risk: "low", description: "Read the device credential count." },
  { id: "7", label: "Delete user", risk: "high", description: "Remove a user profile from the device." },
  { id: "8", label: "Get user photo", risk: "medium", description: "Read the photo payload associated with a user." },
  { id: "9", label: "Set user photo", risk: "high", description: "Write a photo payload associated with a user." },
  { id: "22", label: "Get user count", risk: "low", description: "Read the authoritative user count reported by the device." },
];

export const categoryLabels = {
  "user-allowed": "Allowed",
  "user-denied": "Denied",
  door: "Door",
  auxiliary: "Auxiliary",
  controller: "Controller",
  enrollment: "Enrollment",
  credential: "Credential",
  configuration: "Configuration",
  system: "System",
  unknown: "Unknown",
};
