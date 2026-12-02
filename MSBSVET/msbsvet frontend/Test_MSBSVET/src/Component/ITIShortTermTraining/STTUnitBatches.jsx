import { useEffect, useState, useContext } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import FilteredTableComponent from "../formcomponent/FilteredTableComponent";
import agent from "../../lib/api/agent";
import { SwalHelper } from "../../utils/swalHelper";
import { ThemeContext } from "../Context/ThemeContext";
// In Endpoints_All/Institute/shortTermCourse.js:
// export const GetShortTermUnitBatches = `${baseURL}/api/SchoolStep/GetSTTSchoolBatchesByInstitute`;
import { BatchStatusUpdatetoAssesment, GetShortTermUnitBatches } from "../../Endpoints_All/Institute/shortTermCourse";
import { getDeviceIP } from "../../utils/CommonHelper";
import { useAuth } from "../../Hooks/AuthContext";
import Swal from "sweetalert2";

/* ------------------------------------------------------------------ */
/* Routes - set these to match your router                            */
/* ------------------------------------------------------------------ */
const BATCH_DETAIL_ROUTE = "/ShortTermCourse/STTBatchDetails";
const BACK_ROUTE = "/ShortTermCourse/ShortTermBatchDetails";

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */
const isNotFound = (error) =>
  (error?.status ?? error?.response?.status) === 404;

// Case / underscore-insensitive field lookup (stored-proc column names may differ)
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
const pick = (obj, keys) => {
  if (!obj) return "";
  const map = {};
  Object.keys(obj).forEach((k) => (map[norm(k)] = obj[k]));
  for (const k of keys) {
    const v = map[norm(k)];
    if (v !== undefined && v !== null) return v;
  }
  return "";
};

const pad = (n) => String(n).padStart(2, "0");

