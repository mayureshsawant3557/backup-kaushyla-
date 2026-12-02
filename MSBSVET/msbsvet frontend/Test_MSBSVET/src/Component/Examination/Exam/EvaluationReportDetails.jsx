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
  Printer,
  Download,
  Pencil,
} from "lucide-react";
import {
  EvaluationReportDetailsApi,
  EvaluationMarksReportDownloadRDLCApi,
} from "../../../Endpoints_All/Examination/Exam";
import agent from "../../../lib/api/agent";
import FilteredTableComponent from "../../../Component/formcomponent/FilteredTableComponent";
import { ThemeContext } from "../../../Component/Context/ThemeContext";
import { useAuth } from "../../../Hooks/AuthContext";
import { SwalHelper } from "../../../utils/swalHelper";

const ALLOWED_USER_TYPES = [61, 62];

// TODO: base URL of the old ASPX site. Empty = same origin as this app.
const OLD_SITE_BASE = "";

// Old ASPX page names (lowercase, no .aspx) -> React routes.
// Anything not listed here still opens the old ASPX page in a new tab.
const OLD_PAGE_ROUTES = {
  evaluationreportdownload: "/Exam/EvaluationReportDownload",
  evaluationreportsubjectmarks: "/Exam/EvaluationReportSubjectMarks",
};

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
    excludeFromExport: true,
    className: "text-center",
  },
  { key: "ExamDate", header: "Date", width: "110px", className: "text-center" },
  {
    key: "ExamTime",
    header: "Timing",
    width: "140px",
    className: "text-center",
  },
  {
    key: "SubjectCodeName",
    header: "Subject",
    className: "text-left",
    headerClassName: "text-left",
  },
  {
    key: "ExamSubjectType",
    header: "Subject Type",
    width: "120px",
    className: "text-center",
  },
  {
    key: "MaximumMarks",
    header: "Maximum Marks",
    width: "120px",
    className: "text-center",
  },
  {
    key: "MinimumMarks",
    header: "Passing Marks",
    width: "120px",
    className: "text-center",
  },
  {
    key: "DownloadReport",
    header: "Download Report",
    width: "150px",
    sortable: false,
    excludeFromExport: true,
    className: "text-center",
  },
  {
    key: "SubmitMarks",
    header: "Submit Marks",
    width: "150px",
    sortable: false,
    excludeFromExport: true,
    className: "text-center",
  },
  {
    key: "Print",
    header: "Print",
    width: "100px",
    sortable: false,
    excludeFromExport: true,
    className: "text-center",
  },
  { key: "Status", header: "Status", width: "120px", className: "text-center" },
];

const htmlKeys = ["DownloadReport", "SubmitMarks", "Status"];

