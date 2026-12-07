import Card from "../common/Card.jsx";
import "./OnTimeRate.css";

export default function OnTimeRate({ analytics, loading }) {
  const task = analytics?.task ?? {};
  const overdue = task.Overdue ?? task.overdue ?? {};
  const totalTasks = Number(task.totaltask ?? task.totalTask ?? task.totalTasks) || 0;
  const overdueTasks = Number(overdue.totalOverdue ?? overdue.totaloverdue ?? analytics?.overallPerformance?.Overduetasks) || 0;
  const onSchedule = Math.max(0, totalTasks - overdueTasks);
  const apiRate = analytics?.overallPerformance?.OnTimeRate ?? analytics?.OnTimeRate;
  const rate = apiRate ?? (totalTasks ? Math.round((onSchedule / totalTasks) * 100) : 0);

  return (
    <Card title="On Time Rate" className="on-time-rate-card">
      <h2>{loading ? "—" : `${rate}%`}</h2>
      <p>({onSchedule} of {totalTasks} tasks on schedule)</p>
    </Card>
  );
}
