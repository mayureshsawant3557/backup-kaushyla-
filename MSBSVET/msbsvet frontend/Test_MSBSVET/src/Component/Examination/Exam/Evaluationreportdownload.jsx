import React, { useState, useEffect, useContext } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  Users,
  CheckCircle,
  ClipboardCheck,
  BookOpen,
  MapPin,
  Building2,
  Download,
  FileText,
  Clock,
  Printer,
} from "lucide-react";
import {
  EvaluationReportDownloadApi, // "/api/Exam/candidate-for-evaluation-report-download"
  EvaluationBlankReportDownloadApi, // "/api/Exam/candidate-for-evaluation-blank-report-download"
} from "../../../Endpoints_All/Examination/Exam";
import agent from "../../../lib/api/agent";
import FilteredTableComponent from "../../../Component/formcomponent/FilteredTableComponent";
import { ThemeContext } from "../../../Component/Context/ThemeContext";
import { useAuth } from "../../../Hooks/AuthContext";
import { SwalHelper } from "../../../utils/swalHelper";

const ALLOWED_USER_TYPES = [61, 62];

const scheduleFields = [
  { key: "BatchStartDate", label: "Batch Start" },
  { key: "BatchEndDate", label: "Batch End" },
  { key: "AdmissionLastDate", label: "Admission Last Date" },
  { key: "HallTicketIssuanceDate", label: "Hall Ticket Issuance" },
  { key: "ExamStartDate", label: "Exam Start" },
];

const columns = [
  {
    key: "SrNo",
    header: "Sr. No.",
    width: "80px",
    sortable: false,
    className: "text-center",
  },
  {
    key: "ApplicationIDDisplay",
    header: "Application ID",
    width: "200px",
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
    header: "Status",
    width: "140px",
    className: "text-center",
  },
  {
    key: "Attendance",
    header: "Attendance",
    width: "130px",
    className: "text-center",
  },
  {
    key: "ObtainedMarks",
    header: "Obtained Marks",
    width: "140px",
    className: "text-center",
  },
];

// Old page rendered these two fields as raw HTML (HtmlEncode=false).
// Strip tags so the table and export show clean text.
const stripHtml = (html) =>
  String(html ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .trim();

const formatDate = (value) => {
  if (value === null || value === undefined) return "—";
  const s = String(value).trim();
  if (s === "" || s === "--" || s === "NA") return s || "—";
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return s; // leave non-ISO text as is
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString("en-GB");
};

const mapRow = (row, i) => ({
  ...row,
  SrNo: i + 1,
  ApplicationIDDisplay: stripHtml(row.ApplicationIDDisplay),
  CandidateName: stripHtml(row.CandidateName),
});

// Tables come back in order: [batch header, subject, candidates]
const pickTables = (data) => {
  if (!data) return [[], [], []];
  const arrays = Array.isArray(data)
    ? data.filter(Array.isArray)
    : Object.values(data).filter(Array.isArray);
  return [arrays[0] || [], arrays[1] || [], arrays[2] || []];
};

const fmt = (v) =>
  v === null || v === undefined || String(v).trim() === "" ? "—" : String(v);
const num = (v) => Number(v) || 0;
const joinCode = (code, name) =>
  [code, name].filter((x) => String(x ?? "").trim() !== "").join(" - ");

// Blob responses hide the server's error text; dig it out.
// Handles our {Message} format and ASP.NET problem+json ({title, errors}).
const errorMessage = async (err) => {
  const data = err?.response?.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      try {
        const j = JSON.parse(text);
        const fieldErrors = j.errors
          ? Object.values(j.errors).flat().join(" ")
          : "";
        return j.Message || fieldErrors || j.title || text;
      } catch {
        return text;
      }
    } catch {
      return err.message;
    }
  }
  return data?.Message || err.message;
};

