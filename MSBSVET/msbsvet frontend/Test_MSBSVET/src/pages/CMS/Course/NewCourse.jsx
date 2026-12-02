import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  useParams,
  useNavigate,
  useLocation,
  UNSAFE_NavigationContext as NavigationContext,
  UNSAFE_LocationContext as LocationContext,
} from "react-router-dom";
import Swal from "sweetalert2";
import { ThemeContext } from "../../../Component/Context/ThemeContext";
import FilteredTableComponent from "../../../Component/formcomponent/FilteredTableComponent";
// Master pages shown inside the "+" popup (same components your routes use)
import Sector from "../../Master/Sector";
import SubSector from "../../Master/SubSector";
import CourseApprover from "../../Master/CourseApprover";
import CourseType from "../../Master/CourseType";
import TrainingFeeCategory from "../../Master/TrainingFeeCategory";
import ApprovalGroup from "../../Master/ApprovalGroup";
import ExamType from "../../Master/ExamType";
import FloorPreference from "../../Master/FloorPreference";

const ADD_PAGES = {
  sector: { title: "Add Sector", Page: Sector, route: "Sector" },
  subSector: { title: "Add Sub Sector", Page: SubSector, route: "SubSector" },
  approvedBy: {
    title: "Add Course Approver",
    Page: CourseApprover,
    route: "CourseApprover",
  },
  courseCategory: {
    title: "Add Course Category",
    Page: CourseType,
    route: "CourseType",
  },
  trainingFeeCategory: {
    title: "Add Training Fee Category",
    Page: TrainingFeeCategory,
    route: "TrainingFeeCategory",
  },
  approvalGroup: {
    title: "Add Approval Group",
    Page: ApprovalGroup,
    route: "ApprovalGroup",
  },
  examType: { title: "Add Exam Type", Page: ExamType, route: "ExamType" },
  floorPreference: {
    title: "Add Floor Preference",
    Page: FloorPreference,
    route: "FloorPreference",
  },
};

const TRAINING_MODES = [
  "Conventional",
  "Dual System",
  "Blended",
  "Online",
  "All Mode",
];

const COURSE_TYPES = ["Full Time", "Part Time"];

const FACILITY_KEYS = [
  { key: "classRoom", label: "Class Room" },
  { key: "drawingHall", label: "Drawing Hall" },
  { key: "computerLab", label: "Computer Lab" },
  { key: "agricultureLand", label: "Agriculture Land" },
  { key: "openGround", label: "Open Ground" },
];

// Table wrapper: scrolls sideways on small screens (inputs need real width)
const TABLE_WRAP_CLS =
  "overflow-x-auto [&_table]:!w-full [&_table]:!table-fixed [&_th]:!text-center";

const GRID = "grid gap-x-6 gap-y-5";

const DROPDOWN_KEYS = [
  "sector",
  "subSector",
  "approvedBy",
  "courseCategory",
  "courseType",
  "trainingFeeCategory",
  "floorPreference",
  "powerType",
  "approvalGroup",
  "examType",
];

const isNA = (v) => /^\s*n\/?a\s*$/i.test(String(v ?? ""));
const withNA = (list) => ["NA", ...list.filter((v) => !isNA(v))];

const emptyCourse = () => ({
  id: null,
  sector: "",
  subSector: "",
  approvedBy: "",
  courseCode: "",
  courseCategory: "",
  courseType: "",
  courseName: "",
  courseNameDisplay: "",
  maxBatchesPerDay: "",
  nsqfLevel: "",
  trainingFeeCategory: "",
  minAge: 14,
  intakePerUnit: 30,
  trainingMode: [],
  theory: "",
  practical: "",
  ojtMandatory: "",
  ojtOptional: "",
  total: 0,
  floorPreference: "",
  workshopArea: "",
  powerType: "",
  powerKw: "",
  facilities: Object.fromEntries(
    FACILITY_KEYS.map(({ key }) => [
      key,
      { required: "", area: 30, utilization: "" },
    ]),
  ),
  inspectionFees: "",
  securityDeposit: "",
  renewalFees: "",
  approvalGroup: "",
  admissionFees: "",
  examType: "",
  examFees: "",
  newAdmission: "Yes",
  displayOnPortal: "Yes",
  newUnitApplication: "Yes",
  syllabusVersion: "",
  modelCurriculum: { mode: "file", value: "" },
  qualificationPack: { mode: "file", value: "" },
  qualifications: [],
  infrastructure: [],
});

const REQUIRED_FIELDS = [
  ["sector", "Sector"],
  ["subSector", "Sub Sector"],
  ["approvedBy", "Course Approved by"],
  ["courseCode", "Course Code"],
  ["courseCategory", "Course Category"],
  ["courseType", "Course Type"],
  ["courseName", "Course Name"],
  ["courseNameDisplay", "Course Name Display"],
  ["maxBatchesPerDay", "Max. batches per day"],
  ["nsqfLevel", "NSQF Level"],
  ["trainingFeeCategory", "Training Fee Category"],
  ["minAge", "Minimum Age"],
  ["intakePerUnit", "Intake Per Unit"],
  ["trainingMode", "Training Mode"],
  ["theory", "Theory"],
  ["practical", "Practical"],
  ["ojtMandatory", "OJT Mandatory"],
  ["floorPreference", "Floor Preference"],
  ["workshopArea", "Workshop in Sq. Meter"],
  ["powerType", "Power Type"],
  ["powerKw", "Power in KW"],
  ["inspectionFees", "Inspection Fees"],
  ["securityDeposit", "Security Deposit"],
  ["renewalFees", "Renewal Fees (for 3 Years)"],
  ["approvalGroup", "Approval Group"],
  ["admissionFees", "Admission Fees"],
  ["examType", "Type of Exam"],
  ["examFees", "Examination/ Assessment Fees per Candidate"],
  ["syllabusVersion", "Syllabus Version"],
];

const isBlank = (v) =>
  v === undefined ||
  v === null ||
  (typeof v === "string" && v.trim() === "") ||
  (Array.isArray(v) && v.length === 0);

const getMissing = (form) => {
  const missing = REQUIRED_FIELDS.filter(([k]) => isBlank(form[k])).map(
    ([field, label]) => ({ field, label }),
  );

  for (const { key, label } of FACILITY_KEYS) {
    const f = form.facilities[key];
    if (isBlank(f.required)) {
      missing.push({
        field: `facilities.${key}.required`,
        label: `${label}: Required Separately`,
      });
    } else if (f.required === "Yes") {
      if (isBlank(f.area))
        missing.push({
          field: `facilities.${key}.area`,
          label: `${label}: Area in Sq. Meter`,
        });
      if (isBlank(f.utilization))
        missing.push({
          field: `facilities.${key}.utilization`,
          label: `${label}: Utilization per Week`,
        });
    }
  }
  return missing;
};

