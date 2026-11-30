import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Button from "./Button.jsx";
import "./DeleteCommentDialog.css";

export default function DeleteCommentDialog({ onCancel, onConfirm, error }) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const pending = useRef(false);
  const titleId = useId();
  const descriptionId = useId();
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog.showModal();
    cancelRef.current.focus();
    return () => {
      dialog.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  async function confirmDelete(event) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setDeleting(true);
    setFailed(false);
    try {
      if (await onConfirm()) onCancel();
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setDeleting(false);
    }
  }

  return createPortal(
    <dialog ref={dialogRef} className="comment-delete-dialog" role="alertdialog"
      aria-labelledby={titleId} aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending.current) onCancel();
      }}
    >
      <form onSubmit={confirmDelete}>
        <h3 id={titleId}>Delete comment?</h3>
        <p id={descriptionId}>This will permanently remove the comment.</p>
        {failed && <p className="comment-delete-error" role="alert">{error || "Could not delete the comment. Try again."}</p>}
        <div className="comment-delete-actions">
          <button ref={cancelRef} type="button" className="btn btn-sm btn-secondary" onClick={onCancel} disabled={deleting}>Cancel</button>
          <Button type="submit" size="sm" className="comment-delete-confirm" disabled={deleting}>
            {deleting ? "Deleting…" : "Delete comment"}
          </Button>
        </div>
      </form>
    </dialog>,
    document.body
  );
}
