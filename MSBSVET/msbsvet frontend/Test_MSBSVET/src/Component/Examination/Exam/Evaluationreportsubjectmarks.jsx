import React, {
  useState,
  useEffect,
  useContext,
  useMemo,
  useCallback,
  useRef,
  memo,
} from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  MapPin,
  Building2,
  Users,
  CheckCircle,
  ClipboardCheck,
  FileText,
  Upload,
  Save,
  Printer,
  Send,
  Search,
  X,
} from "lucide-react";
import {
  GetCandidateForEvaluationMarksAPI, // GET  /api/Exam/candidate-for-evaluation-marks
  IsEvaluationReportDateAPI, // GET  /Base/IsEvaluationReportDate
  GetMasterTableListAPI, // GET  /Base/GetMasterTableList
  SaveMarksAPI, // POST /api/Exam/save-marks
  EvaluationMarksReportDownloadRDLCApi, // GET  /api/Exam/candidate-for-evaluation-marks-report-download
} from "../../../Endpoints_All/Examination/Exam";
import agent from "../../../lib/api/agent";
import { ThemeContext } from "../../../Component/Context/ThemeContext";
import UploadPdf from "../../../Component/formcomponent/UploadPdf"; // TODO: confirm path
import { useAuth } from "../../../Hooks/AuthContext";
import { SwalHelper } from "../../../utils/swalHelper";

const ALLOWED_USER_TYPES = [61, 62];

// TODO: replace with the endpoint your PasswordValidation control uses.
// Called as POST { userLoginID, password }; success = Status "Success" (or "Y" / true).
export const IsPasswordValidAPI = "/Base/IsPasswordValid";
const MOBILE_RE = /^[6-9]\d{9}$/;

// The old PasswordValidation control sent CommonHelper.Base64Encrypt(password).
// If your login page already has a helper for this, import and use that instead.
const encodePassword = (pwd) => {
  const bytes = new TextEncoder().encode(pwd);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
};

// Strict: only an explicit true counts. An unknown shape fails closed.
const isPasswordOk = (body) => {
  if (typeof body === "boolean") return body;
  if (typeof body === "string")
    return ["true", "y", "success"].includes(body.trim().toLowerCase());
  const d = body?.Data ?? body?.data;
  if (d !== undefined && d !== null)
    return (
      d === true || ["true", "y", "1"].includes(String(d).trim().toLowerCase())
    );
  return false;
};
const ATTENDANCE_OPTIONS = [
  { value: "-1", label: "Select" },
  { value: "1", label: "Present" },
  { value: "2", label: "Absent" },
  { value: "3", label: "Result Hold" },
];

const DOCS = {
  attendance: {
    key: "attendance",
    id: "attendanceReport",
    label: "Attendance Report",
    tooltip:
      "Upload a scanned PDF copy of the Attendance Report signed by the present candidates.",
  },
  evaluation: {
    key: "evaluation",
    id: "evaluationReport",
    label: "Evaluation Report",
    tooltip:
      "Upload a scanned PDF copy of the Evaluation Report signed by the Internal and External Examiner.",
  },
};

const scheduleFields = [
  { key: "BatchStartDate", label: "Batch Start" },
  { key: "BatchEndDate", label: "Batch End" },
  { key: "AdmissionLastDate", label: "Admission Last Date" },
  { key: "HallTicketIssuanceDate", label: "Hall Ticket Issuance" },
  { key: "ExamStartDate", label: "Exam Start" },
];

const inputCls =
  "w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500";

/* ----------------------------- helpers ----------------------------- */

const stripHtml = (html) =>
  String(html ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .trim();

const formatDate = (value) => {
  if (value === null || value === undefined) return "—";
  const s = String(value).trim();
  if (s === "" || s === "--" || s === "NA") return s || "—";
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return s;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString("en-GB");
};

const fmt = (v) =>
  v === null || v === undefined || String(v).trim() === "" ? "—" : String(v);
const num = (v) => Number(v) || 0;
const joinCode = (code, name) =>
  [code, name].filter((x) => String(x ?? "").trim() !== "").join(" - ");

// Tables come back in order: [batch header, subject, candidates, titles]
const pickTables = (data) => {
  if (!data) return [[], [], [], []];
  const arrays = Array.isArray(data)
    ? data.filter(Array.isArray)
    : Object.values(data).filter(Array.isArray);
  return [arrays[0] || [], arrays[1] || [], arrays[2] || [], arrays[3] || []];
};

const normAttendance = (v) => {
  const s = String(v ?? "").trim();
  return s === "" ? "-1" : s;
};

const mapRow = (row, i) => {
  const attendance = normAttendance(row.Attendance);
  const hasMarks = attendance !== "-1" && attendance !== "2";
  return {
    ...row,
    sr: i + 1,
    id: String(row.ApplicationID ?? i),
    idDisplay: stripHtml(row.ApplicationIDDisplay),
    name: stripHtml(row.CandidateName),
    attendance,
    marks:
      hasMarks && row.ObtainedMarks !== null && row.ObtainedMarks !== undefined
        ? String(row.ObtainedMarks)
        : "",
    remark: row.Remark ?? "",
  };
};

const getResult = (attendance, marks, passMarks) => {
  if (attendance === "2" || marks === "") return "";
  return Number(marks) >= passMarks ? "Pass" : "Fail";
};

// Only http(s) or site-relative links are allowed for uploaded documents.
const safeUrl = (u) => {
  const s = String(u ?? "")
    .trim()
    .replace(/\\/g, "/");
  return /^https?:\/\//i.test(s) || s.startsWith("/") ? s : "";
};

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
  const fieldErrors = data?.errors
    ? Object.values(data.errors).flat().join(" ")
    : "";
  return data?.Message || fieldErrors || data?.title || err.message;
};