// Scroll to (and focus) the topmost unfilled field on the page
const scrollToFirstMissing = (missing) => {
  const els = missing
    .map(({ field }) => document.querySelector(`[data-field="${field}"]`))
    .filter(Boolean);
  if (!els.length) return;

  const top = (el) => el.getBoundingClientRect().top;
  const first = els.reduce((a, b) => (top(b) < top(a) ? b : a));
  first.scrollIntoView({ behavior: "smooth", block: "center" });
  first.focus?.({ preventScroll: true });
};

const calcTotal = (c) =>
  ["theory", "practical", "ojtMandatory"].reduce(
    (sum, k) => sum + (parseFloat(c[k]) || 0),
    0,
  );

const toDateInput = (v) => {
  const s = String(v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
};

// Model Curriculum / Qualification Pack coming from the API are shown under
// "Upload File" (file name + View button), even when the saved value is a link.
const DOC_KEYS = ["modelCurriculum", "qualificationPack"];

const hydrate = (src) => {
  const base = emptyCourse();
  if (!src) return base;

  const out = { ...base };
  for (const [k, v] of Object.entries(src)) {
    out[k] = v ?? (typeof base[k] === "object" ? base[k] : "");
  }

  for (const k of DROPDOWN_KEYS) {
    if (isNA(out[k])) out[k] = "NA";
  }

  for (const k of DOC_KEYS) {
    out[k] = { mode: "file", value: String(out[k]?.value ?? "") };
  }

  out.syllabusVersion = toDateInput(out.syllabusVersion);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(out.syllabusVersion))
    out.syllabusVersion = "";

  out.facilities = Object.fromEntries(
    FACILITY_KEYS.map(({ key }) => [
      key,
      {
        required: "",
        area: "",
        utilization: "",
        ...Object.fromEntries(
          Object.entries(src.facilities?.[key] ?? {}).map(([a, b]) => [
            a,
            b ?? "",
          ]),
        ),
      },
    ]),
  );
  return out;
};

/* ---------- Popup modal ---------- */
const Modal = ({ title, onClose, children }) => {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/50 p-2 sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-lg bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3">
          <h3 className="text-lg font-semibold text-gray-800">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded px-2 text-2xl leading-none text-gray-500 hover:bg-gray-100"
          >
            ×
          </button>
        </div>
        <div className="overflow-y-auto p-2 sm:p-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
};

