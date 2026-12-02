import React, {
  useState,
  useContext,
  useMemo,
  useCallback,
  useRef,
  useEffect,
} from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import {
  Search,
  RotateCcw,
  FileSpreadsheet,
  Building2,
  Zap,
  CheckCircle,
  Clock,
  XCircle,
  X,
} from "lucide-react";
import * as XLSX from "xlsx";
import Swal from "sweetalert2";
import agent from "../../lib/api/agent";
import DropdownComponent from "../../Component/formcomponent/DropdownComponent";
import LocationFilter from "../../Component/formcomponent/LocationFilterComponent";
import { ThemeContext } from "../../Component/Context/ThemeContext";
import { useAuth } from "../../Hooks/AuthContext";
import { AddressService } from "../../lib/services/addressService";
import { SecretaryInstituteSDIAffiliation } from "../../Endpoints_All/Base/DVETO";
import {
  GetSecretaryDVETOInstituteStatus,
  GetRejectedPageChangeTracking,
} from "../../Endpoints_All/NewInstituteApprovalProcess/NewInstituteApprovalProcess";

/* ─────────────────────────────────────────────────────────────────────────────
   Config
   ResultTypeID mapping (same SP as the three list pages):
     1 = Govt. Proposal | 2 = Green Channel | 3 = Institute Code
───────────────────────────────────────────────────────────────────────────── */
const USER_TYPE_DVETO = 14;

const RESULT_TYPES = {
  gov: { id: 1, label: "Govt. Proposal", color: "#2563eb" },
  green: { id: 2, label: "Green Channel", color: "#16a34a" },
  code: { id: 3, label: "Institute Code", color: "#7c3aed" },
};

const STATUS_COLORS = {
  Approved: "#16a34a",
  Pending: "#f59e0b",
  Rejected: "#ef4444",
};

const FORM_STATUS_OPTIONS = [
  { value: "A", label: "All" },
  { value: "R", label: "Recommended" },
  { value: "N", label: "Not Recommended" },
  { value: "P", label: "Rejected" },
];

const initialFormData = {
  RegionID: "",
  DistrictID: "",
  TalukaID: "",
  FormStatus: "A",
};

const emptyData = { gov: [], green: [], code: [], status: [] };

/* ─────────────────────────────────────────────────────────────────────────────
   Helpers
───────────────────────────────────────────────────────────────────────────── */
const toNum = (v) => (v ? Number(v) : -1);

const classifyStatus = (status) => {
  if (status === "Inspection Scheduled" || status === "V") return "Approved";
  if (status === "Inspection With Rejection") return "Rejected";
  return "Pending";
};

// Code generated = Existing OR New institute that actually has an Institute Code
const hasInstituteCode = (row) => {
  const c = row["Institute Code"];
  if (c === undefined || c === null) return false;
  return !/^(|-|--|na|n\/a|nil|null|not generated)$/i.test(String(c).trim());
};

const isExistingInstitute = (row) =>
  /^(yes|y|true|1)$/i.test(String(row["Existing Institute"] ?? "").trim());

// Code pending = NEW institute whose code is not generated / NA
const isCodePending = (row) =>
  !isExistingInstitute(row) && !hasInstituteCode(row);

const parseDate = (value) => {
  if (!value) return null;
  const s = String(value).trim();
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
};

const monthKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

const monthLabel = (key) => {
  const [y, m] = key.split("-");
  return new Date(Number(y), Number(m) - 1, 1).toLocaleString("en-IN", {
    month: "short",
    year: "2-digit",
  });
};

const countStatuses = (rows) => {
  const out = { Approved: 0, Pending: 0, Rejected: 0 };
  rows.forEach((r) => {
    out[classifyStatus(r.Status)] += 1;
  });
  return out;
};

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

const dash = (k) => (r) =>
  r[k] === null || r[k] === undefined || r[k] === "" ? "-" : String(r[k]);

// 202606V640617 -> 640617 (part after the V)
const getInstituteIdFromProfileId = (profileId) => {
  const parts = String(profileId ?? "").split(/v/i);
  const id = parts.length > 1 ? parts[1].trim() : "";
  return /^\d+$/.test(id) ? Number(id) : null;
};

