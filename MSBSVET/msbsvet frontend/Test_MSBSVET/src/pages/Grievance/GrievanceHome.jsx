import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, CheckCircle2, Inbox, RefreshCw } from "lucide-react";
import agent from "../../lib/api/agent";
import { useAuth } from "../../Hooks/AuthContext";
import { GetGrievanceDashboard } from "../../Endpoints_All/Helpdesk/Grievances";

// ---------- Stat card ----------
const StatCard = ({ title, count, loading, bg, Icon, onClick }) => (
  <div
    onClick={onClick}
    role={onClick ? "button" : undefined}
    tabIndex={onClick ? 0 : undefined}
    onKeyDown={(e) => {
      if (onClick && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        onClick();
      }
    }}
    className={`${bg} group relative w-full max-w-[590px] overflow-hidden text-center text-white shadow-md transition duration-200 hover:-translate-y-0.5 hover:shadow-xl ${
      onClick
        ? "cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-400"
        : ""
    }`}
  >
    {/* decorative watermark icon */}
    <Icon
      aria-hidden="true"
      className="pointer-events-none absolute -right-4 -bottom-4 h-28 w-28 text-white/10 transition-transform duration-300 group-hover:scale-110"
    />

    <div className="relative flex items-center justify-center gap-2 border-b border-white/25 px-4 py-3.5 text-xl md:text-2xl">
      <Icon aria-hidden="true" className="h-6 w-6" />
      {title}
    </div>

    <div className="relative flex h-[88px] items-center justify-center">
      {loading ? (
        <div
          className="h-10 w-24 animate-pulse rounded bg-white/30"
          aria-label="Loading"
        />
      ) : (
        <span
          className="text-4xl font-medium tabular-nums md:text-[42px]"
          aria-live="polite"
        >
          {Number(count).toLocaleString("en-IN")}
        </span>
      )}
    </div>
  </div>
);

// ---------- Resolution summary bar ----------
const SummaryBar = ({ unaddressed, addressed, loading }) => {
  const total = unaddressed + addressed;
  const resolvedPct = total > 0 ? Math.round((addressed / total) * 100) : 0;

  return (
    <div className="mx-auto mt-6 w-full max-w-[1205px] rounded border border-gray-200 bg-gray-50 px-4 py-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm text-gray-700">
        <span>
          Total grievances:{" "}
          <strong className="tabular-nums">
            {loading ? "…" : total.toLocaleString("en-IN")}
          </strong>
        </span>
        <span>
          Resolution rate:{" "}
          <strong className="tabular-nums">
            {loading ? "…" : `${resolvedPct}%`}
          </strong>
        </span>
      </div>

      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-[#ff0044]/20"
        role="progressbar"
        aria-valuenow={loading ? 0 : resolvedPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Percentage of grievances addressed"
      >
        <div
          className="h-full rounded-full bg-[#5bb7b0] transition-all duration-700"
          style={{ width: loading ? "0%" : `${resolvedPct}%` }}
        />
      </div>
    </div>
  );
};

// ---------- Page ----------
const GrievanceHome = () => {
  const { userInfo } = useAuth();
  const navigate = useNavigate();

  const [counts, setCounts] = useState({ unaddressed: 0, addressed: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchDashboard = useCallback(async () => {
    const userLoginID = userInfo?.UserLoginID;
    const userTypeID =
      userInfo?.UserTypeID || localStorage.getItem("userTypeID");

    // wait until the logged-in user is available
    if (!userLoginID || !userTypeID) return;

    try {
      setLoading(true);
      setError("");

      const res = await agent.get(GetGrievanceDashboard, {
        params: { UserTypeID: userTypeID, UserLoginID: userLoginID },
      });

      // { Status, StatusCode, Message, Data: { Table: [ { PendingGrievances, RepliedGrievances } ] } }
      const row = res.data?.Data?.Table?.[0];

      setCounts({
        unaddressed: row?.PendingGrievances ?? 0,
        addressed: row?.RepliedGrievances ?? 0,
      });
    } catch (err) {
      console.error("Error fetching grievance dashboard:", err);
      setError(
        err.response?.data?.Message ||
          "Could not load grievance counts. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }, [userInfo]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  return (
    <div className="relative">
      {/* Title tab */}
      <div className="absolute left-[26px] top-0 z-10 rounded-md bg-[#7f8396] px-3 py-1 text-2xl font-medium text-white shadow">
        Manage Grievances
      </div>

      {/* Panel */}
      <div className="mt-[23px] rounded-md bg-white px-4 pb-6 pt-12 shadow-[0_2px_10px_rgba(0,0,0,0.18)]">
        {/* Refresh */}
        <div className="mb-4 flex justify-end">
          <button
            type="button"
            onClick={fetchDashboard}
            disabled={loading}
            className="flex items-center gap-2 rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-60"
            title="Refresh counts"
          >
            <RefreshCw
              className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>

        {/* Cards */}
        <div className="flex flex-col items-center justify-center gap-6 lg:flex-row lg:items-start">
          <StatCard
            title="Unaddressed Grievances"
            count={counts.unaddressed}
            loading={loading}
            bg="bg-[#ff0044]"
            Icon={Inbox}
            onClick={() => navigate("/Grievance/PendingGrievanceList")}
          />
          <StatCard
            title="Addressed Grievances"
            count={counts.addressed}
            loading={loading}
            bg="bg-[#5bb7b0]"
            Icon={CheckCircle2}
            onClick={() => navigate("/Grievance/RepliedGrievanceList")}
          />
        </div>

        {/* Summary */}
        {!error && (
          <SummaryBar
            unaddressed={counts.unaddressed}
            addressed={counts.addressed}
            loading={loading}
          />
        )}

        {/* Error */}
        {error && (
          <div
            role="alert"
            className="mx-auto mt-6 flex max-w-[1205px] items-start gap-3 rounded-lg border-l-4 border-red-500 bg-red-50 p-4 shadow-sm"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div className="flex-1">
              <p className="text-sm text-red-700">{error}</p>
              <button
                type="button"
                onClick={fetchDashboard}
                className="mt-2 flex items-center gap-2 rounded bg-gray-600 px-3 py-1.5 text-sm text-white transition hover:bg-gray-700"
              >
                <RefreshCw className="h-4 w-4" />
                Retry
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default GrievanceHome;