const PopupGuard = ({ route }) => {
  useEffect(() => {
    const original =
      window.location.pathname + window.location.search + window.location.hash;
    const target =
      window.location.pathname.replace(/\/MasterCourse(\/.*)?$/i, "") +
      `/${route}?popup=1`;

    // snapshot of the login/session data
    const snap = (st) => {
      const o = {};
      try {
        for (let i = 0; i < st.length; i++)
          o[st.key(i)] = st.getItem(st.key(i));
      } catch {
        /* ignore */
      }
      return o;
    };
    const savedSession = snap(window.sessionStorage);
    const savedLocal = snap(window.localStorage);
    const restore = () => {
      try {
        Object.entries(savedSession).forEach(([k, v]) =>
          window.sessionStorage.setItem(k, v),
        );
        Object.entries(savedLocal).forEach(([k, v]) =>
          window.localStorage.setItem(k, v),
        );
      } catch {
        /* ignore */
      }
    };

    let allow = true;
    let toastShown = false;
    const nav = window.navigation;

    const onNavigate = (e) => {
      if (allow || !e.cancelable || e.hashChange) return;
      e.preventDefault();
      // The stack below shows WHICH file/line tried to redirect the page
      console.error(
        "BLOCKED REDIRECT to:",
        e.destination?.url,
        "\n",
        new Error("who redirected").stack,
      );
      restore();
      // if (!toastShown) {
      //   toastShown = true;
      //   Swal.fire({
      //     toast: true,
      //     position: "top-end",
      //     icon: "warning",
      //     title: "Page redirect was blocked",
      //     showConfirmButton: false,
      //     timer: 2500,
      //   });
      // }
    };
    // Browsers without the Navigation API: ask before leaving
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };

    // tells agent.js not to log out / redirect while the popup is open
    window.__BLOCK_HARD_LOGOUT__ = true;

    if (nav?.addEventListener) nav.addEventListener("navigate", onNavigate);
    else window.addEventListener("beforeunload", onBeforeUnload);

    window.history.replaceState(window.history.state, "", target);
    allow = false;

    return () => {
      window.__BLOCK_HARD_LOGOUT__ = false;
      allow = true;
      window.history.replaceState(window.history.state, "", original);
      if (nav?.removeEventListener)
        nav.removeEventListener("navigate", onNavigate);
      else window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [route]);

  return null;
};

const Label = ({ children, required, info, onAdd }) => (
  <label className="mb-1.5 flex items-center gap-1 text-[13px] font-medium leading-tight text-blue-700">
    {children}
    {required && <span className="text-red-600">*</span>}
    {onAdd && (
      <button
        type="button"
        onClick={onAdd}
        title={`Add new ${children}`}
        className="flex h-4 w-4 items-center justify-center rounded bg-blue-600 text-xs font-bold leading-none text-white hover:bg-blue-700"
      >
        +
      </button>
    )}
    {info && (
      <span
        title={info}
        className="inline-flex h-3.5 w-3.5 cursor-help items-center justify-center rounded-full bg-sky-400 text-[9px] font-bold text-white"
      >
        i
      </span>
    )}
  </label>
);

// text-base on mobile: under 16px, iOS Safari zooms the page on input focus
const inputCls =
  "w-full rounded border border-gray-300 bg-white px-3 py-2 text-base sm:text-[15px] text-gray-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-200 data-[invalid=true]:border-red-500 data-[invalid=true]:focus:border-red-500 data-[invalid=true]:focus:ring-red-200";

const Field = ({ label, required, info, onAdd, className = "", children }) => (
  <div className={className}>
    <Label required={required} info={info} onAdd={onAdd}>
      {label}
    </Label>
    {children}
  </div>
);

const TextInput = ({ label, required, className, ...props }) => (
  <Field label={label} required={required} className={className}>
    <input className={inputCls} {...props} />
  </Field>
);

const RadioGroupField = ({ label, required, name, value, onChange }) => (
  <div>
    <Label required={required}>{label}</Label>
    <div className="flex items-center gap-6 pt-2">
      {["Yes", "No"].map((option) => (
        <label
          key={option}
          className="flex cursor-pointer items-center gap-2 text-[15px] text-gray-700"
        >
          <input
            type="radio"
            name={name}
            value={option}
            checked={value === option}
            onChange={(e) => onChange(e.target.value)}
            className="h-4 w-4 accent-blue-600"
          />
          {option}
        </label>
      ))}
    </div>
  </div>
);

const withCurrent = (options, value) =>
  value && !options.includes(value) ? [value, ...options] : options;

// Custom dropdown: opens downward, with a search box
const Dropdown = ({
  options = [],
  placeholder = "Select",
  value,
  onChange,
  ...props
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const filtered = useMemo(() => {
    const all = withCurrent(options, value);
    const q = query.trim().toLowerCase();
    return q ? all.filter((o) => String(o).toLowerCase().includes(q)) : all;
  }, [options, value, query]);

  const pick = (v) => {
    onChange?.({ target: { value: v } });
    setOpen(false);
  };

  const toggle = () => {
    setQuery("");
    setOpen((o) => !o);
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        data-field={props["data-field"]}
        data-invalid={props["data-invalid"]}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggle}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        className={`${inputCls} flex items-center justify-between text-left`}
      >
        <span className={`truncate ${value ? "" : "text-gray-400"}`}>
          {value || placeholder}
        </span>
        <svg
          className={`ml-2 h-4 w-4 shrink-0 text-gray-500 transition ${
            open ? "rotate-180" : ""
          }`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 rounded border border-gray-300 bg-white shadow-lg">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
              if (e.key === "Enter") {
                e.preventDefault();
                if (filtered.length) pick(filtered[0]);
              }
            }}
            placeholder="Search..."
            className="w-full border-b border-gray-200 px-3 py-2 text-base outline-none sm:text-sm"
          />
          <ul role="listbox" className="max-h-60 overflow-y-auto py-1">
            {!query && (
              <li
                onClick={() => pick("")}
                className="cursor-pointer px-3 py-1.5 text-[15px] text-gray-400 hover:bg-blue-50"
              >
                {placeholder}
              </li>
            )}
            {filtered.length === 0 && (
              <li className="px-3 py-2 text-sm text-gray-400">
                No items found
              </li>
            )}
            {filtered.map((o) => (
              <li
                key={o}
                role="option"
                aria-selected={o === value}
                onClick={() => pick(o)}
                className={`cursor-pointer px-3 py-1.5 text-[15px] hover:bg-blue-50 ${
                  o === value
                    ? "bg-blue-100 font-medium text-blue-700"
                    : "text-gray-800"
                }`}
              >
                {o}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

const SelectInput = ({ label, required, className, onAdd, ...props }) => (
  <Field label={label} required={required} className={className} onAdd={onAdd}>
    <Dropdown {...props} />
  </Field>
);

const cellInput =
  "w-full rounded border border-gray-300 px-2 py-1 text-base sm:text-sm";

const SearchableSelect = ({
  options = [],
  value,
  onSelect,
  placeholder = "Select item",
  invalid = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0 });
  const btnRef = useRef(null);
  const listRef = useRef(null);

  const openList = () => {
    const r = btnRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 4, left: r.left, width: Math.max(r.width, 260) });
    setQuery("");
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (
        !btnRef.current?.contains(e.target) &&
        !listRef.current?.contains(e.target)
      )
        setOpen(false);
    };

    const onScroll = (e) => {
      if (!listRef.current?.contains(e.target)) setOpen(false);
    };
    const onResize = () => setOpen(false);

    document.addEventListener("mousedown", close);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? options.filter((o) => o.name.toLowerCase().includes(q))
      : options;
  }, [options, query]);

  return (
    <>
      <button
        type="button"
        ref={btnRef}
        onClick={() => (open ? setOpen(false) : openList())}
        className={`${cellInput} flex items-center justify-between bg-white text-left ${
          invalid ? "!border-red-500 ring-2 ring-red-300" : ""
        }`}
      >
        <span className={`truncate ${value ? "" : "text-gray-400"}`}>
          {value || placeholder}
        </span>
        <svg
          className="ml-2 h-4 w-4 shrink-0 text-gray-500"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open &&
        createPortal(
          <div
            ref={listRef}
            style={{
              position: "fixed",
              top: pos.top,
              left: pos.left,
              width: pos.width,
              maxWidth: "calc(100vw - 16px)",
              zIndex: 9999,
            }}
            className="rounded border border-gray-300 bg-white shadow-lg"
          >
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
              placeholder="Search..."
              className="w-full border-b border-gray-200 px-3 py-2 text-base outline-none sm:text-sm"
            />
            <ul className="max-h-60 overflow-y-auto py-1">
              {filtered.length === 0 && (
                <li className="px-3 py-2 text-sm text-gray-400">
                  No items found
                </li>
              )}
              {filtered.map((o) => (
                <li
                  key={o.id}
                  onClick={() => {
                    onSelect(o);
                    setOpen(false);
                  }}
                  className={`cursor-pointer px-3 py-1.5 text-left text-sm hover:bg-blue-50 ${
                    o.name === value
                      ? "bg-blue-100 font-medium text-blue-700"
                      : "text-gray-800"
                  }`}
                >
                  {o.name}
                </li>
              ))}
            </ul>
          </div>,
          document.body,
        )}
    </>
  );
};

const Section = ({ title, action, children }) => (
  <section className="mt-8">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
      <h3 className="text-base font-medium text-gray-800">{title}</h3>
      {action}
    </div>
    <div className="mt-4">{children}</div>
  </section>
);

const RemoveButton = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label="Remove row"
    className="rounded px-2 text-lg font-bold leading-none text-red-600 hover:bg-red-50"
  >
    ×
  </button>
);

/* ---------- Upload / External link (with View button) ---------- */

// A value we can open in a new tab: absolute http(s) URL, protocol-relative, or server path
const isViewable = (v) => /^(https?:)?\/\//i.test(v) || v.startsWith("/");

// Show only the file name for long URLs / paths
const fileLabel = (v) => {
  try {
    return decodeURIComponent(v.split("?")[0].split("/").pop()) || v;
  } catch {
    return v;
  }
};

