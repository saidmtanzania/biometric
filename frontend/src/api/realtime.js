function getWebSocketUrl() {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}

export function connectRealtime({ device, onMessage, onStatus }) {
  let socket;
  let reconnectTimer;
  let closed = false;
  let connectionCount = 0;

  function connect() {
    if (closed) return;

    onStatus?.({ state: "connecting", reconnected: false });
    socket = new WebSocket(getWebSocketUrl());

    socket.addEventListener("open", () => {
      const reconnected = connectionCount > 0;
      connectionCount += 1;
      socket.send(JSON.stringify({ type: "subscribe", device }));
      onStatus?.({ state: "open", reconnected });
    });

    socket.addEventListener("message", (event) => {
      try {
        onMessage?.(JSON.parse(event.data));
      } catch {
        onStatus?.({ state: "error", reconnected: false });
      }
    });

    socket.addEventListener("error", () => onStatus?.({ state: "error", reconnected: false }));
    socket.addEventListener("close", () => {
      onStatus?.({ state: "closed", reconnected: false });
      if (!closed) reconnectTimer = window.setTimeout(connect, 2000);
    });
  }

  reconnectTimer = window.setTimeout(connect, 0);

  return () => {
    closed = true;
    window.clearTimeout(reconnectTimer);

    if (!socket) return;
    if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CLOSING) {
      socket.close();
      return;
    }

    if (socket.readyState === WebSocket.CONNECTING) {
      socket.addEventListener("open", () => socket.close(), { once: true });
    }
  };
}