// Always returns dd-mm-yyyy.
// Strings are parsed by position (never with new Date()) so day and month
// can't be swapped, e.g. "06-11-2026" stays 6 Nov, not 11 Jun.
const formatDate = (value) => {
  if (!value) return "";

  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? ""
      : `${pad(value.getDate())}-${pad(value.getMonth() + 1)}-${value.getFullYear()}`;
  }

  const str = String(value).trim();

  // dd-mm-yyyy or dd/mm/yyyy (optionally followed by a time)
  let m = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return `${pad(m[1])}-${pad(m[2])}-${m[3]}`;

  // yyyy-mm-dd or yyyy-mm-ddTHH:mm:ss (ISO)
  m = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${pad(m[3])}-${pad(m[2])}-${m[1]}`;

  return str; // unknown format, show as-is
};

const isBatchEndDateBeforeToday = (value) => {
  if (!value) return false;

  const str = String(value).trim();

  let year, month, day;
  let match;

  // dd/MM/yyyy or dd-MM-yyyy
  match = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);

  if (match) {
    [, day, month, year] = match;
  } else {
    // yyyy-MM-dd or ISO date
    match = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);

    if (!match) return false;

    [, year, month, day] = match;
  }

  const endDate = new Date(
    Number(year),
    Number(month) - 1,
    Number(day)
  );

  // Validate date
  if (
    endDate.getFullYear() !== Number(year) ||
    endDate.getMonth() !== Number(month) - 1 ||
    endDate.getDate() !== Number(day)
  ) {
    return false;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return endDate < today;
};

/* ------------------------------------------------------------------ */
/* API                                                                */
/* Controller: [HttpPost] GetSTTSchoolBatchesByInstitute(Int64 UnitID)*/
/* Returns ApiResponse<DataSet> -> response.data.Data                 */
/* ------------------------------------------------------------------ */
const fetchUnitBatches = async (unitId) => {
  const response = await agent.post(
    `${GetShortTermUnitBatches}?UnitID=${unitId}`,
    null,
  );

  const dataSet =
    response?.data?.Data ?? response?.data?.data ?? response?.data;
  const tables =
    dataSet && !Array.isArray(dataSet)
      ? Object.keys(dataSet).filter((k) => Array.isArray(dataSet[k]))
      : [];

  // Data is a plain array -> rows carry everything
  // Two tables            -> first = unit/course info, second = batch rows
  // One table             -> same rows carry both the unit info and the batch data
  const hasTwoTables = tables.length > 1;
  const rows = Array.isArray(dataSet)
    ? dataSet
    : hasTwoTables
      ? dataSet[tables[1]] || []
      : dataSet?.[tables[0]] || [];
  const header = hasTwoTables
    ? dataSet[tables[0]]?.[0] || {}
    : rows[0] || {};

  const unitInfo = {
    course: pick(header, ["CourseName", "Course", "CourseTitle"]),
    duration: pick(header, ["Duration", "CourseDuration", "CourseHours"]),
    courseType: pick(header, ["CourseType", "CourseTypeName"]),
    shift: pick(header, ["ShiftID", "Shift", "ShiftName"]),
    unitNo: pick(header, ["UnitNo", "UnitNumber"]),
  };

  // Rows that only carry unit info (no batch) are not shown in the table
  const batches = rows
    .filter((r) => pick(r, ["BatchID", "BatchId", "BatchCode"]) !== "")
    .map((item, index) => {
      const batchEndDate = pick(item, [
        "BatchEndDate",
        "EndDate",
        "BatchEndDt",
      ]);

      return {
        srNo: `${index + 1}.`,
        batchId: pick(item, ["BatchID", "BatchId", "BatchCode"]),
        startDate: formatDate(
          pick(item, ["BatchStartDate", "StartDate", "BatchStartDt"])
        ),
        endDate: formatDate(batchEndDate),

        // Keep the original date for comparison
        endDateValue: batchEndDate,

        intake: pick(item, ["Intake", "IntakeCapacity"]),
        admitted: pick(item, ["Admitted", "AdmittedCount", "TotalAdmitted"]),
        pass: pick(item, ["Pass", "PassCount", "TotalPass"]),
        fail: pick(item, ["Fail", "FailCount", "TotalFail"]),
        batchStatus: pick(item, ["BatchStatus", "Status", "UnitStatus"]),
        assessment: pick(item, ["Assessment", "AssessmentStatus"]),
      };
    });

  return { unitInfo, batches };
};

/* ------------------------------------------------------------------ */
/* Small UI pieces                                                    */
/* ------------------------------------------------------------------ */
const Icon = ({ d, className = "w-4 h-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);

const ICONS = {
  plus: "M12 5v14M5 12h14",
  back: "M19 12H5M12 19l-7-7 7-7",
  eye: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 100-6 3 3 0 000 6z",
  layers: "M12 2l10 5-10 5L2 7l10-5zM2 17l10 5 10-5M2 12l10 5 10-5",
};

const Skeleton = ({ className = "" }) => (
  <div className={`animate-pulse rounded bg-gray-200 ${className}`} />
);

const DetailItem = ({ label, value, loading }) => (
  <div className="min-w-0">
    <dt className="text-sm text-gray-500">{label}</dt>
    <dd className="mt-1 truncate text-base font-semibold text-gray-900">
      {loading ? <Skeleton className="h-5 w-28" /> : value || "—"}
    </dd>
  </div>
);

const statusStyle = (status) => {
  const s = String(status || "").toLowerCase();
  if (/(cancel|reject|inactive)/.test(s))
    return "bg-red-50 text-red-700 ring-red-600/20";
  if (/(complete|closed|finish|over)/.test(s))
    return "bg-gray-100 text-gray-700 ring-gray-500/20";
  if (/(running|ongoing|active|open|progress|started)/.test(s))
    return "bg-green-50 text-green-700 ring-green-600/20";
  if (/(upcoming|planned|new|created|scheduled)/.test(s))
    return "bg-blue-50 text-blue-700 ring-blue-600/20";
  return "bg-amber-50 text-amber-800 ring-amber-600/20";
};

const StatusBadge = ({ status }) =>
  status ? (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${statusStyle(status)}`}
    >
      {status}
    </span>
  ) : (
    <span className="text-gray-400">—</span>
  );

const columns = [
  { header: "Sr. No.", key: "srNo", className: "text-center" },
  { header: "Batch ID", key: "batchId", className: "text-center" },
  { header: "Batch Start Date", key: "startDate", className: "text-center" },
  { header: "Batch End Date", key: "endDate", className: "text-center" },
  { header: "Intake", key: "intake", className: "text-center" },
  { header: "Admitted", key: "admitted", className: "text-center" },
  { header: "Pass", key: "pass", className: "text-center" },
  { header: "Fail", key: "fail", className: "text-center" },
  { header: "Batch Status", key: "batchStatus", className: "text-center" },
  { header: "Action", key: "action", className: "text-center" },
  { header: "Assessment", key: "assessment", className: "text-center" },
];

