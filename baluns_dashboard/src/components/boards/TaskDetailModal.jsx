
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { X, ImagePlus, Trash2, Pencil } from "lucide-react";
import DeleteCommentDialog from "../common/DeleteCommentDialog.jsx";
import { useComments } from "../common/useComments.js";
import { TASK_COLUMNS } from "../../utils/taskApi.js";
import { useEmployees } from "../../context/EmployeesContext.jsx";
import { COLUMNS } from "../../data/columns.js";
import { useProjects } from "../../context/ProjectsContext.jsx";
import { useBoards } from "../../context/BoardsContext.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { toEditorHtml } from "../../utils/richText.js";
import { generateDummyEmployees } from "../../data/dummyEmployees.js";
import Dropdown from "../common/Dropdown.jsx";
import DatePicker from "../common/DatePicker.jsx";
import "./CreateBoardModal.css";
import "./TaskDetailModal.css";

const MAX_IMAGES = 8;

// Only allow simple formatting in saved comments (never render arbitrary HTML).
function safeCommentHtml(value = "") {
  const doc = new DOMParser().parseFromString(value, "text/html");
  const allowed = new Set(["B", "STRONG", "I", "EM", "U", "S", "UL", "OL", "LI", "P", "DIV", "BR"]);
  function clean(node) {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 8) { child.remove(); continue; }
      if (child.nodeType !== 1) continue;
      if (!allowed.has(child.tagName)) {
        child.replaceWith(doc.createTextNode(child.textContent || ""));
      } else {
        for (const attr of [...child.attributes]) child.removeAttribute(attr.name);
        clean(child);
      }
    }
  }
  clean(doc.body);
  return doc.body.innerHTML;
}

function RichToolbar({ editorRef }) {
  const commands = [
    ["bold", "B", "Bold"], ["italic", "I", "Italic"],
    ["underline", "U", "Underline"],
    ["insertUnorderedList", "• List", "Bullet list"],
    ["insertOrderedList", "1. List", "Numbered list"],
  ];
  return (
    <div className="detail-toolbar" role="toolbar" aria-label="Text formatting">
      {commands.map(([command, label, title]) => (
        <button key={command} type="button" title={title} aria-label={title}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            editorRef.current?.focus();
            document.execCommand(command, false, null);
            editorRef.current?.dispatchEvent(new Event("input", { bubbles: true }));
          }}>{label}</button>
      ))}
    </div>
  );
}

function CommentEditor({ value, onChange, editorRef, placeholder, onSubmit }) {
  const localRef = useRef(null);
  const ref = editorRef || localRef;
  useLayoutEffect(() => {
    if (ref.current) ref.current.innerHTML = safeCommentHtml(value);
  }, []);
  return (
    <div className="detail-editor-shell">
      <RichToolbar editorRef={ref} />
      <div ref={ref} className="rich-editor detail-comment-editor" contentEditable
        suppressContentEditableWarning data-placeholder={placeholder}
        onInput={(e) => onChange(e.currentTarget.innerHTML)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); onSubmit?.(); }
          e.stopPropagation();
        }}
        onPaste={(e) => {
          e.preventDefault();
          document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
        }} />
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

