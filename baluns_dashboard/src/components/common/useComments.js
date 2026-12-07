import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../context/AuthContext.jsx";
import { commentRequest } from "../../utils/commentApi.js";

export function useComments(type, targetId) {
  const { token, user } = useAuth();
  const [comments, setComments] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(Boolean(targetId));
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const request = useRef(null);

  useEffect(() => {
    if (!token || !targetId) return;
    const controller = new AbortController();
    const session = { controller, saving: false };
    request.current = session;
    setLoading(true);
    setSaving(false);
    setComments(null);
    setError("");
    commentRequest(token, type, targetId, { signal: controller.signal })
      .then((items) => { if (!controller.signal.aborted) setComments(items); })
      .catch((error) => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => { controller.abort(); request.current = null; };
  }, [token, type, targetId, retry]);

  async function change(method, commentId, text) {
    const session = request.current;
    if (!session || loading || session.saving || comments === null) return false;
    session.saving = true;
    setSaving(true);
    setError("");
    try {
      const item = await commentRequest(token, type, targetId, { method, commentId, text, signal: session.controller.signal });
      if (session.controller.signal.aborted) return false;
      setComments((items) => {
        if (method === "POST") return [item, ...items];
        if (method === "DELETE") return items.filter((entry) => entry.id !== commentId);
        return items.map((entry) => entry.id === commentId ? item : entry);
      });
      return true;
    } catch (error) {
      if (!session.controller.signal.aborted) setError(error.message);
      return false;
    } finally {
      session.saving = false;
      if (!session.controller.signal.aborted) setSaving(false);
    }
  }

  return {
    comments, loading, saving, error,
    reload: () => setRetry((value) => value + 1),
    owns: (comment) => Boolean(user?.id && comment.authorId === String(user.id)),
    save: (text, id) => change(id ? "PUT" : "POST", id, text),
    remove: (id) => change("DELETE", id),
  };
}

export function useFocusComment(commentId, comments) {
  const targetRef = useRef(null);
  const focused = useRef(null);
  const found = comments?.some((comment) => comment.id === commentId);
  useEffect(() => {
    if (!found || !targetRef.current || focused.current === commentId) return;
    focused.current = commentId;
    targetRef.current.scrollIntoView({ block: "center" });
    targetRef.current.focus({ preventScroll: true });
  }, [commentId, found]);
  return targetRef;
}