const stripHtml = (html) =>
  String(html ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .trim();

const parseAnchor = (html) => {
  if (!html || !/<a\s/i.test(html)) return null;
  const a = new DOMParser()
    .parseFromString(html, "text/html")
    .querySelector("a");
  if (!a) return null;
  return {
    href: (a.getAttribute("href") || "").trim(),
    text: (a.textContent || "").trim(),
  };
};

// "../Exam/X.aspx?P1=1" -> absolute URL on the old site
const resolveOldUrl = (href) =>
  new URL(href, `${OLD_SITE_BASE || window.location.origin}/Exam/`).toString();

// "../Exam/X.aspx?P1=1" -> { page: "x", query: "?P1=1" }
const splitOldHref = (href) => {
  const clean = href.split("#")[0];
  const [path, ...q] = clean.split("?");
  const page = path
    .split("/")
    .pop()
    .replace(/\.aspx$/i, "")
    .toLowerCase();
  return { page, query: q.length ? `?${q.join("?")}` : "" };
};

const formatDate = (value) => {
  if (value === null || value === undefined) return "—";
  const s = String(value).trim();
  if (s === "" || s === "--" || s === "NA") return s || "—";
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return s; // leave non-ISO text as is
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString("en-GB");
};

const mapRow = (row, i) => {
  const out = { ...row, SrNo: i + 1 };
  htmlKeys.forEach((k) => {
    out[`${k}Html`] = row[k] ?? "";
    out[k] = stripHtml(row[k]);
  });
  return out;
};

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

const esc = (v) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

// Fallback when the API returns JSON instead of a PDF.
// Column names come from the data; tune once the real response is known.
const writePrintPage = (win, candidates, heading, userLoginID) => {
  const h = heading[0] || {};
  const headingHtml = Object.entries(h)
    .map(([k, v]) => `<div><b>${esc(k)}:</b> ${esc(v)}</div>`)
    .join("");
  const cols = candidates[0] ? Object.keys(candidates[0]) : [];
  const head = ["Sr. No.", ...cols].map((c) => `<th>${esc(c)}</th>`).join("");
  const body = candidates
    .map(
      (r, i) =>
        `<tr><td>${i + 1}</td>${cols.map((c) => `<td>${esc(r[c])}</td>`).join("")}</tr>`,
    )
    .join("");

  win.document.open();
  win.document
    .write(`<!doctype html><html><head><title>Evaluation Report</title>
    <style>
      body{font-family:Arial,sans-serif;font-size:12px;margin:16px}
      table{border-collapse:collapse;width:100%;margin-top:12px}
      th,td{border:1px solid #444;padding:4px 6px;text-align:left}
      th{background:#eee}
      @page{size:A4;margin:0.5cm}
    </style></head><body>
    <h3>Evaluation Report</h3>${headingHtml}
    <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
    <p>Printed by: ${esc(userLoginID)}</p>
    </body></html>`);
  win.document.close();
  win.focus();
  win.print();
};

const EvaluationReportDetails = () => {
  const { color } = useContext(ThemeContext);
  const navigate = useNavigate();
  const { userInfo } = useAuth();
  const [searchParams] = useSearchParams();

  const batchId = searchParams.get("BatchID") ?? searchParams.get("P1");
  const subjectType = searchParams.get("SubjectType") ?? searchParams.get("P2");

  const [batch, setBatch] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [printing, setPrinting] = useState(false);

  // Wait for userInfo; confirm the field name (UserTypeID) in AuthContext.
  const authReady = !!userInfo;
  const isAuthorized =
    authReady &&
    (userInfo.UserTypeID === undefined ||
      ALLOWED_USER_TYPES.includes(Number(userInfo.UserTypeID)));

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
  }, [authReady, isAuthorized, batchId, subjectType]);

  const fetchDetails = async () => {
    try {
      setLoading(true);
      const response = await agent.get(
        `${EvaluationReportDetailsApi}?batchId=${encodeURIComponent(batchId)}&examSubjectType=${encodeURIComponent(subjectType)}`,
      );
      const body = response.data;
      if (body?.Status && body.Status !== "Success") {
        throw new Error(body.Message || "Failed to load evaluation report");
      }
      const [headerRows, scheduleRows] = pickTables(body?.Data ?? body);
      setBatch(headerRows[0] || null);
      setRows(scheduleRows.map(mapRow));
    } catch (err) {
      SwalHelper.error("Error", err.response?.data?.Message || err.message);
      setBatch(null);
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = async (item) => {
    try {
      setPrinting(true);
      SwalHelper.loading(
        "Preparing PDF…",
        "Please wait while the report is being generated.",
      );

      const params = new URLSearchParams({
        batchId: item.BatchID ?? batchId,
        examSubjectType: item.ExamSubjectType ?? subjectType,
        subjectCode: item.SubjectCode ?? "",
        evaluationSubjectId: item.ID || 0,
        userLoginId: String(userInfo?.UserLoginID ?? ""),
      });

      const res = await agent.get(
        `${EvaluationMarksReportDownloadRDLCApi}?${params}`,
        { responseType: "blob" },
      );

      // Anything that is not a PDF is an error message from the server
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
      a.download = `EvaluationReport_${item.BatchID ?? batchId}_${Date.now()}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      SwalHelper.close();
    } catch (err) {
      SwalHelper.error("Error", await errorMessage(err));
    } finally {
      setPrinting(false);
    }
  };

  // Opens the React page if the old ASPX page has a route in OLD_PAGE_ROUTES
  // (P1/P2/P3/P5 query string is passed through); otherwise opens the old page.
  const openLink = (href) => {
    const { page, query } = splitOldHref(href);
    const route = OLD_PAGE_ROUTES[page];
    if (route) navigate(`${route}${query}`);
    else window.open(resolveOldUrl(href), "_blank", "noopener");
  };

  const NotAvailable = ({ icon: Icon, text }) => (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-gray-300 bg-gray-50 px-3 py-1 text-xs font-medium text-gray-400 cursor-not-allowed">
      <Icon size={12} />
      {text || "Not available"}
    </span>
  );

  const renderCell = (item, column) => {
    if (column.key === "Print") {
      return (
        <button
          type="button"
          disabled={printing}
          onClick={() => handlePrint(item)}
          className="inline-flex items-center gap-1 rounded bg-green-600 px-3 py-1 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-60"
        >
          <Printer size={12} />
          Print
        </button>
      );
    }

    if (column.key === "DownloadReport") {
      const link = parseAnchor(item.DownloadReportHtml);
      if (!link?.href || /^javascript:/i.test(link.href)) {
        return (
          <NotAvailable
            icon={Download}
            text={link?.text || item.DownloadReport}
          />
        );
      }
      return (
        <button
          type="button"
          onClick={() => openLink(link.href)}
          className="group inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-indigo-600 to-blue-500 px-4 py-1.5 text-xs font-semibold text-white shadow-md shadow-indigo-200 ring-1 ring-inset ring-white/20 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:from-indigo-700 hover:to-blue-600 active:translate-y-0"
        >
          <Download
            size={13}
            className="transition-transform duration-200 group-hover:translate-y-0.5"
          />
          {link.text || "Download"}
        </button>
      );
    }

    if (column.key === "SubmitMarks") {
      const link = parseAnchor(item.SubmitMarksHtml);
      if (!link?.href || /^javascript:/i.test(link.href)) {
        return (
          <NotAvailable icon={Pencil} text={link?.text || item.SubmitMarks} />
        );
      }
      return (
        <button
          type="button"
          onClick={() => openLink(link.href)}
          className="group inline-flex items-center gap-2 rounded-lg border-2 border-emerald-500 bg-white px-4 py-1.5 text-xs font-bold uppercase tracking-wide text-emerald-700 transition-all duration-200 hover:bg-gradient-to-r hover:from-emerald-500 hover:to-teal-500 hover:text-white hover:shadow-md hover:shadow-emerald-200"
        >
          <Pencil
            size={13}
            className="transition-transform duration-200 group-hover:-rotate-12"
          />
          {link.text || "Submit Marks"}
        </button>
      );
    }

    if (column.key === "Status") {
      return (
        <span
          className="whitespace-nowrap"
          dangerouslySetInnerHTML={{ __html: item.StatusHtml }}
        />
      );
    }
    return undefined;
  };

  const admitted = num(batch?.Admitted);
  const approved = num(batch?.Approved);
  const examinee = num(batch?.Examinee);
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
          <span>Evaluation Report Details</span>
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
                      {fmt(subjectType)}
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
                    style={{ width: `${approvalRate}%` }}
                  />
                </div>
                <p className="mt-2 text-xs text-gray-500">
                  {approved} approved of {admitted} admitted
                </p>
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

          {/* Exam schedule table */}
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gray-700">
                <ClipboardCheck size={16} />
                Exam Schedule
              </h2>
              {!loading && (
                <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
                  {rows.length} total
                </span>
              )}
            </div>
            <FilteredTableComponent
              data={rows}
              columns={columns}
              loading={loading}
              renderCell={renderCell}
              filterColumns={["SubjectCodeName", "ExamSubjectType", "Status"]}
              exportFileName={`evaluation_report_${batchId}_${subjectType}`}
              emptyStateMessage="No Records Found"
              emptyStateSubMessage="No exam schedule was found for this batch and subject type."
              maxHeight="520px"
              minTableWidth="100%"
            />
          </div>
        </div>
      </fieldset>
    </div>
  );
};

export default EvaluationReportDetails;
