const allowed = new Set(["B", "STRONG", "I", "EM", "U", "S", "UL", "OL", "LI", "P", "DIV", "BR", "SPAN", "BLOCKQUOTE", "CODE", "PRE"]);
export const isMentionId = (id) => /^[a-f0-9]{24}$/i.test(id || "");

export function safeCommentHtml(value = "") {
  const doc = new DOMParser().parseFromString(value, "text/html");
  function clean(node) {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 8) { child.remove(); continue; }
      if (child.nodeType !== 1) continue;
      if (!allowed.has(child.tagName)) {
        child.replaceWith(doc.createTextNode(child.textContent || ""));
        continue;
      }
      const mentionId = child.tagName === "SPAN" && child.getAttribute("data-mention-id");
      for (const attr of [...child.attributes]) child.removeAttribute(attr.name);
      if (isMentionId(mentionId)) child.setAttribute("data-mention-id", mentionId);
      clean(child);
    }
  }
  clean(doc.body);
  return doc.body.innerHTML;
}

export const commentTextContent = (html) =>
  new DOMParser().parseFromString(html, "text/html").body.textContent.trim();