const xmlEscape = (v) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

// save-marks takes the candidate marks as an XML string (same shape the old page built)
const buildMarksXml = (rows, maxMarks, minMarks) => {
  const items = rows.map((r) => {
    const marks = r.marks === "" ? "0" : r.marks;
    let result = Number(marks) >= minMarks ? "Pass" : "Fail";
    let remark = "";
    if (r.attendance === "2") result = "";
    else if (r.attendance === "3") remark = r.remark.trim();
    return (
      `<Marks><ApplicationID>${xmlEscape(r.ApplicationID)}</ApplicationID>` +
      `<Attendance>${xmlEscape(r.attendance)}</Attendance>` +
      `<ObtainedMarks>${xmlEscape(marks)}</ObtainedMarks>` +
      `<MaxMarks>${xmlEscape(maxMarks)}</MaxMarks>` +
      `<MinMarks>${xmlEscape(minMarks)}</MinMarks>` +
      `<Remark>${xmlEscape(remark)}</Remark>` +
      `<Result>${result}</Result></Marks>`
    );
  });
  return `<MarksList>${items.join("")}</MarksList>`;
};

// Response shapes of save-marks / IsEvaluationReportDate / GetMasterTableList are
// not confirmed yet, so these accept the likely variants. Tighten once known.
const isOkResponse = (body) => {
  if (body === true) return true;
  if (typeof body === "string") {
    const t = body.trim().toLowerCase();
    return t === "y" || t === "success";
  }
  if (body && typeof body === "object") {
    const status = body.Status ?? body.status;
    if (status !== undefined) return String(status).toLowerCase() === "success";
    const d = body.Data ?? body.data;
    return d === true || String(d ?? "").toUpperCase() === "Y";
  }
  return false;
};

const responseMessage = (body, fallback) => {
  if (
    typeof body === "string" &&
    body.trim() &&
    body.trim().toLowerCase() !== "n"
  )
    return body;
  const d = body?.Data ?? body?.data;
  return (
    body?.Message ??
    body?.message ??
    (typeof d === "string" ? d : undefined) ??
    fallback
  );
};

// Blocks only when the API clearly says the date window is closed.
const isDateOpen = (body) => {
  const v = body?.Data ?? body?.data ?? body;
  if (v === false || v === 0) return false;
  return !["false", "n", "0", "no"].includes(String(v).trim().toLowerCase());
};

const pickList = (body) => {
  const raw = Array.isArray(body)
    ? body
    : Array.isArray(body?.Data)
      ? body.Data
      : Array.isArray(body?.data)
        ? body.data
        : [];
  return raw
    .map((i) => ({
      Value: String(i.Value ?? i.value ?? i.TitleID ?? ""),
      Text: String(i.Text ?? i.text ?? i.Title ?? ""),
    }))
    .filter((i) => i.Value !== "" && i.Value !== "-1");
};

const emptyExaminer = {
  title: "-1",
  first: "",
  middle: "",
  last: "",
  mobile: "",
};

/* --------------------------- small components --------------------------- */

const Modal = ({ title, onClose, children, footer }) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    role="dialog"
    aria-modal="true"
    aria-label={title}
    onMouseDown={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div className="w-full max-w-lg rounded-xl bg-white shadow-xl">
      <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
        <h3 className="text-base font-semibold text-gray-900">{title}</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded p-1 text-gray-500 hover:bg-gray-100"
        >
          <X size={18} />
        </button>
      </div>
      <div className="px-4 py-4">{children}</div>
      <div className="flex justify-end gap-2 border-t border-gray-200 px-4 py-3">
        {footer}
      </div>
    </div>
  </div>
);

