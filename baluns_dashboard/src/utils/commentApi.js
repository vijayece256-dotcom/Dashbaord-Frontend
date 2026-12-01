import { API_BASE_URL } from "../config/env.js";

const normalizeComment = (comment, method) => {
  const id = String(comment._id);
  const employee = comment.employeeDetails ?? comment.employee;
  const objectIdTime = /^[a-f0-9]{24}$/i.test(id) ? parseInt(id.slice(0, 8), 16) * 1000 : null;
  const createdAt = comment.createdAt ?? (objectIdTime === null ? undefined : new Date(objectIdTime).toISOString());
  const edited = method === "PUT" || (comment.createdAt
    ? comment.updatedAt !== comment.createdAt
    : objectIdTime !== null && Date.parse(comment.updatedAt) >= objectIdTime + 1000);
  return {
    id,
    text: comment.comments,
    authorId: String(employee?.employeeId ?? ""),
    author: employee?.employeeName || [employee?.firstName, employee?.lastName].filter(Boolean).join(" ") || "Unknown author",
    createdAt,
    editedAt: edited ? comment.updatedAt : undefined,
  };
};

export async function commentRequest(token, type, targetId, { method = "GET", commentId, text, signal } = {}) {
  const query = new URLSearchParams({ type, [type + "Id"]: targetId });
  const path = commentId ? "/" + encodeURIComponent(commentId) : "";
  const response = await fetch(API_BASE_URL + "/v1/comments" + path + "?" + query, {
    method, signal,
    headers: { Accept: "application/json", Authorization: "Bearer " + token,
      ...(text !== undefined && { "Content-Type": "application/json" }) },
    ...(text !== undefined && { body: JSON.stringify({ comments: text }) }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(Object.values(result?.errors ?? {}).find((value) => typeof value === "string") || result?.message || "Comment request failed (" + response.status + ").");
  if (method === "DELETE") return;
  if (method === "GET") {
    if (!Array.isArray(result?.comments)) throw new Error("Invalid comments response.");
    return result.comments.map((comment) => normalizeComment(comment, method));
  }
  if (!result?._id) throw new Error("Invalid comment response.");
  return normalizeComment(result, method);
}
