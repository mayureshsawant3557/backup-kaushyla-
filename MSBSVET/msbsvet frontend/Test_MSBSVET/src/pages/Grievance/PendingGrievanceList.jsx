import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  Eye,
  Mail,
  Phone,
  RefreshCw,
  Reply,
  User,
} from "lucide-react";
import agent from "../../lib/api/agent";
import FilteredTableComponent from "../../Component/formcomponent/FilteredTableComponent";
import { GetPendingGrievanceList } from "../../Endpoints_All/Helpdesk/Grievances";

import { pick, parseCandidateInfo, parseGrievanceHtml } from "../Grievance/Grievanceutils";

// ---------- helpers ----------

// Turn one API row into the flat fields the table uses
const normalizeRow = (row, index) => {
  const candidateLines = parseCandidateInfo(
    pick(row, ["CandidateInfo", "CandidateDetails"]),
  );
  const { dateText, text, fileUrl } = parseGrievanceHtml(
    pick(row, ["Grievance", "GrievanceText", "GrievanceDetails"]),
  );
  const id = pick(row, ["GrievanceID", "ID", "Id"]) || index + 1;

  return {
    id,
    grievanceNo: pick(row, ["GrievanceNo", "GrievanceNumber", "TicketNo"]) || id,
    candidateLines,
    dateText,
    text,
    fileUrl,
    // plain strings so the table's search box can find them
    searchText: `${candidateLines.join(" ")} ${dateText} ${text}`,
  };
};

const MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

// Parses "21 Jan, 2026 10:23:43 PM" (format used by the SP) into a Date
const parseDateText = (t) => {
  const m = String(t || "").match(
    /(\d{1,2})\s+([A-Za-z]{3})[a-z]*,?\s+(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i,
  );
  if (!m) return null;
  let hour = Number(m[4]);
  const ampm = (m[7] || "").toUpperCase();
  if (ampm === "PM" && hour < 12) hour += 12;
  if (ampm === "AM" && hour === 12) hour = 0;
  const month = MONTHS[m[2].toLowerCase()];
  if (month === undefined) return null;
  return new Date(Number(m[3]), month, Number(m[1]), hour, Number(m[5]), Number(m[6] || 0));
};

// "Mobile : 9823236038"  ->  "9823236038"
const getMobile = (lines = []) =>
  (lines.find((l) => /^\s*mobile\s*:/i.test(l)) || "")
    .replace(/^\s*mobile\s*:\s*/i, "")
    .trim();

// ---------- small UI pieces ----------

// "Today" / "3 days ago", coloured by how long the grievance has been waiting
const WaitingBadge = ({ dateText }) => {
  const d = parseDateText(dateText);
  if (!d) return null;

  const days = Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
  const label = days === 0 ? "Today" : days === 1 ? "1 day ago" : `${days} days ago`;
  const tone =
    days <= 2
      ? "bg-green-100 text-green-700"
      : days <= 7
        ? "bg-amber-100 text-amber-700"
        : "bg-red-100 text-red-700";

  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>
      {label}
    </span>
  );
};

const LABEL_ICONS = {
  name: User,
  "e-mail": Mail,
  email: Mail,
  mobile: Phone,
};

// "Name : X" / "E-Mail : y" / "Mobile : z"  ->  icon + label + value
const CandidateCell = ({ lines }) => (
  <div className="space-y-1 py-1">
    {lines.map((line, i) => {
      const m = line.match(/^\s*([^:]+?)\s*:\s*(.*)$/);
      const label = m ? m[1] : "";
      const value = m ? m[2] : line;
      const Icon = LABEL_ICONS[label.toLowerCase()];
      const key = label.toLowerCase();

      let content = value || "—";
      if (value && (key === "e-mail" || key === "email")) {
        content = (
          <a href={`mailto:${value}`} className="break-all text-blue-700 hover:underline">
            {value}
          </a>
        );
      } else if (value && key === "mobile") {
        content = (
          <a href={`tel:${value}`} className="text-blue-700 hover:underline">
            {value}
          </a>
        );
      } else if (key === "name") {
        content = <span className="font-semibold text-gray-900">{value}</span>;
      }

      return (
        <div key={i} className="flex items-start gap-2">
          {Icon ? (
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
          ) : (
            <span className="w-4 shrink-0" />
          )}
          <div className="min-w-0 break-words">{content}</div>
        </div>
      );
    })}
  </div>
);