const ExaminerFields = ({
  heading,
  prefix,
  value,
  onChange,
  titles,
  disabled,
}) => (
  <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
    <h3 className="text-sm font-bold text-gray-800">{heading}</h3>
    <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12">
      <div className="md:col-span-2">
        <label
          htmlFor={`${prefix}-title`}
          className="mb-1 block text-xs font-medium text-gray-600"
        >
          Title <span className="text-red-500">*</span>
        </label>
        <select
          id={`${prefix}-title`}
          className={inputCls}
          value={value.title}
          disabled={disabled}
          onChange={(e) => onChange("title", e.target.value)}
        >
          {titles.map((t) => (
            <option key={t.Value} value={String(t.Value)}>
              {t.Text}
            </option>
          ))}
        </select>
      </div>
      <div className="md:col-span-4">
        <label
          htmlFor={`${prefix}-first`}
          className="mb-1 block text-xs font-medium text-gray-600"
        >
          First name <span className="text-red-500">*</span>
        </label>
        <input
          id={`${prefix}-first`}
          className={`${inputCls} uppercase`}
          maxLength={50}
          autoComplete="off"
          value={value.first}
          disabled={disabled}
          onChange={(e) => onChange("first", e.target.value)}
        />
      </div>
      <div className="md:col-span-3">
        <label
          htmlFor={`${prefix}-middle`}
          className="mb-1 block text-xs font-medium text-gray-600"
        >
          Middle name
        </label>
        <input
          id={`${prefix}-middle`}
          className={`${inputCls} uppercase`}
          maxLength={50}
          autoComplete="off"
          value={value.middle}
          disabled={disabled}
          onChange={(e) => onChange("middle", e.target.value)}
        />
      </div>
      <div className="md:col-span-3">
        <label
          htmlFor={`${prefix}-last`}
          className="mb-1 block text-xs font-medium text-gray-600"
        >
          Last name
        </label>
        <input
          id={`${prefix}-last`}
          className={`${inputCls} uppercase`}
          maxLength={50}
          autoComplete="off"
          value={value.last}
          disabled={disabled}
          onChange={(e) => onChange("last", e.target.value)}
        />
      </div>
      <div className="md:col-span-6">
        <label
          htmlFor={`${prefix}-mobile`}
          className="mb-1 block text-xs font-medium text-gray-600"
        >
          Mobile number <span className="text-red-500">*</span>
        </label>
        <div className="flex gap-2">
          <span className="inline-flex items-center rounded-md border border-gray-300 bg-gray-100 px-3 text-sm text-gray-600">
            +91
          </span>
          <input
            id={`${prefix}-mobile`}
            className={inputCls}
            inputMode="numeric"
            maxLength={10}
            autoComplete="off"
            value={value.mobile}
            disabled={disabled}
            onChange={(e) => onChange("mobile", e.target.value)}
          />
        </div>
      </div>
    </div>
  </div>
);

