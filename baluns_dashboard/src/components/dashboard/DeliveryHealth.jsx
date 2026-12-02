import { Info } from "lucide-react";
import Card from "../common/Card.jsx";
import "./DeliveryHealth.css";

const RADIUS = 56;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function InfoTooltip({ label, children }) {
  return (
    <span className="health-info-wrap">
      <button className="health-info-button" type="button" aria-label={label}>
        <Info size={15} aria-hidden="true" />
      </button>
      <span className="health-tooltip" role="tooltip">{children}</span>
    </span>
  );
}

export default function DeliveryHealth({ performance, loading, error }) {
  const totalProjects = Number(performance?.project?.totalProject) || 0;
  const completedProjects = Number(performance?.project?.projectCompleted) || 0;
  const projectDone = performance?.totalPerformance ?? 0;
  const taskCompletion = performance?.TaskCompletion;
  const offset = CIRCUMFERENCE * (1 - Number(projectDone) / 100);

  return (
    <Card className="overall-performance" title={<span className="health-title">Overall performance<InfoTooltip label="Project done calculation">
      <span className="health-tooltip-title">How project done is calculated</span>
      <span className="health-tooltip-formula"><span>Projects completed</span><b>/</b><span>Total projects</span></span>
    </InfoTooltip></span>}>
      <div className="health">
        <div className="health-ring">
          <svg
            viewBox="0 0 140 140"
            width="150"
            height="150"
            role="img"
            aria-label={`${projectDone}% of projects done`}
          >
            <circle cx="70" cy="70" r={RADIUS} fill="none" stroke="var(--burgundy-100)" strokeWidth="16" />
            <circle
              cx="70"
              cy="70"
              r={RADIUS}
              fill="none"
              stroke="var(--burgundy-700)"
              strokeWidth="16"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={offset}
              transform="rotate(-90 70 70)"
              style={{ transition: "stroke-dashoffset 0.6s ease" }}
            />
          </svg>
          <div className="health-center">
            <strong>{loading ? "—" : `${projectDone}%`}</strong>
            <span>Projects done</span>
          </div>
        </div>

        {loading ? (
          <p role="status" className="health-message">Loading performance…</p>
        ) : error ? (
          <p role="alert" className="health-message health-alert">{error}</p>
        ) : <ul className="health-list">
          <li>
            <span className="health-label-with-info">
              Project completion
              <InfoTooltip label="Project status breakdown">
                <span className="health-tooltip-title">Project status breakdown</span>
                <span className="health-tooltip-status"><span>In progress</span><b>{performance?.project?.projectInProgress ?? 0}</b></span>
                <span className="health-tooltip-status"><span>On hold</span><b>{performance?.project?.projectOnhold ?? 0}</b></span>
                <span className="health-tooltip-status"><span>Completed</span><b>{performance?.project?.projectCompleted ?? 0}</b></span>
                <span className="health-tooltip-status"><span>Upcoming</span><b>{performance?.project?.projectUpcoming ?? 0}</b></span>
              </InfoTooltip>
            </span>
            <strong>{completedProjects}/{totalProjects}</strong>
          </li>
          <li>
            <span>Task completion</span>
            <strong>{taskCompletion == null ? "—" : `${taskCompletion}%`}</strong>
          </li>
          <li>
            <span>Overdue tasks</span>
            <strong className={Number(performance?.Overduetasks) > 0 ? "health-alert" : ""}>{performance?.Overduetasks ?? "—"}</strong>
          </li>
        </ul>}
      </div>
    </Card>
  );
}
