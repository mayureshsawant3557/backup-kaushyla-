import { useEffect, useState, useContext, useMemo, useCallback } from "react";
import { Link } from "react-router-dom";
import FilteredTableComponent from "../formcomponent/FilteredTableComponent";
import agent from "../../lib/api/agent";
import { SwalHelper } from "../../utils/swalHelper";
import { ThemeContext } from "../Context/ThemeContext";
import { GetInstituteIDByInstituteCode } from "../../Endpoints_All/Base/Institute";
import { useAuth } from "../../Hooks/AuthContext";
import { GetShortTermBatchDetails } from "../../Endpoints_All/Institute/shortTermCourse";

const isNotFound = (error) =>
  (error?.status ?? error?.response?.status) === 404;

// TODO: set this to your real unit-batches route (old page: STTUnitBatches.aspx?P1=<UnitCode>)
const UNIT_BATCHES_ROUTE = "/ShortTermCourse/STTUnitBatches";

/* ---------- Status helpers ---------- */

// Maps a free-text status from the API to a colour tone.
// Adjust the keywords to match the real values returned by UnitStatus.
const getStatusTone = (status) => {
  const s = String(status ?? "").toLowerCase();
  if (!s) return "slate";
  if (/(running|ongoing|active|in progress|started)/.test(s)) return "green";
  if (/(complete|closed|finished|ended)/.test(s)) return "blue";
  if (/(pending|not started|upcoming|scheduled|new)/.test(s)) return "amber";
  if (/(cancel|reject|inactive|stopped)/.test(s)) return "red";
  return "slate";
};

const TONE_CLASSES = {
  green: "bg-green-50 text-green-700 ring-green-600/20",
  blue: "bg-blue-50 text-blue-700 ring-blue-600/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/20",
  red: "bg-red-50 text-red-700 ring-red-600/20",
  slate: "bg-slate-100 text-slate-600 ring-slate-500/20",
};

const DOT_CLASSES = {
  green: "bg-green-500",
  blue: "bg-blue-500",
  amber: "bg-amber-500",
  red: "bg-red-500",
  slate: "bg-slate-400",
};

const StatusBadge = ({ status }) => {
  if (!status) return <span className="text-gray-400">—</span>;
  const tone = getStatusTone(status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONE_CLASSES[tone]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${DOT_CLASSES[tone]}`} />
      {status}
    </span>
  );
};

/* ---------- Small UI pieces ---------- */

const FilterChip = ({ active, onClick, children, count }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 ${
      active
        ? "border-gray-800 bg-gray-800 text-white"
        : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
    }`}
  >
    {children}
    <span
      className={`rounded-full px-1.5 text-xs tabular-nums ${
        active ? "bg-white/20 text-white" : "bg-gray-100 text-gray-600"
      }`}
    >
      {count}
    </span>
  </button>
);

const ErrorBanner = ({ message, onRetry }) => (
  <div
    role="alert"
    className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3"
  >
    <div>
      <p className="text-sm font-medium text-red-800">
        Batches could not be loaded
      </p>
      <p className="text-sm text-red-700">
        {message || "Check your connection and try again."}
      </p>
    </div>
    <button
      type="button"
      onClick={onRetry}
      className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2"
    >
      Try again
    </button>
  </div>
);

const EmptyState = ({ filtered, onClear }) => (
  <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-gray-300 bg-gray-50 px-6 py-12 text-center">
    <svg
      className="mb-3 h-10 w-10 text-gray-400"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.75 6A2.25 2.25 0 016 3.75h12A2.25 2.25 0 0120.25 6v12A2.25 2.25 0 0118 20.25H6A2.25 2.25 0 013.75 18V6zM3.75 9h16.5"
      />
    </svg>
    <p className="font-medium text-gray-800">
      {filtered ? "No batches match this filter" : "No batches found"}
    </p>
    <p className="mt-1 max-w-sm text-sm text-gray-500">
      {filtered
        ? "Choose a different status or clear the filter to see all batches."
        : "Batches will appear here once a unit is created for your institute."}
    </p>
    {filtered && (
      <button
        type="button"
        onClick={onClear}
        className="mt-4 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
      >
        Clear filter
      </button>
    )}
  </div>
);

/* ---------- Page ---------- */

