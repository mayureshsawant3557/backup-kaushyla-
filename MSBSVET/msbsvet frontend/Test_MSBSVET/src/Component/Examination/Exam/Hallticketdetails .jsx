import React, { useState, useEffect, useContext } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  Users,
  CheckCircle,
  XCircle,
  BookOpen,
  MapPin,
  Download,
  Info,
} from "lucide-react";
// Add these exports to Endpoints_All/Examination/Exam.js:
//   export const CandidateForHallTicket = "/api/Exam/candidate-for-hall-ticket";
import { CandidateForHallTicket } from "../../../Endpoints_All/Examination/Exam";
import agent from "../../../lib/api/agent";
import FilteredTableComponent from "../../../Component/formcomponent/FilteredTableComponent";
import { ThemeContext } from "../../../Component/Context/ThemeContext";
// TODO: adjust this path to wherever SwalHelper lives in your project
import { SwalHelper } from "../../../utils/swalHelper";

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

// Fields that were HtmlEncode="false" in the old GridView and may contain
// HTML. Keep HTML for display and a plain-text copy (same key) for
// search / filter / export.
const htmlKeys = ["ApplicationIDDisplay", "CandidateName", "TransactionDetail"];

const stripHtml = (html) =>
  String(html ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .trim();

const mapCandidate = (row) => {
  const out = { ...row };

  // Same rule as the old page's row checkbox: only "Examinee" candidates who
  // have a transaction and have submitted both electives can get a hall ticket.
  out.isEligible =
    String(row.CandidateStatus ?? "").trim() === "Examinee" &&
    stripHtml(row.TransactionDetail) !== "" &&
    String(row.IsElectiveSubmitted ?? "") === "1";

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

const HallTicketDetails = () => {
  const { color } = useContext(ThemeContext);
  const navigate = useNavigate();
  const { batchId: batchIdParam } = useParams();
  const [searchParams] = useSearchParams();
  // supports /…/:batchId and the old ?P1=<id> style link
  const batchId =
    batchIdParam || searchParams.get("P1") || searchParams.get("batchId");

  const [batch, setBatch] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [selected, setSelected] = useState([]);
  const [blockedReason, setBlockedReason] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (batchId) fetchDetails();
    else {
      setLoading(false);
      SwalHelper.error("Error", "Batch ID is missing in the URL.");
    }
  }, [batchId]);

  const fetchDetails = async () => {
    try {
      setLoading(true);
      setBlockedReason(null);
      setSelected([]);

      const response = await agent.get(
        `${CandidateForHallTicket}?batchId=${encodeURIComponent(batchId)}`,
      );
      const body = response.data;

      if (body?.Status && body.Status !== "Success") {
        throw new Error(body.Message || "Failed to load batch details");
      }

      const [batchRows, candidateRows] = pickTables(body?.Data ?? body);
      const header = batchRows[0] || null;
      setBatch(header);

      // Same rules as the old code-behind: hide the candidates (and Download)
      // until the exam centers are mapped and the exam timetable is updated.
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
        SwalHelper.error("Hall Ticket Not Available", blocked);
      } else {
        setCandidates(candidateRows.map(mapCandidate));
      }
    } catch (err) {
      SwalHelper.error("Error", err.response?.data?.Message || err.message);
      setBatch(null);
      setCandidates([]);
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async () => {
    if (selected.length === 0) {
      SwalHelper.warning(
        "No candidate selected",
        "Please select atleast one candidate.",
      );
      return;
    }

    const ids = selected.map((c) => Number(c.ApplicationID));

    // Backup for very long selections (the popup receives a copy of sessionStorage)
    try {
      sessionStorage.setItem(`hallTicketPrint_${batchId}`, JSON.stringify(ids));
    } catch {
      /* the query string below still carries the IDs for normal selections */
    }

    // Open the print slips in a popup – same pattern as the receipt page.
    // Keep this call synchronous inside the click handler so popup blockers allow it.
    const popupWidth = 1000;
    const popupHeight = 750;
    const left = (window.screen.width - popupWidth) / 2;
    const top = (window.screen.height - popupHeight) / 2;
    const idsQuery =
      ids.length <= 100 ? `&ApplicationIDs=${ids.join(",")}` : "";

    const popup = window.open(
      `${window.location.origin}/HallTicketPrint?BatchID=${batchId}${idsQuery}`,
      "HallTicketPrint",
      `width=${popupWidth},height=${popupHeight},left=${left},top=${top},resizable=yes,scrollbars=yes`,
    );

    if (!popup) {
      SwalHelper.warning(
        "Popup blocked",
        "Please allow popups for this site and click Download again.",
      );
    }
  };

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

  const admitted = num(batch?.Admitted);
  const approved = num(batch?.Approved);
  const rejected = num(batch?.Rejected);
  const approvalRate =
    admitted > 0 ? Math.round((approved / admitted) * 100) : 0;
  const eligibleCount = candidates.filter((c) => c.isEligible).length;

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
      code: batch?.PracticalCenterCode,
      name: batch?.PracticalCenter,
    },
    {
      title: "Theory Exam Center",
      code: batch?.TheoryCenterCode,
      name: batch?.TheoryCenter,
    },
  ];

  return (
    <div className="w-full p-4">
      {/* Same fieldset + legend style as the list pages */}
      <fieldset className="rounded-lg border border-gray-300 bg-white shadow-lg">
        <legend
          className={`flex ${color} items-center gap-2 text-base font-semibold text-white border-2 border-gray-300 px-3 py-1.5 rounded-md ml-4`}
        >
          <span className="text-lg">☰</span>
          <span>Hall Ticket Details</span>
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

                {!loading && batch && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-gray-200 px-3 py-1 text-xs font-semibold text-gray-700">
                      {fmt(batch.ExamType)}
                    </span>
                    <span
                      className={`rounded-full ${color} px-3 py-1 text-xs font-semibold text-white`}
                    >
                      {fmt(batch.BatchStatusName)}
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
              ) : batch ? (
                <div className="mt-5">
                  <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-gray-500">
                    <BookOpen size={14} />
                    {fmt(batch.CourseCode)}
                  </p>
                  <h1 className="mt-1 text-2xl font-bold leading-tight text-gray-900">
                    {fmt(batch.CourseName)}
                  </h1>
                  <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm">
                    <span className="text-gray-500">Batch ID</span>
                    <span className="font-mono font-semibold tracking-wide text-gray-900">
                      {fmt(batch.BatchID)}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="mt-5 text-gray-500">No batch details found.</p>
              )}
            </div>
          </div>

          {/* ===== Stat cards ===== */}
          {!loading && batch && (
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
          {!loading && batch && (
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
                      {fmt(batch[f.key])}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ===== Exam centers ===== */}
          {!loading && batch && (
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

          {/* ===== Candidates ===== */}
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gray-700">
                <Users size={16} />
                Candidates
              </h2>
              {!loading && !blockedReason && (
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
                    {candidates.length} total
                  </span>
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                    {eligibleCount} eligible
                  </span>
                </div>
              )}
            </div>

            {/* Note (from the old page) */}
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <Info size={18} className="mt-0.5 shrink-0" />
              <p>
                Note: Hall Ticket shall be available only for those candidates
                for whom both Elective Subjects are selected and candidate
                approved by DVETO
              </p>
            </div>

            {blockedReason ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-6 py-10 text-center">
                <p className="text-base font-semibold text-red-700">
                  {blockedReason}
                </p>
                <p className="mt-1 text-sm text-red-600">
                  Candidates and the Download option will appear once this is
                  resolved.
                </p>
              </div>
            ) : (
              <>
                {/* Pass state directly (stable reference). */}
                <FilteredTableComponent
                  data={candidates}
                  columns={columns}
                  loading={loading}
                  renderCell={renderCell}
                  filterColumns={["CandidateStatus"]}
                  exportFileName={`hall_ticket_batch_${batchId}`}
                  emptyStateMessage="No Candidates Found"
                  emptyStateSubMessage="There are no candidates in this batch."
                  showCheckbox
                  isRowSelectable={(item) => item.isEligible}
                  onSelectionChange={setSelected}
                  maxHeight="520px"
                  minTableWidth="100%"
                />

                {!loading && candidates.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                    <p className="text-sm text-gray-600">
                      Selected:{" "}
                      <span className="font-semibold text-gray-900">
                        {selected.length}
                      </span>{" "}
                      of {eligibleCount} eligible
                    </p>
                    <button
                      onClick={handleDownload}
                      className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700"
                    >
                      <Download size={16} />
                      Download
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </fieldset>
    </div>
  );
};

export default HallTicketDetails;
