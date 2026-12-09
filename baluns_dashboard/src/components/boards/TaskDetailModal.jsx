
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { X, ImagePlus, Trash2, Pencil } from "lucide-react";
import DeleteCommentDialog from "../common/DeleteCommentDialog.jsx";
import { initializeCommentEditor, RichToolbar, useCommentMentions } from "../common/CommentMentions.jsx";
import { safeCommentHtml } from "../../utils/commentHtml.js";
import { useComments, useFocusComment } from "../common/useComments.js";
import { API_BASE_URL } from "../../config/env.js";
import { TASK_COLUMNS, TASK_PRIORITIES } from "../../utils/taskApi.js";
import { useEmployees } from "../../context/EmployeesContext.jsx";
import { COLUMNS } from "../../data/columns.js";
import { useProjects } from "../../context/ProjectsContext.jsx";
import { useBoards } from "../../context/BoardsContext.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { toEditorHtml } from "../../utils/richText.js";
import Dropdown from "../common/Dropdown.jsx";
import DatePicker from "../common/DatePicker.jsx";
import "./CreateBoardModal.css";
import "./TaskDetailModal.css";

const MAX_IMAGES = 8;

function CommentEditor({ value, onChange, editorRef, placeholder, onSubmit, mentionsEnabled }) {
  const localRef = useRef(null);
  const ref = editorRef || localRef;
  const mentions = useCommentMentions(ref, onChange, mentionsEnabled);
  useLayoutEffect(() => {
    if (ref.current) initializeCommentEditor(ref.current, value);
  }, []);
  return (
    <div className="detail-editor-shell">
      <RichToolbar editorRef={ref} />
      <div ref={ref} className="rich-editor detail-comment-editor" contentEditable
        suppressContentEditableWarning data-placeholder={placeholder} role="textbox" aria-label={placeholder} aria-multiline="true"
        {...mentions.attributes}
        onInput={(e) => { onChange(e.currentTarget.innerHTML); mentions.inspect(); }}
        onClick={mentions.inspect} onBlur={mentions.close}
        onKeyUp={(e) => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) mentions.inspect(); }}
        onKeyDown={(e) => {
          if (mentions.onKeyDown(e)) { e.stopPropagation(); return; }
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); onSubmit?.(); }
          e.stopPropagation();
        }}
        onPaste={(e) => {
          e.preventDefault();
          document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
        }} />
      {mentions.menu}
    </div>
  );
}

// Shrinks screenshots so they fit in browser storage
function compressImage(file, maxSize = 1000) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.7));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

const formatTime = (iso) =>
  new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

const formatDate = (iso) =>
  new Date(iso).toLocaleDateString([], { dateStyle: "medium" });

const initialsOf = (name) =>
  (name || "").split(" ").filter(Boolean).map((n) => n[0]).join("").slice(0, 2).toUpperCase() || "?";

