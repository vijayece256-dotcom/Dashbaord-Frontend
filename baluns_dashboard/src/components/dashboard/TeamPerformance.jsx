import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Card from "../common/Card.jsx";
import ProgressBar from "../common/ProgressBar.jsx";
import { Info } from "lucide-react";
import "./TeamPerformance.css";

const displayRate = (value) => value == null ? "N/A" : `${value}%`;

function TeamTooltip({ team }) {
  const buttonRef = useRef(null);
  const tooltipId = useId();
  const closeTimer = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState(null);

  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };

  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = setTimeout(() => setIsOpen(false), 140);
  };

  const showTooltip = () => {
    cancelClose();
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const below = rect.top < 220 && rect.bottom + 200 < window.innerHeight;
    const left = window.innerWidth < 260
      ? window.innerWidth / 2
      : Math.min(window.innerWidth - 130, Math.max(130, rect.left + rect.width / 2));
    setPosition({ left, top: below ? rect.bottom + 10 : rect.top - 10, below });
    setIsOpen(true);
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const closeTooltip = () => setIsOpen(false);
    window.addEventListener("scroll", closeTooltip, true);
    window.addEventListener("resize", closeTooltip);
    return () => {
      window.removeEventListener("scroll", closeTooltip, true);
      window.removeEventListener("resize", closeTooltip);
    };
  }, [isOpen]);

  return (
    <span
      className="team-info-wrap"
      onMouseEnter={showTooltip}
      onMouseLeave={scheduleClose}
      onFocusCapture={showTooltip}
      onBlurCapture={scheduleClose}
    >
      <button
        ref={buttonRef}
        className="team-info-button"
        type="button"
        aria-label={`${team.teamName} task breakdown`}
        aria-describedby={isOpen ? tooltipId : undefined}
      >
        <Info size={15} aria-hidden="true" />
      </button>
      {isOpen && position && createPortal(
        <span
          id={tooltipId}
          className={`team-tooltip${position.below ? " team-tooltip-below" : ""}`}
          role="tooltip"
          style={{ left: position.left, top: position.top }}
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
        >
          <span className="team-tooltip-title">{team.teamName}</span>
          <span className="team-tooltip-row"><span>New</span><strong>{team.newTasks ?? 0}</strong></span>
          <span className="team-tooltip-row"><span>In progress</span><strong>{team.inProgressTasks ?? 0}</strong></span>
          <span className="team-tooltip-row"><span>On hold</span><strong>{team.onHoldTasks ?? 0}</strong></span>
          <span className="team-tooltip-row"><span>Overdue</span><strong>{team.overdueTasks ?? 0}</strong></span>
          <span className="team-tooltip-row"><span>Completed</span><strong>{team.completedTasks ?? 0}</strong></span>
        </span>,
        document.body
      )}
    </span>
  );
}

export default function TeamPerformance({ teams = [], loading = false, error = "" }) {
  return (
    <Card title="Team performance" className="team-perf">
      {loading ? (
        <p className="team-empty" role="status">Loading team performance…</p>
      ) : error ? (
        <p className="team-empty team-error" role="alert">{error}</p>
      ) : !Array.isArray(teams) || teams.length === 0 ? (
        <p className="team-empty">No team performance data available.</p>
      ) : (
        <ul className="team-list">
          {teams.map((team, index) => (
            <li key={`${team.teamName ?? "team"}-${index}`}>
              <div className="team-row">
                <span className="team-name">{team.teamName}</span>
                <TeamTooltip team={team} />
                <span className="team-meta">{team.completedTasks ?? 0}/{team.totalTasks ?? 0} tasks</span>
                <strong className="team-pct">{displayRate(team.taskCompletionRate)}</strong>
              </div>
              <ProgressBar value={team.taskCompletionRate ?? 0} label={`${team.teamName} task completion`} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