const EvaluationReportDownload = () => {
  const { color } = useContext(ThemeContext);
  const navigate = useNavigate();
  const { userInfo } = useAuth();
  const [searchParams] = useSearchParams();

  // Old page used P1 (BatchID), P2 (SubjectType), P3 (SubjectCode), P5 (ElectiveSubjectID)
  const batchId = searchParams.get("BatchID") ?? searchParams.get("P1");
  const subjectType = searchParams.get("SubjectType") ?? searchParams.get("P2");
  const subjectCode =
    searchParams.get("SubjectCode") ?? searchParams.get("P3") ?? "";
  const electiveSubjectId =
    searchParams.get("ElectiveSubjectID") ?? searchParams.get("P5") ?? "0";

  const [batch, setBatch] = useState(null);
  const [subject, setSubject] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  // Wait for userInfo; confirm the field name (UserTypeID) in AuthContext.
  const authReady = !!userInfo;
  const isAuthorized =
    authReady &&
    (userInfo.UserTypeID === undefined ||
      ALLOWED_USER_TYPES.includes(Number(userInfo.UserTypeID)));

  const buildParams = () =>
    new URLSearchParams({
      batchId,
      examSubjectType: subjectType,
      subjectCode,
      electiveSubjectId: electiveSubjectId || 0,
    });

  useEffect(() => {
    if (!authReady) return;
    if (!isAuthorized) {
      setLoading(false);
      return;
    }
    if (batchId && subjectType) fetchDetails();
    else {
      setLoading(false);
      SwalHelper.error("Error", "Your url has been modified.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    authReady,
    isAuthorized,
    batchId,
    subjectType,
    subjectCode,
    electiveSubjectId,
  ]);

  const fetchDetails = async () => {
    try {
      setLoading(true);
      const response = await agent.get(
        `${EvaluationReportDownloadApi}?${buildParams()}`,
      );
      const body = response.data;
      if (body?.Status && body.Status !== "Success") {
        throw new Error(body.Message || "Failed to load evaluation report");
      }
      const [headerRows, subjectRows, candidateRows] = pickTables(
        body?.Data ?? body,
      );
      setBatch(headerRows[0] || null);
      setSubject(subjectRows[0] || null);
      setRows(candidateRows.map(mapRow));
    } catch (err) {
      SwalHelper.error("Error", err.response?.data?.Message || err.message);
      setBatch(null);
      setSubject(null);
      setRows([]);
    } finally {
      setLoading(false);
    }
  };
  const handleDownloadFormat = async () => {
    try {
      setDownloading(true);
      SwalHelper.loading(
        "Preparing PDF…",
        "Please wait while the report is being generated.",
      );

      const params = buildParams();
      params.append("userLoginId", userInfo?.UserLoginID ?? "");

      const res = await agent.get(
        `${EvaluationBlankReportDownloadApi}?${params}`,
        {
          responseType: "blob",
        },
      );

      // Errors can arrive as JSON even with a 200 status
      if (!String(res.data?.type || "").includes("pdf")) {
        const text = await res.data.text();
        let message = "Report could not be generated.";
        try {
          const j = JSON.parse(text);
          message = j?.Message || j?.message || message;
        } catch {
          /* not JSON */
        }
        throw new Error(message);
      }

      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = `EvaluationFormat_${batchId}_${Date.now()}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      SwalHelper.close(); // loader ends only after the download has started
    } catch (err) {
      SwalHelper.error("Error", await errorMessage(err)); // also closes the loader
    } finally {
      setDownloading(false);
    }
  };

  // ---- TEMP: Print in popup window (old OpenPopUpWindow). Uncomment to enable. ----
  const handleOpenPrintWindow = () => {
    const popupWidth = 1000;
    const popupHeight = 750;
    const left = (window.screen.width - popupWidth) / 2;
    const top = (window.screen.height - popupHeight) / 2;

    // Hand the values to the popup without putting them in the URL
    try {
      sessionStorage.setItem(
        "evaluationReportPrint",
        JSON.stringify({
          BatchID: batchId,
          SubjectType: subjectType,
          SubjectCode: subjectCode,
          ElectiveSubjectID: electiveSubjectId || 0,
        }),
      );
    } catch {
      /* storage unavailable */
    }

    // A new window name each time, so every popup gets a fresh copy of sessionStorage
    const popup = window.open(
      `${window.location.origin}/PrintEvaluationReportDownload`,
      `PrintEvaluationReport_${Date.now()}`,
      `width=${popupWidth},height=${popupHeight},left=${left},top=${top},resizable=yes,scrollbars=yes`,
    );
    if (!popup) {
      SwalHelper.warning(
        "Popup blocked",
        "Please allow popups for this site and click Print again.",
      );
    }
  };
  const admitted = num(batch?.Admitted);
  const approved = num(batch?.Approved);
  const examinee = num(batch?.Examinee);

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
      label: "Examinee",
      value: examinee,
      icon: ClipboardCheck,
      accent: "border-violet-500",
      tint: "bg-violet-50 text-violet-600",
    },
  ];

  const centers = [
    {
      title: "Evaluation Center",
      icon: MapPin,
      value: joinCode(batch?.TheoryCenterCode, batch?.TheoryCenter),
    },
    {
      title: "Training Institute",
      icon: Building2,
      value: joinCode(batch?.InstituteCenterCode, batch?.InstituteCenter),
    },
  ];

  const subjectFacts = [
    { label: "Subject Type", value: subject?.ExamSubjectType },
    { label: "Date", value: formatDate(subject?.ExamDate) },
    { label: "Timing", value: subject?.ExamTime },
    { label: "Maximum Marks", value: subject?.MaximumMarks },
    { label: "Passing Marks", value: subject?.MinimumMarks },
  ];

  if (authReady && !isAuthorized) {
    return (
      <div className="w-full p-4 text-center font-medium text-red-600">
        You are not authorized to view this page.
      </div>
    );
  }

  return (
    <div className="w-full p-4">
      <fieldset className="rounded-lg border border-gray-300 bg-white shadow-lg">
        <legend
          className={`flex ${color} items-center gap-2 text-base font-semibold text-white border-2 border-gray-300 px-3 py-1.5 rounded-md ml-4`}
        >
          <span className="text-lg">☰</span>
          <span>Evaluation Report Download</span>
        </legend>

        <div className="p-4 space-y-5">
          {/* Batch header */}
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
                    <span className="rounded-full bg-gray-200 px-3 py-1 text-xs font-semibold text-gray-700">
                      {fmt(subject?.ExamSubjectType ?? subjectType)}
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
                  <div className="mt-3 flex flex-wrap gap-2">
                    <div className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm">
                      <span className="text-gray-500">Batch ID</span>
                      <span className="font-mono font-semibold tracking-wide text-gray-900">
                        {fmt(batch.BatchID)}
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm">
                      <span className="text-gray-500">Examination</span>
                      <span className="font-semibold text-gray-900">
                        {fmt(batch.Examination)}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-5 text-gray-500">No batch details found.</p>
              )}
            </div>
          </div>

          {/* Stat cards */}
          {!loading && batch && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
            </div>
          )}

          {/* Subject */}
          {!loading && subject && (
            <div>
              <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gray-700">
                <FileText size={16} />
                Subject
              </h2>
              <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                <p className="text-lg font-bold text-gray-900">
                  {fmt(subject.SubjectCodeName)}
                </p>
                <div className="mt-3 grid grid-cols-2 md:grid-cols-5 gap-3">
                  {subjectFacts.map((f) => (
                    <div
                      key={f.label}
                      className="rounded-lg border border-gray-200 bg-white px-3 py-2"
                    >
                      <p className="flex items-center gap-1.5 text-xs font-medium text-gray-500">
                        {f.label === "Timing" && <Clock size={12} />}
                        {f.label === "Date" && <Calendar size={12} />}
                        {f.label}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-gray-900">
                        {fmt(f.value)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Schedule */}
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
                      {formatDate(batch[f.key])}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Centers */}
          {!loading && batch && (
            <div>
              <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gray-700">
                <MapPin size={16} />
                Centers
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {centers.map(({ title, icon: Icon, value }) => (
                  <div
                    key={title}
                    className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3"
                  >
                    <p className="flex items-center gap-2 text-xs font-medium text-gray-500">
                      <Icon size={14} />
                      {title}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-gray-900">
                      {fmt(value)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Candidates */}
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gray-700">
                <Users size={16} />
                Candidates
              </h2>
              <div className="flex items-center gap-2">
                {!loading && (
                  <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
                    {rows.length} total
                  </span>
                )}
                <button
                  type="button"
                  disabled={downloading || loading || !batch}
                  onClick={handleDownloadFormat}
                  className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Download size={14} />
                  {downloading ? "Preparing PDF…" : "Download Format"}
                </button>

                {/* TEMP: Print popup. Uncomment together with handleOpenPrintWindow. */}
                {/* <button
                  type="button"
                  disabled={loading || !batch}
                  onClick={handleOpenPrintWindow}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Printer size={14} />
                  Print
                </button> */}
              </div>
            </div>
            <FilteredTableComponent
              data={rows}
              columns={columns}
              loading={loading}
              filterColumns={["CandidateStatus", "Attendance"]}
              exportFileName={`evaluation_report_download_${batchId}_${subjectType}`}
              emptyStateMessage="No Candidates Found"
              emptyStateSubMessage="No candidates were found for this batch and subject."
              maxHeight="520px"
              minTableWidth="100%"
            />
          </div>
        </div>
      </fieldset>
    </div>
  );
};

export default EvaluationReportDownload;