const fmtDateTime = (v) => {
  if (!v) return "-";
  const d = new Date(v);
  return isNaN(d.getTime())
    ? String(v)
    : d.toLocaleString("en-IN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
};

const STATUS_TEXT = {
  VerifiedButNotLockedProfile: "Verified (Not Locked)",
};

const badgeClass = (text = "") => {
  const t = String(text);
  if (/not ?modified/i.test(t))
    return "bg-orange-100 text-orange-700 border-orange-300";
  if (/modified after/i.test(t))
    return "bg-blue-100 text-blue-700 border-blue-300";
  if (/reject/i.test(t)) return "bg-red-100 text-red-700 border-red-300";
  if (/not ?locked/i.test(t))
    return "bg-teal-100 text-teal-700 border-teal-300";
  if (/^v$|verified|scheduled/i.test(t))
    return "bg-green-100 text-green-700 border-green-300";
  return "bg-yellow-100 text-yellow-700 border-yellow-300";
};

// Columns for lists coming from SecretaryInstituteSDIAffiliation
const SDI_COLUMNS = [
  { header: "Category", value: dash("Category"), categoryOnly: true },
  { header: "Region", value: dash("Region") },
  { header: "District", value: dash("District") },
  { header: "Profile ID", value: dash("Profile ID") },
  {
    header: "Institute",
    value: dash("Skill Development Institute"),
    wide: true,
  },
  { header: "Actual Inspection Date", value: dash("Actual Inspection Date") },
  { header: "Board Verification Date", value: dash("Board Verification Date") },
  { header: "Status", value: dash("Status"), badge: true },
  { header: "Institute Code", value: dash("Institute Code") },
];

// Columns for lists coming from GetSecretaryDVETOInstituteStatus
const STATUS_COLUMNS = [
  { header: "Region", value: dash("Region") },
  { header: "District", value: dash("District") },
  { header: "Profile ID", value: dash("ProfileID"), link: true },
  { header: "Institute", value: dash("InstituteName"), wide: true },
  {
    header: "Inspection Request Date Range",
    value: (r) =>
      r.InstituteInspectionRequestStartDate ||
      r.InstituteInspectionRequestEndDate
        ? `${r.InstituteInspectionRequestStartDate || "-"} To ${r.InstituteInspectionRequestEndDate || "-"}`
        : "-",
  },
  {
    header: "Report Submitted By Institute",
    value: dash("InstituteInspectionReportSubmissionDate"),
  },
  {
    header: "DVETO Inspection Scheduled",
    value: dash("DVETOVerificationStartDate"),
  },
  {
    header: "Inspection Submitted By DVETO",
    value: dash("DVETOVerificationEndDate"),
  },
  {
    header: "Board Verification Submitted",
    value: dash("BoardVerificationSubmittedDate"),
  },
  { header: "DVETO Status", value: dash("DVETOStatus"), badge: true },
  { header: "Board Status", value: dash("BoardStatus"), badge: true },
  {
    header: "Correction Status After Rejection",
    value: dash("RejectionCorrectionStatus"),
    badge: true,
    correctionOnly: true,
  },
];

// Columns for the Board rejected pages popup (Institute_GetRejectedPageChangeTracking)
const TRACKING_COLUMNS = [
  { header: "Page", value: (r) => r.PageCode ?? "-" },
  { header: "Board Status", value: () => "Rejected", badge: true },
  { header: "Board Remark", value: (r) => r.BoardRemark || "-", wide: true },
  {
    header: "Board Rejection Date",
    value: (r) => fmtDateTime(r.BoardRejectionDate),
  },
  {
    header: "Last Modified Date",
    value: (r) => fmtDateTime(r.LastModifiedDate),
  },
  //   { header: "Total Records", value: (r) => String(r.TotalRecords ?? 0) },
  {
    header: "Data Changed After Rejection",
    value: (r) => r.IsDataChangedAfterRejection ?? "-",
  },
  {
    header: "Correction Status",
    value: (r) => r.CorrectionStatus ?? "-",
    badge: true,
  },
];

// Same de-duplication logic as the Institute Inspection Status page
const computeStatusSummary = (rows) => {
  const zero = {
    District: "",
    TotalInstitutes: 0,
    BoardPendingCount: 0,
    BoardRejectedCount: 0,
    BoardVerifiedCount: 0,
    BoardVerifiedButNotLockedCount: 0,
    DVETOPendingCount: 0,
    DVETORejectedCount: 0,
    DVETOVerifiedCount: 0,
    DVETOVerifiedButNotLockedCount: 0,
  };
  if (!rows.length) return zero;

  const byDistrict = new Map();
  rows.forEach((r) => {
    if (!byDistrict.has(r.District)) byDistrict.set(r.District, r);
  });

  const out = { ...zero };
  byDistrict.forEach((r) => {
    out.TotalInstitutes += r.TotalInstitutes || 0;
    Object.keys(zero).forEach((k) => {
      if (k !== "District" && k !== "TotalInstitutes") out[k] += r[k] || 0;
    });
  });
  out.District =
    byDistrict.size === 1
      ? Array.from(byDistrict.keys())[0]
      : `${byDistrict.size} Districts`;
  return out;
};

const PAGE_SIZE = 50;

const StatusBadge = ({ text }) => (
  <span
    className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${badgeClass(text)}`}
  >
    {STATUS_TEXT[text] || text}
  </span>
);

const CountCell = ({ value, onClick, bold = false }) => (
  <td
    className={`border px-3 py-1.5 text-center ${bold ? "border-gray-300 py-2" : "border-gray-200"}`}
  >
    {value > 0 ? (
      <button
        type="button"
        onClick={onClick}
        className="font-semibold text-blue-600 underline hover:text-blue-800"
        title="Click to view list"
      >
        {value}
      </button>
    ) : (
      <span className="text-gray-400">0</span>
    )}
  </td>
);

/* Pop-up list shown when a count / chart segment is clicked */
const DrillModal = ({ drill, onClose, color, onProfileClick, disableEsc }) => {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const columns = useMemo(
    () =>
      (drill.kind === "status" ? STATUS_COLUMNS : SDI_COLUMNS).filter(
        (c) =>
          (!c.categoryOnly || drill.showCategory) &&
          (!c.correctionOnly || drill.showCorrection),
      ),
    [drill],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return drill.rows;
    return drill.rows.filter((r) =>
      columns.some((c) => c.value(r).toLowerCase().includes(term)),
    );
  }, [drill, columns, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Esc closes this popup only when the tracking popup is not open on top
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !disableEsc && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, disableEsc]);

  const exportExcel = () => {
    if (!filtered.length) {
      Swal.fire({
        icon: "warning",
        title: "No Data",
        text: "Nothing to export.",
      });
      return;
    }
    const sheet = filtered.map((r, i) => {
      const o = { "Sr. No.": i + 1 };
      columns.forEach((c) => {
        const raw = c.value(r);
        o[c.header] = STATUS_TEXT[raw] || raw;
      });
      return o;
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet), "List");
    XLSX.writeFile(
      wb,
      `${drill.title.replace(/[^\w]+/g, "_")}_${new Date().toISOString().split("T")[0]}.xlsx`,
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[95vh] w-full max-w-[96vw] flex-col rounded-lg bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`flex items-center justify-between rounded-t-lg ${color} px-4 py-3 text-white`}
        >
          <h3 className="text-lg font-bold">
            {drill.title}
            <span className="ml-2 rounded-full bg-white/25 px-2 py-0.5 text-sm font-semibold">
              {drill.rows.length}
            </span>
          </h3>
          <button
            onClick={onClose}
            className="rounded p-1 hover:bg-white/20"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {drill.expected !== undefined &&
          drill.expected !== drill.rows.length && (
            <div className="border-b border-yellow-300 bg-yellow-50 px-4 py-2 text-xs text-yellow-800">
              Card count is {drill.expected} but {drill.rows.length} matching
              rows were returned. The status text for some rows may differ from
              the card's rule.
            </div>
          )}

        <div className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full md:w-80">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              placeholder="Search in this list.."
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <button
            onClick={exportExcel}
            className="flex items-center justify-center gap-2 rounded-md bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:from-indigo-700 hover:to-blue-700"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Excel ({filtered.length})
          </button>
        </div>

        <div className="overflow-auto px-4">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 bg-[#0b1f5c] text-white">
              <tr>
                <th className="border border-gray-300 px-3 py-2 text-center">
                  Sr.
                </th>
                {columns.map((c) => (
                  <th
                    key={c.header}
                    className="border border-gray-300 px-3 py-2 text-center"
                  >
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 && (
                <tr>
                  <td
                    colSpan={columns.length + 1}
                    className="py-10 text-center text-gray-400"
                  >
                    No records found
                  </td>
                </tr>
              )}
              {pageRows.map((r, i) => (
                <tr
                  key={i}
                  className="odd:bg-white even:bg-blue-50/40 hover:bg-blue-50"
                >
                  <td className="border border-gray-200 px-3 py-1.5 text-center">
                    {(page - 1) * PAGE_SIZE + i + 1}
                  </td>
                  {columns.map((c) => (
                    <td
                      key={c.header}
                      className={`border border-gray-200 px-3 py-1.5 ${c.wide ? "min-w-[220px] text-left" : "text-center"}`}
                    >
                      {c.badge && c.value(r) !== "-" ? (
                        <StatusBadge text={c.value(r)} />
                      ) : c.link &&
                        drill.enableTracking &&
                        onProfileClick &&
                        c.value(r) !== "-" ? (
                        <button
                          type="button"
                          onClick={() => onProfileClick(r)}
                          className="font-semibold text-blue-600 underline hover:text-blue-800"
                          title="Click to view Board rejected page details"
                        >
                          {c.value(r)}
                        </button>
                      ) : (
                        c.value(r)
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-gray-200 p-3 text-sm text-gray-600">
          <span>
            Showing {pageRows.length} of {filtered.length} rows (Page {page} of{" "}
            {totalPages})
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => p - 1)}
              disabled={page === 1}
              className="rounded bg-gray-200 px-3 py-1 hover:bg-gray-300 disabled:cursor-not-allowed disabled:bg-gray-100"
            >
              Previous
            </button>
            <button
              onClick={() => setPage((p) => p + 1)}
              disabled={page >= totalPages}
              className="rounded bg-gray-200 px-3 py-1 hover:bg-gray-300 disabled:cursor-not-allowed disabled:bg-gray-100"
            >
              Next
            </button>
            <button
              onClick={onClose}
              className="rounded bg-gray-600 px-3 py-1 text-white hover:bg-gray-700"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* Pop-up shown when a Profile ID is clicked: Board rejected pages + change tracking */
const TrackingModal = ({ tracking, onClose }) => {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-[90vw] flex-col rounded-lg bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between rounded-t-lg bg-[#0b1f5c] px-4 py-3 text-white">
          <div>
            <h3 className="text-lg font-bold">
              Board Rejected Pages - Change Tracking
            </h3>
            <p className="text-xs text-white/80">
              Profile ID: {tracking.profileId} | Institute ID:{" "}
              {tracking.instituteId}
              {tracking.institute ? ` | ${tracking.institute}` : ""}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 hover:bg-white/20"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-auto p-4">
          {tracking.loading ? (
            <p className="py-12 text-center text-gray-500">Loading...</p>
          ) : tracking.error ? (
            <p className="py-12 text-center text-red-600">{tracking.error}</p>
          ) : tracking.rows.length === 0 ? (
            <p className="py-12 text-center text-gray-400">
              No Board-rejected pages found for this institute.
            </p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 bg-[#0b1f5c] text-white">
                <tr>
                  <th className="border border-gray-300 px-3 py-2 text-center">
                    Sr.
                  </th>
                  {TRACKING_COLUMNS.map((c) => (
                    <th
                      key={c.header}
                      className="border border-gray-300 px-3 py-2 text-center"
                    >
                      {c.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tracking.rows.map((r, i) => (
                  <tr
                    key={i}
                    className="odd:bg-white even:bg-blue-50/40 hover:bg-blue-50"
                  >
                    <td className="border border-gray-200 px-3 py-1.5 text-center">
                      {i + 1}
                    </td>
                    {TRACKING_COLUMNS.map((c) => (
                      <td
                        key={c.header}
                        className={`border border-gray-200 px-3 py-1.5 ${c.wide ? "min-w-[240px] text-left" : "text-center"}`}
                      >
                        {c.badge && c.value(r) !== "-" ? (
                          <StatusBadge text={c.value(r)} />
                        ) : (
                          c.value(r)
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex justify-end border-t border-gray-200 p-3">
          <button
            onClick={onClose}
            className="rounded bg-gray-600 px-4 py-1.5 text-white hover:bg-gray-700"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

/* ─────────────────────────────────────────────────────────────────────────────
   Small UI pieces
───────────────────────────────────────────────────────────────────────────── */
const Panel = ({ title, right, children, className = "" }) => (
  <div
    className={`rounded-lg border border-gray-200 bg-white p-4 shadow-sm ${className}`}
  >
    <div className="mb-3 flex items-center justify-between gap-2">
      <h3 className="text-sm font-semibold text-gray-700">{title}</h3>
      {right}
    </div>
    {children}
  </div>
);

const KpiCard = ({ label, value, sub, color, icon: Icon, onClick }) => (
  <div
    role={onClick ? "button" : undefined}
    tabIndex={onClick ? 0 : undefined}
    onClick={onClick}
    onKeyDown={onClick ? (e) => e.key === "Enter" && onClick() : undefined}
    title={onClick ? "Click to view list" : undefined}
    className={`flex items-center justify-between rounded-lg border-l-4 bg-white p-4 shadow-md ${onClick ? "cursor-pointer transition hover:-translate-y-0.5 hover:shadow-lg" : ""}`}
    style={{ borderColor: color }}
  >
    <div>
      <p className="text-sm text-gray-600">{label}</p>
      <p className="text-3xl font-bold" style={{ color }}>
        {value}
      </p>
      {sub && <p className="mt-0.5 text-xs text-gray-500">{sub}</p>}
    </div>
    <div
      className="rounded-full p-2.5"
      style={{ background: `${color}1a`, color }}
    >
      <Icon size={22} />
    </div>
  </div>
);

const Segmented = ({ options, value, onChange }) => (
  <div className="inline-flex overflow-hidden rounded border border-gray-300 text-xs">
    {options.map((o) => (
      <button
        key={o.value}
        type="button"
        onClick={() => onChange(o.value)}
        className={`px-3 py-1 font-medium transition-colors ${
          value === o.value
            ? "bg-gray-800 text-white"
            : "bg-white text-gray-600 hover:bg-gray-100"
        }`}
      >
        {o.label}
      </button>
    ))}
  </div>
);

const DonutCard = ({ title, data, total, onSlice }) => {
  const hasData = data.some((d) => d.value > 0);
  return (
    <Panel title={title}>
      {hasData ? (
        <div className="relative h-52">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                innerRadius={52}
                outerRadius={78}
                paddingAngle={2}
                onClick={(e) => onSlice && onSlice(e.name)}
              >
                {data.map((d) => (
                  <Cell
                    key={d.name}
                    fill={d.color}
                    style={{ cursor: onSlice ? "pointer" : "default" }}
                  />
                ))}
              </Pie>
              <Tooltip />
              <Legend verticalAlign="bottom" height={28} iconSize={10} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-x-0 top-[34%] text-center">
            <p className="text-2xl font-bold text-gray-800">{total}</p>
            <p className="text-xs text-gray-500">Total</p>
          </div>
        </div>
      ) : (
        <p className="py-16 text-center text-sm text-gray-400">No data</p>
      )}
    </Panel>
  );
};

/* ─────────────────────────────────────────────────────────────────────────────
   Page
───────────────────────────────────────────────────────────────────────────── */
const SDIApprovalGraphicalReport = () => {
  const { color } = useContext(ThemeContext);
  const { userInfo } = useAuth();
  const isDveto = Number(userInfo?.UserTypeID) === USER_TYPE_DVETO;
  const userID = userInfo?.UserID;

  const [resetKey, setResetKey] = useState(0);
  const [formData, setFormData] = useState(initialFormData);
  const formDataRef = useRef(formData);
  useEffect(() => {
    formDataRef.current = formData;
  }, [formData]);

  const [data, setData] = useState(emptyData);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [drill, setDrill] = useState(null);
  const closeDrill = useCallback(() => setDrill(null), []);

  // Board rejected pages popup (opened by clicking a Profile ID)
  const [tracking, setTracking] = useState(null);
  const trackingReq = useRef(0);
  const closeTracking = useCallback(() => {
    trackingReq.current += 1; // ignore any response still in flight
    setTracking(null);
  }, []);

  // chart controls
  const [groupBy, setGroupBy] = useState("Region");
  const [chartType, setChartType] = useState("bar");
  const [trendType, setTrendType] = useState("area");
  const [visible, setVisible] = useState({
    gov: true,
    green: true,
    code: true,
  });

  /* ── Fetch all three datasets in parallel ─────────────────────────────── */
  const fetchAll = useCallback(
    async ({ RegionID, DistrictID, TalukaID, FormStatus }) => {
      setLoading(true);
      try {
        const base = {
          RegionID: toNum(RegionID),
          DistrictID: toNum(DistrictID),
          TalukaID: toNum(TalukaID),
          FormStatus: FormStatus || "A",
          InstituteID: -1,
          userID: isDveto ? userID : -1,
        };

        const keys = [...Object.keys(RESULT_TYPES), "status"];
        const results = await Promise.allSettled(
          keys.map((k) =>
            k === "status"
              ? agent.get(GetSecretaryDVETOInstituteStatus, {
                  // stage cards always use ALL statuses
                  params: { ...base, FormStatus: "A", ResultTypeID: -1 },
                  timeout: 300000,
                })
              : agent.get(SecretaryInstituteSDIAffiliation, {
                  params: { ...base, ResultTypeID: RESULT_TYPES[k].id },
                  timeout: 300000,
                }),
          ),
        );

        const next = { ...emptyData };
        let failed = 0;
        results.forEach((res, i) => {
          if (res.status === "fulfilled") {
            const d = res.value?.data?.Data ?? res.value?.data ?? [];
            next[keys[i]] = Array.isArray(d) ? d : [];
          } else {
            failed += 1;
          }
        });
        setData(next);
        setHasLoaded(true);

        if (failed) {
          Swal.fire({
            icon: "warning",
            title: "Partial data",
            text: `${failed} of ${keys.length} reports could not be loaded.`,
          });
        }
      } catch (error) {
        Swal.fire({ icon: "error", title: "Error", text: error.message });
        setData(emptyData);
      } finally {
        setLoading(false);
      }
    },
    [isDveto, userID],
  );

  /* ── Handlers ─────────────────────────────────────────────────────────── */
  const handleLocationReady = useCallback(
    async (resolvedFromFilter) => {
      let loc = resolvedFromFilter || {};
      if (isDveto) {
        try {
          const resolved = await AddressService.getUserRegionDistrictTaluka(
            userInfo?.UserLoginID,
          );
          const first = resolved?.Data?.[0];
          loc = {
            RegionID: first?.RegionID?.toString() || "",
            DistrictID: first?.DistrictID?.toString() || "",
            TalukaID: "",
          };
        } catch (e) {
          console.error("Failed to resolve DVETO location:", e);
        }
      }
      const updated = {
        ...formDataRef.current,
        RegionID: loc.RegionID || "",
        DistrictID: loc.DistrictID || "",
        TalukaID: loc.TalukaID || "",
      };
      setFormData(updated);
      await fetchAll(updated);
    },
    [fetchAll, isDveto, userInfo],
  );

  const handleSearch = () => fetchAll(formDataRef.current);

  const handleReset = () => {
    setFormData(initialFormData);
    setResetKey((k) => k + 1);
    fetchAll(initialFormData);
  };

  const toggleSeries = (k) => setVisible((v) => ({ ...v, [k]: !v[k] }));

  /* ── Profile ID click → Board rejected pages API ──────────────────────── */
  const openTracking = useCallback(async (row) => {
    // works for both lists: status list (ProfileID) and SDI list ("Profile ID")
    const profileId = row.ProfileID ?? row["Profile ID"];
    const institute =
      row.InstituteName ?? row["Skill Development Institute"] ?? "";
    const instituteId = getInstituteIdFromProfileId(profileId);

    if (instituteId === null) {
      Swal.fire({
        icon: "warning",
        title: "Invalid Profile ID",
        text: `Could not read the institute id from "${profileId}".`,
      });
      return;
    }

    const reqId = ++trackingReq.current;

    setTracking({
      profileId,
      instituteId,
      institute,
      loading: true,
      rows: [],
      error: "",
    });

    try {
      const res = await agent.get(GetRejectedPageChangeTracking, {
        params: { InstituteID: instituteId },
        timeout: 300000,
      });
      if (reqId !== trackingReq.current) return; // popup was closed / replaced
      const d = res?.data?.Data ?? res?.data ?? [];
      setTracking((t) =>
        t ? { ...t, loading: false, rows: Array.isArray(d) ? d : [] } : t,
      );
    } catch (error) {
      if (reqId !== trackingReq.current) return;
      // API returns 404 when the institute has no rejected pages
      const notFound = error?.response?.status === 404;
      setTracking((t) =>
        t
          ? {
              ...t,
              loading: false,
              rows: [],
              error: notFound
                ? ""
                : error?.response?.data?.Message ||
                  error?.message ||
                  "Something went wrong.",
            }
          : t,
      );
    }
  }, []);

  /* ── Derived statistics ───────────────────────────────────────────────── */
  const stats = useMemo(() => {
    const govS = countStatuses(data.gov);
    const greenS = countStatuses(data.green);
    const codeRows = data.code;
    const generated = codeRows.filter(hasInstituteCode).length;
    const codePending = codeRows.filter(isCodePending).length;
    const existing = codeRows.filter(isExistingInstitute).length;

    return {
      govTotal: data.gov.length,
      greenTotal: data.green.length,
      codeTotal: codeRows.length,
      govS,
      greenS,
      generated,
      codePending,
      existing,
      newInst: codeRows.length - existing,
    };
  }, [data]);

  const statusSummary = useMemo(
    () => computeStatusSummary(data.status),
    [data.status],
  );

  // Region / District grouped counts
  const grouped = useMemo(() => {
    const map = new Map();
    const touch = (name) => {
      const key = name || "Unknown";
      if (!map.has(key))
        map.set(key, { name: key, gov: 0, green: 0, code: 0, codePending: 0 });
      return map.get(key);
    };
    data.gov.forEach((r) => (touch(r[groupBy]).gov += 1));
    data.green.forEach((r) => (touch(r[groupBy]).green += 1));
    data.code.forEach((r) => {
      const t = touch(r[groupBy]);
      if (hasInstituteCode(r)) t.code += 1;
      else if (isCodePending(r)) t.codePending += 1;
    });
    return Array.from(map.values()).sort(
      (a, b) => b.gov + b.green + b.code - (a.gov + a.green + a.code),
    );
  }, [data, groupBy]);

  // Month-wise trend on Board Verification Date
  const trend = useMemo(() => {
    const map = new Map();
    const add = (rows, key) =>
      rows.forEach((r) => {
        const d = parseDate(r["Board Verification Date"]);
        if (!d) return;
        const k = monthKey(d);
        if (!map.has(k)) map.set(k, { key: k, gov: 0, green: 0, code: 0 });
        map.get(k)[key] += 1;
      });
    add(data.gov, "gov");
    add(data.green, "green");
    add(data.code.filter(hasInstituteCode), "code");
    return Array.from(map.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((r) => ({ ...r, month: monthLabel(r.key) }));
  }, [data]);

  const toDonut = (s) =>
    Object.keys(STATUS_COLORS).map((name) => ({
      name,
      value: s[name],
      color: STATUS_COLORS[name],
    }));

  const codeDonut = [
    { name: "Code Generated", value: stats.generated, color: "#7c3aed" },
    { name: "Code Pending", value: stats.codePending, color: "#f59e0b" },
  ];

  const sourceDonut = [
    { name: "Existing Institute", value: stats.existing, color: "#0ea5e9" },
    { name: "New Institute", value: stats.newInst, color: "#f97316" },
  ];

  const pipeline = [
    {
      stage: "Govt. Proposal",
      count: stats.govTotal,
      fill: RESULT_TYPES.gov.color,
    },
    {
      stage: "Green Channel",
      count: stats.greenTotal,
      fill: RESULT_TYPES.green.color,
    },
    { stage: "Code Eligible", count: stats.codeTotal, fill: "#a78bfa" },
    {
      stage: "Code Generated",
      count: stats.generated,
      fill: RESULT_TYPES.code.color,
    },
  ];

  /* ── Drill-down handlers (click on a count / segment / bar → list) ───── */
  const openDrill = (title, kind, rows, extra = {}) =>
    setDrill({ id: Date.now(), title, kind, rows, ...extra });

  const rowsOf = (k) =>
    data[k].map((r) => ({ ...r, Category: RESULT_TYPES[k].label }));

  const showSdi = (title, rows, showCategory = false) =>
    openDrill(title, "sdi", rows, { showCategory });

  const onStatusSlice = (k) => (name) =>
    showSdi(
      `${RESULT_TYPES[k].label} - ${name}`,
      rowsOf(k).filter((r) => classifyStatus(r.Status) === name),
    );

  const onCodeSlice = (name) => {
    const generated = name === "Code Generated";
    showSdi(
      `Institute Code - ${name}`,
      rowsOf("code").filter((r) =>
        generated ? hasInstituteCode(r) : isCodePending(r),
      ),
    );
  };

  const onSourceSlice = (name) => {
    const existing = name === "Existing Institute";
    showSdi(
      `Code Eligible - ${name}`,
      rowsOf("code").filter((r) => isExistingInstitute(r) === existing),
    );
  };

  const showGroup = (k, name, mode = "all") => {
    let rows = rowsOf(k).filter((r) => (r[groupBy] || "Unknown") === name);
    if (k === "code" && mode === "generated")
      rows = rows.filter(hasInstituteCode);
    if (k === "code" && mode === "pending") rows = rows.filter(isCodePending);
    const label =
      k === "code"
        ? mode === "pending"
          ? "Code Pending"
          : "Code Generated"
        : RESULT_TYPES[k].label;
    showSdi(`${label} - ${name}`, rows);
  };

  const onPipeline = (stage) => {
    if (stage === "Govt. Proposal") showSdi(stage, rowsOf("gov"));
    else if (stage === "Green Channel") showSdi(stage, rowsOf("green"));
    else if (stage === "Code Eligible") showSdi(stage, rowsOf("code"));
    else if (stage === "Code Generated")
      showSdi(stage, rowsOf("code").filter(hasInstituteCode));
  };

  // DVETO / Board stage cards (same layout as Institute Inspection Status page)
  const stageCards = (stage) => {
    const isD = stage === "DVETO";
    const field = isD ? "DVETOStatus" : "BoardStatus";
    const p = isD ? "DVETO" : "Board";
    const s = statusSummary;
    return [
      {
        label: "Total Institutes",
        value: s.TotalInstitutes,
        color: "#2563eb",
        icon: Building2,
        match: () => true,
      },
      {
        label: "Inspection Pending",
        value: s[`${p}PendingCount`],
        color: "#ca8a04",
        icon: Clock,
        match: (st) => st === "Pending" || st === "In Progress",
      },
      {
        label: "Inspection Rejected",
        value: s[`${p}RejectedCount`],
        color: "#dc2626",
        icon: XCircle,
        match: (st) => st === "Rejected",
      },
      {
        label: isD
          ? "Inspection Verified But Not Submitted to Board"
          : "Inspection Verified But Not Locked",
        value: s[`${p}VerifiedButNotLockedCount`],
        color: "#0d9488",
        icon: CheckCircle,
        match: (st) => st === "VerifiedButNotLockedProfile",
      },
      {
        label: isD
          ? "Inspection Verified And Submitted to Board"
          : "Inspection Verified And Locked",
        value: s[`${p}VerifiedCount`],
        color: "#16a34a",
        icon: CheckCircle,
        match: (st) => st === "Verified",
      },
    ].map((c) => {
      // Correction column + Profile ID click ONLY for Board Stage -> Inspection Rejected
      const isBoardRejected = !isD && c.label === "Inspection Rejected";
      return {
        ...c,
        onClick: () =>
          openDrill(
            `${stage} Stage - ${c.label}`,
            "status",
            data.status.filter((r) => c.match(r[field])),
            {
              expected: c.value,
              showCorrection: isBoardRejected,
              enableTracking: isBoardRejected,
            },
          ),
      };
    });
  };

  /* ── Excel export ─────────────────────────────────────────────────────── */
  const exportExcel = () => {
    if (!hasLoaded) {
      Swal.fire({
        icon: "warning",
        title: "No Data",
        text: "Nothing to export yet.",
      });
      return;
    }
    const wb = XLSX.utils.book_new();

    const summarySheet = grouped.map((g, i) => ({
      "Sr. No.": i + 1,
      [groupBy]: g.name,
      "Govt. Proposal": g.gov,
      "Green Channel": g.green,
      "Code Generated": g.code,
      "Code Pending": g.codePending,
      "Code %": `${pct(g.code, g.code + g.codePending)}%`,
    }));
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(summarySheet),
      `By ${groupBy}`,
    );

    Object.keys(RESULT_TYPES).forEach((k) => {
      if (data[k].length)
        XLSX.utils.book_append_sheet(
          wb,
          XLSX.utils.json_to_sheet(data[k]),
          RESULT_TYPES[k].label.slice(0, 31),
        );
    });

    XLSX.writeFile(
      wb,
      `SDI_Approval_Report_${new Date().toISOString().split("T")[0]}.xlsx`,
    );
  };

  /* ── Chart renderers ──────────────────────────────────────────────────── */
  const seriesKeys = ["gov", "green", "code"].filter((k) => visible[k]);
  const seriesName = (k) =>
    k === "code" ? "Code Generated" : RESULT_TYPES[k].label;

  const renderGroupedChart = () => {
    const common = {
      data: grouped.slice(0, 15),
      margin: { top: 8, right: 12, left: -8, bottom: 0 },
    };
    const axes = (
      <>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
        <XAxis
          dataKey="name"
          tick={{ fontSize: 11 }}
          interval={0}
          angle={-20}
          textAnchor="end"
          height={55}
        />
        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
        <Tooltip />
        <Legend />
      </>
    );
    if (chartType === "line")
      return (
        <LineChart {...common}>
          {axes}
          {seriesKeys.map((k) => (
            <Line
              key={k}
              type="monotone"
              dataKey={k}
              name={seriesName(k)}
              stroke={RESULT_TYPES[k].color}
              strokeWidth={2}
              dot={{ r: 3 }}
            />
          ))}
        </LineChart>
      );
    if (chartType === "stacked")
      return (
        <BarChart {...common}>
          {axes}
          {seriesKeys.map((k) => (
            <Bar
              key={k}
              stackId="a"
              dataKey={k}
              name={seriesName(k)}
              fill={RESULT_TYPES[k].color}
              cursor="pointer"
              onClick={(d) =>
                showGroup(k, d?.payload?.name ?? d?.name, "generated")
              }
            />
          ))}
        </BarChart>
      );
    return (
      <BarChart {...common}>
        {axes}
        {seriesKeys.map((k) => (
          <Bar
            key={k}
            dataKey={k}
            name={seriesName(k)}
            fill={RESULT_TYPES[k].color}
            radius={[3, 3, 0, 0]}
            cursor="pointer"
            onClick={(d) =>
              showGroup(k, d?.payload?.name ?? d?.name, "generated")
            }
          />
        ))}
      </BarChart>
    );
  };

  const renderTrendChart = () => {
    const common = {
      data: trend,
      margin: { top: 8, right: 12, left: -8, bottom: 0 },
    };
    const axes = (
      <>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
        <Tooltip />
        <Legend />
      </>
    );
    if (trendType === "line")
      return (
        <LineChart {...common}>
          {axes}
          {seriesKeys.map((k) => (
            <Line
              key={k}
              type="monotone"
              dataKey={k}
              name={seriesName(k)}
              stroke={RESULT_TYPES[k].color}
              strokeWidth={2}
            />
          ))}
        </LineChart>
      );
    return (
      <AreaChart {...common}>
        {axes}
        {seriesKeys.map((k) => (
          <Area
            key={k}
            type="monotone"
            dataKey={k}
            name={seriesName(k)}
            stroke={RESULT_TYPES[k].color}
            fill={RESULT_TYPES[k].color}
            fillOpacity={0.18}
            strokeWidth={2}
          />
        ))}
      </AreaChart>
    );
  };

  /* ── Render ───────────────────────────────────────────────────────────── */
  return (
    <div className="space-y-6 p-4">
      {/* Filters */}
      <fieldset className="rounded border border-gray-300 p-4">
        <legend
          className={`rounded border border-gray-300 ${color} px-4 py-1 text-xl font-bold text-white`}
        >
          <div className="flex items-center gap-2">
            <Search className="h-5 w-5" />
            SDI Approval Report - Govt. Proposal, Green Channel &amp; Institute
            Code
          </div>
        </legend>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-3">
            <LocationFilter
              key={resetKey}
              value={{
                RegionID: formData.RegionID,
                DistrictID: formData.DistrictID,
                TalukaID: formData.TalukaID,
              }}
              onChange={(loc) => setFormData((p) => ({ ...p, ...loc }))}
              onReady={handleLocationReady}
              layoutClass="grid grid-cols-3 gap-4"
            />
          </div>
          <DropdownComponent
            label="Status"
            name="FormStatus"
            options={FORM_STATUS_OPTIONS}
            value={formData.FormStatus}
            onChange={(v) =>
              setFormData((p) => ({ ...p, FormStatus: v ?? "A" }))
            }
            required={false}
          />
        </div>

        <div className="mt-6 flex justify-center gap-4">
          <button
            onClick={handleSearch}
            disabled={loading}
            className={`flex min-w-[120px] items-center justify-center gap-2 rounded px-6 py-2 text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:bg-gray-400 ${color}`}
          >
            {loading ? (
              "Loading..."
            ) : (
              <>
                <Search className="h-5 w-5" /> Search
              </>
            )}
          </button>
          <button
            onClick={handleReset}
            disabled={loading}
            className="flex min-w-[120px] items-center justify-center gap-2 rounded bg-gray-500 px-6 py-2 text-white transition-colors hover:bg-gray-600 disabled:cursor-not-allowed disabled:bg-gray-300"
          >
            <RotateCcw className="h-5 w-5" /> Reset
          </button>
        </div>
      </fieldset>

      {hasLoaded && (
        <>
          {/* DVETO / Board stage cards */}
          {data.status.length > 0 && (
            <div className="space-y-3">
              {["DVETO", "Board"].map((stage) => (
                <div key={stage}>
                  <p className="mb-1 text-sm font-semibold text-gray-500">
                    {stage} Stage{" "}
                    {statusSummary.District
                      ? `(${statusSummary.District})`
                      : ""}
                  </p>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                    {stageCards(stage).map((c) => (
                      <KpiCard key={c.label} {...c} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* KPI row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Govt. Proposal"
              value={stats.govTotal}
              sub={`${stats.govS.Approved} approved`}
              color={RESULT_TYPES.gov.color}
              icon={Building2}
              onClick={() => showSdi("Govt. Proposal - All", rowsOf("gov"))}
            />
            <KpiCard
              label="Green Channel"
              value={stats.greenTotal}
              sub={`${stats.greenS.Approved} approved`}
              color={RESULT_TYPES.green.color}
              icon={Zap}
              onClick={() => showSdi("Green Channel - All", rowsOf("green"))}
            />
            <KpiCard
              label="Code Generated"
              value={stats.generated}
              sub="Existing + New with code"
              color={RESULT_TYPES.code.color}
              icon={CheckCircle}
              onClick={() =>
                showSdi(
                  "Institute Code - Generated",
                  rowsOf("code").filter(hasInstituteCode),
                )
              }
            />
            <KpiCard
              label="Code Pending"
              value={stats.codePending}
              sub="New institutes, code not generated / NA"
              color="#f59e0b"
              icon={Clock}
              onClick={() =>
                showSdi(
                  "Institute Code - Pending",
                  rowsOf("code").filter(isCodePending),
                )
              }
            />
          </div>

          {/* Series toggles */}
          <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
            <span className="font-medium">Show in charts:</span>
            {Object.keys(RESULT_TYPES).map((k) => (
              <label
                key={k}
                className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 ${
                  visible[k] ? "bg-white shadow-sm" : "bg-gray-100 opacity-60"
                }`}
              >
                <input
                  type="checkbox"
                  checked={visible[k]}
                  onChange={() => toggleSeries(k)}
                />
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ background: RESULT_TYPES[k].color }}
                />
                {seriesName(k)}
              </label>
            ))}
          </div>

          {/* Status donuts */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <DonutCard
              title="Govt. Proposal - Status"
              data={toDonut(stats.govS)}
              total={stats.govTotal}
              onSlice={onStatusSlice("gov")}
            />
            <DonutCard
              title="Green Channel - Status"
              data={toDonut(stats.greenS)}
              total={stats.greenTotal}
              onSlice={onStatusSlice("green")}
            />
            <DonutCard
              title="Institute Code - Generated vs Pending"
              data={codeDonut}
              total={stats.generated + stats.codePending}
              onSlice={onCodeSlice}
            />
            <DonutCard
              title="Code Eligible - Existing vs New"
              data={sourceDonut}
              total={stats.codeTotal}
              onSlice={onSourceSlice}
            />
          </div>

          {/* Grouped chart + pipeline */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Panel
              className="xl:col-span-2"
              title={`${groupBy}-wise comparison${grouped.length > 15 ? " (top 15)" : ""}`}
              right={
                <div className="flex flex-wrap gap-2">
                  <Segmented
                    value={groupBy}
                    onChange={setGroupBy}
                    options={[
                      { value: "Region", label: "Region" },
                      { value: "District", label: "District" },
                    ]}
                  />
                  <Segmented
                    value={chartType}
                    onChange={setChartType}
                    options={[
                      { value: "bar", label: "Bar" },
                      { value: "stacked", label: "Stacked" },
                      { value: "line", label: "Line" },
                    ]}
                  />
                </div>
              }
            >
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  {renderGroupedChart()}
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Approval pipeline">
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={pipeline}
                    layout="vertical"
                    margin={{ top: 8, right: 24, left: 10, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="#e5e7eb"
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis
                      type="category"
                      dataKey="stage"
                      width={110}
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip />
                    <Bar
                      dataKey="count"
                      name="Institutes"
                      radius={[0, 3, 3, 0]}
                      label={{ position: "right", fontSize: 11 }}
                      cursor="pointer"
                      onClick={(d) => onPipeline(d?.payload?.stage ?? d?.stage)}
                    >
                      {pipeline.map((p) => (
                        <Cell key={p.stage} fill={p.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          {/* Trend */}
          <Panel
            title="Month-wise Board verification trend"
            right={
              <Segmented
                value={trendType}
                onChange={setTrendType}
                options={[
                  { value: "area", label: "Area" },
                  { value: "line", label: "Line" },
                ]}
              />
            }
          >
            {trend.length ? (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  {renderTrendChart()}
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-12 text-center text-sm text-gray-400">
                No Board verification dates available for the selected filters.
              </p>
            )}
          </Panel>

          {/* Summary table */}
          <fieldset className="rounded border border-gray-300 p-4">
            <legend
              className={`rounded border border-gray-300 ${color} px-4 py-1 text-xl font-bold text-white`}
            >
              {groupBy}-wise Summary
            </legend>

            <div className="mb-3 flex justify-end">
              <button
                onClick={exportExcel}
                className="flex items-center gap-2 rounded-md bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all hover:from-indigo-700 hover:to-blue-700 hover:shadow-md"
              >
                <FileSpreadsheet className="h-4 w-4" />
                Excel (Summary + Data)
              </button>
            </div>

            <div className="max-h-[420px] overflow-auto">
              <table className="w-full border-collapse text-sm">
                <thead className="sticky top-0 bg-gray-100 text-gray-700">
                  <tr>
                    {[
                      "Sr.",
                      groupBy,
                      "Govt. Proposal",
                      "Green Channel",
                      "Code Generated",
                      "Code Pending",
                      "Code %",
                    ].map((h) => (
                      <th
                        key={h}
                        className="border border-gray-300 px-3 py-2 text-center"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {grouped.map((g, i) => {
                    const p = pct(g.code, g.code + g.codePending);
                    return (
                      <tr key={g.name} className="hover:bg-gray-50">
                        <td className="border border-gray-200 px-3 py-1.5 text-center">
                          {i + 1}
                        </td>
                        <td className="border border-gray-200 px-3 py-1.5">
                          {g.name}
                        </td>
                        <CountCell
                          value={g.gov}
                          onClick={() => showGroup("gov", g.name)}
                        />
                        <CountCell
                          value={g.green}
                          onClick={() => showGroup("green", g.name)}
                        />
                        <CountCell
                          value={g.code}
                          onClick={() => showGroup("code", g.name, "generated")}
                        />
                        <CountCell
                          value={g.codePending}
                          onClick={() => showGroup("code", g.name, "pending")}
                        />
                        <td className="border border-gray-200 px-3 py-1.5">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded bg-gray-200">
                              <div
                                className="h-full bg-violet-600"
                                style={{ width: `${p}%` }}
                              />
                            </div>
                            <span className="w-9 text-right text-xs">{p}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="sticky bottom-0 bg-gray-100 font-semibold">
                    <td
                      className="border border-gray-300 px-3 py-2"
                      colSpan={2}
                    >
                      Total
                    </td>
                    <CountCell
                      bold
                      value={stats.govTotal}
                      onClick={() =>
                        showSdi("Govt. Proposal - All", rowsOf("gov"))
                      }
                    />
                    <CountCell
                      bold
                      value={stats.greenTotal}
                      onClick={() =>
                        showSdi("Green Channel - All", rowsOf("green"))
                      }
                    />
                    <CountCell
                      bold
                      value={stats.generated}
                      onClick={() =>
                        showSdi(
                          "Institute Code - Generated",
                          rowsOf("code").filter(hasInstituteCode),
                        )
                      }
                    />
                    <CountCell
                      bold
                      value={stats.codePending}
                      onClick={() =>
                        showSdi(
                          "Institute Code - Pending",
                          rowsOf("code").filter(isCodePending),
                        )
                      }
                    />
                    <td className="border border-gray-300 px-3 py-2 text-center">
                      {pct(stats.generated, stats.codeTotal)}%
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </fieldset>

          {stats.govTotal + stats.greenTotal + stats.codeTotal === 0 && (
            <div className="rounded-lg border-l-4 border-yellow-400 bg-yellow-50 p-6 shadow-md">
              <h3 className="text-lg font-bold text-yellow-800">
                No Institutes Found
              </h3>
              <p className="mt-1 text-yellow-700">
                No data found for the selected criteria.
              </p>
            </div>
          )}
        </>
      )}

      {drill && (
        <DrillModal
          key={drill.id}
          drill={drill}
          onClose={closeDrill}
          color={color}
          onProfileClick={openTracking}
          disableEsc={!!tracking}
        />
      )}

      {tracking && (
        <TrackingModal tracking={tracking} onClose={closeTracking} />
      )}
    </div>
  );
};

export default SDIApprovalGraphicalReport;
