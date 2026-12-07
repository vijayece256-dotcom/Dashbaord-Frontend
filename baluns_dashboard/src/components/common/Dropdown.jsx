// import { useEffect, useRef, useState } from "react";
// import { ChevronDown, Check } from "lucide-react";
// import "./Dropdown.css";

// export default function StatusSelect({ value, options, onChange }) {
//   const [open, setOpen] = useState(false);
//   const [active, setActive] = useState(0);
//   const rootRef = useRef(null);

//   const current = options.find((o) => o.id === value) || options[0];

//   useEffect(() => {
//     if (!open) return;
//     const onDown = (e) => {
//       if (!rootRef.current.contains(e.target)) setOpen(false);
//     };
//     document.addEventListener("mousedown", onDown);
//     return () => document.removeEventListener("mousedown", onDown);
//   }, [open]);

//   const openMenu = () => {
//     setActive(Math.max(0, options.findIndex((o) => o.id === value)));
//     setOpen(true);
//   };

//   const choose = (id) => {
//     onChange(id);
//     setOpen(false);
//   };

//   const onKeyDown = (e) => {
//     if (e.key === "Escape" && open) {
//       e.stopPropagation(); // close the menu only, not the popup
//       setOpen(false);
//       return;
//     }
//     if (e.key === "ArrowDown" || e.key === "ArrowUp") {
//       e.preventDefault();
//       if (!open) return openMenu();
//       const step = e.key === "ArrowDown" ? 1 : -1;
//       setActive((i) => (i + step + options.length) % options.length);
//       return;
//     }
//     if ((e.key === "Enter" || e.key === " ") && open) {
//       e.preventDefault();
//       if (options[active]) choose(options[active].id);
//     }
//   };

//   return (
//     <div className="status-select" ref={rootRef} onKeyDown={onKeyDown}>
//       <button
//         type="button"
//         className={`status-trigger ${open ? "status-trigger-open" : ""}`}
//         aria-haspopup="listbox"
//         aria-expanded={open}
//         onClick={() => (open ? setOpen(false) : openMenu())}
//       >
//         <span className="status-dot" style={{ background: current.color }} />
//         <span className="status-text">{current.title}</span>
//         <ChevronDown size={16} className="status-chevron" />
//       </button>

//       {open && (
//         <ul className="status-menu" role="listbox">
//           {options.map((o, i) => (
//             <li
//               key={o.id}
//               role="option"
//               aria-selected={o.id === value}
//               className={`status-option ${i === active ? "status-option-active" : ""}`}
//               onMouseEnter={() => setActive(i)}
//               onClick={() => choose(o.id)}
//             >
//               <span className="status-dot" style={{ background: o.color }} />
//               <span className="status-text">{o.title}</span>
//               {o.id === value && <Check size={16} className="status-check" />}
//             </li>
//           ))}
//         </ul>
//       )}
//     </div>
//   );
// }

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Check } from "lucide-react";
import "./Dropdown.css";

export default function Dropdown({
  id,
  value,
  options,
  onChange,
  onOpen,
  emptyMessage,
  label,
  compact = false,
  className = "",
  disabled = false,
  multiple = false,
  selectedAsChips = false,
  selectedOption,
  placeholder = "Select options",
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);

  const selectedIds = multiple
    ? (Array.isArray(value) ? value : []).map(String)
    : [String(value ?? "")];
  const selectedOptions = multiple
    ? options.filter((option) => selectedIds.includes(String(option.id)))
    : [];
  const current = options.find((o) => String(o.id) === String(value)) ?? selectedOption ?? options[0];
  const triggerText = multiple
    ? selectedOptions.map((option) => option.title).join(", ") || placeholder
    : current?.title;

  const singleChipText = current?.subtitle ? current.title + " - " + current.subtitle : current?.title;
  const showSingleChip = !multiple && selectedAsChips && Boolean(current) && (Boolean(value) || current.showAsChip);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (!rootRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const openMenu = () => {
    const selectedIndex = multiple
      ? options.findIndex((option) => selectedIds.includes(String(option.id)))
      : options.findIndex((option) => String(option.id) === String(value));
    setActive(Math.max(0, selectedIndex));
    setOpen(true);
    onOpen?.();
  };

  const choose = (id) => {
    if (multiple) {
      const stringId = String(id);
      const next = selectedIds.includes(stringId)
        ? selectedIds.filter((selectedId) => selectedId !== stringId)
        : [...selectedIds, stringId];
      onChange(next);
      return;
    }
    onChange(id);
    setOpen(false);
  };

  const onKeyDown = (e) => {
    if (e.key === "Escape" && open) {
      e.stopPropagation(); // close the menu only, not a popup around it
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return openMenu();
      if (!options.length) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + options.length) % options.length);
      return;
    }
    if ((e.key === "Enter" || e.key === " ") && open) {
      e.preventDefault();
      if (options[active]) choose(options[active].id);
    }
  };

  return (
    <div
      className={`dropdown ${compact ? "dropdown-compact" : ""} ${className}`}
      ref={rootRef}
      onKeyDown={onKeyDown}
    >
      <button
        id={id}
        type="button"
        className={`dropdown-trigger ${open ? "dropdown-trigger-open" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openMenu())}
      >
          {!multiple && !showSingleChip && current?.avatar && <span className="dropdown-avatar" aria-hidden="true">{current.avatar}</span>}
          {!multiple && !showSingleChip && !current?.avatar && current?.color && <span className="dropdown-dot" style={{ background: current.color }} />}
        <span className={`dropdown-text ${multiple && selectedAsChips ? "dropdown-text-chips" : ""}`}>
          {label && <span className="dropdown-label">{label}: </span>}
          {multiple && selectedAsChips
            ? selectedOptions.length
              ? selectedOptions.map((option) => (
                  <span className="dropdown-selected-chip" key={option.id}>
                    {option.title}
                  </span>
                ))
              : placeholder
            : showSingleChip ? (
              <span className="dropdown-selected-chip" title={singleChipText}>
                {singleChipText}
              </span>
            ) : triggerText}
          {!multiple && !showSingleChip && current?.subtitle && (
            <span className="dropdown-subtitle">{current.subtitle}</span>
          )}
        </span>
        <ChevronDown size={16} className="dropdown-chevron" />
      </button>

      {open && (
        <ul className="dropdown-menu" role="listbox" aria-multiselectable={multiple || undefined}>
          {!options.length && emptyMessage && (
            <li className="dropdown-option" role="option" aria-disabled="true">{emptyMessage}</li>
          )}
          {options.map((o, i) => {
            const selected = multiple
              ? selectedIds.includes(String(o.id))
              : String(o.id) === String(value);

            return (
              <li
                key={o.id}
                role="option"
                aria-selected={selected}
                className={`dropdown-option ${i === active ? "dropdown-option-active" : ""}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o.id)}
              >
                {o.avatar && <span className="dropdown-avatar" aria-hidden="true">{o.avatar}</span>}
                {!o.avatar && o.color && <span className="dropdown-dot" style={{ background: o.color }} />}
                <span className="dropdown-text">
                  {o.title}
                  {o.subtitle && <span className="dropdown-subtitle">{o.subtitle}</span>}
                </span>
                {selected && <Check size={16} className="dropdown-check" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
