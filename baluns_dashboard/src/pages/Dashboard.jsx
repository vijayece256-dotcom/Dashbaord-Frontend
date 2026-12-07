import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { API_BASE_URL } from "../config/env.js";
import AnalyticsOverview from "../components/dashboard/AnalyticsOverview.jsx";
import OnTimeRate from "../components/dashboard/OnTimeRate.jsx";
import DeliveryHealth from "../components/dashboard/DeliveryHealth.jsx";
import TeamPerformance from "../components/dashboard/TeamPerformance.jsx";
import OverdueDetails from "../components/dashboard/OverdueDetails.jsx";
import "./Dashboard.css";

export default function Dashboard() {
  const { token, user } = useAuth();
  const showPerformance = !(
    String(user?.role ?? "").trim().toLowerCase() === "employee" &&
    user?.isReportingManager === false
  );
  const [analytics, setAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [analyticsError, setAnalyticsError] = useState("");

  useEffect(() => {
    if (!token) {
      setAnalytics(null);
      setAnalyticsLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setAnalyticsLoading(true);
    setAnalyticsError("");

    fetch(`${API_BASE_URL}/v1/analytics`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.message || `Unable to load analytics (${response.status}).`);
        const payload = body?.data && !Array.isArray(body.data)
          ? { ...body, ...body.data }
          : body;
        const analytics = payload?.analytics
          ? { ...payload, ...payload.analytics }
          : payload;
        return Array.isArray(analytics?.teamPerformance)
          ? {
              ...analytics,
              teamPerformance: analytics.teamPerformance.map((team) =>
                team?.scoreStatus === "N/A" ? { ...team, teamScore: null } : team
              ),
            }
          : analytics;
      })
      .then((data) => setAnalytics(data))
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setAnalyticsError(requestError.message || "Unable to load analytics.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setAnalyticsLoading(false);
      });

    return () => controller.abort();
  }, [token]);

  return (
    <div className="dashboard">
      <div className={showPerformance ? "dashboard-overview-row" : "dashboard-overview-row dashboard-overview-row-single"}>
        <AnalyticsOverview analytics={analytics} loading={analyticsLoading} error={analyticsError} showTeams={showPerformance} />
        {showPerformance && <OnTimeRate analytics={analytics} loading={analyticsLoading} />}
      </div>

      {showPerformance && (
        <section className="dash-main">
          <DeliveryHealth performance={analytics?.overallPerformance ?? analytics} loading={analyticsLoading} error={analyticsError} />
          <TeamPerformance teams={analytics?.teamPerformance} loading={analyticsLoading} error={analyticsError} />
        </section>
      )}

      <OverdueDetails />
    </div>
  );
}
