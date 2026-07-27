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
