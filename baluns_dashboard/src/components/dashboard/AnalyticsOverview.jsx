import { useState } from "react";
import { FolderKanban, ListChecks, Users } from "lucide-react";
import Card from "../common/Card.jsx";
import Tabs from "../common/Tabs.jsx";
import "./AnalyticsOverview.css";

const firstDefined = (...values) => values.find((value) => value != null) ?? 0;
const tabs = [
  { id: "projects", label: <span className="analytics-tab-label"><FolderKanban size={15} />Projects</span> },
  { id: "tasks", label: <span className="analytics-tab-label"><ListChecks size={15} />Tasks</span> },
  { id: "teams", label: <span className="analytics-tab-label"><Users size={15} />Teams</span> },
];

function CategorySummary({ total, status = {}, overdueTotal }) {
  return (
    <div className="analytics-tab-summary">
      <div className="analytics-summary-total">
        <strong>{total}</strong>
        <span>Total</span>
      </div>
      <div className="analytics-summary-statuses">
        <div><span>New</span><strong>{firstDefined(status.New, status.new)}</strong></div>
        <div><span>In progress</span><strong>{firstDefined(status.inprogress, status.inProgress)}</strong></div>
        <div><span>On hold</span><strong>{firstDefined(status.onhold, status.onHold)}</strong></div>
        <div><span>Completed</span><strong>{firstDefined(status.Completed, status.completed)}</strong></div>
        {overdueTotal != null && (
          <div className="analytics-summary-overdue"><span>Overdue</span><strong>{overdueTotal}</strong></div>
        )}
      </div>
    </div>
  );
}

const individualTabs = tabs.filter((tab) => tab.id !== "teams");

export default function AnalyticsOverview({ analytics, loading, error, showTeams = true }) {
  const [selectedTab, setActiveTab] = useState("projects");
  const activeTab = !showTeams && selectedTab === "teams" ? "projects" : selectedTab;
  const project = analytics?.project ?? {};
  const task = analytics?.task ?? {};
  const teamCandidates = [
    analytics?.team,
    analytics?.teams,
    analytics?.data?.team,
    analytics?.data?.teams,
    analytics?.analytics?.team,
    analytics?.team?.teams,
    analytics?.team?.items,
    analytics?.team?.results,
    analytics?.team?.data,
  ];
  const teams = teamCandidates.find(Array.isArray) ??
    (analytics?.team && typeof analytics.team === "object" ? [analytics.team] : []);
  const projectOverdue = project.Overdue ?? project.overdue;
  const taskOverdue = task.Overdue ?? task.overdue;

  if (loading || error) {
    return (
      <section className="analytics-overview-state" aria-live="polite">
        <p className={error ? "analytics-overview-error" : ""} role={error ? "alert" : "status"}>
          {error || "Loading analytics…"}
        </p>
      </section>
    );
  }

  return (
    <Card title="Analytics overview" className="analytics-overview">
      <Tabs tabs={showTeams ? tabs : individualTabs} value={activeTab} onChange={setActiveTab} />
      <div className="analytics-tab-panel" role="tabpanel" aria-label={`${activeTab} analytics`}>
        {activeTab === "projects" && (
          <CategorySummary
            total={firstDefined(project.totalProjects, project.totalProject)}
            status={projectOverdue}
            overdueTotal={firstDefined(projectOverdue?.totalOverdue, projectOverdue?.totaloverdue)}
          />
        )}
        {activeTab === "tasks" && (
          <CategorySummary
            total={firstDefined(task.totalTasks, task.totalTask, task.totaltask)}
            status={{ ...taskOverdue, ...task, Completed: task.Completed ?? task.completedTasks ?? taskOverdue?.Completed }}
            overdueTotal={task.totalOverdue ?? task.totaloverdue ?? taskOverdue?.totalOverdue ?? taskOverdue?.totaloverdue}
          />
        )}
        {activeTab === "teams" && (
          <div className="analytics-tab-summary">
            {teams.length ? (
              <ul className="analytics-team-list">
                {teams.map((team, index) => (
                  <li key={`${team.name ?? "team"}-${index}`}>
                    <span>{team.name || "Unnamed team"}</span>
                    <strong>{team.totalOverdue ?? 0}<small> overdue</small></strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="analytics-team-empty">No team analytics available.</p>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