/* ------------------------------------------------------------------ */
/* Page                                                               */
/* ------------------------------------------------------------------ */
const STTUnitBatches = () => {
  // Works with either:
  //   /ShortTermCourse/STTUnitBatches?P1=<UnitCode>   (same as the old .aspx page)
  //   /ShortTermCourse/STTUnitBatches/:unitCode
  const { unitCode: unitCodeParam } = useParams();
  const [searchParams] = useSearchParams();
  const unitCode = unitCodeParam || searchParams.get("P1");

  const navigate = useNavigate();
  const { color } = useContext(ThemeContext);
  const { userInfo } = useAuth();
  const [updatingBatchId, setUpdatingBatchId] = useState(null);
  const [ipAddress, setIpAddress] = useState("0.0.0.0");
  const [unitInfo, setUnitInfo] = useState({
    course: "",
    duration: "",
    courseType: "",
    shift: "",
    unitNo: "",
  });
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!unitCode) {
      console.warn(
        "unitCode missing - open this page as .../STTUnitBatches?P1=<UnitCode>",
      );
      return;
    }
    loadUnitBatches();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitCode]);

  useEffect(() => {
    fetchIP();
  }, []);

  const fetchIP = async () => {
    try {
      const ip = await getDeviceIP();
      setIpAddress(ip);
    } catch (err) {
    }
  };
  const loadUnitBatches = async () => {
    try {
      setLoading(true);
      const result = await fetchUnitBatches(unitCode);
      setUnitInfo(result.unitInfo);
      setBatches(result.batches);
    } catch (error) {
      if (isNotFound(error)) {
        setBatches([]);
        return;
      }
      console.error("Unit batches load failed:", error);
      SwalHelper.error("Failed to load batches", error?.message);
    } finally {
      setLoading(false);
    }
  };

  const goToCreate = () =>
    navigate(`${BATCH_DETAIL_ROUTE}?mode=create&UnitID=${unitCode}`);

 const handleReadyForAssessment = async (batchId) => {
  if (updatingBatchId !== null) return;

  try {
    setUpdatingBatchId(batchId);

    const userLoginID = userInfo?.UserLoginID;

    if (!userLoginID) {
      Swal.fire({
        icon: "error",
        title: "Error",
        text: "User Login ID not found.",
      });
      return;
    }

    if (!ipAddress || ipAddress === "0.0.0.0") {
      Swal.fire({
        icon: "error",
        title: "Error",
        text: "Unable to fetch IP Address.",
      });
      return;
    }

    const response = await agent.post(
      `${BatchStatusUpdatetoAssesment}?BatchID=${encodeURIComponent(batchId)}&UserLoginID=${encodeURIComponent(userLoginID)}&IPAddress=${encodeURIComponent(ipAddress)}`,
      null
    );

    const data = response?.data;

    const message =
      data?.Data ||
      data?.data ||
      data?.Message ||
      data?.message ||
      "Batch Status updated to Assessment";

    const resultMessage =
      typeof message === "string"
        ? message
        : "Batch Status updated to Assessment";

    if (
      data?.Success === false ||
      data?.success === false ||
      resultMessage.trim().toLowerCase() === "batch is still active"
    ) {
      await Swal.fire({
        icon: "error",
        title: "Error",
        text: resultMessage,
        confirmButtonColor: "#3085d6",
      });
      return;
    }

    // Refresh batch list
    await loadUnitBatches();

    // Show success popup
    Swal.fire({
      icon: "success",
      title: "Success!",
      text: resultMessage,
      confirmButtonColor: "#3085d6",
    });

  } catch (error) {
    console.error("Batch status update failed:", error);

    Swal.fire({
      icon: "error",
      title: "Error",
      text:
        error?.response?.data?.Message ||
        error?.response?.data?.message ||
        "Unable to update batch status.",
      confirmButtonColor: "#3085d6",
    });

  } finally {
    setUpdatingBatchId(null);
  }
};

  const renderCell = (row, column) => {
    switch (column.key) {
      case "action":
        return (
          <Link
            to={`${BATCH_DETAIL_ROUTE}?mode=view&UnitID=${unitCode}&BatchID=${row.batchId}`}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-medium text-blue-700 transition hover:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            title={`View batch ${row.batchId}`}
          >
            <Icon d={ICONS.eye} />
            View batch
          </Link>
        );
      case "batchStatus":
        return <StatusBadge status={row.batchStatus} />;
      case "pass":
        return (
          <span className="font-semibold tabular-nums text-green-700">
            {row.pass === "" ? "—" : row.pass}
          </span>
        );
      case "fail":
        return (
          <span className="font-semibold tabular-nums text-red-600">
            {row.fail === "" ? "—" : row.fail}
          </span>
        );
      case "intake":
      case "admitted":
        return (
          <span className="tabular-nums">
            {row[column.key] === "" ? "—" : row[column.key]}
          </span>
        );
      case "assessment": {
        const isEndDatePassed = isBatchEndDateBeforeToday(
          row.endDateValue
        );

        const isActive = row.batchStatus === "Active";

        const hasAdmittedCandidates = String(row.admitted) !== "0";

        if (isEndDatePassed && isActive && hasAdmittedCandidates) {
          return (
            <button
              type="button"
              onClick={() => handleReadyForAssessment(row.batchId)}
              disabled={updatingBatchId === row.batchId}
              className="inline-flex items-center justify-center rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {updatingBatchId === row.batchId
                ? "Updating..."
                : "Ready for Assessment"}
            </button>
          );
        }

        return row.assessment ? (
          row.assessment
        ) : (
          <span className="text-gray-400">—</span>
        );
      }
      default:
        return row[column.key];
    }
  };

  const showEmpty = !loading && batches.length === 0;

  return (
    <div className="min-h-screen bg-gray-100 p-4 md:p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Page header */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className={`${color} flex h-10 w-10 items-center justify-center rounded-lg text-white`}
            >
              <Icon d={ICONS.layers} className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-xl font-semibold text-gray-900">
                Unit batches
              </h1>
             

            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate(BACK_ROUTE)}
              className="inline-flex items-center gap-2 rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400"
            >
              <Icon d={ICONS.back} />
              Back
            </button>
            <button
              type="button"
              onClick={goToCreate}
              disabled={!unitCode}
              className="inline-flex items-center gap-2 rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-green-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon d={ICONS.plus} />
              Create batch
            </button>
          </div>
        </header>

        {/* Missing unit warning */}
        {!unitCode && (
          <div
            role="alert"
            className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
          >
            No unit was selected. Go back and open this page from a unit's
            batch list.
          </div>
        )}

        {/* Course summary */}
        <section className="overflow-hidden rounded-lg bg-white shadow-sm">
          <div className={`${color} h-1`} />
          <div className="p-5 md:p-6">
            <p className="text-sm text-gray-500">Course</p>
            <h2 className="mt-1 text-lg font-semibold uppercase text-gray-900 md:text-xl">
              {loading ? (
                <Skeleton className="h-6 w-2/3" />
              ) : (
                unitInfo.course || "—"
              )}
            </h2>

            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-gray-100 pt-5 md:grid-cols-4">
              <DetailItem
                label="Duration"
                value={unitInfo.duration}
                loading={loading}
              />
              <DetailItem
                label="Course type"
                value={unitInfo.courseType}
                loading={loading}
              />
              <DetailItem
                label="Shift"
                value={unitInfo.shift}
                loading={loading}
              />
              <DetailItem
                label="Unit no."
                value={unitInfo.unitNo}
                loading={loading}
              />
            </dl>
          </div>
        </section>


        {/* Batches table */}
        <section className="rounded-lg bg-white p-4 shadow-sm md:p-6">
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 className="text-base font-semibold text-gray-900">Batches</h2>
            {!loading && batches.length > 0 && (
              <span className="text-sm text-gray-500">
                {batches.length} {batches.length === 1 ? "batch" : "batches"}
              </span>
            )}
          </div>

          {showEmpty ? (
            <div className="flex flex-col items-center rounded-lg border border-dashed border-gray-300 px-6 py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-500">
                <Icon d={ICONS.layers} className="h-6 w-6" />
              </span>
              <h3 className="mt-4 text-base font-semibold text-gray-900">
                No batches for this unit yet
              </h3>
              <p className="mt-1 max-w-sm text-sm text-gray-500">
                Create the first batch to set its dates, intake and shift.
              </p>
              {unitCode && (
                <button
                  type="button"
                  onClick={goToCreate}
                  className="mt-5 inline-flex items-center gap-2 rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-green-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500 focus-visible:ring-offset-2"
                >
                  <Icon d={ICONS.plus} />
                  Create batch
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <FilteredTableComponent
                data={batches}
                columns={columns}
                renderCell={renderCell}
                loading={loading}
              />
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default STTUnitBatches;