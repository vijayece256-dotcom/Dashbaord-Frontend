import { createContext, useContext, useEffect, useRef, useState } from "react";
import { getNotifications, markNotificationRead, readNotificationStream } from "../utils/notificationApi.js";

const NotificationContext = createContext(null);
const FALLBACK_INTERVAL_MS = 30_000;
const STREAM_IDLE_LIMIT_MS = 90_000;

export function NotificationProvider({ token, children }) {
  const [streamCount, setStreamCount] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const pendingReads = useRef(new Set());
  const readRevision = useRef(0);
  const readRevisions = useRef(new Map());

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const signal = controller.signal;
    let reconnect;
    let stream;
    let lastActivity = 0;
    let lastCountAt = 0;
    let countRevision = 0;
    let loadRevision = 0;

    function merge(next, revision = readRevision.current) {
      if (signal.aborted) return;
      setItems((previous) => {
        const byId = new Map(previous.map((item) => [item._id, item]));
        for (const item of next) {
          const old = byId.get(item._id);
          if (!item._id) continue;
          const changedAfterRequest = (readRevisions.current.get(item._id) ?? 0) > revision;
          byId.set(item._id, changedAfterRequest ? { ...old, ...item, readAt: old?.readAt } : { ...old, ...item });
        }
        return [...byId.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      });
    }

    async function load(reconcileCount = false) {
      const revision = readRevision.current;
      const request = ++loadRevision;
      const countAtRequest = countRevision;
      try {
        const result = await getNotifications(token, signal);
        if (signal.aborted || request !== loadRevision) return;
        merge(result, revision);
        if (reconcileCount && countAtRequest === countRevision) setStreamCount(null);
        setError("");
      } catch (error) {
        if (!signal.aborted && request === loadRevision) setError(error.message);
      } finally {
        if (!signal.aborted && request === loadRevision) setLoading(false);
      }
    }

    async function connect() {
      const connection = new AbortController();
      stream = connection;
      lastActivity = Date.now();
      try {
        await readNotificationStream(token, connection.signal, (item) => {
          if (!connection.signal.aborted) merge([item]);
        }, (count) => {
          if (connection.signal.aborted) return;
          countRevision++;
          lastCountAt = Date.now();
          setStreamCount({ count, event: Symbol() });
          void load();
        }, () => { lastActivity = Date.now(); });
      } catch {
        // The list request provides a fallback while the stream reconnects.
      }
      if (signal.aborted || stream !== connection) return;
      stream = null;
      reconnect = window.setTimeout(() => { void load(Date.now() - lastCountAt >= FALLBACK_INTERVAL_MS); void connect(); }, 5000);
    }

    function syncNotifications(force = false) {
      const now = Date.now();
      const countIsStale = now - lastCountAt >= FALLBACK_INTERVAL_MS;
      if (force || countIsStale) void load(countIsStale);
      if (!stream || now - lastActivity >= STREAM_IDLE_LIMIT_MS) {
        window.clearTimeout(reconnect);
        stream?.abort();
        void connect();
      }
    }

    const onOnline = () => syncNotifications(true);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") syncNotifications(true);
    };
    setLoading(true);
    setError("");
    void load();
    void connect();
    const fallbackTimer = window.setInterval(syncNotifications, FALLBACK_INTERVAL_MS);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      controller.abort();
      stream?.abort();
      window.clearTimeout(reconnect);
      window.clearInterval(fallbackTimer);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [token, retry]);

  const unread = streamCount?.count ?? items.filter((item) => !item.readAt).length;

  async function markRead(item) {
    if (item.readAt || pendingReads.current.has(item._id)) return;
    pendingReads.current.add(item._id);
    try {
      await markNotificationRead(token, item._id);
      readRevisions.current.set(item._id, ++readRevision.current);
      const readAt = new Date().toISOString();
      setItems((previous) => previous.map((entry) => entry._id === item._id
        ? { ...entry, readAt } : entry));
      setStreamCount((current) => current && current.event === streamCount?.event
        ? { ...current, count: Math.max(0, current.count - 1) } : current);
    } catch (error) {
      setError(error.message);
    } finally {
      pendingReads.current.delete(item._id);
    }
  }

  return (
    <NotificationContext.Provider value={{ items, unread, loading, error, markRead, reload: () => setRetry((value) => value + 1) }}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationContext);
}