// memo + stable callbacks keep typing smooth with hundreds of candidates
const CandidateRow = memo(function CandidateRow({
  row,
  onChange,
  locked,
  maxMarks,
  passMarks,
}) {
  const marksDisabled = locked || row.attendance === "2";
  const remarkDisabled = locked || row.attendance !== "3";
  const result = getResult(row.attendance, row.marks, passMarks);

  const handleMarks = (e) => {
    const v = e.target.value.replace(/\D/g, "").slice(0, 4);
    if (v !== "" && Number.isFinite(maxMarks) && Number(v) > maxMarks) return;
    onChange(row.id, "marks", v);
  };

  return (
    <tr className="border-b border-gray-100 hover:bg-gray-50">
      <td className="px-3 py-2 text-center text-gray-600">{row.sr}</td>
      <td className="px-3 py-2 font-mono text-xs text-gray-800">
        {row.idDisplay}
      </td>
      <td className="px-3 py-2 text-gray-900">{row.name}</td>
      <td className="px-3 py-2 text-center text-gray-700">
        {fmt(row.CandidateStatus)}
      </td>
      <td className="px-3 py-2">
        <select
          aria-label={`Attendance for ${row.name}`}
          className={inputCls}
          value={row.attendance}
          disabled={locked}
          onChange={(e) => onChange(row.id, "attendance", e.target.value)}
        >
          {ATTENDANCE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </td>
      <td className="px-3 py-2">
        <input
          aria-label={`Obtained marks for ${row.name}`}
          className={`${inputCls} w-24 text-center`}
          inputMode="numeric"
          maxLength={4}
          autoComplete="off"
          value={row.marks}
          disabled={marksDisabled}
          onChange={handleMarks}
        />
      </td>
      <td
        className={`px-3 py-2 text-center font-semibold ${
          result === "Pass" ? "text-emerald-600" : "text-red-600"
        }`}
      >
        {result}
      </td>
      <td className="px-3 py-2">
        <input
          aria-label={`Remark for ${row.name}`}
          className={inputCls}
          autoComplete="off"
          value={row.remark}
          disabled={remarkDisabled}
          onChange={(e) => onChange(row.id, "remark", e.target.value)}
        />
      </td>
    </tr>
  );
});

/* ------------------------------ main page ------------------------------ */

const EvaluationReportSubjectMarks = () => {
  const { color } = useContext(ThemeContext);
  const navigate = useNavigate();
  const { userInfo } = useAuth();
  const [searchParams] = useSearchParams();

  // Old page used P1 (BatchID), P2 (SubjectType), P3 (SubjectCode), P5 (EvalutionSubjectID)
  const batchId = searchParams.get("BatchID") ?? searchParams.get("P1");
  const subjectType = searchParams.get("SubjectType") ?? searchParams.get("P2");
  const subjectCode =
    searchParams.get("SubjectCode") ?? searchParams.get("P3") ?? "";
  const evaluationSubjectId =
    searchParams.get("EvaluationSubjectID") ?? searchParams.get("P5") ?? "0";

  const [batch, setBatch] = useState(null);
  const [subject, setSubject] = useState(null);
  const [rows, setRows] = useState([]);
  const [titles, setTitles] = useState([{ Value: "-1", Text: "Select" }]);
  const [internal, setInternal] = useState(emptyExaminer);
  const [external, setExternal] = useState(emptyExaminer);
  const [attendancePath, setAttendancePath] = useState("");
  const [evaluationPath, setEvaluationPath] = useState("");

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState(null); // { type: "error" | "success", items: [] }
  const noticeRef = useRef(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmError, setConfirmError] = useState("");

  const authReady = !!userInfo;
  const isAuthorized =
    authReady &&
    (userInfo.UserTypeID === undefined ||
      ALLOWED_USER_TYPES.includes(Number(userInfo.UserTypeID)));

  const isFormative =
    String(subject?.ExamSubjectType ?? subjectType ?? "").toUpperCase() ===
    "FORMATIVE";
  const locked = String(batch?.IsSubmitted ?? "").toUpperCase() === "Y";
  const maxMarks = Number(subject?.MaximumMarks);
  const passMarks = Number(subject?.MinimumMarks) || 0;

  const baseParams = () =>
    new URLSearchParams({
      batchId,
      examSubjectType: subjectType,
      subjectCode,
      evaluationSubjectId: evaluationSubjectId || 0,
    });

  const showNotice = (type, items) => {
    setNotice({ type, items: Array.isArray(items) ? items : [items] });
    setTimeout(
      () =>
        noticeRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        }),
      50,
    );
  };

  /* ------------------------------ load ------------------------------ */

  const fetchDetails = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      setLoadError("");

      // 1. Is the evaluation report window still open for this subject type?
      if (!silent) {
        const dateRes = await agent.get(
          `${IsEvaluationReportDateAPI}?SubjectType=${encodeURIComponent(subjectType)}`,
        );
        if (!isDateOpen(dateRes.data)) {
          setBatch(null);
          setSubject(null);
          setRows([]);
          setLoadError(
            `Last Date of Evaluation Report is Over for ${subjectType} !!`,
          );
          return;
        }
      }

      // 2. Title dropdown (loaded once)
      let titleList = titles;
      if (titles.length <= 1) {
        const titleParams = new URLSearchParams({
          TableName: "Master_Title",
          DataValueField: "TitleID",
          DataTextField: "Title",
          HasSelect: "false",
          ParentField: "",
          ParentFieldValue: "",
          orderByText: "TitleID",
        });
        const titleRes = await agent.get(
          `${GetMasterTableListAPI}?${titleParams}`,
        );
        titleList = [
          { Value: "-1", Text: "Select" },
          ...pickList(titleRes.data),
        ];
        setTitles(titleList);
      }

      // 3. Page data: [batch header, subject, candidates]
      const response = await agent.get(
        `${GetCandidateForEvaluationMarksAPI}?${baseParams()}`,
      );
      console.log("fetchDetails response:", response);
      const body = response.data;
      if (body?.Status && body.Status !== "Success") {
        throw new Error(body.Message || "Failed to load evaluation marks");
      }
      const [headerRows, subjectRows, candidateRows] = pickTables(
        body?.Data ?? body,
      );
      const b = headerRows[0]
        ? {
            ...headerRows[0],
            CourseID: headerRows[0].CourseID ?? headerRows[0].courseID,
          }
        : null;
      console.log("batch keys:", b && Object.keys(b));
      const titleByText = (text) =>
        String(
          titleList.find((t) => String(t.Text) === String(text ?? ""))?.Value ??
            "-1",
        );

      setBatch(b);
      setSubject(subjectRows[0] || null);
      setRows(candidateRows.map(mapRow));
      if (b) {
        setInternal({
          title: titleByText(b.TitleInternalExaminer),
          first: b.FirstNameInternalExaminer ?? "",
          middle: b.MiddleNameInternalExaminer ?? "",
          last: b.LastNameInternalExaminer ?? "",
          mobile: b.MobileNoInternalExaminer ?? "",
        });
        setExternal({
          title: titleByText(b.TitleExternalExaminer),
          first: b.FirstNameExternalExaminer ?? "",
          middle: b.MiddleNameExternalExaminer ?? "",
          last: b.LastNameExternalExaminer ?? "",
          mobile: b.MobileNoExternalExaminer ?? "",
        });
        setAttendancePath(
          String(b.AttendanceReportPath ?? "").length > 10
            ? b.AttendanceReportPath
            : "",
        );
        setEvaluationPath(
          String(b.EvaluationReportPath ?? "").length > 10
            ? b.EvaluationReportPath
            : "",
        );
      }
    } catch (err) {
      setLoadError(err.response?.data?.Message || err.message);
      setBatch(null);
      setSubject(null);
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authReady) return;
    if (!isAuthorized) {
      setLoading(false);
      return;
    }
    if (batchId && subjectType) fetchDetails();
    else {
      setLoading(false);
      setLoadError("Your url has been modified.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    authReady,
    isAuthorized,
    batchId,
    subjectType,
    subjectCode,
    evaluationSubjectId,
  ]);

  /* ------------------------------ edits ------------------------------ */

  const updateRow = useCallback((id, field, value) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        if (field === "attendance") {
          // Changing attendance clears marks (and remark unless Result Hold)
          return {
            ...r,
            attendance: value,
            marks: "",
            remark: value === "3" ? r.remark : "",
          };
        }
        return { ...r, [field]: value };
      }),
    );
  }, []);

  const cleanName = (v) => v.replace(/[^A-Za-z ']/g, "").toUpperCase();
  const makeExaminerSetter = (setter) => (field, value) =>
    setter((prev) => ({
      ...prev,
      [field]:
        field === "mobile"
          ? value.replace(/\D/g, "").slice(0, 10)
          : field === "title"
            ? value
            : cleanName(value),
    }));

  /* ---------------------------- validation ---------------------------- */

  const validate = (forSubmit) => {
    const errs = [];
    const checkMobile = (label, v) => {
      if (v && !MOBILE_RE.test(v))
        errs.push(
          `Mobile number of ${label} must be 10 digits and start with 6, 7, 8 or 9.`,
        );
    };
    checkMobile("Internal Examiner", internal.mobile);
    if (!isFormative) checkMobile("External Examiner", external.mobile);

    if (forSubmit) {
      if (rows.some((r) => r.attendance === "-1"))
        errs.push("Please mark attendance for all candidates.");
      if (rows.some((r) => r.attendance === "3" && !r.remark.trim()))
        errs.push("Please enter a remark for every Result Hold candidate.");
      if (internal.title === "-1")
        errs.push("Select the title of the Internal Examiner.");
      if (!internal.first.trim())
        errs.push("Enter the first name of the Internal Examiner.");
      if (!internal.mobile)
        errs.push("Enter the mobile number of the Internal Examiner.");
      if (!isFormative) {
        if (external.title === "-1")
          errs.push("Select the title of the External Examiner.");
        if (!external.first.trim())
          errs.push("Enter the first name of the External Examiner.");
        if (!external.mobile)
          errs.push("Enter the mobile number of the External Examiner.");
      }
      if (!attendancePath) errs.push("Upload the Attendance Report.");
      if (!evaluationPath) errs.push("Upload the Evaluation Report.");
    }
    return errs;
  };

  /* ------------------------------ save ------------------------------ */

  const titleText = (value) =>
    titles.find((t) => String(t.Value) === String(value))?.Text ?? "";

  const buildPayload = (isSubmitted) => {
    const formative =
      String(subject?.ExamSubjectType ?? subjectType ?? "").toUpperCase() ===
      "FORMATIVE";
    return {
      id: 0,
      batchID: Number(batch.BatchID),
      courseID: Number(batch.CourseID ?? batch.courseID ?? subject?.CourseID),
      examinationID: Number(batch.ExaminationID),
      evlutionCenterID: Number(batch.TheoryCenterID),
      traningInstituteID: Number(batch.InstituteCenterID),
      courseCode: String(batch.CourseCode ?? ""),
      subjectCode: String(subject?.SubjectCode ?? subjectCode),
      subjectType: String(subject?.ExamSubjectType ?? subjectType),
      evaluationReportPath: evaluationPath,
      attendanceReportPath: attendancePath,
      isSubmitted, // "N" = save, "Y" = submit
      marks: buildMarksXml(rows, subject?.MaximumMarks ?? "", passMarks),
      userLoginID: String(userInfo?.UserLoginID ?? ""),
      ipAddress: "", // the server should set this from the request
      titleInternalExaminer: titleText(internal.title),
      firstNameInternalExaminer: internal.first.trim(),
      middleNameInternalExaminer: internal.middle.trim(),
      lastNameInternalExaminer: internal.last.trim(),
      mobileNoInternalExaminer: internal.mobile,
      // Formative has no external examiner: same defaults the old page used
      titleExternalExaminer: formative ? "2" : titleText(external.title),
      firstNameExternalExaminer: formative ? "NA" : external.first.trim(),
      middleNameExternalExaminer: formative ? "" : external.middle.trim(),
      lastNameExternalExaminer: formative ? "" : external.last.trim(),
      mobileNoExternalExaminer: formative ? "0000000000" : external.mobile,
      evalutionSubjectID: Number(evaluationSubjectId) || 0,
    };
  };

  const postMarks = async (isSubmitted) => {
    const courseId = batch?.CourseID ?? batch?.courseID ?? subject?.CourseID;

    const ids = {
      BatchID: batch?.BatchID,
      CourseID: courseId,
      ExaminationID: batch?.ExaminationID,
      TheoryCenterID: batch?.TheoryCenterID,
      InstituteCenterID: batch?.InstituteCenterID,
    };
    const missing = Object.entries(ids)
      .filter(
        ([, v]) =>
          v === undefined ||
          v === null ||
          String(v).trim() === "" ||
          !Number.isFinite(Number(v)),
      )
      .map(([k]) => k);

    if (missing.length) {
      throw new Error(
        `The server response is missing: ${missing.join(", ")}. Please contact the administrator.`,
      );
    }

    const res = await agent.post(SaveMarksAPI, buildPayload(isSubmitted));
    const body = res.data;
    if (!isOkResponse(body)) {
      throw new Error(responseMessage(body, "Marks could not be saved."));
    }
    return typeof body === "object"
      ? (body?.Message ?? body?.message)
      : undefined;
  };
  const verifyPassword = async (pwd) => {
    debugger;
    const res = await agent.get(IsPasswordValidAPI, {
      params: {
        UserLoginID: String(userInfo?.UserLoginID ?? ""),
        UserPassword: encodePassword(pwd),
      },
    });
    if (!isPasswordOk(res.data)) throw new Error("Invalid Password.");
  };

  const handleSave = async () => {
    const errs = validate(false);
    if (errs.length) return showNotice("error", errs);
    try {
      setSaving(true);
      setNotice(null);
      const msg = await postMarks("N");
      await fetchDetails(true);
      showNotice(
        "success",
        msg || "Marks saved. You can still edit them before submitting.",
      );
    } catch (err) {
      SwalHelper.error("Error", await errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitClick = () => {
    const errs = validate(true);
    if (errs.length) return showNotice("error", errs);
    setNotice(null);
    setPassword("");
    setConfirmError("");
    setConfirmOpen(true);
  };

  const handleConfirmSubmit = async () => {
    if (!password) {
      setConfirmError("Enter your login password to submit the marks.");
      return;
    }
    try {
      setSaving(true);
      setConfirmError("");
      await verifyPassword(password);
      const msg = await postMarks("Y");
      setBatch((prev) => (prev ? { ...prev, IsSubmitted: "Y" } : prev)); // lock immediately
      setConfirmOpen(false);
      setPassword("");
      await fetchDetails(true);
      showNotice(
        "success",
        msg || "Marks submitted. They can no longer be edited.",
      );
    } catch (err) {
      setConfirmError(await errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  /* ------------------------------ print ------------------------------ */

  const handlePrint = async () => {
    try {
      setPrinting(true);
      SwalHelper.loading(
        "Preparing PDF…",
        "Please wait while the report is being generated.",
      );

      const params = baseParams();
      params.append("userLoginId", String(userInfo?.UserLoginID ?? ""));

      const res = await agent.get(
        `${EvaluationMarksReportDownloadRDLCApi}?${params}`,
        { responseType: "blob" },
      );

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
      a.download = `EvaluationMarks_${batchId}_${Date.now()}.pdf`;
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
  /* ------------------------------ upload ------------------------------ */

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
          SubjectCode: String(subject?.SubjectCode ?? subjectCode),
          ElectiveSubjectID: evaluationSubjectId || 0,
        }),
      );
    } catch {
      /* storage unavailable */
    }

    // A new window name each time, so every popup gets a fresh copy of sessionStorage
    const popup = window.open(
      `${window.location.origin}/PrintEvaluationReportDownload?${new URLSearchParams(
        {
          BatchID: batchId,
          SubjectType: subjectType,
          SubjectCode: String(subject?.SubjectCode ?? subjectCode),
          ElectiveSubjectID: evaluationSubjectId || 0,
        },
      )}`,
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

  // UploadPdf uploads straight to Azure and hands back the file URL.
  // The URL is stored with the marks when you Save or Submit.
  const handleDocUploaded = (doc) => (result) => {
    const url = result?.filePath;
    if (!url) return;
    if (doc.key === "attendance") setAttendancePath(url);
    else setEvaluationPath(url);
    showNotice(
      "success",
      `${doc.label} uploaded. Save or submit the marks to keep it.`,
    );
  };

  /* ----------------------------- derived ----------------------------- */

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.idDisplay.toLowerCase().includes(q),
    );
  }, [rows, query]);

  const counts = useMemo(() => {
    const c = { present: 0, absent: 0, hold: 0, pending: 0 };
    rows.forEach((r) => {
      if (r.attendance === "1") c.present++;
      else if (r.attendance === "2") c.absent++;
      else if (r.attendance === "3") c.hold++;
      else c.pending++;
    });
    return c;
  }, [rows]);

  const stats = [
    {
      label: "Admitted",
      value: num(batch?.Admitted),
      icon: Users,
      accent: "border-blue-500",
      tint: "bg-blue-50 text-blue-600",
    },
    {
      label: "Approved",
      value: num(batch?.Approved),
      icon: CheckCircle,
      accent: "border-emerald-500",
      tint: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Examinee",
      value: num(batch?.Examinee),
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

  /* ------------------------------ render ------------------------------ */

  if (authReady && !isAuthorized) {
    return (
      <div className="w-full p-4 text-center font-medium text-red-600">
        You are not authorized to view this page.
      </div>
    );
  }

  const ready = !loading && batch;

  return (
    <div className="w-full p-4">
      <fieldset className="rounded-lg border border-gray-300 bg-white shadow-lg">
        <legend
          className={`flex ${color} items-center gap-2 text-base font-semibold text-white border-2 border-gray-300 px-3 py-1.5 rounded-md ml-4`}
        >
          <span className="text-lg">☰</span>
          <span>Evaluation Report Subject Marks</span>
        </legend>

        <div className="p-4 space-y-5">
          {/* Batch header */}
          <div className="overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
            <div className={`h-1.5 w-full ${color}`} />
            <div className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => navigate(-1)}
                  className="inline-flex items-center gap-2 rounded-full border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100 transition"
                >
                  <ArrowLeft size={16} />
                  Back
                </button>
                {ready && (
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
                    {locked && (
                      <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">
                        Submitted
                      </span>
                    )}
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
                !loadError && (
                  <p className="mt-5 text-gray-500">No batch details found.</p>
                )
              )}

              {loadError && (
                <p
                  role="alert"
                  className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
                >
                  {loadError}
                </p>
              )}
            </div>
          </div>

          {ready && (
            <>
              {/* Stat cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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

              {/* Subject */}
              {subject && (
                <div>
                  <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gray-700">
                    <FileText size={16} />
                    Subject
                  </h2>
                  <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                    <p className="text-lg font-bold text-gray-900">
                      {fmt(subject.SubjectCodeName)}
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-5">
                      {subjectFacts.map((f) => (
                        <div
                          key={f.label}
                          className="rounded-lg border border-gray-200 bg-white px-3 py-2"
                        >
                          <p className="text-xs font-medium text-gray-500">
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
              <div>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gray-700">
                  <Calendar size={16} />
                  Schedule
                </h2>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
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

              {/* Centers */}
              <div>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gray-700">
                  <MapPin size={16} />
                  Centers
                </h2>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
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

              {/* Reports */}
              <div>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gray-700">
                  <Upload size={16} />
                  Signed reports
                </h2>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {[DOCS.attendance, DOCS.evaluation].map((doc) => {
                    const path =
                      doc.key === "attendance"
                        ? attendancePath
                        : evaluationPath;
                    return (
                      <div
                        key={doc.key}
                        className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3"
                      >
                        <UploadPdf
                          id={doc.id}
                          label={doc.label}
                          tooltip={doc.tooltip}
                          required
                          allowedFileTypes="pdf"
                          maxFileSize="1 MB"
                          buttonText={path ? "Replace" : "Upload"}
                          buttonClassName="bg-blue-600"
                          linkName={`View ${doc.label}`}
                          userTypeId={userInfo?.UserTypeID}
                          userLoginID={String(userInfo?.UserLoginID ?? "")}
                          uniquefilepath={safeUrl(path)}
                          disabled={locked}
                          onFileChange={handleDocUploaded(doc)}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Examiners */}
              <div className="space-y-3">
                <ExaminerFields
                  heading="Internal Examiner"
                  prefix="internal"
                  value={internal}
                  onChange={makeExaminerSetter(setInternal)}
                  titles={titles}
                  disabled={locked}
                />
                {!isFormative && (
                  <ExaminerFields
                    heading="External Examiner"
                    prefix="external"
                    value={external}
                    onChange={makeExaminerSetter(setExternal)}
                    titles={titles}
                    disabled={locked}
                  />
                )}
              </div>

              {/* Candidates */}
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-2">
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gray-700">
                    <Users size={16} />
                    Candidates
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className="rounded-full bg-gray-100 px-3 py-1 text-gray-700">
                      {rows.length} total
                    </span>
                    <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-700">
                      {counts.present} present
                    </span>
                    <span className="rounded-full bg-red-50 px-3 py-1 text-red-700">
                      {counts.absent} absent
                    </span>
                    <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-700">
                      {counts.hold} result hold
                    </span>
                    <span className="rounded-full bg-gray-100 px-3 py-1 text-gray-700">
                      {counts.pending} not marked
                    </span>
                  </div>
                </div>

                <div className="relative mb-3 max-w-sm">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                  <input
                    type="search"
                    aria-label="Search candidates"
                    placeholder="Search by name or application ID"
                    className={`${inputCls} pl-8`}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>

                <div className="max-h-[560px] overflow-auto rounded-lg border border-gray-200">
                  <table className="min-w-[960px] w-full border-collapse text-sm">
                    <thead className="sticky top-0 z-10 bg-gray-100 text-xs font-semibold text-gray-700">
                      <tr>
                        <th className="w-16 px-3 py-2 text-center">Sr. No.</th>
                        <th className="w-44 px-3 py-2 text-left">
                          Application ID
                        </th>
                        <th className="px-3 py-2 text-left">Candidate Name</th>
                        <th className="w-28 px-3 py-2 text-center">Status</th>
                        <th className="w-40 px-3 py-2 text-left">Attendance</th>
                        <th className="w-32 px-3 py-2 text-center">
                          Obtained Marks
                        </th>
                        <th className="w-24 px-3 py-2 text-center">Result</th>
                        <th className="w-56 px-3 py-2 text-left">Remark</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-3 py-10 text-center text-gray-500"
                          >
                            {rows.length === 0
                              ? "No candidates were found for this batch and subject."
                              : "No candidates match your search."}
                          </td>
                        </tr>
                      ) : (
                        visibleRows.map((r) => (
                          <CandidateRow
                            key={r.id}
                            row={r}
                            onChange={updateRow}
                            locked={locked}
                            maxMarks={maxMarks}
                            passMarks={passMarks}
                          />
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Messages + actions */}
              {notice && (
                <div
                  ref={noticeRef}
                  role={notice.type === "error" ? "alert" : "status"}
                  className={`rounded-lg border px-4 py-3 text-sm font-medium ${
                    notice.type === "error"
                      ? "border-red-200 bg-red-50 text-red-700"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700"
                  }`}
                >
                  <ul className="list-disc space-y-1 pl-5">
                    {notice.items.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-3 border-t border-gray-200 pt-4">
                {!locked && (
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Save size={15} />
                    {saving && !confirmOpen ? "Saving…" : "Save"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={printing}
                  className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Printer size={15} />
                  {printing ? "Preparing PDF…" : "Print"}
                </button>
                {/*
                <button
                  type="button"
                  onClick={handleOpenPrintWindow}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Printer size={15} />
                  Print Report
                </button>   */}
                {!locked && (
                  <button
                    type="button"
                    onClick={handleSubmitClick}
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Send size={15} />
                    Submit
                  </button>
                )}
              </div>
              {!locked && (
                <p className="text-center text-xs text-gray-500">
                  Print shows the marks you last saved, so save before printing.
                </p>
              )}
            </>
          )}
        </div>
      </fieldset>

      {/* Submit confirmation */}
      {confirmOpen && (
        <Modal
          title="Submit marks"
          onClose={() => !saving && setConfirmOpen(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={saving}
                className="rounded-md border border-gray-300 px-4 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSubmit}
                disabled={saving}
                className="rounded-md bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving ? "Submitting…" : "Submit marks"}
              </button>
            </>
          }
        >
          <p className="text-sm font-semibold text-amber-700">Warning</p>
          <p className="mt-1 text-sm text-gray-700">
            The Institute / Evaluation Center cannot edit marks after they are
            submitted. Print the marks, check them carefully, and submit only
            when you are sure.
          </p>
          <label
            htmlFor="evaluation-submit-password"
            className="mt-4 mb-1 block text-sm font-medium text-gray-700"
          >
            Login password <span className="text-red-500">*</span>
          </label>
          <input
            id="evaluation-submit-password"
            type="password"
            autoComplete="current-password"
            autoFocus
            className={inputCls}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !saving) handleConfirmSubmit();
            }}
          />
          {confirmError && (
            <p role="alert" className="mt-3 text-sm font-medium text-red-600">
              {confirmError}
            </p>
          )}
        </Modal>
      )}
    </div>
  );
};

export default EvaluationReportSubjectMarks;