// Date + waiting badge, then the text (long text is collapsed with Read more)
const CLAMP_AFTER = 350; // characters

const GrievanceCell = ({ dateText, text }) => {
  const [expanded, setExpanded] = useState(false);
  const isLong = text.length > CLAMP_AFTER;
  const clamped = isLong && !expanded;

  return (
    <div className="py-1">
      {dateText && (
        <div className="mb-1.5 flex flex-wrap items-center gap-2 text-sm text-gray-600">
          <CalendarClock className="h-4 w-4 text-gray-400" aria-hidden="true" />
          <span>{dateText}</span>
          <WaitingBadge dateText={dateText} />
        </div>
      )}

      <div
        className="whitespace-pre-wrap break-words text-justify text-gray-800"
        style={
          clamped
            ? {
                display: "-webkit-box",
                WebkitLineClamp: 4,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }
            : undefined
        }
      >
        {text}
      </div>

      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 text-sm font-medium text-blue-700 hover:underline focus:outline-none focus:ring-2 focus:ring-blue-300 rounded"
        >
          {expanded ? "Show less" : "Read more"}
        </button>
      )}
    </div>
  );
};

// ---------- popup helper ----------

const escapeHtml = (v = "") =>
  String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* Opens a popup whose address bar shows only "about:blank".
   The real file/page is displayed inside a full-size iframe, so no path or
   query string is ever visible in the address bar. */
