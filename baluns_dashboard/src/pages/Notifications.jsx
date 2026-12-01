import { useEffect, useRef, useState } from "react";
import { ArrowLeft, AtSign, Bell, ChevronRight } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useComments } from "../components/common/useComments.js";
import { safeCommentHtml } from "../utils/commentHtml.js";
import { getNotifications, markNotificationRead, readNotificationStream } from "../utils/notificationApi.js";
import "./Notifications.css";

const dateLabel = (value) => value && !Number.isNaN(Date.parse(value))
  ? new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";

function commentLink(item) {
  if (!["task", "project"].includes(item.targetType) || !item.targetId || !item.commentId) return null;
  return "/notifications/" + [item.targetType, item.targetId, item.commentId].map(encodeURIComponent).join("/");
}

export default function Notifications() {
  const { token } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const signal = controller.signal;
    let reconnect;

    function merge(next) {
      if (signal.aborted) return;
      setItems((previous) => {
        const byId = new Map(previous.map((item) => [item._id, item]));
        for (const item of next) {
          const old = byId.get(item._id);
          if (item._id) byId.set(item._id, { ...item, readAt: item.readAt || old?.readAt });
        }
        return [...byId.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      });
    }

    async function load() {
      try {
        const result = await getNotifications(token, signal);
        if (signal.aborted) return;
        merge(result);
        setError("");
      } catch (error) {
        if (!signal.aborted) setError(error.message);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }

    async function connect() {
      try {
        await readNotificationStream(token, signal, (item) => merge([item]));
      } catch {
        // The list request provides a fallback while the stream reconnects.
      }
      if (!signal.aborted) reconnect = window.setTimeout(() => { void load(); void connect(); }, 5000);
    }

    setLoading(true);
    setItems([]);
    setError("");
    void load();
    void connect();
    return () => { controller.abort(); window.clearTimeout(reconnect); };
  }, [token, retry]);

  const unread = items.filter((item) => !item.readAt).length;
  return (
    <section className="notification-page">
      <header><h1>Notifications</h1><span>{unread} unread</span></header>
      {loading && <p role="status">Loading notifications…</p>}
      {error && <p role="alert">{error} <button type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button></p>}
      {!loading && !error && !items.length && <div className="notification-empty"><Bell size={24} /> No notifications yet.</div>}
      <ul className="notification-list">
        {items.map((item) => {
          const to = commentLink(item);
          const content = <><AtSign size={18} aria-hidden="true" /><div>
            <strong>{item.message}</strong><span>{dateLabel(item.createdAt)}</span>
          </div>{!item.readAt && <span className="notification-unread">Unread</span>}</>;
          return (
            <li key={item._id}>
              {to ? <Link className="notification-row" to={to} onClick={() => {
                if (!item.readAt) void markNotificationRead(token, item._id).catch(() => {});
              }}>{content}<ChevronRight size={17} aria-hidden="true" /></Link>
                : <div className="notification-row">{content}</div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function MentionedComment() {
  const { type, targetId, commentId } = useParams();
  const validTarget = ["task", "project"].includes(type);
  const thread = useComments(type, validTarget ? targetId : null);
  const highlighted = useRef(null);
  const target = thread.comments?.find((comment) => comment.id === commentId);

  useEffect(() => {
    if (!target || !highlighted.current) return;
    highlighted.current.scrollIntoView({ block: "center" });
    highlighted.current.focus({ preventScroll: true });
  }, [target]);

  return (
    <section className="notification-page">
      <Link className="notification-back" to="/notifications"><ArrowLeft size={16} /> Notifications</Link>
      <header><h1>{type === "project" ? "Project comments" : "Task comments"}</h1></header>
      {!validTarget && <p role="alert">This notification has an invalid comment link.</p>}
      {thread.loading && <p role="status">Loading comments…</p>}
      {thread.error && <p role="alert">{thread.error} <button type="button" onClick={thread.reload}>Retry</button></p>}
      {thread.comments && !target && <p role="status">The mentioned comment is no longer available.</p>}
      <ol className="notification-list">
        {thread.comments?.map((comment) => {
          const selected = comment.id === commentId;
          return (
            <li key={comment.id} ref={selected ? highlighted : null} tabIndex={selected ? -1 : undefined}
              className={selected ? "notification-comment notification-comment-target" : "notification-comment"}>
              <header><strong>{comment.author}</strong><span>{dateLabel(comment.createdAt)}</span></header>
              <div className="comment-mention-body" dangerouslySetInnerHTML={{ __html: safeCommentHtml(comment.text) }} />
            </li>
          );
        })}
      </ol>
    </section>
  );
}
