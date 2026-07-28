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
  { id: "18", label: "Heartbeat / no-op", description: "Queue a harmless command to verify the poll loop." },
  { id: "1", label: "Enroll credential", description: "Enroll a credential after providing the required fields." },
];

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