export default function TaskDetailModal({ task, onUpdate, onAddComment, onEditComment, onDeleteComment, onClose, canEdit = true }) {
  const { user: currentUser, isAdmin } = useAuth();
  const { projects = [] } = useProjects();
  const { boards = [], rememberTaskComments, updateTask } = useBoards();
  const { employees: accountEmployees } = useEmployees();
  const [saveError, setSaveError] = useState("");
  const serverTask = task.isServerTask;
  const [updatedReporterId, setUpdatedReporterId] = useState(null);
  const canEditReporter = canEdit || (serverTask && isAdmin);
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
  () => serverTask ? accountEmployees.filter((employee) => employee.isActive !== false) : generateDummyEmployees(boards),
  [accountEmployees, boards, serverTask]
);
  const linkedProject = projects.find((p) => String(p.id) === String(task.projectId));
  const projectName = linkedProject?.name || task.project || "";
  const boardProjects = projects.filter((project) => {
    if (!task.boardId) return true;
    const idOf = (value) =>
      value && typeof value === "object"
        ? value._id ?? value.id ?? value.teamId
        : value;
    const teamIds = [
      project.boardId,
      project.teamId,
      ...(Array.isArray(project.teamIds) ? project.teamIds : []),
      project.assignedTeamId,
    ].flat().map(idOf).filter(Boolean);
    return teamIds.some((id) => String(id) === String(task.boardId));
  });

  const projectOptions = [
    {
      id: "",
      title: "Select project",
      color: "#a5a0a5",
    },
    ...boardProjects.map((project) => ({
      id: String(project.id),
      title: project.name,
      color: "#82143c",
    })),
  ];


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




  // Include the currently selected project even if
  // its boardId is missing or different.
  if (
    linkedProject &&
    !projectOptions.some(
      (option) =>
        option.id === String(linkedProject.id)
    )
  ) {
    projectOptions.push({
      id: String(linkedProject.id),
      title: linkedProject.name,
      color: "#82143c",
    });
  }

  const [initialHtml] = useState(() => toEditorHtml(task.description || ""));
  const [assignee, setAssignee] = useState(task.assignee || "");
  const [reporter, setReporter] = useState(task.reporter || task.createdBy || "");
  const selectedAssignee = findEmployee(assignee);
  const selectedReporter = findEmployee(reporter);
  const teamId = task.boardId ?? boards.find((board) => board.tasks.some((item) => item.id === task.id))?.id;
  const teamEmployees = employees.filter((employee) => teamId && String(employee.teamId) === String(teamId));
  const assigneeValue = serverTask ? task.employeeId : String(selectedAssignee?.id ?? selectedAssignee?.empId ?? "");
  const teamOptions = teamEmployees.map(employeeOption);
  const findTeamEmployee = (id) => teamEmployees.find((employee) => String(employee.id ?? employee.empId) === String(id));
  const unassigned = { id: "", title: "Unassigned", color: "#a5a0a5", showAsChip: true };
  const assigneeOptions = [unassigned, ...teamOptions];
  const assigneeFallback = assigneeValue ? { title: task.assignee || assignee || "Assigned employee" } : undefined;
  const reporterValue = serverTask ? updatedReporterId ?? task.reporterId : String(selectedReporter?.id ?? selectedReporter?.empId ?? "");
  const reporterOptions = serverTask ? teamOptions : [unassigned, ...teamOptions];
  const reporterFallback = { title: reporterValue ? task.reporter || reporter || "Current reporter" : "Select reporter" };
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
      else await updateTask(task.boardId, task.id, changes);
      return true;
    } catch (error) {
      setSaveError(error.message);
      return false;
    }
  };

  // What is typed so far, and what is already saved
  const draft = useRef({ description: initialHtml, assignee: task.assignee || "", reporter: task.reporter || task.createdBy || "" });
  const saved = useRef({ ...draft.current });
  const pendingSave = useRef(null);

  const flush = () => {
    const changes = {};
    for (const key of ["description", "assignee", "reporter"]) {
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

  const startDate = task.startDate || "";
  const endDate = task.endDate || task.dueDate || "";
  const dateProblem = startDate && endDate && endDate < startDate;
  const comments = serverTask ? loadedComments ?? [] : [...(task.comments ?? [])].reverse();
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
          <h2 className="detail-title" id="task-detail-title" title={task.title}>{task.title}</h2>
          <button type="button" className="modal-close detail-close" onClick={close} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="task-modal-scroll">
          <div className="detail-layout">
            <div className="detail-main">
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

              <div className="detail-section">
                <span className="modal-label">Daily updates ({comments.length})</span>

                {canComment && <>
                <CommentEditor editorRef={commentRef} value={comment} onChange={setComment}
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

                {serverTask && apiComments.loading && <p className="detail-hint" role="status">Loading updates…</p>}
                {(commentError || apiComments.error) && <p className="modal-error" role="alert">
                  {commentError || apiComments.error} {commentUnavailable && <button type="button" onClick={apiComments.reload}>Retry</button>}
                </p>}
                <ul className="detail-comments">
                  {!commentUnavailable && comments.length === 0 && <li className="detail-hint">No updates yet.</li>}
                  {comments.map((c) => (
                    <li className="detail-comment" key={c.id}>
                      <span className="detail-avatar detail-avatar-lg">{initialsOf(c.author)}</span>
                      <div className="detail-comment-body">
                        <div className="detail-comment-meta">
                          <strong>{c.author}</strong>
                          <span>{formatTime(c.createdAt)}</span>
                          {c.editedAt && <span className="detail-edited">(edited)</span>}
                          {canComment && ownsComment(c) && editingId !== c.id && (
                            <>
                              <button type="button" className="detail-comment-edit" disabled={commentsBusy} onClick={() => startEdit(c)}>
                                <Pencil size={12} /> Edit
                              </button>
                              {(serverTask || onDeleteComment) && <button type="button" className="detail-comment-edit" disabled={commentsBusy} onClick={() => setCommentToDelete(c)}>
                                <Trash2 size={12} /> Delete
                              </button>}
                            </>
                          )}
                        </div>

                        {editingId === c.id ? (
                          <>
                            <CommentEditor key={editingId} editorRef={editRef} value={editText}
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
              </div>
            </div>

            {/* ---------- Right: status and details ---------- */}
            <aside className="detail-side">
              <Dropdown
                className="detail-status-dropdown"
                selectedAsChips
                value={task.status}
                options={serverTask ? TASK_COLUMNS : COLUMNS}
                disabled={!canEdit}
                onChange={(status) => updateRef.current({ status })}
              />

              <div className="detail-card">
                <h4>Details</h4>

                <div className="detail-row">
                  <span className="detail-label">Project</span>

                  <div className="detail-project-dropdown">
                    <Dropdown
                      compact
                      selectedAsChips
                      value={String(task.projectId ?? "")}
                      disabled={!canEdit}
                      options={serverTask ? projectOptions.filter((option) => option.id) : projectOptions}
                      onChange={(id) => {
                        const project = projects.find(
                          (p) => String(p.id) === String(id)
                        );

                        if (!project) return;

                        updateRef.current({
                          projectId: project.id,
                          project: project.name,
                        });
                      }}
                    />
                  </div>
                </div>


                <div className="detail-row">
                  <span className="detail-label">Assignee</span>

                  <div className="detail-employee-dropdown">
                    <Dropdown
                      compact
                      selectedAsChips
                      value={assigneeValue}
                      selectedOption={assigneeFallback}
                      options={assigneeOptions}
                      disabled={!canEdit}
                      onChange={(id) => {
                        const employee = findTeamEmployee(id);
                        const name = employee?.name || "";
                        if (serverTask) return updateRef.current({ employeeId: id, assignee: name });

                        setAssignee(name);
                        draft.current.assignee = name;
                        saved.current.assignee = name;

                        updateRef.current({ assignee: name });
                      }}
                    />
                  </div>
                </div>



                <div className="detail-row">
                  <span className="detail-label">Reporter</span>

                  <div className="detail-employee-dropdown">
                    <Dropdown
                      compact
                      selectedAsChips
                      value={reporterValue}
                      selectedOption={reporterFallback}
                      options={reporterOptions}
                      disabled={!canEditReporter || (serverTask && teamEmployees.length === 0)}
                      onChange={async (id) => {
                        if (id === reporterValue) return;
                        if (serverTask) {
                          if (id && await updateRef.current({ reporterId: id }) && !onUpdate) setUpdatedReporterId(id);
                          return;
                        }
                        const name = findTeamEmployee(id)?.name || "";
                        setReporter(name);
                        draft.current.reporter = name;
                        saved.current.reporter = name;
                        updateRef.current({ reporter: name });
                      }}
                    />
                  </div>
                </div>


                {!serverTask && <div className="detail-row">
                  <label className="detail-label" htmlFor="detail-start">Start date</label>
                  <DatePicker
                    id="detail-start"
                    compact
                    className="detail-date-picker"
                    ariaLabel="Task start date"
                    value={startDate}
                    disabled={!canEdit}
                    onChange={(value) => updateRef.current({ startDate: value })}
                  />
                </div>}

                <div className="detail-row">
                  <label className="detail-label" htmlFor="detail-end">End date</label>
                  <DatePicker
                    id="detail-end"
                    compact
                    className="detail-date-picker"
                    ariaLabel="Task end date"
                    value={endDate}
                    disabled={!canEdit}
                    min={startDate || undefined}
                    onChange={(value) => updateRef.current({ endDate: value, dueDate: value })}
                  />
                </div>
                {serverTask && <div className="detail-row">
                  <span className="detail-label">Priority</span>
                  <Dropdown compact disabled={!canEdit} value={task.priority}
                    options={[{ id: "low", title: "Low" }, { id: "medium", title: "Medium" }, { id: "high", title: "High" }]}
                    onChange={(priority) => updateRef.current({ priority })} />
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