export default function TaskDetailModal({ task, onUpdate, onAddComment, onEditComment, onDeleteComment, focusCommentId, onClose, canEdit = true }) {
  const taskIdentifier = task.ticketId || (task.taskNumber == null ? "" : "#" + String(task.taskNumber).padStart(3, "0"));
  const taskTitle = [taskIdentifier, task.title].filter(Boolean).join(" | ");
  const { user: currentUser, isAdmin, token } = useAuth();
  const { projects = [] } = useProjects();
  const { boards = [], rememberTaskComments, updateTask } = useBoards();
  const { employees: accountEmployees, fetchEmployee, getActiveEmployees } = useEmployees();
  const [saveError, setSaveError] = useState("");
  const serverTask = task.isServerTask;
  const [updatedStatus, setUpdatedStatus] = useState(null);
  const [updatedPriority, setUpdatedPriority] = useState(null);
  const [savingPriority, setSavingPriority] = useState(false);
  const [updatedDates, setUpdatedDates] = useState({});
  const canEditTaskFields = serverTask ? Boolean(currentUser && token) : canEdit;
  const canEditStatusAndStart = canEditTaskFields;
  const canComment = Boolean(serverTask ? currentUser : onAddComment && canEdit);
  const apiComments = useComments("task", serverTask ? task.id : null);
  const loadedComments = apiComments.comments;
  useEffect(() => {
    if (loadedComments) rememberTaskComments(task.id, loadedComments);
  }, [loadedComments, rememberTaskComments, task.id]);
  const [commentToDelete, setCommentToDelete] = useState(null);
  const [commentError, setCommentError] = useState("");
  const [savingComment, setSavingComment] = useState(false);

const employees = useMemo(
  () => accountEmployees.filter((employee) => employee.isActive !== false),
  [accountEmployees]
);
  const linkedProject = projects.find((project) => String(project.id) === String(task.projectId));
  const projectName = task.project || linkedProject?.name;
  const projectCode = task.projectCode || linkedProject?.projectCode || linkedProject?.productCode || linkedProject?.projectID;
  const projectLabel = [projectCode, projectName].filter(Boolean).join(" - ");

  const employeeOption = (employee) => ({
    id: String(employee.id ?? employee.empId),
    title: employee.name,
    subtitle: employee.role,
    color: "#82143c",
  });

  const findEmployee = (value) =>
    employees.find(
      (employee) =>
        String(employee.id) === String(value) ||
        String(employee.empId) === String(value) ||
        employee.name === value
    );




  const [initialHtml] = useState(() => toEditorHtml(task.description || ""));
  const [assignee, setAssignee] = useState(task.assignee || "");
  const selectedAssignee = findEmployee(assignee);
  const teamId = task.boardId ?? boards.find((board) => board.tasks.some((item) => item.id === task.id))?.id;
  const [loadedAssignees, setLoadedAssignees] = useState(null);
  const teamEmployees = (loadedAssignees ?? employees).filter((employee) => teamId && String(employee.teamId) === String(teamId));
  const assigneeValue = serverTask
    ? task.employeeId || (task.assignee ? "current-assignee" : "")
    : String(selectedAssignee?.id ?? selectedAssignee?.empId ?? "");
  const teamOptions = teamEmployees.map(employeeOption);
  const [assigneeMessage, setAssigneeMessage] = useState("");
  const assigneeRequest = useRef(null);
  useEffect(() => () => assigneeRequest.current?.abort(), [teamId, task.id, task.projectId, token]);

  const loadAssignees = async () => {
    if (!serverTask || !teamId || !currentUser || loadedAssignees || assigneeRequest.current) return;

    const controller = new AbortController();
    assigneeRequest.current = controller;
    setAssigneeMessage("Loading employees…");
    try {
      const ids = new Set([currentUser.id, ...(linkedProject?.memberIds ?? []), task.employeeId].filter(Boolean));
      const people = isAdmin || currentUser.isReportingManager
        ? await getActiveEmployees(controller.signal)
        : await Promise.all([...ids].map((id) => fetchEmployee(id, controller.signal)));
      if (!controller.signal.aborted) {
        setLoadedAssignees(people.filter((employee) => employee.isActive !== false));
        setAssigneeMessage("No employees available for this team.");
      }
    } catch (error) {
      if (!controller.signal.aborted) setAssigneeMessage(error.message || "Could not load employees.");
    } finally {
      if (assigneeRequest.current === controller) assigneeRequest.current = null;
    }
  };
  const unassigned = { id: "", title: "Unassigned", color: "#a5a0a5", showAsChip: true };
  const assigneeOptions = [unassigned, ...teamOptions.map((option) =>
    serverTask && option.id === String(assigneeValue) && task.assignee
      ? { ...option, title: task.assignee, subtitle: undefined }
      : option)];
  const assigneeFallback = assigneeValue ? { title: task.assignee || assignee || "Assigned employee" } : unassigned;
  const canEditReporter = Boolean(serverTask && canEditTaskFields && teamId);
  const [reporterOptions, setReporterOptions] = useState([]);
  const [reporterMessage, setReporterMessage] = useState("");
  const [reporterSaving, setReporterSaving] = useState(false);
  const [updatedReporter, setUpdatedReporter] = useState(null);
  const reporterRequest = useRef(null);
  useEffect(() => () => reporterRequest.current?.abort(), [teamId, task.id, task.projectId, token]);
  const reporterId = updatedReporter?.id ?? task.reporterId ?? "";
  const reporterName = updatedReporter?.title || task.reporter || task.createdBy ||
    (reporterId && findEmployee(reporterId)?.name);

  const loadReporterOptions = async () => {
    reporterRequest.current?.abort();
    const controller = new AbortController();
    reporterRequest.current = controller;
    setReporterOptions([]);
    setReporterMessage("Loading reporting managers…");
    try {
      if (!isAdmin) {
        const profile = await fetchEmployee(currentUser.id, controller.signal);
        if (controller.signal.aborted) return;
        const { reportingManagerId, manager } = profile;
        setReporterOptions(reportingManagerId && manager ? [{ id: reportingManagerId, title: manager }] : []);
        setReporterMessage("No reporting manager assigned to your profile.");
        return;
      }
      const params = new URLSearchParams({ teamId });
      if (task.projectId) params.set("projectId", task.projectId);
      const response = await fetch(API_BASE_URL + "/v1/employee/manager?" + params, {
        headers: { Authorization: "Bearer " + token },
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok || !Array.isArray(result)) {
        throw new Error(result?.message || "Could not load reporting managers.");
      }
      if (controller.signal.aborted) return;
      const options = result.map((manager) => ({
        id: manager._id,
        title: [manager.firstName, manager.lastName].filter(Boolean).join(" "),
      })).filter((manager) => manager.id && manager.title);
      setReporterOptions(options);
      setReporterMessage("No reporting managers on this team.");
    } catch (error) {
      if (!controller.signal.aborted) setReporterMessage(error.message || "Could not load reporting managers.");
    }
  };
  const [comment, setComment] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [preview, setPreview] = useState(null);
  const [imageError, setImageError] = useState("");

  const editorRef = useRef(null);
  const commentRef = useRef(null);
  const editRef = useRef(null);
  const fileRef = useRef(null);
  const previewEl = useRef(null);
  const overlayDown = useRef(false);
  const updateRef = useRef(onUpdate);
  updateRef.current = async (changes) => {
    setSaveError("");
    try {
      if (onUpdate) await onUpdate(changes);
      else await updateTask(task.boardId, task.id, changes, { serverTask });
      return true;
    } catch (error) {
      setSaveError(error.message);
      return false;
    }
  };

  // What is typed so far, and what is already saved
  const draft = useRef({ description: initialHtml, assignee: task.assignee || "" });
  const saved = useRef({ ...draft.current });
  const pendingSave = useRef(null);

  const flush = () => {
    const changes = {};
    for (const key of ["description", "assignee"]) {
      let value = draft.current[key];
      if (key !== "description") value = value.trim();
      if (value !== saved.current[key]) changes[key] = value;
    }
    if (Object.keys(changes).length) {
      const previous = saved.current;
      const pending = { ...previous, ...changes };
      saved.current = pending;
      const save = updateRef.current(changes).then((success) => {
        if (!success && saved.current === pending) saved.current = previous;
        if (pendingSave.current === save) pendingSave.current = null;
        return success;
      });
      pendingSave.current = save;
      return save;
    }
    return pendingSave.current;
  };

  // Fill the editor once, and save anything unsaved when the popup closes
  useLayoutEffect(() => {
    if (editorRef.current) editorRef.current.innerHTML = initialHtml;
    return () => flush();
  }, []);

  const close = async () => {
    if (await flush() === false) return;
    onClose();
  };

  // Esc closes the image preview first, then the popup
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape" || commentToDelete) return;
      if (preview) setPreview(null);
      else close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview, commentToDelete]);

  const syncDescription = () => {
    draft.current.description = editorRef.current.innerHTML;
  };

  const insertImage = (src) => {
    const el = editorRef.current;
    el.focus();
    const sel = window.getSelection();
    let range;
    if (sel.rangeCount && el.contains(sel.anchorNode)) {
      range = sel.getRangeAt(0);
    } else {
      range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
    }
    range.deleteContents();
    const img = document.createElement("img");
    img.src = src;
    img.alt = "Screenshot";
    const br = document.createElement("br");
    range.insertNode(br);
    range.insertNode(img);
    range.setStartAfter(br);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  };

  const addImages = async (files) => {
    const room = MAX_IMAGES - editorRef.current.querySelectorAll("img").length;
    if (room <= 0) return setImageError(`You can add up to ${MAX_IMAGES} images.`);
    try {
      const list = await Promise.all(files.slice(0, room).map((f) => compressImage(f)));
      list.forEach(insertImage);
      syncDescription();
      flush();
      setImageError("");
    } catch {
      setImageError("Could not read that image.");
    }
  };

  const onPaste = (e) => {
    const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
    e.preventDefault();
    if (files.length) return addImages(files);
    const text = e.clipboardData.getData("text/plain");
    if (text) document.execCommand("insertText", false, text);
  };

  const onDropFiles = (e) => {
    const files = [...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith("image/"));
    if (files.length) {
      e.preventDefault();
      addImages(files);
    }
  };

  const onEditorClick = (e) => {
    if (e.target.tagName === "IMG") {
      previewEl.current = e.target;
      setPreview(e.target.src);
    }
  };

  const removePreviewImage = () => {
    previewEl.current?.remove();
    previewEl.current = null;
    setPreview(null);
    syncDescription();
    flush();
  };

  const submitComment = async (value, commentId) => {
    if (!canComment || commentsBusy) return false;
    const text = safeCommentHtml(value).trim();
    if (!text || !new DOMParser().parseFromString(text, "text/html").body.textContent.trim()) return false;
    setCommentError("");
    setSavingComment(true);
    try {
      if (serverTask) return await apiComments.save(text, commentId);
      if (commentId) {
        await onEditComment(commentId, text);
      } else {
        await onAddComment({ text, author: currentUser.name, authorId: currentUser.id });
      }
      return true;
    } catch (error) {
      setCommentError(error.message);
      return false;
    } finally {
      setSavingComment(false);
    }
  };

  const postComment = async () => {
    if (!await submitComment(comment)) return;
    setComment("");
    if (commentRef.current) commentRef.current.innerHTML = "";
  };

  const startEdit = (c) => {
    setEditingId(c.id);
    setEditText(c.text);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText("");
  };

  const saveEdit = async () => {
    if (await submitComment(editText, editingId)) cancelEdit();
  };

  const startDate = updatedDates.startDate ?? (task.startDate || "");
  const endDate = updatedDates.endDate ?? (task.endDate || task.dueDate || "");
  const saveDates = async (changes) => {
    if (await updateRef.current(changes)) {
      setUpdatedDates((dates) => ({ ...dates, ...changes }));
    }
  };
  const dateProblem = startDate && endDate && endDate < startDate;
  const comments = serverTask ? loadedComments ?? [] : [...(task.comments ?? [])].reverse();
  const focusedComment = useFocusComment(focusCommentId, comments);
  const commentsBusy = savingComment || (serverTask && (apiComments.loading || apiComments.saving));
  const commentUnavailable = serverTask && loadedComments === null;
  const ownsComment = (item) => serverTask ? apiComments.owns(item)
    : item.authorId ? item.authorId === currentUser?.id : item.author === currentUser?.name;

  async function removeComment() {
    if (!commentToDelete || !ownsComment(commentToDelete) || commentsBusy) return false;
    if (serverTask) return apiComments.remove(commentToDelete.id);
    if (!onDeleteComment) return false;
    await onDeleteComment(commentToDelete.id);
    return true;
  }

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => (overlayDown.current = e.target === e.currentTarget)}
      onClick={(e) => e.target === e.currentTarget && overlayDown.current && close()}
    >
      <div className="modal task-modal" role="dialog" aria-modal="true" aria-labelledby="task-detail-title">
        <header className="detail-header">
          <h2 className="detail-title" id="task-detail-title" title={taskTitle}>{taskTitle}</h2>
          <button type="button" className="modal-close detail-close" onClick={close} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="task-modal-scroll">
          <div className="detail-layout">
            <div className="detail-main">
              <div className="detail-description">
                <div className="detail-section-head">
                  <span className="modal-label">Description</span>
                  {canEdit && !serverTask && (
                    <button className="detail-add" onClick={() => fileRef.current.click()}>
                      <ImagePlus size={15} /> Add image
                    </button>
                  )}
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={(e) => {
                      addImages([...e.target.files]);
                      e.target.value = "";
                    }}
                  />
                </div>

                <div className="detail-editor-shell">
                  {canEdit && <RichToolbar editorRef={editorRef} />}
                  <div
                    ref={editorRef}
                    className="rich-editor"
                    contentEditable={canEdit}
                    suppressContentEditableWarning
                    data-placeholder={canEdit ? (serverTask ? "Describe the task." : "Describe the task. Press Ctrl+V to paste a screenshot here.") : undefined}
                    onInput={syncDescription}
                    onBlur={flush}
                    onPaste={canEdit ? (event) => {
                      if (!serverTask) return onPaste(event);
                      event.preventDefault();
                      document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
                    } : undefined}
                    onDrop={canEdit ? (serverTask ? (event) => event.preventDefault() : onDropFiles) : undefined}
                    onDragOver={!serverTask ? (e) => e.dataTransfer?.types?.includes("Files") && e.preventDefault() : undefined}
                    onClick={onEditorClick}
                  />
                </div>
                {imageError && <p className="modal-error">{imageError}</p>}
                {saveError && <p className="modal-error" role="alert">{saveError}</p>}
              </div>

              <div className="detail-section">
                <span className="modal-label">Daily Updates</span>

                {canComment && <>
                <CommentEditor mentionsEnabled={serverTask} editorRef={commentRef} value={comment} onChange={setComment}
                  placeholder="Write today's update..." onSubmit={postComment} />
                <div className="detail-comment-actions">
                  <span className="detail-hint">Ctrl+Enter to post</span>
                  <button
                    className="modal-btn modal-btn-primary"
                    onClick={postComment}
                    disabled={commentsBusy || commentUnavailable || !comment.trim()}
                  >
                    Post update
                  </button>
                </div>
                </>}
              </div>
            </div>

            {/* ---------- Right: status and details ---------- */}
            <aside className="detail-side">
              <div className="detail-card">
                <h4>Details</h4>

                <div className="detail-row">
                  <label className="detail-label" htmlFor="detail-status">Status</label>
                  <Dropdown
                    id="detail-status"
                    compact
                    selectedAsChips
                    value={updatedStatus ?? task.status}
                    options={serverTask ? TASK_COLUMNS : COLUMNS}
                    disabled={!canEditStatusAndStart}
                    onChange={async (status) => {
                      if (await updateRef.current({ status })) setUpdatedStatus(status);
                    }}
                  />
                </div>

                <div className="detail-row">
                  <span className="detail-label">Project</span>

                  <span className="detail-read-only-text" title={projectLabel || undefined}>
                    {projectLabel || "No project"}
                  </span>
                </div>


                <div className="detail-row">
                  <span className="detail-label">Assignee</span>

                  <div className="detail-employee-dropdown">
                    <Dropdown
                      compact
                      selectedAsChips
                      value={assigneeValue}
                      selectedOption={assigneeFallback}
                      options={serverTask && assigneeMessage && !teamOptions.length ? [] : assigneeOptions}
                      emptyMessage={assigneeMessage}
                      onOpen={loadAssignees}
                      disabled={!canEditTaskFields}
                      onChange={(id) => {
                        const name = assigneeOptions.find((option) => option.id === id)?.title;
                        const assigneeName = id ? name ?? "" : "";
                        if (serverTask) return updateRef.current({ employeeId: id, assignee: assigneeName });

                        setAssignee(assigneeName);
                        draft.current.assignee = assigneeName;
                        saved.current.assignee = assigneeName;

                        updateRef.current({ assignee: assigneeName });
                      }}
                    />
                  </div>
                </div>



                <div className="detail-row">
                  <label className="detail-label" htmlFor={canEditReporter ? "detail-reporter" : undefined}>Reporter</label>
                  {canEditReporter ? (
                    <div className="detail-employee-dropdown">
                      <Dropdown
                        id="detail-reporter"
                        compact
                        selectedAsChips
                        value={reporterId}
                        selectedOption={{ title: reporterName || "No reporter" }}
                        options={reporterOptions}
                        onOpen={loadReporterOptions}
                        emptyMessage={reporterMessage}
                        disabled={reporterSaving}
                        onChange={async (id) => {
                          const selected = reporterOptions.find((option) => option.id === id);
                          if (!selected || id === reporterId) return;
                          setReporterSaving(true);
                          if (await updateRef.current({ reporterId: id, reporter: selected.title })) setUpdatedReporter(selected);
                          setReporterSaving(false);
                        }}
                      />
                    </div>
                  ) : (
                    <span className="detail-read-only-text" title={reporterName || undefined}>
                      {reporterName || "No reporter"}
                    </span>
                  )}
                </div>


                <div className="detail-row">
                  <label className="detail-label" htmlFor="detail-start">Start date</label>
                  <DatePicker
                    id="detail-start"
                    compact
                    className="detail-date-picker"
                    ariaLabel="Task start date"
                    value={startDate}
                    disabled={!canEditStatusAndStart}
                    max={endDate || undefined}
                    onChange={(value) => saveDates({ startDate: value })}
                  />
                </div>

                <div className="detail-row">
                  <label className="detail-label" htmlFor="detail-end">End date</label>
                  <DatePicker
                    id="detail-end"
                    compact
                    className="detail-date-picker"
                    ariaLabel="Task end date"
                    value={endDate}
                    disabled={!canEditTaskFields}
                    min={startDate || undefined}
                    onChange={(value) => saveDates({ endDate: value, dueDate: value })}
                  />
                </div>
                {serverTask && <div className="detail-row">
                  <label className="detail-label" htmlFor="detail-priority">Priority</label>
                  <Dropdown id="detail-priority" compact disabled={!isAdmin || savingPriority}
                    value={updatedPriority ?? task.priority}
                    options={TASK_PRIORITIES}
                    onChange={async (priority) => {
                      if (priority === (updatedPriority ?? task.priority)) return;
                      setSavingPriority(true);
                      if (await updateRef.current({ priority })) setUpdatedPriority(priority);
                      setSavingPriority(false);
                    }} />
                </div>}
                {dateProblem && <p className="detail-date-error">End date is before the start date.</p>}

                <div className="detail-row">
                  <span className="detail-label">Created</span>
                  <span className="detail-person-name">
                    {task.createdAt ? formatDate(task.createdAt) : "-"}
                  </span>
                </div>
              </div>
            </aside>
          </div>

          <section className="detail-section detail-comments-section" aria-labelledby="detail-comments-title">
            <h3 className="modal-label" id="detail-comments-title">Comments</h3>
            {serverTask && apiComments.loading && <p className="detail-hint" role="status">Loading updates…</p>}
            {(commentError || apiComments.error) && <p className="modal-error" role="alert">
              {commentError || apiComments.error} {commentUnavailable && <button type="button" onClick={apiComments.reload}>Retry</button>}
            </p>}
            <ul className="detail-comments">
              {!commentUnavailable && comments.length === 0 && <li className="detail-hint">No updates yet.</li>}
              {focusCommentId && loadedComments && !comments.some((c) => c.id === focusCommentId) && <li className="detail-hint" role="status">This comment is no longer available.</li>}
              {comments.map((c) => (
                <li className={c.id === focusCommentId ? "detail-comment notification-comment-target" : "detail-comment"}
                  key={c.id} ref={c.id === focusCommentId ? focusedComment : null} tabIndex={c.id === focusCommentId ? -1 : undefined}>
                  <span className="detail-avatar detail-avatar-lg">{initialsOf(c.author)}</span>
                  <div className="detail-comment-body">
                    <div className="detail-comment-meta">
                      <strong>{c.author}</strong>
                      <span>{formatTime(c.createdAt)}</span>
                      {c.editedAt && <span className="detail-edited">(edited)</span>}
                      {canComment && ownsComment(c) && editingId !== c.id && (
                        <div className="detail-comment-tools">
                          <button type="button" className="detail-comment-edit" disabled={commentsBusy} onClick={() => startEdit(c)}>
                            <Pencil size={12} /> Edit
                          </button>
                          {(serverTask || onDeleteComment) && <button type="button" className="detail-comment-edit" disabled={commentsBusy} onClick={() => setCommentToDelete(c)}>
                            <Trash2 size={12} /> Delete
                          </button>}
                        </div>
                      )}
                    </div>

                    {editingId === c.id ? (
                      <>
                        <CommentEditor mentionsEnabled={serverTask} key={editingId} editorRef={editRef} value={editText}
                          onChange={setEditText} placeholder="Edit your update..." onSubmit={saveEdit} />
                        <div className="detail-edit-actions">
                          <button className="modal-btn modal-btn-outline" onClick={cancelEdit}>
                            Cancel
                          </button>
                          <button
                            className="modal-btn modal-btn-primary"
                            onClick={saveEdit}
                            disabled={commentsBusy || !editText.trim()}
                          >
                            Save
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="detail-comment-text" dangerouslySetInnerHTML={{ __html: safeCommentHtml(c.text) }} />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {commentToDelete && (
        <DeleteCommentDialog onCancel={() => setCommentToDelete(null)} onConfirm={removeComment} error={apiComments.error} />
      )}
      {preview && (
        <div
          className="lightbox"
          onClick={(e) => {
            e.stopPropagation();
            setPreview(null);
          }}
        >
          <img src={preview} alt="Screenshot preview" />
          <button
            className="lightbox-remove"
            onClick={(e) => {
              e.stopPropagation();
              removePreviewImage();
            }}
          >
            <Trash2 size={15} /> Remove image
          </button>
        </div>
      )}
    </div>
  );
}