const ViewButton = ({ href }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="text-[15px] font-medium text-blue-600 underline hover:text-blue-800"
  >
    View
  </a>
);

const UploadOrLink = ({ name, label, info, value, onChange }) => {
  const doc = value ?? { mode: "file", value: "" };
  const canView = Boolean(doc.value) && isViewable(doc.value);

  return (
    <div className="min-w-0">
      <Label info={info}>{label}</Label>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px] text-gray-700">
        {[
          ["file", "Upload File"],
          ["link", "External Link"],
        ].map(([val, text]) => (
          <label key={val} className="flex cursor-pointer items-center gap-2">
            <input
              type="radio"
              name={name}
              checked={doc.mode === val}
              onChange={() => onChange({ mode: val, value: "" })}
              className="h-4 w-4 accent-blue-600"
            />
            {text}
          </label>
        ))}
      </div>
      {doc.mode === "file" ? (
        <div className="mt-3 flex min-h-[42px] flex-wrap items-center gap-3">
          <label className="cursor-pointer rounded bg-cyan-400 px-3 py-1.5 text-[15px] font-medium text-gray-900 hover:bg-cyan-300">
            Upload
            <input
              type="file"
              className="hidden"
              onChange={(e) =>
                onChange({
                  mode: "file",
                  value: e.target.files?.[0]?.name ?? "",
                })
              }
            />
          </label>

          {/* View button: shown for links / paths that came from the API */}
          {canView && <ViewButton href={doc.value} />}

          {/* {doc.value && (
            <span
              className="min-w-0 truncate text-sm text-gray-600"
              title={doc.value}
            >
              {fileLabel(doc.value)}
            </span>
          )} */}
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-3">
          <input
            type="url"
            placeholder="https://"
            value={doc.value}
            onChange={(e) => onChange({ mode: "link", value: e.target.value })}
            className={`${inputCls} flex-1`}
          />
          {canView && <ViewButton href={doc.value} />}
        </div>
      )}
    </div>
  );
};

