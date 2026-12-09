
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Modal from "../common/Modal.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { getProjectTasks, getTaskActivity, normalizeTask, taskRequest, TASK_COLUMNS, TASK_PRIORITIES } from "../../utils/taskApi.js";
import { useProjects } from "../../context/ProjectsContext.jsx";
import { useBoards } from "../../context/BoardsContext.jsx";
import { useEmployees } from "../../context/EmployeesContext.jsx";
import Button from "../common/Button.jsx";
import Dropdown from "../common/Dropdown.jsx";
import {
  PROJECT_STATUSES,
  statusById,
} from "../../data/projectStatus.js";
import {
  belongsTo,
  bucket,
  taskActivity,
} from "../../utils/projectTasks.js";
import DeleteCommentDialog from "../common/DeleteCommentDialog.jsx";
import { MentionCommentInput } from "../common/CommentMentions.jsx";
import { commentTextContent, safeCommentHtml } from "../../utils/commentHtml.js";
import { useComments, useFocusComment } from "../common/useComments.js";
import "./ProjectModal.css";
import { Upload, FileUp, Pencil, Trash2, X } from "lucide-react";
const TABS = ["Overview", "Tasks", "Activity History","Project Files",];

const initials = (name = "") =>
  String(name)
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

const fmtDate = (date) =>
  date && !Number.isNaN(new Date(date).getTime())
    ? new Date(date).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Not set";

const fmtStamp = (date) =>
  date && !Number.isNaN(new Date(date).getTime())
    ? new Date(date).toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "-";