const ShortTermBatchDetails = () => {
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");

  const { color } = useContext(ThemeContext);
  const { userInfo } = useAuth();

  const loadBatches = useCallback(async (instId) => {
    try {
      const response = await agent.post(
        `${GetShortTermBatchDetails}?InstituteID=${instId}`,
        null,
      );

      // Controller returns a DataSet -> rows are in Data.Table
      const data = response?.data?.Data?.Table || [];
      setBatches(
        data.map((item) => ({
          courseName: item.CourseName,
          shift: item.ShiftID,
          unitNo: item.UnitNo,
          unitId: item.UnitCode,
          batchStatus: item.UnitStatus,
        })),
      );
    } catch (error) {
      if (isNotFound(error)) {
        setBatches([]);
        return;
      }
      throw error;
    }
  }, []);

  const initializePage = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(null);

      const loginID = userInfo?.UserLoginID;

      const instituteResponse = await agent.get(
        `${GetInstituteIDByInstituteCode}?InstituteCode=${loginID}`,
      );
      const instId = instituteResponse?.data?.Data;

      await loadBatches(instId);
    } catch (error) {
      console.error("Init failed:", error);
      setLoadError(error?.message || "Something went wrong.");
      SwalHelper.error("Initialization Failed", error?.message);
    } finally {
      setLoading(false);
    }
  }, [userInfo?.UserLoginID, loadBatches]);

  useEffect(() => {
    initializePage();
  }, [initializePage]);

  /* ----- Derived data ----- */

  const statusOptions = useMemo(() => {
    const counts = new Map();
    batches.forEach((b) => {
      const key = b.batchStatus || "Unknown";
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return Array.from(counts, ([status, count]) => ({ status, count }));
  }, [batches]);

  // Serial numbers are recalculated after filtering so they stay 1..n
  const tableData = useMemo(() => {
    const rows =
      statusFilter === "all"
        ? batches
        : batches.filter(
            (b) => (b.batchStatus || "Unknown") === statusFilter,
          );
    return rows.map((row, index) => ({ ...row, srNo: `${index + 1}.` }));
  }, [batches, statusFilter]);

  /* ----- Table config ----- */

  const columns = [
    { header: "Sr. No.", key: "srNo", className: "text-center" },
    { header: "Course Name", key: "courseName", className: "text-left" },
    { header: "Shift", key: "shift", className: "text-center" },
    { header: "Unit No", key: "unitNo", className: "text-center" },
    { header: "Unit ID", key: "unitId", className: "text-center" },
    {
      header: "Recent Batch Status",
      key: "batchStatus",
      className: "text-center",
    },
  ];

  const renderCell = (row, column) => {
    switch (column.key) {
      case "courseName":
        return <span className="font-medium text-gray-900">{row.courseName}</span>;

      case "shift":
        return row.shift ? (
          <span className="inline-block rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
            {row.shift}
          </span>
        ) : (
          <span className="text-gray-400">—</span>
        );

      case "unitId":
        return (
          <Link
            to={`${UNIT_BATCHES_ROUTE}?P1=${encodeURIComponent(row.unitId)}`}
            className="font-semibold text-blue-600 underline-offset-2 transition hover:text-blue-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 rounded"
            title={`View batches for unit ${row.unitId}`}
          >
            {row.unitId}
          </Link>
        );

      case "batchStatus":
        return <StatusBadge status={row.batchStatus} />;

      default:
        return row[column.key];
    }
  };

  const showEmpty = !loading && !loadError && tableData.length === 0;

  return (
    <div className="min-h-screen bg-gray-100 p-3 sm:p-4">
      <fieldset className="rounded bg-white p-4 shadow sm:p-6">
        <legend className={`${color} rounded px-4 py-1 text-white`}>
          Batches
        </legend>

        {/* Status filters */}
        {statusOptions.length > 1 && (
          <div
            className="mb-4 flex flex-wrap items-center justify-end gap-2"
            role="group"
            aria-label="Filter by batch status"
          >
            <FilterChip
              active={statusFilter === "all"}
              onClick={() => setStatusFilter("all")}
              count={batches.length}
            >
              All
            </FilterChip>
            {statusOptions.map(({ status, count }) => (
              <FilterChip
                key={status}
                active={statusFilter === status}
                onClick={() => setStatusFilter(status)}
                count={count}
              >
                {status}
              </FilterChip>
            ))}
          </div>
        )}

        {loadError && <ErrorBanner message={loadError} onRetry={initializePage} />}

        {showEmpty ? (
          <EmptyState
            filtered={statusFilter !== "all"}
            onClear={() => setStatusFilter("all")}
          />
        ) : (
          <FilteredTableComponent
            data={tableData}
            columns={columns}
            renderCell={renderCell}
            loading={loading}
          />
        )}
      </fieldset>
    </div>
  );
};

export default ShortTermBatchDetails;