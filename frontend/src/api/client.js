const jsonHeaders = {
  "Content-Type": "application/json",
  Accept: "application/json",
};

async function request(path, options = {}) {
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const response = await fetch(path, {
    ...options,
    cache: "no-store",
    headers: {
      ...(isFormData ? { Accept: "application/json" } : jsonHeaders),
      ...(options.headers || {}),
    },
  });

  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json") ? await response.json() : await response.text();

  if (!response.ok) {
    const message = typeof payload === "string" ? payload : payload.error || "The request failed.";
    const error = new Error(message);
    error.details = payload;
    error.status = response.status;
    throw error;
  }

  return payload;
}

export function getDeviceEvents(device, { page = 1, limit = 50 } = {}) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  return request(`/admin/events/${encodeURIComponent(device.deviceType)}/${encodeURIComponent(device.serialNo)}?${params}`);
}

export function getDevices() {
  return request("/admin/devices");
}

export function getSystemStatus() {
  return request("/admin/status");
}

export function getDeviceCapabilities(device) {
  return request(`/admin/devices/${encodeURIComponent(device.deviceType)}/${encodeURIComponent(device.serialNo)}/capabilities`);
}

export function getAttendanceEvents(device) {
  return request(`/admin/attendance/${encodeURIComponent(device.deviceType)}/${encodeURIComponent(device.serialNo)}`);
}

export function getCommandState(device) {
  return request(`/admin/commands/${encodeURIComponent(device.deviceType)}/${encodeURIComponent(device.serialNo)}`);
}

export function recoverCommand({ device, operationId }) {
  return request(`/admin/commands/${encodeURIComponent(device.deviceType)}/${encodeURIComponent(device.serialNo)}/recover`, {
    method: "POST",
    body: JSON.stringify({ operationId }),
  });
}

export function getUserState(device) {
  return request(`/admin/users/${encodeURIComponent(device.deviceType)}/${encodeURIComponent(device.serialNo)}`);
}

export function getConfigurationState(device) {
  return request(`/admin/configurations/${encodeURIComponent(device.deviceType)}/${encodeURIComponent(device.serialNo)}`);
}

export function queueCommand({ device, cmdId, params }) {
  return request("/admin/commands", {
    method: "POST",
    body: JSON.stringify({
      deviceType: device.deviceType,
      serialNo: device.serialNo,
      cmdId,
      params,
    }),
  });
}

export function uploadPhoto(file) {
  const formData = new FormData();
  formData.append("image", file);

  return request("/admin/photo-data", {
    method: "POST",
    body: formData,
  });
}

export function queueUserConfiguration({ device, params }) {
  return request("/admin/users", {
    method: "POST",
    body: JSON.stringify({
      deviceType: device.deviceType,
      serialNo: device.serialNo,
      params,
    }),
  });
}

export function queueDeviceConfiguration({ device, params }) {
  return request("/admin/configurations", {
    method: "POST",
    body: JSON.stringify({
      deviceType: device.deviceType,
      serialNo: device.serialNo,
      params,
    }),
  });
}