const openBlankPopup = ({
  src,
  title = "Document",
  windowName,
  width = 900,
  height = 700,
}) => {
  const left = (window.screen.width - width) / 2;
  const top = (window.screen.height - height) / 2;

  const popup = window.open(
    "",
    windowName,
    `width=${width},height=${height},top=${top},left=${left},scrollbars=yes,resizable=yes`,
  );

  if (!popup) {
    alert("The popup was blocked. Please allow popups for this site and try again.");
    return;
  }

  const safeSrc = new URL(src, window.location.origin).href.replace(/"/g, "&quot;");

  popup.document.open();
  popup.document.write(`<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <style>
        html, body { margin: 0; height: 100%; overflow: hidden; }
        iframe { width: 100%; height: 100%; border: 0; }
    </style>
</head>
<body>
    <iframe src="${safeSrc}"></iframe>
</body>
</html>`);
  popup.document.close();
  popup.focus();
};

// ---------- page ----------

const PendingGrievanceList = () => {
  const navigate = useNavigate();

  const [grievances, setGrievances] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchGrievances = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const res = await agent.get(GetPendingGrievanceList);
      const list = Array.isArray(res.data?.Data) ? res.data.Data : [];
      setGrievances(list.map(normalizeRow));
    } catch (err) {
      // API returns 404 when there are no rows - treat as an empty list
      if (err.response?.status === 404) {
        setGrievances([]);
      } else {
        console.error("Error fetching pending grievances:", err);
        setError(
          err.response?.data?.Message ||
            "Could not load grievances. Please try again.",
        );
        setGrievances([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGrievances();
  }, [fetchGrievances]);

  const handleReply = (row) => {
    navigate(`/Grievance/ReplyGrievance?GrievanceID=${row.id}`, {
      state: { mobileNo: getMobile(row.candidateLines) },
    });
  };

  const columns = useMemo(
    () => [
      { key: "actions", header: "Reply", className: "text-center", width: "110px", sortable: false },
      { key: "grievanceNo", header: "Grievance No.", className: "text-center", width: "150px", sortable: false },
      { key: "candidateDetails", header: "Candidate Details", className: "text-left", width: "340px", sortable: false },
      { key: "grievanceDetails", header: "Grievance", className: "text-left", sortable: false },
      { key: "document", header: "Document", className: "text-center", width: "100px", sortable: false },
    ],
    [],
  );

  const renderCell = (row, column) => {
    switch (column.key) {
      case "actions":
        return (
          <button
            type="button"
            onClick={() => handleReply(row)}
            className="inline-flex items-center gap-1.5 rounded bg-[#00c3f9] px-3.5 py-2 font-medium text-white shadow-sm transition hover:bg-[#00a9d8] hover:shadow focus:outline-none focus:ring-2 focus:ring-[#00c3f9] focus:ring-offset-1"
          >
            <Reply className="h-4 w-4" aria-hidden="true" />
            Reply
          </button>
        );

      case "grievanceNo":
        return (
          <span className="font-medium tabular-nums text-gray-800">
            {row.grievanceNo}
          </span>
        );

      case "candidateDetails":
        return <CandidateCell lines={row.candidateLines} />;

      case "grievanceDetails":
        return <GrievanceCell dateText={row.dateText} text={row.text} />;

      case "document":
        return row.fileUrl ? (
          <button
            type="button"
            onClick={() =>
              openBlankPopup({
                src: row.fileUrl,
                title: `Grievance ${row.grievanceNo} - Document`,
                windowName: `GrievanceDoc_${row.id}`,
              })
            }
            title="View document"
            aria-label="View document"
            className="inline-flex items-center justify-center rounded-full p-2 text-blue-600 transition hover:bg-blue-50 hover:text-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-300"
          >
            <Eye className="h-5 w-5" />
          </button>
        ) : (
          <span className="text-gray-300" title="No document">
            —
          </span>
        );

      default:
        return undefined; // let the table render the normal value
    }
  };

  return (
    <div className="relative">
      {/* Title tab */}
      <div className="absolute left-[26px] top-0 z-10 rounded-md bg-[#7f8396] px-3 py-1 text-2xl font-medium text-white shadow">
        Unaddressed Grievances
      </div>

      {/* Back / Refresh - top right, level with the title tab */}
      <div className="absolute right-[26px] top-[3px] z-10 flex items-center gap-2">
        <button
          type="button"
          onClick={() => navigate("/Grievance/GrievanceHome")}
          className="flex items-center gap-2 rounded-md bg-[#001f60] px-4 py-1.5 text-sm font-medium text-white shadow-md transition hover:-translate-y-0.5 hover:bg-[#0a2f86] hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-[#001f60] focus:ring-offset-2"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
        <button
          type="button"
          onClick={fetchGrievances}
          disabled={loading}
          title="Refresh list"
          className="flex items-center gap-2 rounded-md bg-[#5bb7b0] px-4 py-1.5 text-sm font-medium text-white shadow-md transition hover:-translate-y-0.5 hover:bg-[#46a29b] hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-[#5bb7b0] focus:ring-offset-2 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:shadow-md"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Panel */}
      <div className="mt-[23px] rounded-md bg-white px-4 pb-6 pt-12 shadow-[0_2px_10px_rgba(0,0,0,0.18)]">
        {/* Error */}
        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-3 rounded-lg border-l-4 border-red-500 bg-red-50 p-4 shadow-sm"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div className="flex-1">
              <p className="text-sm text-red-700">{error}</p>
              <button
                type="button"
                onClick={fetchGrievances}
                className="mt-2 flex items-center gap-2 rounded bg-gray-600 px-3 py-1.5 text-sm text-white transition hover:bg-gray-700"
              >
                <RefreshCw className="h-4 w-4" />
                Retry
              </button>
            </div>
          </div>
        )}

        <FilteredTableComponent
          data={grievances}
          columns={columns}
          loading={loading}
          renderCell={renderCell}
          filterColumns={[]}
          title=""
          exportFileName="Unaddressed_Grievances"
          tableId="pending-grievances-table"
          searchable={true}
          sortable={false}
          showSearch={true}
          showExport={true}
          showExcel={false}
          showPDF={false}
          maxHeight="520px"
          stickyHeader={true}
          emptyStateMessage="No unaddressed grievances found"
          emptyStateSubMessage="All grievances have been replied to."
          defaultRowsPerPage={10}
          rowsPerPageOptions={[10, 20, 50, 100]}
        />
      </div>
    </div>
  );
};

export default PendingGrievanceList;