export default function NewCourse({
  courses = [],
  sectors = [],
  approvers = [],
  courseCategories = [],
  nsqfLevels = [],
  feeCategories = [],
  approvalGroups = [],
  powerTypes = [],
  floorPreferences = [],
  sectorList = [],
  itemList = [],
  qualList = [],
  remarkList = [],
  fetchSubSectors,
  onMasterChanged,
  course = null,
  onSave,
  onBack,
  badSelects = { qual: [], item: [], remark: [] },
}) {
  const { color } = useContext(ThemeContext);
  const { id } = useParams();
  const isEdit = Boolean(id);

  const navigate = useNavigate();
  const { pathname } = useLocation();

  const handleView = () => {
    const parent = pathname.replace(/\/MasterCourse(\/.*)?$/i, "");
    navigate(`${parent}/CourseReport`);
  };

  // Course data is loaded by the parent for edit
  const source = isEdit ? course : null;

  const [baseline] = useState(source);
  const [form, setForm] = useState(() => hydrate(source));
  const [saving, setSaving] = useState(false);

  const [submitted, setSubmitted] = useState(false);

  // Popup state: { name, props } | null
  const [popup, setPopup] = useState(null);
  // Bumped after a Sub Sector is saved so the list is fetched again
  const [subSectorRefresh, setSubSectorRefresh] = useState(0);
  // After a popup save, the newly added option is selected automatically
  const [pendingSelect, setPendingSelect] = useState(null); // { name, before[] }

  const closeRef = useRef(null);
  const navCtx = useContext(NavigationContext);
  const locCtx = useContext(LocationContext);
  const popupLocCtx = useMemo(() => {
    if (!popup || !ADD_PAGES[popup.name]) return locCtx;
    const parent = locCtx.location.pathname.replace(
      /\/MasterCourse(\/.*)?$/i,
      "",
    );
    return {
      ...locCtx,
      location: {
        ...locCtx.location,
        pathname: `${parent}/${ADD_PAGES[popup.name].route}`,
        search: "?popup=1",
        hash: "",
        state: null,
        key: "popup",
      },
    };
  }, [locCtx, popup]);

  const popupNavCtx = useMemo(
    () => ({
      ...navCtx,
      navigator: {
        ...navCtx.navigator,
        push: () => {},
        replace: () => {},
        go: () => closeRef.current?.(),
        back: () => closeRef.current?.(),
        forward: () => {},
      },
    }),
    [navCtx],
  );

  const total = useMemo(() => calcTotal(form), [form]);

  const missingSet = useMemo(
    () => new Set(getMissing(form).map((m) => m.field)),
    [form],
  );
  const invalid = (name) => submitted && missingSet.has(name);

  const opts = useMemo(() => {
    const uniq = (get) =>
      [
        ...new Set(
          courses
            .map(get)
            .filter((v) => v && !/^n\/?a$/i.test(String(v).trim())),
        ),
      ].sort((a, b) => String(a).localeCompare(String(b)));
    const base = {
      sector: uniq((c) => c.sector),
      approvedBy: uniq((c) => c.approvedBy),
      courseCategory: uniq((c) => c.courseCategory),
      courseType: COURSE_TYPES,
      trainingFeeCategory: uniq((c) => c.trainingFeeCategory),
      floorPreference: uniq((c) => c.floorPreference),
      powerType: uniq((c) => c.powerType),
      approvalGroup: uniq((c) => c.approvalGroup),
      examType: uniq((c) => c.examType),
      nsqfLevel: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"],
    };

    if (sectors.length) base.sector = sectors;
    if (approvers.length) base.approvedBy = approvers;
    if (courseCategories.length) base.courseCategory = courseCategories;
    if (nsqfLevels.length) base.nsqfLevel = nsqfLevels;
    if (feeCategories.length) base.trainingFeeCategory = feeCategories;
    if (approvalGroups.length) base.approvalGroup = approvalGroups;
    if (powerTypes.length) base.powerType = powerTypes;
    if (floorPreferences.length) base.floorPreference = floorPreferences;

    return base;
  }, [
    courses,
    sectors,
    approvers,
    courseCategories,
    nsqfLevels,
    feeCategories,
    approvalGroups,
    powerTypes,
    floorPreferences,
  ]);

  const [subSectorApi, setSubSectorApi] = useState([]);

  useEffect(() => {
    const selId = sectorList.find((s) => s.name === form.sector)?.id;
    if (!selId || !fetchSubSectors) {
      setSubSectorApi([]);
      return;
    }
    let cancelled = false;
    fetchSubSectors(selId).then((list) => {
      if (!cancelled) setSubSectorApi(list);
    });
    return () => {
      cancelled = true;
    };
  }, [form.sector, sectorList, subSectorRefresh]);

  const subSectorOptions = useMemo(() => {
    if (!form.sector) return [];
    const fromCourses = courses
      .filter((c) => c.sector === form.sector)
      .map((c) => c.subSector)
      .filter((v) => v && !/^n\/?a$/i.test(String(v).trim()));
    return [...new Set([...subSectorApi, ...fromCourses])].sort((a, b) =>
      String(a).localeCompare(String(b)),
    );
  }, [form.sector, subSectorApi, courses]);

  const set = (name, value) => setForm((f) => ({ ...f, [name]: value }));
  const bind = (name) => ({
    "data-field": name,
    "data-invalid": invalid(name),
    value: form[name] ?? "",
    onChange: (e) => set(name, e.target.value),
  });

  const currentOptions = (name) =>
    name === "subSector" ? subSectorOptions : (opts[name] ?? []);

  const openPopup = (name, props = {}) => {
    if (!ADD_PAGES[name]) {
      Swal.fire({
        icon: "info",
        title: "No page linked to this + button",
        text: `Add "${name}".`,
      });
      return;
    }
    setPendingSelect({ name, before: [...currentOptions(name)] });
    setPopup({ name, props });
  };

  const closePopup = () => setPopup(null);

  const closeAndRefresh = () => {
    onMasterChanged?.();
    if (popup?.name === "subSector") setSubSectorRefresh((k) => k + 1);
    closePopup();
  };

  closeRef.current = closeAndRefresh;

  useEffect(() => {
    if (!pendingSelect) return;
    const added = currentOptions(pendingSelect.name).filter(
      (v) => !pendingSelect.before.includes(v) && !isNA(v),
    );
    if (added.length) {
      set(pendingSelect.name, added[added.length - 1]);
      setPendingSelect(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts, subSectorOptions, pendingSelect]);

  // Stop waiting 8s after the popup has been closed
  useEffect(() => {
    if (!pendingSelect || popup) return;
    const t = setTimeout(() => setPendingSelect(null), 8000);
    return () => clearTimeout(t);
  }, [pendingSelect, popup]);

  useEffect(() => {
    if (!popup) return;
    const onMsg = (e) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type === "master-saved") handlePopupSaved(e.data.text);
      if (e.data?.type === "master-close") closeAndRefresh();
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [popup]);

  const handlePopupSaved = (savedText) => {
    const name = popup?.name;
    if (!name) return;
    onMasterChanged?.(name);
    if (name === "subSector") setSubSectorRefresh((k) => k + 1);
    if (savedText) {
      set(name, String(savedText));
      setPendingSelect(null);
    }
    closePopup();
  };

  useEffect(() => {
    if (!popup) return;
    let timer;
    const bump = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        onMasterChanged?.();
        if (popup.name === "subSector") setSubSectorRefresh((k) => k + 1);
      }, 400);
    };

    const proto = window.XMLHttpRequest.prototype;
    const origOpen = proto.open;
    const origSend = proto.send;
    proto.open = function (m, ...a) {
      this.__m = String(m).toUpperCase();
      return origOpen.call(this, m, ...a);
    };
    proto.send = function (...a) {
      if (this.__m && this.__m !== "GET") {
        this.addEventListener("load", () => {
          if (this.status >= 200 && this.status < 300) bump();
        });
      }
      return origSend.apply(this, a);
    };

    const origFetch = window.fetch;
    window.fetch = (input, init) => {
      const m = String(init?.method || "GET").toUpperCase();
      const p = origFetch(input, init);
      if (m !== "GET") p.then((r) => r.ok && bump()).catch(() => {});
      return p;
    };

    return () => {
      clearTimeout(timer);
      proto.open = origOpen;
      proto.send = origSend;
      window.fetch = origFetch;
    };
  }, [popup]);

  const addSubSector = () => {
    if (!form.sector) {
      Swal.fire({ icon: "info", title: "Select a Sector first" });
      return;
    }
    openPopup("subSector");
  };

  const dd = (name) => ({
    options: withNA(opts[name]),
    onAdd: () => openPopup(name),
    ...bind(name),
  });

  const setFacility = (key, field, value) =>
    setForm((f) => ({
      ...f,
      facilities: {
        ...f.facilities,
        [key]: { ...f.facilities[key], [field]: value },
      },
    }));

  const toggleMode = (mode, checked) =>
    setForm((f) => {
      if (mode === "All Mode")
        return { ...f, trainingMode: checked ? [...TRAINING_MODES] : [] };
      const next = checked
        ? [...f.trainingMode, mode]
        : f.trainingMode.filter((m) => m !== mode && m !== "All Mode");
      return { ...f, trainingMode: next };
    });

  const addRow = (name, row) =>
    setForm((f) => ({
      ...f,
      [name]: [...f[name], { id: Date.now(), ...row }],
    }));
  const updateRow = (name, rowId, field, value) =>
    setForm((f) => ({
      ...f,
      [name]: f[name].map((r) =>
        r.id === rowId ? { ...r, [field]: value } : r,
      ),
    }));
  // Update several fields of one row at once (e.g. item name + its ID)
  const patchRow = (name, rowId, patch) =>
    setForm((f) => ({
      ...f,
      [name]: f[name].map((r) => (r.id === rowId ? { ...r, ...patch } : r)),
    }));
  const removeRow = (name, rowId) =>
    setForm((f) => ({ ...f, [name]: f[name].filter((r) => r.id !== rowId) }));

  // Column definitions without the '+' button in header
  const qualColumns = useMemo(
    () => [
      {
        key: "action",
        header: "",
        width: "50px",
        sortable: false,
        excludeFromExport: true,
      },
      {
        key: "sn",
        header: "Sr. No.",
        width: "80px",
        sortable: false,
        className: "text-center",
        excludeFromExport: true,
      },
      {
        key: "qualification",
        header: "Qualification",
        className: "text-center",
      },
      {
        key: "mandatory",
        header: "Mandatory Criteria",
        className: "text-center",
      },
      {
        key: "experience",
        header: "Experience in Months",
        className: "text-center",
      },
      { key: "remark", header: "Remark", className: "text-center" },
    ],
    [],
  );

  const infraColumns = useMemo(
    () => [
      {
        key: "action",
        header: "",
        width: "50px",
        sortable: false,
        excludeFromExport: true,
      },
      {
        key: "sn",
        header: "Sr. No.",
        width: "80px",
        sortable: false,
        className: "text-center",
        excludeFromExport: true,
      },
      { key: "item", header: "Name of Item", className: "text-center" },
      {
        key: "requiredPerUnit",
        header: "Required per unit",
        className: "text-center",
      },
      {
        key: "remark",
        header: "Remark for Utilization",
        className: "text-center",
      },
      { key: "mandatory", header: "Mandatory", className: "text-center" },
      { key: "allied", header: "Allied Course Item", className: "text-center" },
      { key: "mou", header: "MoU Item", className: "text-center" },
    ],
    [],
  );

  const makeRenderCell =
    (name, { number = [], bool = [] } = {}) =>
    (item, col) => {
      if (col.key === "action")
        return <RemoveButton onClick={() => removeRow(name, item.id)} />;
      if (col.key === "sn") return undefined;
      if (bool.includes(col.key))
        return (
          <input
            type="checkbox"
            className="h-4 w-4 accent-blue-600"
            checked={!!item[col.key]}
            onChange={(e) =>
              updateRow(name, item.id, col.key, e.target.checked)
            }
          />
        );
      return (
        <input
          type={number.includes(col.key) ? "number" : "text"}
          min={number.includes(col.key) ? "0" : undefined}
          className={cellInput}
          value={item[col.key] ?? ""}
          onChange={(e) => updateRow(name, item.id, col.key, e.target.value)}
        />
      );
    };

  const renderQualCellBase = makeRenderCell("qualifications", {
    number: ["experience"],
    bool: ["mandatory"],
  });

  const renderQualCell = (item, col) => {
    if (col.key === "qualification" && qualList.length) {
      return (
        <SearchableSelect
          options={qualList}
          value={item.qualification}
          placeholder="Select qualification"
          invalid={badSelects.qual.includes(item.qualification)}
          onSelect={(o) =>
            patchRow("qualifications", item.id, {
              qualification: o.name,
              qualificationID: o.id,
            })
          }
        />
      );
    }
    return renderQualCellBase(item, col);
  };

  const baseInfraCell = makeRenderCell("infrastructure", {
    number: ["requiredPerUnit"],
    bool: ["mandatory", "allied", "mou"],
  });

  const renderInfraCell = (item, col) => {
    if (col.key === "item") {
      const takenIds = new Set(
        form.infrastructure
          .filter((r) => r.id !== item.id && r.nameofItemID != null)
          .map((r) => String(r.nameofItemID)),
      );
      const takenNames = new Set(
        form.infrastructure
          .filter((r) => r.id !== item.id && r.nameofItemID == null && r.item)
          .map((r) => r.item),
      );
      const available = itemList.filter(
        (o) => !takenIds.has(String(o.id)) && !takenNames.has(o.name),
      );

      return (
        <SearchableSelect
          options={available}
          value={item.item}
          invalid={badSelects.item.includes(item.item)}
          onSelect={(o) =>
            patchRow("infrastructure", item.id, {
              item: o.name,
              nameofItemID: o.id,
              category: o.raw?.Category ?? o.raw?.TrainingCategory ?? "",
              categoryID: o.raw?.CategoryID ?? o.raw?.TrainingCategoryID ?? 0,
              dsrItem: o.raw?.DsrItem ?? o.raw?.DSRItem ?? "",
            })
          }
        />
      );
    }
    if (col.key === "remark" && remarkList.length) {
      return (
        <SearchableSelect
          options={remarkList}
          value={item.remark}
          placeholder="Select remark"
          invalid={badSelects.remark.includes(item.remark)}
          onSelect={(o) =>
            patchRow("infrastructure", item.id, {
              remark: o.name,
              remarkID: o.id,
            })
          }
        />
      );
    }
    return baseInfraCell(item, col);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const missing = getMissing(form);
    if (missing.length) {
      setSubmitted(true);
      await Swal.fire({
        icon: "warning",
        title: "Please fill all required fields",
        confirmButtonText: "OK",
        returnFocus: false,
      });
      scrollToFirstMissing(missing);
      return;
    }

    try {
      setSaving(true);
      const ok = await onSave?.({ ...form, total });
      if (ok !== false) window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setForm(hydrate(baseline));
    setSubmitted(false);
  };

  if (isEdit && !baseline) {
    return (
      <div className="p-8 text-center text-gray-700">
        Course not found.{" "}
        <button
          type="button"
          onClick={onBack}
          className="text-blue-600 underline"
        >
          Back to Master Course
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-gray-100 font-[Poppins,sans-serif]">
      <main className="flex-1 p-2 sm:p-4">
        <div className="mx-auto max-w-[1600px]">
          <div
            className={`relative top-2 z-10 -mb-6 ml-3 inline-flex sm:ml-6 ${color} items-center gap-2 rounded-lg px-3 py-2 text-base font-semibold text-white shadow sm:text-lg`}
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
            >
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
            {isEdit ? "Edit Course" : "New Course"}
          </div>

          <form
            onSubmit={handleSubmit}
            className="rounded-lg bg-white pb-6 shadow-lg"
          >
            <div className="flex items-center justify-between gap-2 border-b border-gray-200 px-4 pb-3 pt-12 sm:px-6">
              <h2 className="text-lg font-medium text-gray-800 sm:text-xl">
                Course Details
              </h2>
              <div className="flex items-center gap-2">
                {/* {isEdit && (
                  <button
                    type="button"
                    onClick={handleView}
                    className={`${color} rounded px-3 py-1 text-sm text-white hover:opacity-90`}
                  >
                    View
                  </button>
                )} */}
                <button
                  type="button"
                  onClick={onBack}
                  className={`${color} rounded px-3 py-1 text-sm text-white hover:opacity-90`}
                >
                  Back to list
                </button>
              </div>
            </div>

            <div className="px-4 pt-6 sm:px-6">
              <div className="space-y-5">
                <div className={`${GRID} md:grid-cols-3`}>
                  {/* Changing Sector clears Sub Sector */}
                  <SelectInput
                    label="Sector"
                    required
                    {...dd("sector")}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        sector: e.target.value,
                        subSector: "",
                      }))
                    }
                  />

                  <SelectInput
                    label="Sub Sector"
                    required
                    placeholder={form.sector ? "Select" : "Select Sector first"}
                    options={withNA(subSectorOptions)}
                    onAdd={addSubSector}
                    {...bind("subSector")}
                  />
                  <SelectInput
                    label="Course Approved by"
                    required
                    {...dd("approvedBy")}
                  />
                  <TextInput
                    label="Course Code"
                    required
                    {...bind("courseCode")}
                  />
                  <SelectInput
                    label="Course Category"
                    required
                    {...dd("courseCategory")}
                  />
                  <SelectInput
                    label="Course Type"
                    required
                    {...dd("courseType")}
                  />
                </div>

                <TextInput
                  label="Course Name"
                  required
                  {...bind("courseName")}
                />
                <TextInput
                  label="Course Name Display"
                  required
                  {...bind("courseNameDisplay")}
                />

                <div className={`${GRID} md:grid-cols-3`}>
                  <TextInput
                    label="Max. batches per day"
                    required
                    type="number"
                    min="0"
                    {...bind("maxBatchesPerDay")}
                  />
                  <SelectInput
                    label="NSQF Level"
                    required
                    {...dd("nsqfLevel")}
                    value={String(form.nsqfLevel ?? "")}
                  />
                  <SelectInput
                    label="Training Fee Category"
                    required
                    {...dd("trainingFeeCategory")}
                  />
                  <TextInput
                    label="Minimum Age"
                    required
                    type="number"
                    min="0"
                    {...bind("minAge")}
                  />
                  <TextInput
                    label="Intake Per Unit"
                    required
                    type="number"
                    min="0"
                    {...bind("intakePerUnit")}
                  />
                </div>

                <div
                  data-field="trainingMode"
                  className={
                    invalid("trainingMode")
                      ? "rounded border border-red-500 p-2"
                      : ""
                  }
                >
                  <Label required>Training Mode</Label>
                  <div className="flex flex-wrap gap-x-8 gap-y-3 pt-1">
                    {TRAINING_MODES.map((m) => (
                      <label
                        key={m}
                        className="flex cursor-pointer items-center gap-2 text-[15px] text-gray-700"
                      >
                        <input
                          type="checkbox"
                          checked={form.trainingMode.includes(m)}
                          onChange={(e) => toggleMode(m, e.target.checked)}
                          className="h-5 w-5 rounded accent-blue-600"
                        />
                        {m}
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <Section title="Duration in Hours">
                <div className={`${GRID} grid-cols-2 md:grid-cols-5`}>
                  <TextInput
                    label="Theory"
                    required
                    type="number"
                    min="0"
                    {...bind("theory")}
                  />
                  <TextInput
                    label="Practical"
                    required
                    type="number"
                    min="0"
                    {...bind("practical")}
                  />
                  <TextInput
                    label="OJT Mandatory"
                    required
                    type="number"
                    min="0"
                    {...bind("ojtMandatory")}
                  />
                  <TextInput
                    label="OJT Optional"
                    type="number"
                    min="0"
                    {...bind("ojtOptional")}
                  />
                  <Field label="Total" required>
                    <input
                      readOnly
                      value={total}
                      className={`${inputCls} cursor-not-allowed bg-gray-200`}
                    />
                  </Field>
                </div>
              </Section>

              <Section title="Workshop">
                <div className={`${GRID} md:grid-cols-4`}>
                  <SelectInput
                    label="Floor Preference"
                    required
                    placeholder="-- Select --"
                    {...dd("floorPreference")}
                  />
                  <TextInput
                    label="Workshop in Sq. Meter"
                    required
                    type="number"
                    min="0"
                    {...bind("workshopArea")}
                  />
                </div>
              </Section>

              <Section title="Power Supply">
                <div className={`${GRID} md:grid-cols-4`}>
                  <SelectInput
                    label="Power Type"
                    required
                    placeholder="-- Select --"
                    {...dd("powerType")}
                  />
                  <TextInput
                    label="Power in KW"
                    required
                    type="number"
                    min="0"
                    {...bind("powerKw")}
                  />
                </div>
              </Section>

              <Section title="Training Facilities">
                {/* Mobile: one stacked card per facility. md+: the 4-column grid. */}
                <div className="pb-24 md:overflow-x-auto">
                  <div className="grid items-center gap-x-6 gap-y-3 md:min-w-[760px] md:grid-cols-[180px_1fr_1fr_1fr]">
                    {[
                      "Facilities",
                      "Required Separately",
                      "Area in Sq. Meter",
                      "Utilization per Week in Hours",
                    ].map((h, i) => (
                      <div
                        key={h}
                        className="hidden text-sm font-semibold text-gray-800 md:block"
                      >
                        {h} {i > 0 && <span className="text-red-600">*</span>}
                      </div>
                    ))}

                    {FACILITY_KEYS.map(({ key, label }) => {
                      const f = form.facilities[key];
                      const mLabel = (t) => (
                        <span className="mb-1 block text-xs font-medium text-gray-500 md:hidden">
                          {t}
                        </span>
                      );
                      return (
                        <div
                          key={key}
                          className="block space-y-3 rounded border border-gray-200 p-3 md:contents md:space-y-0 md:border-0 md:p-0"
                        >
                          <div className="text-[13px] font-medium text-blue-700">
                            {label} <span className="text-red-600">*</span>
                          </div>
                          <div>
                            {mLabel("Required Separately")}
                            <Dropdown
                              data-field={`facilities.${key}.required`}
                              data-invalid={invalid(
                                `facilities.${key}.required`,
                              )}
                              placeholder="-- Select --"
                              options={["Yes", "No"]}
                              value={f.required}
                              onChange={(e) =>
                                setFacility(key, "required", e.target.value)
                              }
                            />
                          </div>
                          <div>
                            {mLabel("Area in Sq. Meter")}
                            <input
                              type="number"
                              min="0"
                              className={inputCls}
                              data-field={`facilities.${key}.area`}
                              data-invalid={invalid(`facilities.${key}.area`)}
                              value={f.area}
                              onChange={(e) =>
                                setFacility(key, "area", e.target.value)
                              }
                            />
                          </div>
                          <div>
                            {mLabel("Utilization per Week in Hours")}
                            <input
                              type="number"
                              min="0"
                              className={inputCls}
                              data-field={`facilities.${key}.utilization`}
                              data-invalid={invalid(
                                `facilities.${key}.utilization`,
                              )}
                              value={f.utilization}
                              onChange={(e) =>
                                setFacility(key, "utilization", e.target.value)
                              }
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </Section>

              <Section title="Approval Fees per Unit in Rs.">
                <div className="space-y-5">
                  <div className={`${GRID} md:grid-cols-3`}>
                    <TextInput
                      label="Inspection Fees"
                      required
                      type="number"
                      min="0"
                      {...bind("inspectionFees")}
                    />
                    <TextInput
                      label="Security Deposit"
                      required
                      type="number"
                      min="0"
                      {...bind("securityDeposit")}
                    />
                    <TextInput
                      label="Renewal Fees (for 3 Years)"
                      required
                      type="number"
                      min="0"
                      {...bind("renewalFees")}
                    />
                    <SelectInput
                      label="Approval Group"
                      required
                      {...dd("approvalGroup")}
                    />
                  </div>
                </div>
              </Section>

              <Section title="Admission and Certification">
                <div className={`${GRID} items-start md:grid-cols-3`}>
                  <TextInput
                    label="Admission Fees"
                    required
                    type="number"
                    min="0"
                    {...bind("admissionFees")}
                  />
                  <SelectInput
                    label="Type of Exam"
                    required
                    {...dd("examType")}
                  />
                  <TextInput
                    label="Examination/ Assessment Fees per Candidate"
                    required
                    type="number"
                    min="0"
                    {...bind("examFees")}
                  />
                </div>
              </Section>

              <Section title="Course Availability">
                <div className={`${GRID} items-start md:grid-cols-3`}>
                  <RadioGroupField
                    label="New Admission"
                    required
                    name="newAdmission"
                    value={form.newAdmission}
                    onChange={(val) => set("newAdmission", val)}
                  />
                  <RadioGroupField
                    label="Display on Portal"
                    required
                    name="displayOnPortal"
                    value={form.displayOnPortal}
                    onChange={(val) => set("displayOnPortal", val)}
                  />
                  <RadioGroupField
                    label="New Unit Application"
                    required
                    name="newUnitApplication"
                    value={form.newUnitApplication}
                    onChange={(val) => set("newUnitApplication", val)}
                  />
                </div>
              </Section>

              <Section title="Syllabus">
                <div className={`${GRID} items-start md:grid-cols-3`}>
                  <TextInput
                    label="Syllabus Version"
                    required
                    type="date"
                    {...bind("syllabusVersion")}
                  />
                  <UploadOrLink
                    name="modelCurriculum"
                    label="Model Curriculum"
                    info="Upload the model curriculum or provide a link"
                    value={form.modelCurriculum}
                    onChange={(v) => set("modelCurriculum", v)}
                  />
                  <UploadOrLink
                    name="qualificationPack"
                    label="Qualification Pack"
                    info="Upload the qualification pack or provide a link"
                    value={form.qualificationPack}
                    onChange={(v) => set("qualificationPack", v)}
                  />
                </div>
              </Section>

              <Section
                title="Minimum Entry Qualification"
                action={
                  <button
                    type="button"
                    onClick={() =>
                      addRow("qualifications", {
                        qualification: "",
                        qualificationID: undefined,
                        mandatory: false,
                        experience: "",
                        remark: "",
                      })
                    }
                    className="rounded bg-blue-600 px-3 py-1 text-xs font-semibold text-white transition hover:bg-blue-700"
                  >
                    + Add Qualification
                  </button>
                }
              >
                <div className={`${TABLE_WRAP_CLS} [&_table]:!min-w-[720px]`}>
                  <FilteredTableComponent
                    data={form.qualifications}
                    columns={qualColumns}
                    renderCell={renderQualCell}
                    sortable={false}
                    maxHeight="none"
                    minTableWidth="100%"
                    tableId="qualifications-table"
                    showExport={false}
                    exportFileName="minimum_entry_qualification"
                    emptyStateMessage="No Qualification Added"
                  />
                </div>
              </Section>

              <Section
                title="Training Infrastructure"
                action={
                  <button
                    type="button"
                    onClick={() =>
                      addRow("infrastructure", {
                        item: "",
                        nameofItemID: undefined,
                        requiredPerUnit: "",
                        remark: "",
                        remarkID: undefined,
                        mandatory: false,
                        allied: false,
                        mou: false,
                      })
                    }
                    className="rounded bg-blue-600 px-3 py-1 text-xs font-semibold text-white transition hover:bg-blue-700"
                  >
                    + Add Item
                  </button>
                }
              >
                <div className={`${TABLE_WRAP_CLS} [&_table]:!min-w-[920px]`}>
                  <FilteredTableComponent
                    data={form.infrastructure}
                    columns={infraColumns}
                    renderCell={renderInfraCell}
                    sortable={false}
                    maxHeight="none"
                    minTableWidth="100%"
                    tableId="infrastructure-table"
                    showExport={false}
                    exportFileName="training_infrastructure"
                    emptyStateMessage="No Training Infrastructure Added"
                  />
                </div>
              </Section>
            </div>

            <div className="mt-8 flex justify-end gap-4 border-t border-gray-200 px-4 pt-5 sm:px-6">
              <button
                type="submit"
                disabled={saving}
                className="rounded bg-green-700 px-5 py-2 text-sm font-medium text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? "Saving…" : isEdit ? "Update" : "Save"}
              </button>
              <button
                type="button"
                onClick={handleReset}
                disabled={saving}
                className="rounded bg-red-500 px-5 py-2 text-sm font-medium text-white hover:bg-red-600 disabled:opacity-60"
              >
                Reset
              </button>
            </div>
          </form>
        </div>
      </main>

      <footer className={`${color} px-2 py-2 text-center text-sm text-white`}>
        © Maharashtra State Board of Skill, Vocational Education and Training.
        All Rights Reserved.
      </footer>

      {/* "+" popup: the master page is rendered inside a modal */}
      {popup &&
        ADD_PAGES[popup.name] &&
        (() => {
          const { title, Page, route } = ADD_PAGES[popup.name];
          return (
            <Modal title={title} onClose={closeAndRefresh}>
              {/* Must come BEFORE the page so its effect runs first */}
              <PopupGuard route={route} />
              <div
                // Back / Close buttons of the master page only close the popup
                onClickCapture={(e) => {
                  const btn = e.target.closest?.("button, a");
                  const t = (btn?.textContent || "").trim().toLowerCase();
                  if (btn && (t === "close" || t === "back")) {
                    e.preventDefault();
                    e.stopPropagation();
                    closeAndRefresh();
                  }
                }}
              >
                <NavigationContext.Provider value={popupNavCtx}>
                  <LocationContext.Provider value={popupLocCtx}>
                    <Page
                      isPopup
                      {...popup.props}
                      onSaved={handlePopupSaved}
                      onClose={closeAndRefresh}
                    />
                  </LocationContext.Provider>
                </NavigationContext.Provider>
              </div>
            </Modal>
          );
        })()}
    </div>
  );
}
