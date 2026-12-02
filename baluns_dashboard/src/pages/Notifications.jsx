import { useEffect, useRef } from "react";
import { ArrowLeft, AtSign, Bell, ChevronRight } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { useNotifications } from "../context/NotificationContext.jsx";
import { useComments } from "../components/common/useComments.js";
import { safeCommentHtml } from "../utils/commentHtml.js";
import "./Notifications.css";

const dateLabel = (value) => value && !Number.isNaN(Date.parse(value))
  ? new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";

function commentLink(item) {
  if (!["task", "project"].includes(item.targetType) || !item.targetId || !item.commentId) return null;
  return "/notifications/" + [item.targetType, item.targetId, item.commentId].map(encodeURIComponent).join("/");
}

export default function Notifications() {
  const { items, unread, loading, error, markRead, reload } = useNotifications();
  return (
    <section className="notification-page">
      <header><h1>Notifications</h1><span>{unread} unread</span></header>
      {loading && <p role="status">Loading notifications…</p>}
      {error && <p role="alert">{error} <button type="button" onClick={reload}>Retry</button></p>}
      {!loading && !error && !items.length && <div className="notification-empty"><Bell size={24} /> No notifications yet.</div>}
      <ul className="notification-list">
        {items.map((item) => {
          const to = commentLink(item);
          const isUnread = !item.readAt;
          const rowClass = isUnread ? "notification-row notification-row-unread" : "notification-row";
          const onClick = () => void markRead(item);
          const content = <><AtSign size={18} aria-hidden="true" /><span className="notification-row-text">
            <strong>{item.message}</strong><span>{dateLabel(item.createdAt)}</span>
          </span>{isUnread && <span className="notification-unread">Unread</span>}</>;
          return (
            <li key={item._id}>
              {to ? <Link className={rowClass} to={to} onClick={onClick}>{content}<ChevronRight size={17} aria-hidden="true" /></Link>
                : <button type="button" className={rowClass} onClick={onClick}>{content}</button>}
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
