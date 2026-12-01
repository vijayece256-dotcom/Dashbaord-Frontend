import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "../../context/AuthContext.jsx";
import { useEmployees } from "../../context/EmployeesContext.jsx";
import { API_BASE_URL } from "../../config/env.js";
import { isMentionId, safeCommentHtml } from "../../utils/commentHtml.js";
import "./CommentMentions.css";

export function useCommentMentions(editorRef, onChange, enabled = true) {
  const { token } = useAuth();
  const { employees } = useEmployees();
  const listId = useId();
  const matchRange = useRef(null);
  const [query, setQuery] = useState(null);
  const [active, setActive] = useState(0);
  const [results, setResults] = useState(null);
  const open = enabled && query !== null;
  const options = results?.query === query ? results.items : [];

  useEffect(() => {
    if (!open || !token || query.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(API_BASE_URL + "/v1/employee/mention-search?" + new URLSearchParams({ q: query }), {
          headers: { Authorization: "Bearer " + token, Accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) throw Error("Employee search unavailable.");
        const data = await response.json();
        if (!Array.isArray(data.employees)) throw Error("Invalid employee search response.");
        if (!controller.signal.aborted) {
          setResults({ query, items: data.employees.filter((item) => isMentionId(item.employeeId)), error: "" });
        }
      } catch (error) {
        if (!controller.signal.aborted) setResults({ query, items: [], error: error.message });
      }
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [token, open, query]);

  const close = () => {
    matchRange.current = null;
    setResults(null);
    setQuery(null);
    setActive(0);
  };

  function inspect() {
    if (!enabled) return;
    const editor = editorRef.current;
    const selection = window.getSelection();
    const node = selection?.anchorNode;
    if (!selection?.isCollapsed || node?.nodeType !== 3 || !editor?.contains(node) ||
        node.parentElement?.closest("[data-mention-id]")) {
      close();
      return;
    }
    const end = selection.anchorOffset;
    const match = /(?:^|[\s(])@([^@\s]{0,50})$/.exec(node.textContent.slice(0, end));
    if (!match) { close(); return; }
    const range = document.createRange();
    range.setStart(node, end - match[1].length - 1);
    range.setEnd(node, end);
    matchRange.current = range;
    if (query !== match[1]) {
      setActive(0);
      setResults(null);
      setQuery(match[1]);
    }
  }

  function choose(employee) {
    const range = matchRange.current;
    const editor = editorRef.current;
    if (!range || !editor?.contains(range.commonAncestorContainer)) return;
    const mention = document.createElement("span");
    mention.dataset.mentionId = employee.employeeId;
    mention.contentEditable = "false";
    mention.textContent = "@" + employee.displayName;
    const space = document.createTextNode("\u00a0");
    range.deleteContents();
    range.insertNode(space);
    range.insertNode(mention);
    editor.focus();
    const caret = document.createRange();
    caret.setStart(space, 1);
    caret.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(caret);
    onChange(editor.innerHTML);
    close();
  }

  function onKeyDown(event) {
    if (!open || event.nativeEvent.isComposing) return false;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return true;
    }
    if (!options.length) return false;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
      return true;
    }
    if ((event.key === "Enter" || event.key === "Tab") && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      choose(options[active] ?? options[0]);
      return true;
    }
    return false;
  }

  const menu = open && (
    <div className="comment-mention-menu" id={listId} role="listbox" aria-label="Employees to mention">
      {!options.length && <p role="status">{query.length < 2 ? "Type at least 2 characters to find an employee." :
        results?.query !== query ? "Searching…" : results.error || "No matching employees."}</p>}
      {options.map((employee, index) => {
        const directoryEmployee = employees.find((item) => String(item.id) === String(employee.employeeId));
        const description = employee.designationName || employee.designation?.designationName ||
          employee.designation?.name || (typeof employee.designation === "string" ? employee.designation : "") ||
          directoryEmployee?.role || employee.employeeCode;
        return (
          <button key={employee.employeeId} id={listId + "-" + index} type="button" role="option"
            aria-selected={index === active} tabIndex={-1} onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setActive(index)} onClick={() => choose(employee)}>
            <strong>{employee.displayName}</strong>
            {description && <span>{description}</span>}
          </button>
        );
      })}
    </div>
  );
  return {
    inspect, onKeyDown, menu, close,
    attributes: { "aria-autocomplete": "list", "aria-controls": open ? listId : undefined,
      "aria-activedescendant": open && options.length ? listId + "-" + active : undefined },
  };
}

export function RichToolbar({ editorRef, disabled = false }) {
  const commands = [
    ["bold", "B", "Bold"], ["italic", "I", "Italic"],
    ["underline", "U", "Underline"],
    ["insertUnorderedList", "• List", "Bullet list"],
    ["insertOrderedList", "1. List", "Numbered list"],
  ];
  return (
    <div className="detail-toolbar" role="toolbar" aria-label="Text formatting">
      {commands.map(([command, label, title]) => (
        <button key={command} type="button" disabled={disabled} title={title} aria-label={title}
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

export function initializeCommentEditor(editor, value) {
  editor.innerHTML = safeCommentHtml(value);
  editor.querySelectorAll("[data-mention-id]").forEach((mention) => { mention.contentEditable = "false"; });
}

export function MentionCommentInput({ value, onChange, placeholder, disabled }) {
  const editor = useRef(null);
  const mentions = useCommentMentions(editor, onChange, !disabled);
  useLayoutEffect(() => { initializeCommentEditor(editor.current, value); }, []);
  useLayoutEffect(() => {
    if (!value && editor.current.innerHTML) editor.current.innerHTML = "";
  }, [value]);
  return (
    <div className="comment-mention-input">
      <RichToolbar editorRef={editor} disabled={disabled} />
      <div ref={editor} className="pd-textarea" role="textbox" aria-label={placeholder} aria-multiline="true"
        aria-disabled={disabled} contentEditable={!disabled} suppressContentEditableWarning
        data-placeholder={placeholder} {...mentions.attributes}
        onInput={(event) => { onChange(event.currentTarget.innerHTML); mentions.inspect(); }}
        onClick={mentions.inspect} onBlur={mentions.close}
        onKeyUp={(event) => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) mentions.inspect(); }}
        onKeyDown={mentions.onKeyDown}
        onPaste={(event) => {
          event.preventDefault();
          document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
        }} />
      {mentions.menu}
    </div>
  );
}