export default function ProjectModal({
  project,
  employees = [],
  tasks = [],
  onAddMember,
  onRemoveMember,
  onUpdateProject,
  onDelete,
  onLoadActivity,
  focusCommentId,
  readOnly = false,
  onEdit,
  onClose,
}) {
  const { getProject, updateProject } = useProjects();
  const { fetchEmployee } = useEmployees();
  const { token, isAdmin, user } = useAuth();
  const canEditDetails = !readOnly && (isAdmin || user?.isReportingManager === true);
  const [projectDraft, setProjectDraft] = useState(null);
  const navigate = useNavigate();
  const canManage = isAdmin && !readOnly;
  const [taskList, setTaskList] = useState(null);
  const [taskListError, setTaskListError] = useState("");
  const [taskListRetry, setTaskListRetry] = useState(0);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [showUploadSoon, setShowUploadSoon] = useState(false);
  const projectId = project?.id;
  const [detail, setDetail] = useState(null);
  const [detailsError, setDetailsError] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [memberRecords, setMemberRecords] = useState([]);
  const liveProject = detail?.id === projectId ? detail : project;
  const memberIds = detail?.id === projectId ? detail?.memberIds : null;

  useEffect(() => {
    if (!token || !projectId) return;
    const controller = new AbortController();
    const { signal } = controller;
    setDetailsError("");
    getProject(projectId, signal)
      .then((updated) => { if (!signal.aborted) setDetail(updated); })
      .catch((error) => { if (!signal.aborted) setDetailsError(error.message || "Unable to refresh project details."); });
    return () => controller.abort();
  }, [getProject, projectId, refreshVersion, token]);

  useEffect(() => {
    if (!token || !memberIds) return;
    const controller = new AbortController();
    const { signal } = controller;
    Promise.allSettled([...new Set(memberIds)].map((id) => fetchEmployee(id, signal)))
      .then((results) => {
        if (!signal.aborted) setMemberRecords(results.flatMap((result) =>
          result.status === "fulfilled" ? [result.value] : []
        ));
      });
    return () => controller.abort();
  }, [fetchEmployee, memberIds, token]);

  const saveProject = canEditDetails ? onUpdateProject || updateProject : null;

  const [tab, setTab] = useState("Overview");
  const [adding, setAdding] = useState(false);
  const [nextStatus, setNextStatus] = useState(
    liveProject?.status || "upcoming"
  );
  useEffect(() => { setNextStatus(liveProject?.status || "upcoming"); }, [liveProject?.status]);
  const [holdReason, setHoldReason] = useState("");
  const [commentText, setCommentText] = useState("");
  const [commentToDelete, setCommentToDelete] = useState(null);
  const [editingCommentId, setEditingCommentId] = useState(null);
  const projectComments = useComments("project", liveProject?.id);
  const comments = projectComments.comments ?? [];
  const focusedComment = useFocusComment(tab === "Overview" ? focusCommentId : null, comments);
  const commentsBusy = projectComments.loading || projectComments.saving || projectComments.comments === null;
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [activityItems, setActivityItems] = useState([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState("");
  const activityRequestId = useRef(0);

  async function refreshActivityItems() {
    if (typeof onLoadActivity !== "function" || !liveProject?.id) return;
    const requestId = ++activityRequestId.current;
    setActivityLoading(true);
    setActivityError("");
    try {
      const items = await onLoadActivity(liveProject.id);
      if (requestId === activityRequestId.current) {
        setActivityItems(Array.isArray(items) ? items : []);
      }
    } catch (err) {
      if (requestId === activityRequestId.current) {
        setActivityError(err.message || "Unable to load project activity.");
      }
    } finally {
      if (requestId === activityRequestId.current) setActivityLoading(false);
    }
  }

  useEffect(() => {
    if (
      !["Overview", "Activity History"].includes(tab) ||
      !liveProject?.id ||
      typeof onLoadActivity !== "function"
    ) return undefined;
    let cancelled = false;
    const requestId = ++activityRequestId.current;
    setActivityLoading(true);
    setActivityError("");

    onLoadActivity(liveProject.id)
      .then((items) => {
        if (!cancelled && requestId === activityRequestId.current) {
          setActivityItems(Array.isArray(items) ? items : []);
        }
      })
      .catch((err) => {
        if (!cancelled && requestId === activityRequestId.current) {
          setActivityItems([]);
          setActivityError(err.message || "Unable to load project activity.");
        }
      })
      .finally(() => {
        if (!cancelled && requestId === activityRequestId.current) {
          setActivityLoading(false);
        }
      });

    return () => { cancelled = true; };
  }, [tab, liveProject?.id, onLoadActivity, refreshVersion]);

  useEffect(() => {
    if (!token || !projectId) return;
    const controller = new AbortController();
    const { signal } = controller;
    setTaskList(null);
    setTaskListError("");
    getProjectTasks(token, projectId, signal)
      .then((items) => { if (!signal.aborted) setTaskList({ projectId, items }); })
      .catch((error) => { if (!signal.aborted) setTaskListError(error.message); });
    return () => controller.abort();
  }, [token, projectId, taskListRetry, refreshVersion]);

  const projectTasks = useMemo(() => {
    if (!liveProject) return [];
    const known = tasks.filter((task) => belongsTo(task, liveProject));
    if (taskList?.projectId !== projectId) return known;
    return [...taskList.items, ...known.filter((task) => !task.isServerTask)];
  }, [tasks, liveProject, projectId, taskList]);
  const selectedProjectTask = projectTasks.find((task) => task.id === selectedTaskId);

  const members = useMemo(() => [...new Set(liveProject?.memberIds ?? [])].map((id) =>
    [...memberRecords, ...employees].find((employee) =>
      String(employee.id) === String(id) || String(employee.empId) === String(id)
    ) ?? { id, name: "Employee details unavailable" }
  ), [liveProject?.memberIds, memberRecords, employees]);

  const candidates = employees.filter(
    (employee) =>
      !members.some(
        (member) =>
          String(member.id) === String(employee.id)
      )
  );

  const latestCommentActivity = activityItems
    .filter((item) => ["COMMENT_ADDED", "COMMENT_UPDATED", "COMMENT_DELETED"].includes(item.action))
    .slice(0, 2)
    .map((item) => ({
      id: item._id ?? item.id,
      text: item.message ?? item.commentText ?? "Comment activity",
      by: item.actorDetails?.actorName ?? item.actorRole ?? "",
      at: item.createdAt ?? item.at,
    }));

  const count = (value) =>
    projectTasks.filter(
      (task) => bucket(task.status) === value
    ).length;

  const total = projectTasks.length;
  const completed = count("completed");

  const progress = total
    ? Math.round((completed / total) * 100)
    : 0;

  const nameOf = (value) =>
    employees.find(
      (employee) =>
        String(employee.id) === String(value) ||
        String(employee.empId) === String(value)
    )?.name ||
    value ||
    "Unassigned";

  if (!liveProject) return null;

  const status =
    statusById(liveProject.status || "upcoming") || {
      title: "Upcoming",
      tone: "neutral",
    };

  const statusOptions = PROJECT_STATUSES || [];
  const canUpdate = typeof saveProject === "function";

  const memberOptions = [
    {
      id: "",
      title: "Select employee",
      color: "#aaa1ad",
    },
    ...candidates.map((employee) => ({
      id: String(employee.id),
      title: `${employee.name} — ${employee.role || "Employee"}`,
      color: "#c96789",
    })),
  ];

  function openProjectEditor() {
    if (isAdmin) {
      if (onEdit) onEdit();
      else navigate("/projects", { state: { editProjectId: liveProject.id } });
      return;
    }
    setError("");
    setTab("Overview");
    setProjectDraft({ name: liveProject.name || "", client: liveProject.client || "", owner: liveProject.owner || "", description: liveProject.description || "" });
  }

  async function saveProjectDetails(event) {
    event.preventDefault();
    if (!canUpdate || saving || !projectDraft) return;
    setSaving(true);
    setError("");
    try {
      const updated = await saveProject(liveProject.id, projectDraft);
      if (updated?.id === projectId) setDetail(updated);
      setProjectDraft(null);
      projectComments.reload();
      setRefreshVersion((version) => version + 1);
    } catch (error) {
      setError(error.message || "Could not save project details.");
    } finally {
      setSaving(false);
    }
  }

  async function saveStatus() {
    if (
      !canUpdate ||
      saving ||
      (nextStatus === liveProject.status && !holdReason.trim())
    ) {
      return;
    }

    const reason = holdReason.trim();

    if (nextStatus === "hold" && !reason) {
      setError(
        "Please enter a reason before putting this project on hold."
      );
      return;
    }

    setError("");
    setSaving(true);

    const changes = { status: nextStatus };

    try {
      const updated = await saveProject(liveProject.id, changes);
      if (updated?.id === projectId) setDetail(updated);
      setRefreshVersion((version) => version + 1);
      if (nextStatus === "hold" && reason) {
        if (!await projectComments.save(reason)) {
          throw new Error("Status saved, but the reason could not be posted as a comment.");
        }
      }
      projectComments.reload();
      setHoldReason("");
    } catch (err) {
      setError(
        err?.message || "Could not update project status."
      );
    } finally {
      setSaving(false);
    }
  }

  function cancelCommentEdit() {
    setEditingCommentId(null);
    setCommentText("");
  }

  async function addComment(event) {
    event.preventDefault();
    if (saving || commentsBusy || !commentTextContent(commentText)) return;
    if (await projectComments.save(safeCommentHtml(commentText).trim(), editingCommentId)) {
      cancelCommentEdit();
      await refreshActivityItems();
    }
  }

  async function removeComment() {
    if (!commentToDelete || saving || commentsBusy || !projectComments.owns(commentToDelete)) return false;
    if (!await projectComments.remove(commentToDelete.id)) return false;
    if (editingCommentId === commentToDelete.id) cancelCommentEdit();
    void refreshActivityItems();
    return true;
  }

  async function deleteProject() {
    if (!canManage || typeof onDelete !== "function" || deleting) return;

    setDeleting(true);
    setDeleteError("");
    try {
      await onDelete(liveProject.id);
    } catch (err) {
      setDeleteError(err?.message || "Could not delete this project.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Modal
      title="Project details"
      closeOnEsc={!commentToDelete}
      size="lg"
      onClose={onClose}
    >
      <div className="pd">
        {/* PROJECT HEADER */}

        <header className="pd-head">
          <div className="pd-head-text">
            <h3>
              {liveProject.name || "Untitled project"}
            </h3>
            <p>
              Project ID: {liveProject.projectID || "-"}
            </p>
          </div>

          <span
            className={`pd-status pd-status--${status.tone}`}
          >
            {status.title}
          </span>
        </header>

        {/* TABS */}

        <nav className="pd-tabs" role="tablist">
          {TABS.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={tab === item}
              className={
                tab === item
                  ? "pd-tab is-active"
                  : "pd-tab"
              }
              onClick={() => {
                if (item !== "Tasks") setSelectedTaskId(null);
                setTab(item);
              }}
            >
              {item}
            </button>
          ))}
        </nav>

        {detailsError && <p className="pd-error" role="alert">{detailsError}{" "}
          <button type="button" className="pd-link" onClick={() => setRefreshVersion((version) => version + 1)}>Retry</button>
        </p>}
        {error && (
          <p className="pd-error" role="alert">
            {error}
          </p>
        )}

        {/* OVERVIEW */}

        {tab === "Overview" && (
          <div className="pd-body">
            {canEditDetails && projectDraft && (
              <form className="pd-card pd-wide" onSubmit={saveProjectDetails}>
                <h4>Edit project details</h4>
                {[["name", "Project name"], ["client", "Client"], ["owner", "Project owner"]].map(([key, label]) => (
                  <label className="pd-label" key={key}>{label}
                    <input className="pd-textarea" value={projectDraft[key]} required={key !== "client"}
                      onChange={(event) => setProjectDraft({ ...projectDraft, [key]: event.target.value })} />
                  </label>
                ))}
                <label className="pd-label">Description
                  <textarea className="pd-textarea" rows={3} value={projectDraft.description}
                    onChange={(event) => setProjectDraft({ ...projectDraft, description: event.target.value })} />
                </label>
                <div className="modal-actions">
                  <Button variant="secondary" disabled={saving} onClick={() => setProjectDraft(null)}>Cancel</Button>
                  <Button type="submit" disabled={saving}>Save project</Button>
                </div>
              </form>
            )}
            <div className="pd-overview-grid">

              {/* PROJECT OVERVIEW */}

              <section className="pd-card">
                <h4>Project overview</h4>

                <p className="pd-desc">
                  {liveProject.description ||
                    "No description added yet."}
                </p>

                <dl className="pd-facts">
                  <div>
                    <dt>Client</dt>
                    <dd>{liveProject.client || "-"}</dd>
                  </div>

                  <div>
                    <dt>Project owner</dt>
                    <dd>{liveProject.owner || "-"}</dd>
                  </div>

                  <div>
                    <dt>Assigned team</dt>
                    <dd>{liveProject.team || "-"}</dd>
                  </div>
                </dl>
              </section>

              {/* PROJECT STATUS */}

              <section className="pd-card">
                <h4>Project status</h4>

                {canUpdate ? <>
                <label className="pd-label">
                  Change status
                </label>

                <div className="pd-status-dropdown">
                  <Dropdown
                    value={nextStatus}
                    options={statusOptions}
                    onChange={(value) => {
                      if (!canUpdate || saving) return;

                      setNextStatus(value);
                      setError("");
                    }}
                  />
                </div>

                {nextStatus === "hold" &&
                  nextStatus !== liveProject.status && (
                    <>
                      <label
                        className="pd-label"
                        htmlFor="pd-hold-reason"
                      >
                        Reason for hold *
                      </label>

                      <textarea
                        id="pd-hold-reason"
                        className="pd-textarea"
                        rows={3}
                        value={holdReason}
                        onChange={(event) =>
                          setHoldReason(event.target.value)
                        }
                        placeholder="Explain why this project is on hold..."
                        required
                      />
                    </>
                  )}

                {nextStatus !== liveProject.status && (
                  <button
                    type="button"
                    className="pd-primary"
                    onClick={saveStatus}
                    disabled={
                      !canUpdate ||
                      saving ||
                      (nextStatus === "hold" &&
                        !holdReason.trim())
                    }
                  >
                    {saving
                      ? "Saving..."
                      : "Save status"}
                  </button>
                )}

                </> : <p className="pd-hint">{status.title}</p>}
              </section>

              {/* PROJECT MEMBERS */}

              <section className="pd-card">
                <div className="pd-card-head">
                  <h4>
                    Project members ({members.length})
                  </h4>

                  {canManage && candidates.length > 0 &&
                    typeof onAddMember ===
                      "function" && (
                      <button
                        type="button"
                        className="pd-link"
                        onClick={() =>
                          setAdding((value) => !value)
                        }
                      >
                        {adding ? "Done" : "Add member"}
                      </button>
                    )}
                </div>

                {canManage && adding && (
                  <div className="pd-member-dropdown">
                    <Dropdown
                      value=""
                      options={memberOptions}
                      onChange={(id) => {
                        if (id) {
                          onAddMember?.(id);
                        }
                      }}
                    />
                  </div>
                )}

                {members.length === 0 ? (
                  <p className="pd-empty">
                    No employees assigned to this
                    project yet.
                  </p>
                ) : (
                  <ul className="pd-members">
                    {members.map((member) => (
                      <li
                        key={member.id}
                        className="pd-member"
                      >
                        <span className="pd-avatar">
                          {initials(member.name)}
                        </span>

                        <div className="pd-member-info">
                          <strong>
                            {member.name}
                          </strong>

                          <span>
                            {member.role || "Employee"}
                          </span>

                        </div>

                        {canManage && adding &&
                          typeof onRemoveMember ===
                            "function" && (
                            <button
                              className="pd-remove"
                              type="button"
                              aria-label={`Remove ${member.name}`}
                              onClick={() =>
                                onRemoveMember(member.id)
                              }
                            >
                              ×
                            </button>
                          )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* PROJECT DATES */}

              <section className="pd-card">
                <h4>Project dates</h4>

                <dl className="pd-facts">
                  <div>
                    <dt>Start date</dt>
                    <dd>
                      {fmtDate(liveProject.startDate)}
                    </dd>
                  </div>

                  <div>
                    <dt>Expected end date</dt>
                    <dd>
                      {fmtDate(liveProject.endDate)}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* PROJECT PROGRESS */}

              <section className="pd-card">
                <div className="pd-card-head">
                  <h4>Project progress</h4>

                  <strong className="pd-percent">
                    {progress}%
                  </strong>
                </div>

                <div
                  className="pd-bar"
                  role="progressbar"
                  aria-valuenow={progress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <span
                    style={{
                      width: `${progress}%`,
                    }}
                  />
                </div>

                <p className="pd-hint">
                  {total
                    ? `${completed} of ${total} tasks completed`
                    : "Progress starts once tasks are added."}
                </p>
              </section>

              {/* RELATED TASKS */}

              <section className="pd-card">
                <div className="pd-card-head">
                  <h4>Related tasks</h4>

                  {total > 0 && (
                    <button
                      className="pd-link"
                      type="button"
                      onClick={() => setTab("Tasks")}
                    >
                      View all
                    </button>
                  )}
                </div>

                <dl className="pd-stats">
                  <div>
                    <dt>Total</dt>
                    <dd>{total}</dd>
                  </div>

                  <div>
                    <dt>Completed</dt>
                    <dd>{completed}</dd>
                  </div>

                  <div>
                    <dt>In progress</dt>
                    <dd>{count("inprogress")}</dd>
                  </div>

                  <div>
                    <dt>Pending</dt>
                    <dd>{count("pending")}</dd>
                  </div>
                </dl>
              </section>

              {/* COMMENTS */}

              <section className="pd-card pd-wide">
                <h4>
                  Comments ({comments.length})
                </h4>

                <form
                  onSubmit={addComment}
                  className="pd-comment-form"
                >
                  <MentionCommentInput key={editingCommentId || "new-comment"}
                    value={commentText} onChange={setCommentText}
                    placeholder={editingCommentId ? "Edit your comment..." : "Add a project comment..."}
                    disabled={saving || commentsBusy} />

                  {editingCommentId && <button type="button" className="pd-link" onClick={cancelCommentEdit}>Cancel edit</button>}
                  <button type="submit" className="pd-primary" disabled={saving || commentsBusy || !commentTextContent(commentText)}>
                    {editingCommentId ? "Save comment" : "Post comment"}
                  </button>
                </form>
                {projectComments.loading && <p className="pd-empty" role="status">Loading comments…</p>}
                {projectComments.error && <p className="pd-error" role="alert">
                  {projectComments.error} {projectComments.comments === null && <button type="button" className="pd-link" onClick={projectComments.reload}>Retry</button>}
                </p>}
                {projectComments.comments && comments.length === 0 && <p className="pd-empty">No comments yet.</p>}
                {focusCommentId && projectComments.comments && !comments.some((comment) => comment.id === focusCommentId) && <p className="pd-empty" role="status">This comment is no longer available.</p>}
                {comments.length > 0 && <div className="pd-comments">
                  {comments.map((comment) => (
                    <article key={comment.id}
                      className={comment.id === focusCommentId ? "pd-comment notification-comment-target" : "pd-comment"}
                      ref={comment.id === focusCommentId ? focusedComment : null} tabIndex={comment.id === focusCommentId ? -1 : undefined}>
                      <div className="pd-comment-meta">
                        <strong>{comment.author}</strong>
                        <span>{fmtStamp(comment.createdAt)}{comment.editedAt && " (edited)"}</span>
                      </div>
                      <div className="comment-mention-body" dangerouslySetInnerHTML={{ __html: safeCommentHtml(comment.text) }} />
                      {projectComments.owns(comment) && (
                        <div className="pd-comment-actions">
                          <Button size="sm" variant="secondary" icon={Pencil} disabled={saving || commentsBusy} onClick={() => {
                            setEditingCommentId(comment.id);
                            setCommentText(comment.text);
                          }}>Edit</Button>
                          <Button size="sm" variant="secondary" icon={Trash2} className="pd-comment-delete"
                            disabled={saving || commentsBusy} onClick={() => setCommentToDelete(comment)}>
                            Delete
                          </Button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>}
              </section>

              {/* LATEST ACTIVITY */}

              <section className="pd-card pd-wide">
                <div className="pd-card-head">
                  <h4>Latest activity</h4>

                  {activityItems.length > 0 && (
                    <button
                      className="pd-link"
                      type="button"
                      onClick={() =>
                        setTab("Activity History")
                      }
                    >
                      View all
                    </button>
                  )}
                </div>

                {activityLoading ? (
                  <p className="pd-empty">Loading latest activity…</p>
                ) : activityError ? (
                  <p className="pd-error" role="alert">{activityError}</p>
                ) : (
                  <ActivityList
                    items={latestCommentActivity}
                    emptyText="No recent comment activity."
                  />
                )}
              </section>
            </div>
          </div>
        )}

        {/* TASKS TAB */}

        {tab === "Tasks" && (
          <div className="pd-body">
            {taskListError && <p className="pd-error" role="alert">{taskListError}{" "}
              <button type="button" className="pd-link" onClick={() => setTaskListRetry((value) => value + 1)}>Retry</button>
            </p>}
            {!taskList && !taskListError && token && <p className="pd-empty" role="status">Loading project tasks…</p>}
            {selectedProjectTask ? (
              <ProjectTaskDetails key={selectedProjectTask.id} task={selectedProjectTask} token={token} canEdit={canManage}
                onBack={() => setSelectedTaskId(null)} />
            ) : projectTasks.length > 0 ? (
              <ul className="pd-tasks">
                {projectTasks.map((task) => (
                  <li key={task.id}>
                    <button type="button" className="pd-task pd-task-open" onClick={() => setSelectedTaskId(task.id)}>
                      <div><strong>{task.title || task.name || "Untitled task"}</strong>
                        <span>{[task.ticketId, nameOf(task.assignee)].filter(Boolean).join(" · ")}</span>
                      </div>
                      <span className={"pd-chip pd-chip--" + bucket(task.status)}>{taskStatusLabel(task.status)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (taskList || !token) && <p className="pd-empty pd-empty--block">No tasks assigned to this project.</p>}
          </div>
        )}

        {/* ACTIVITY HISTORY TAB */}

        {tab === "Activity History" && (
          <div className="pd-body">
            <section className="pd-card">
              {activityLoading ? (
                <p className="pd-empty">Loading activity...</p>
              ) : activityError ? (
                <p className="pd-error" role="alert">{activityError}</p>
              ) : (
                <ActivityList
                  items={activityItems.map((item) => ({
                    id: item._id ?? item.id,
                    text: item.message ?? "Project activity",
                    by: item.actorDetails?.actorName ?? item.actorRole ?? "",
                    at: item.createdAt ?? item.at,
                  }))}
                />
              )}
            </section>
          </div>
        )}
        {/* PROJECT FILES TAB */}

{tab === "Project Files" && (
  <div className="pd-body">
    <section className="pd-card pd-wide">
      <div className="pd-card-head">
        <div>
          <h4>Project files</h4>
          <p className="pd-hint">
            Manage and access files related to this project.
          </p>
        </div>

        {canManage && <button
          type="button"
          className="pd-upload-btn"
          onClick={() => setShowUploadSoon(true)}
        >
          <Upload size={15} />
          Upload files
        </button>}
      </div>

      {showUploadSoon ? (
        <div className="pd-soon" role="status">
          <FileUp size={22} />

          <div>
            <strong>Coming soon</strong>
            <p>
              File uploads for each project will be available soon.
            </p>
          </div>

          <button
            type="button"
            className="pd-link"
            onClick={() => setShowUploadSoon(false)}
          >
            Dismiss
          </button>
        </div>
      ) : (
        <div className="pd-empty pd-empty--block">
          <FileUp size={28} />
          <p>No files uploaded yet.</p>
          <span>
            Upload project documents, images and other files here.
          </span>
        </div>
      )}
    </section>
  </div>
)}
      </div>

      {/* FOOTER */}

      <div className="modal-actions pd-actions">
        {canManage && typeof onDelete === "function" && (
          <Button
            variant="secondary"
            icon={Trash2}
            onClick={() => {
              setDeleteError("");
              setShowDeleteConfirm(true);
            }}
            disabled={deleting}
          >
            Delete project
          </Button>
        )}
        <Button
          variant="secondary"
          onClick={onClose}
        >
          Close
        </Button>

        {canEditDetails && !projectDraft && (
          <Button onClick={openProjectEditor}>
            Edit project
          </Button>
        )}
      </div>

      {commentToDelete && (
        <DeleteCommentDialog onCancel={() => setCommentToDelete(null)} onConfirm={removeComment} error={projectComments.error} />
      )}
      {showDeleteConfirm && (
        <div className="pd-confirm-overlay">
          <section
            className="pd-confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="pd-delete-title"
            aria-describedby="pd-delete-description"
          >
            <h3 id="pd-delete-title">Delete project?</h3>
            <p id="pd-delete-description">
              This will permanently delete <strong>{liveProject.name}</strong>.
              This action cannot be undone.
            </p>
            {deleteError && <p className="pd-error" role="alert">{deleteError}</p>}
            <div className="pd-confirm-actions">
              <Button
                variant="secondary"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deleting}
              >
                Cancel
              </Button>
              <Button
                className="pd-confirm-delete"
                onClick={deleteProject}
                disabled={deleting}
              >
                {deleting ? "Deleting..." : "Delete project"}
              </Button>
            </div>
          </section>
        </div>
      )}
    </Modal>
  );
}

function taskStatusLabel(status) {
  if (status === "testing") return "Testing";
  return TASK_COLUMNS.find((column) => column.id === status)?.title || "Pending";
}

function ProjectTaskDetails({ task, token, canEdit, onBack }) {
  const { updateTask } = useBoards();
  const [pendingPriority, setPendingPriority] = useState(false);
  const [priorityError, setPriorityError] = useState("");
  const [detail, setDetail] = useState(null);
  const [activity, setActivity] = useState(null);
  const [detailError, setDetailError] = useState("");
  const [activityError, setActivityError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!task.isServerTask || !token) return;
    const controller = new AbortController();
    const { signal } = controller;
    setDetailError("");
    setActivityError("");
    taskRequest(token, "/" + encodeURIComponent(task.id), { signal })
      .then(normalizeTask)
      .then((item) => { if (!signal.aborted) setDetail(item); })
      .catch((error) => { if (!signal.aborted) setDetailError(error.message); });
    getTaskActivity(token, task.id, signal)
      .then((items) => { if (!signal.aborted) setActivity(items.map((item) => ({
        id: item._id,
        text: item.message || "Task activity",
        by: item.actorDetails?.actorName || [item.actorDetails?.firstName, item.actorDetails?.lastName].filter(Boolean).join(" ") || item.actorRole,
        at: item.createdAt,
      }))); })
      .catch((error) => { if (!signal.aborted) setActivityError(error.message); });
    return () => controller.abort();
  }, [task.id, task.isServerTask, token, retry]);

  const current = detail ?? task;
  const history = task.isServerTask ? activity : taskActivity([task]);

  async function savePriority(priority) {
    if (!canEdit || !task.isServerTask || pendingPriority || priority === current.priority) return;
    setPendingPriority(true);
    setPriorityError("");
    try {
      await updateTask(current.boardId, current.id, { priority });
      setDetail({ ...current, priority });
      setRetry((value) => value + 1);
    } catch (error) {
      setPriorityError(error.message || "Unable to update task priority.");
    } finally {
      setPendingPriority(false);
    }
  }
  return (
    <section className="pd-card pd-project-task-details">
      <div className="pd-project-task-header">
        <div><h4>{current.title || current.name || "Untitled task"}</h4>
          {current.ticketId && <p className="pd-hint">{current.ticketId}</p>}
        </div>
        <Button size="sm" variant="secondary" icon={X} onClick={onBack}>Close task</Button>
      </div>
      {detailError && <p className="pd-error" role="alert">{detailError}</p>}
      <dl className="pd-project-task-fields">
        <div><dt>Status</dt><dd>{taskStatusLabel(current.status)}</dd></div>
        <div><dt>Assignee</dt><dd>{current.assignee || "Unassigned"}</dd></div>
        <div>
          <dt>Priority</dt>
          <dd>{canEdit && task.isServerTask
            ? <Dropdown compact label="Task priority" value={current.priority} options={TASK_PRIORITIES}
                disabled={pendingPriority} onChange={savePriority} />
            : current.priority || "—"}</dd>
        </div>
        <div><dt>Start date</dt><dd>{fmtDate(current.startDate)}</dd></div>
        <div><dt>Due date</dt><dd>{fmtDate(current.dueDate || current.endDate)}</dd></div>
      </dl>
      {priorityError && <p className="pd-error" role="alert">{priorityError}</p>}
      {current.description && <p className="pd-project-task-description">{commentTextContent(current.description)}</p>}
      <h4>Task activity</h4>
      {activityError && <p className="pd-error" role="alert">{activityError}</p>}
      {(detailError || activityError) && <button type="button" className="pd-link" onClick={() => setRetry((value) => value + 1)}>Retry</button>}
      {history ? <ActivityList items={history} emptyText="No task activity yet." />
        : !activityError && <p role="status" className="pd-empty">Loading task activity…</p>}
    </section>
  );
}

function ActivityList({ items = [], emptyText = "No activity yet." }) {
  if (!items.length) {
    return (
      <p className="pd-empty">
        {emptyText}
      </p>
    );
  }

  return (
    <ol className="pd-timeline">
      {items.map((item, index) => (
        <li key={item.id ?? index}>
          <p>{commentTextContent(item.text || "")}</p>

          <span>
            {item.by ? `${item.by} · ` : ""}
            {fmtStamp(item.at)}
          </span>
        </li>
      ))}
    </ol>
  );
}
