import { API_BASE_URL } from "../config/env.js";

const base = API_BASE_URL + "/v1/notifications";
const headers = (token, accept = "application/json") => ({ Authorization: "Bearer " + token, Accept: accept });

export async function getNotifications(token, signal) {
  const response = await fetch(base, { headers: headers(token), signal, cache: "no-store" });
  if (!response.ok) throw Error("Unable to load notifications (" + response.status + ").");
  const result = await response.json();
  if (!Array.isArray(result.notifications)) throw Error("Invalid notifications response.");
  return result.notifications;
}

export async function markNotificationRead(token, id) {
  const response = await fetch(base + "/" + encodeURIComponent(id) + "/read", {
    method: "PATCH", headers: headers(token),
  });
  if (!response.ok) throw Error("Unable to mark the notification as read.");
}

export async function readNotificationStream(token, signal, onNotification, onUnreadCount, onActivity = () => {}) {
  const response = await fetch(base + "/stream", { headers: headers(token, "text/event-stream"), signal, cache: "no-store" });
  if (!response.ok || !response.body) throw Error("Notification stream unavailable.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      onActivity();
      buffer += decoder.decode(value, { stream: true });
      let separator;
      while ((separator = /\r?\n\r?\n/.exec(buffer))) {
        const lines = buffer.slice(0, separator.index).split(/\r?\n/);
        buffer = buffer.slice(separator.index + separator[0].length);
        const data = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
        let item;
        try { item = JSON.parse(data); } catch { continue; }
        const payload = item?.data ?? item;
        const notification = payload?.notification ?? payload;
        if (notification?._id) onNotification(notification);
        const rawCount = payload?.unreadCount ?? payload?.unread_count ?? payload?.count ??
          item?.unreadCount ?? item?.unread_count ?? item?.count ?? payload;
        const count = typeof rawCount === "string" && /^\d+$/.test(rawCount.trim()) ? Number(rawCount) : rawCount;
        if (Number.isSafeInteger(count) && count >= 0) onUnreadCount(count);
      }
    }
  } finally {
    reader.releaseLock();
  }
}
