import { useContext, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  Users,
  CheckCircle,
  XCircle,
  BookOpen,
  MapPin,
} from "lucide-react";
import { candidateforattendance } from "../../../Endpoints_All/Examination/Exam";
import agent from "../../../lib/api/agent";
import FilteredTableComponent from "../../formcomponent/FilteredTableComponent";
import Button from "../../base/Button";
import { ThemeContext } from "../../Context/ThemeContext";
import { SwalHelper } from "../../../utils/swalHelper";

// Popup pages (opened like the receipt page). Adjust if your route names differ.
const ATTENDANCE_SHEET_ROUTE = "/AttendanceReportDetail";
const SEATING_ARRANGEMENT_ROUTE = "/SeatingArrangementDetails";

// ---- Key dates ----
const scheduleFields = [
  { key: "BatchStartDate", label: "Batch Start" },
  { key: "BatchEndDate", label: "Batch End" },
  { key: "AdmissionLastDate", label: "Admission Last Date" },
  { key: "HallTicketIssuanceDate", label: "Hall Ticket Issuance" },
  { key: "ExamStartDate", label: "Exam Start" },
];

// ---- Candidate grid columns ----
const columns = [
  {
    key: "SrNo",
    header: "Sr. No.",
    width: "80px",
    sortable: false,
    excludeFromExport: true,
    className: "text-center",
  },
  {
    key: "ApplicationIDDisplay",
    header: "Application ID",
    width: "170px",
    className: "text-left",
    headerClassName: "text-left",
  },
  {
    key: "CandidateName",
    header: "Candidate Name",
    className: "text-left",
    headerClassName: "text-left",
  },
  {
    key: "CandidateStatus",
    header: "Candidate Status",
    width: "150px",
    className: "text-center",
  },
  {
    key: "BoardFee",
    header: "Board Fee",
    width: "110px",
    className: "text-center",
  },
  {
    key: "AssessmentFee",
    header: "Assessment Fee",
    width: "130px",
    className: "text-center",
  },
  {
    key: "ExamFee",
    header: "Exam Fee",
    width: "110px",
    className: "text-center",
  },
  {
    key: "TransactionDetail",
    header: "Transaction Detail",
    width: "240px",
    className: "text-center",
  },
];

// Fields that were HtmlEncode="false" in the old GridView and may contain HTML.
// Keep HTML for display and a plain-text copy (same key) for search / filter / export.
const htmlKeys = ["ApplicationIDDisplay", "CandidateName", "TransactionDetail"];

const stripHtml = (html) =>
  String(html ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .trim();

const mapCandidate = (row) => {
  const out = { ...row };
  htmlKeys.forEach((k) => {
    out[`${k}Html`] = row[k] ?? "";
    out[k] = stripHtml(row[k]);
  });
  return out;
};

// The API wraps a DataSet: first array = batch header rows, second = candidates.
const pickTables = (data) => {
  if (!data) return [[], []];
  const arrays = Array.isArray(data)
    ? data.filter(Array.isArray)
    : Object.values(data).filter(Array.isArray);
  return [arrays[0] || [], arrays[1] || []];
};

const fmt = (v) =>
  v === null || v === undefined || String(v).trim() === "" ? "—" : String(v);
const num = (v) => Number(v) || 0;
const isBlank = (v) => String(v ?? "").trim() === "";

const AttendanceReportDetails = () => {
  const { color } = useContext(ThemeContext);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // supports ?BatchID=&SubjectType= and the old ?P1=&P2= style
  const batchID = searchParams.get("BatchID") || searchParams.get("P1");
  const subjectType = searchParams.get("SubjectType") || searchParams.get("P2");

  const [summary, setSummary] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [blockedReason, setBlockedReason] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (batchID && subjectType) fetchData();
    else {
      setLoading(false);
      SwalHelper.error(
        "Error",
        "BatchID or SubjectType is missing in the URL.",
      );
    }
  }, [batchID, subjectType]);

  const fetchData = async () => {
    try {
      setLoading(true);
      setBlockedReason(null);

      const response = await agent.get(
        `${candidateforattendance}?batchId=${encodeURIComponent(batchID)}&SubjectType=${encodeURIComponent(subjectType)}`,
      );
      const body = response.data;

      if (body?.Status && body.Status !== "Success") {
        throw new Error(body.Message || "Failed to load batch details");
      }

      const [batchRows, candidateRows] = pickTables(body?.Data ?? body);
      const header = batchRows[0] || null;
      setSummary(header);

      // Same rules as the old code-behind: hide the candidates and the two
      // buttons until the exam centers are mapped and the timetable is updated.
      // NOTE: the old code checked TheoryCenter (name) and PracticalCenterCode
      // (code) – kept exactly as is.
      let blocked = null;
      if (header) {
        if (
          isBlank(header.TheoryCenter) ||
          isBlank(header.PracticalCenterCode)
        ) {
          blocked = "Theory or Practical Centers are not Mapped !!";
        } else if (String(header.ExamStartDate ?? "").trim() === "NA") {
          blocked = "Exam Time Table is not Updated !!";
        }
      }

      if (blocked) {
        setBlockedReason(blocked);
        setCandidates([]);
        SwalHelper.error("Not Available", blocked);
      } else {
        setCandidates(candidateRows.map(mapCandidate));
      }
    } catch (error) {
      SwalHelper.error("Error", error.response?.data?.Message || error.message);
      setSummary(null);
      setCandidates([]);
    } finally {
      setLoading(false);
    }
  };

  const openPopup = (route, windowName) => {
    const popupWidth = 1000;
    const popupHeight = 750;
    const left = (window.screen.width - popupWidth) / 2;
    const top = (window.screen.height - popupHeight) / 2;

    const popup = window.open(
      `${window.location.origin}${route}?P1=${encodeURIComponent(batchID)}&P2=${encodeURIComponent(subjectType)}`,
      windowName,
      `width=${popupWidth},height=${popupHeight},left=${left},top=${top},resizable=yes,scrollbars=yes`,
    );

    if (!popup) {
      SwalHelper.warning(
        "Popup Blocked",
        "Please allow popups for this website.",
      );
    }
  };

  const handleAttendanceSheetClick = () =>
    openPopup(ATTENDANCE_SHEET_ROUTE, "AttendanceReportDetail");
  const handleSeatingArrangementClick = () =>
    openPopup(SEATING_ARRANGEMENT_ROUTE, "SeatingArrangement");

  const renderCell = (item, column) => {
    if (htmlKeys.includes(column.key)) {
      return (
        <span
          className={
            column.key === "TransactionDetail" ? "" : "whitespace-nowrap"
          }
          dangerouslySetInnerHTML={{ __html: item[`${column.key}Html`] }}
        />
      );
    }
    return undefined;
  };

  const admitted = num(summary?.Admitted);
  const approved = num(summary?.Approved);
  const rejected = num(summary?.Rejected);
  const approvalRate =
    admitted > 0 ? Math.round((approved / admitted) * 100) : 0;

  const stats = [
    {
      label: "Admitted",
      value: admitted,
      icon: Users,
      accent: "border-blue-500",
      tint: "bg-blue-50 text-blue-600",
    },
    {
      label: "Approved",
      value: approved,
      icon: CheckCircle,
      accent: "border-emerald-500",
      tint: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Rejected",
      value: rejected,
      icon: XCircle,
      accent: "border-rose-500",
      tint: "bg-rose-50 text-rose-600",
    },
  ];

  const centers = [
    {
      title: "Practical Exam Center",
      code: summary?.PracticalCenterCode,
      name: summary?.PracticalCenter,
    },
    {
      title: "Theory Exam Center",
      code: summary?.TheoryCenterCode,
      name: summary?.TheoryCenter,
    },
  ];

  return (
    <div className="w-full p-4">
      {/* Same fieldset + legend style as the other pages */}
      <fieldset className="rounded-lg border border-gray-300 bg-white shadow-lg">
        <legend
          className={`flex ${color} items-center gap-2 text-base font-semibold text-white border-2 border-gray-300 px-3 py-1.5 rounded-md ml-4`}
        >
          <span className="text-lg">☰</span>
          <span>Attendance Report / Seating Arrangement</span>
        </legend>

        <div className="p-4 space-y-5">
          {/* ===== Batch header ===== */}
          <div className="overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
            <div className={`h-1.5 w-full ${color}`} />
            <div className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  onClick={() => navigate(-1)}
                  className="inline-flex items-center gap-2 rounded-full border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100 transition"
                >
                  <ArrowLeft size={16} />
                  Back
                </button>

                {!loading && summary && (
                  <div className="flex flex-wrap items-center gap-2">
                    {subjectType && (
                      <span className="rounded-full bg-gray-800 px-3 py-1 text-xs font-semibold uppercase text-white">
                        {subjectType}
                      </span>
                    )}
                    <span className="rounded-full bg-gray-200 px-3 py-1 text-xs font-semibold text-gray-700">
                      {fmt(summary.ExamType)}
                    </span>
                    <span
                      className={`rounded-full ${color} px-3 py-1 text-xs font-semibold text-white`}
                    >
                      {fmt(summary.BatchStatusName)}
                    </span>
                  </div>
                )}
              </div>

              {loading ? (
                <div className="mt-5 space-y-3 animate-pulse">
                  <div className="h-3 w-28 rounded bg-gray-200" />
                  <div className="h-7 w-80 max-w-full rounded bg-gray-200" />
                  <div className="h-6 w-40 rounded bg-gray-200" />
                </div>
              ) : summary ? (
                <div className="mt-5">
                  <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-gray-500">
                    <BookOpen size={14} />
                    {fmt(summary.CourseCode)}
                  </p>
                  <h1 className="mt-1 text-2xl font-bold leading-tight text-gray-900">
                    {fmt(summary.CourseName)}
                  </h1>
                  <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm">
                    <span className="text-gray-500">Batch ID</span>
                    <span className="font-mono font-semibold tracking-wide text-gray-900">
                      {fmt(summary.BatchID)}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="mt-5 text-gray-500">No batch details found.</p>
              )}
            </div>
          </div>

          {/* ===== Stat cards ===== */}
          {!loading && summary && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {stats.map(({ label, value, icon: Icon, accent, tint }) => (
                <div
                  key={label}
                  className={`flex items-center justify-between rounded-xl border border-gray-200 border-l-4 ${accent} bg-white p-4 shadow-sm`}
                >
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                      {label}
                    </p>
                    <p className="mt-1 text-3xl font-bold text-gray-900">
                      {value}
                    </p>
                  </div>
                  <div className={`rounded-full p-3 ${tint}`}>
                    <Icon size={22} />
                  </div>
                </div>
              ))}

              <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <div className="flex items-baseline justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Approval Rate
                  </p>
                  <p className="text-lg font-bold text-gray-900">
                    {approvalRate}%
                  </p>
                </div>
                <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-gray-200">
                  <div
                    className="bg-emerald-500"
                    style={{
                      width: `${admitted ? (approved / admitted) * 100 : 0}%`,
                    }}
                  />
                  <div
                    className="bg-rose-500"
                    style={{
                      width: `${admitted ? (rejected / admitted) * 100 : 0}%`,
                    }}
                  />
                </div>
                <p className="mt-2 text-xs text-gray-500">
                  {approved} approved · {rejected} rejected of {admitted}
                </p>
              </div>
            </div>
          )}

          {/* ===== Schedule ===== */}
          {!loading && summary && (
            <div>
              <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gray-700">
                <Calendar size={16} />
                Schedule
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {scheduleFields.map((f) => (
                  <div
                    key={f.key}
                    className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3"
                  >
                    <p className="text-xs font-medium text-gray-500">
                      {f.label}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-gray-900">
                      {fmt(summary[f.key])}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ===== Exam centers ===== */}
          {!loading && summary && (
            <div>
              <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gray-700">
                <MapPin size={16} />
                Exam Centers
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {centers.map((c) => (
                  <div
                    key={c.title}
                    className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3"
                  >
                    <p className="text-xs font-medium text-gray-500">
                      {c.title}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-gray-900">
                      {fmt(c.name)}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-gray-500">
                      Code: {fmt(c.code)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ===== Actions + candidates ===== */}
          <div>
            {!loading && summary && !blockedReason && (
              <div className="mb-4 flex flex-wrap items-center justify-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                <Button variant="danger" onClick={handleAttendanceSheetClick}>
                  Attendance Sheet
                </Button>
                <Button
                  variant="primary"
                  onClick={handleSeatingArrangementClick}
                >
                  Seating Arrangement
                </Button>
              </div>
            )}

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gray-700">
                <Users size={16} />
                Candidates
              </h2>
              {!loading && !blockedReason && (
                <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
                  {candidates.length} total
                </span>
              )}
            </div>

            {blockedReason ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-6 py-10 text-center">
                <p className="text-base font-semibold text-red-700">
                  {blockedReason}
                </p>
                <p className="mt-1 text-sm text-red-600">
                  Candidates and the Attendance Sheet / Seating Arrangement
                  options will appear once this is resolved.
                </p>
              </div>
            ) : (
              // Pass state directly (stable reference). The table numbers the
              // "SrNo" column itself, so no extra mapping is needed.
              <FilteredTableComponent
                data={candidates}
                columns={columns}
                loading={loading}
                renderCell={renderCell}
                filterColumns={["CandidateStatus"]}
                searchable
                sortable
                showExport
                showPDF
                showExcelTemplate={false}
                exportFileName={`attendance_report_batch_${batchID}`}
                emptyStateMessage="No Candidates Found"
                emptyStateSubMessage="There are no candidates in this batch."
                maxHeight="520px"
                minTableWidth="100%"
              />
            )}
          </div>
        </div>
      </fieldset>
    </div>
  );
};

export default AttendanceReportDetails;
