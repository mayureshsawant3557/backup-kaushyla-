import { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Routes,
  Route,
  useNavigate,
  useLocation,
  useParams,
} from "react-router-dom";
import Swal from "sweetalert2";
import agent from "../../../lib/api/agent";
import {
  GetMasterCourses,
  GetCourseByID,
  GetMasterTableList,
  GetMasterSubSector,
  GetMasterCourseType,
  GetMasterFloorPreferences,
} from "../../../Endpoints_All/CMS/Courseendpoints";
import FilteredTableComponent from "../../../Component/formcomponent/FilteredTableComponent";
import * as Endpoints from "../../../Endpoints_All/CMS/Courseendpoints";
import NewCourse from "./NewCourse";
import { ThemeContext } from "../../../Component/Context/ThemeContext";

const NAVY = "#002060";

const FACILITY_KEYS = [
  { key: "classRoom", label: "Class Room" },
  { key: "drawingHall", label: "Drawing Hall" },
  { key: "computerLab", label: "Computer Lab" },
  { key: "agricultureLand", label: "Agriculture Land" },
  { key: "openGround", label: "Open Ground" },
];

// Columns that get the header filter dropdown (plain string / number fields only)
const FILTER_COLUMNS = [
  "sector",
  "subSector",
  "approvedBy",
  "courseCode",
  "courseCategory",
  "courseType",
  "courseName",
  "courseNameDisplay",
  "maxBatchesPerDay",
  "nsqfLevel",
  "trainingFeeCategory",
  "minAge",
  "intakePerUnit",
  "trainingModeText",
  "floorPreference",
  "powerType",
  "powerKw",
  "approvalGroup",
  "examType",
  "newAdmission",
  "displayOnPortal",
  "newUnitApplication",
  "itiShortTerm",
];

// Floor Preference values that must never appear in the dropdown
// (leftover test records in the master table). Compared in lower case.
const HIDDEN_FLOOR_PREFERENCES = ["test"];

// Extra width + horizontal padding so headers (with sort icon) and cell text never touch
const COL_GAP = 28;
const padW = (width) => `${parseInt(width, 10) + COL_GAP}px`;
const w = (width) => ({
  width: padW(width),
  className: "px-4 text-center align-middle",
});
const l = (width) => ({
  width: padW(width),
  className: "px-4 text-center align-middle",
});

/* ---------- SaveCourse helpers ---------- */

const readRaw = (k) => sessionStorage.getItem(k) ?? localStorage.getItem(k);
const readJSON = (k) => {
  try {
    return JSON.parse(readRaw(k));
  } catch {
    return null;
  }
};
const decodeJwt = (t) => {
  try {
    const p = t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(p));
  } catch {
    return null;
  }
};

// Logged-in user ID: direct key -> user object -> JWT claim
const getCreatedBy = () => {
  for (const k of [
    "UserID",
    "userId",
    "UserId",
    "userID",
    "LoginID",
    "loginId",
  ]) {
    const v = readRaw(k);
    if (v && v !== "null" && v !== "undefined") return String(v);
  }
  for (const k of [
    "userInfoAll",
    "userInfo",
    "user",
    "User",
    "userData",
    "UserData",
    "loginUser",
    "UserInfo",
    "auth",
  ]) {
    const o = readJSON(k);
    const v =
      o?.UserID ?? o?.userId ?? o?.userID ?? o?.UserId ?? o?.id ?? o?.Id;
    if (v != null) return String(v);
  }
  for (const k of ["token", "Token", "accessToken", "authToken", "jwt"]) {
    const c = decodeJwt(readRaw(k) || "");
    const v =
      c?.UserID ??
      c?.userId ??
      c?.nameid ??
      c?.sub ??
      c?.[
        "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier"
      ];
    if (v != null) return String(v);
  }
  return "";
};

// Client IP (public IP, looked up once and cached). Better: read it in C# from HttpContext.
let ipCache;
const getClientIP = async () => {
  if (ipCache) return ipCache;
  try {
    const r = await fetch("https://api.ipify.org?format=json");
    ipCache = (await r.json()).ip;
  } catch {
    ipCache = "0.0.0.0";
  }
  return ipCache;
};

// Infra "Mandatory / Allied / MoU" are strings in the C# model. Change here if the SP wants "Yes"/"No".
const FLAG_YES = "1";
const FLAG_NO = "0";

// SyllabusVersion is a DateTime on the backend: send ISO "yyyy-MM-dd" or null, never ""
const toApiDate = (v) => {
  const s = String(v ?? "").trim();
  if (!s || s.startsWith("0001-01-01")) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/); // dd/mm/yyyy or dd-mm-yyyy
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(s); // "15-Mar-2024", "March 2024", etc.
  if (isNaN(d)) return null;
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

// C# DateTime property: send a full ISO date-time, e.g. "2026-10-05T00:00:00"
const toApiDateTime = (v) => {
  const d = toApiDate(v);
  return d ? `${d}T00:00:00` : null;
};

/* ---------- API row -> form shape ---------- */
const clean = (v) => (typeof v === "string" ? v.trim() : v);

// The backend sends -1 for "nothing selected" (SectorID: -1, PowerType: -1).
// Treat it as empty so it never shows up as "-1" in a dropdown.
const isSentinel = (v) => v === -1 || v === "-1" || v === "-";

const yn = (v) => {
  const s = String(v ?? "").trim();
  if (v === true || /^(y|yes|1|true)$/i.test(s)) return "Yes";
  if (v === false || /^(n|no|0|false)$/i.test(s)) return "No";
  return "";
};

const toArr = (v) => (Array.isArray(v) ? v : []);

// Real DB row ids are small numbers; temp ids (Date.now()) and "q0"/"i0" become 0
const rowId = (v) => (Number(v) > 0 && Number(v) < 1e9 ? Number(v) : 0);

const TRAINING_MODE_FLAGS = [
  ["TrainingModeConventional", "Conventional"],
  ["TrainingModeDualSystem", "Dual System"],
  ["TrainingModeBlended", "Blended"],
  ["TrainingModeOnline", "Online"],
  ["TrainingModeAllMode", "All Mode"],
];
const ALL_MODES = TRAINING_MODE_FLAGS.map(([, label]) => label);

const normText = (s) =>
  String(s)
    .replace(/[\s_-]/g, "")
    .toLowerCase();

const normKey = (s, mapKey) => {
  let k = String(s ?? "")
    .replace(/[\s_-]/g, "")
    .toUpperCase();
  if (mapKey === "nsqf") k = k.replace(/^LEVEL/, "");
  return k;
};

// Case-insensitive ID lookup in a master row, with fallbacks:
// exact idField -> "ID" / "Value" -> any column ending in "ID"
const pickId = (r, idField) => {
  const entries = Object.entries(r ?? {});
  const hit =
    entries.find(([k]) => k.toLowerCase() === String(idField).toLowerCase()) ??
    entries.find(([k]) => /^(id|value)$/i.test(k)) ??
    entries.find(([k]) => /id$/i.test(k));
  return hit?.[1];
};

// Training Mode can arrive as separate flags (TrainingModeX / X) OR as one
// comma separated string ("Conventional, Blended").
const parseTrainingModes = (get) => {
  let labels = TRAINING_MODE_FLAGS.filter(
    ([k]) => yn(get(k, k.replace("TrainingMode", ""))) === "Yes",
  ).map(([, label]) => label);

  if (!labels.length) {
    const raw = get("TrainingMode", "TrainingModes", "TrainingModeName");
    if (raw) {
      const parts = String(raw).split(/[,|;]/).map(normText);
      labels = ALL_MODES.filter((m) => parts.includes(normText(m)));
    }
  }
  return labels;
};

// Case-insensitive getter for a raw API row
const rowGetter = (row) => {
  const lc = Object.fromEntries(
    Object.entries(row ?? {}).map(([k, v]) => [k.toLowerCase(), v]),
  );
  return (...keys) => {
    for (const k of keys) {
      const v = clean(lc[k.toLowerCase()]);
      if (v !== undefined && v !== null && v !== "" && !isSentinel(v)) return v;
    }
    return undefined;
  };
};

// Property names below match the 3 result sets of MasterMgmt_GetCourseByID.
// (rowGetter is case-insensitive, so NameofItem / NameOfItem both work.)
const mapQualifications = (rows) =>
  toArr(rows).map((r, i) => {
    const g = rowGetter(r);
    return {
      id: g("QualificationRowID", "ID") ?? `q${i}`,
      qualification: g("Qualification", "QualificationName") ?? "",
      // The API sends MandatoryCriteria "NA" with MandatoryCriteriaID -1 when
      // nothing is selected (rowGetter drops -1), so only a real ID counts.
      mandatory:
        yn(g("Mandatory", "IsMandatory")) === "Yes" ||
        Number(g("MandatoryCriteriaID")) > 0,
      experience:
        g("ExperienceInMonth", "ExperienceInMonths", "Experience") ?? "",
      remark: g("Remark") ?? "",
      // kept only so Save can send them back unchanged
      qualificationID: g("QualificationID"),
      mandatoryCriteriaID: g("MandatoryCriteriaID"),
      mandatoryCriteria: g("MandatoryCriteria"),
    };
  });

const mapInfrastructure = (rows) =>
  toArr(rows).map((r, i) => {
    const g = rowGetter(r);
    return {
      id:
        g(
          "TraningInfrastructureRowID",
          "TrainingInfrastructureRowID",
          "ID",
          "InfrastructureID",
          "RowID",
        ) ?? `i${i}`,
      item: g("NameofItem", "ItemName", "Item") ?? "",
      requiredPerUnit: g("RequirePerunit", "RequiredPerUnit") ?? "",
      remark: g("RemarkforUtilization", "Remark") ?? "",
      mandatory: yn(g("Mandatory", "IsMandatory")) === "Yes",
      allied: yn(g("AlliedCourseItem", "Allied", "IsAllied")) === "Yes",
      mou: yn(g("MoUItem", "MouItem", "MoU", "IsMoU", "IsMou")) === "Yes",
      nameofItemID: g("NameofItemID"),
      category: g("Category"),
      categoryID: g("CategoryID"),
      dsrItem: g("DsrItem", "DSRItem"),
      remarkID: g("RemarkforUtilizationID"),
    };
  });

const normCourseType = (v) => {
  if (!v) return v;
  if (/^full\s*time$/i.test(String(v))) return "Full Time";
  if (/^part\s*time$/i.test(String(v))) return "Part Time";
  return v;
};

// [formField, apiIdKey, idMapKey, label]
// powerType now has an idMap ("powerType") filled from Master_PowerSupplyType.
const ID_FIELDS = [
  ["sector", "SectorID", "sector", "Sector"],
  ["subSector", "SubSectorID", "subSector", "Sub Sector"],
  ["approvedBy", "CourseApprovedByID", "approver", "Course Approved by"],
  ["courseCategory", "CourseCategoryID", "category", "Course Category"],
  ["courseType", "CourseTypeID", "courseType", "Course Type"],
  ["nsqfLevel", "NSQFLevelID", "nsqf", "NSQF Level"],
  ["trainingFeeCategory", "TrainingFeeID", "fee", "Training Fee Category"],
  [
    "floorPreference",
    "WorkshopFloorPreference",
    "floorPreference",
    "Floor Preference",
  ],
  ["powerType", "PowerType", "powerType", "Power Type"],
  ["approvalGroup", "ApprovalGroupID", "group", "Approval Group"],
  ["examType", "ExamTypeID", null, "Type of Exam"],
];

const mapCourse = (row, extras = {}) => {
  const get = rowGetter(row);

  const facility = (req, area, util) => ({
    required: yn(get(...req)),
    area: get(...area),
    utilization: get(...util),
  });

  const doc = (v) =>
    v ? { mode: /^https?:/i.test(v) ? "link" : "file", value: v } : undefined;

  const code = get("CourseCode");
  const nameDisplayRaw = get("CourseNameDisplay");
  const nameDisplay =
    nameDisplayRaw && code && String(nameDisplayRaw).endsWith(` (${code})`)
      ? String(nameDisplayRaw).slice(0, -` (${code})`.length)
      : nameDisplayRaw;

  const out = {
    id: get("CourseID", "CourseId", "ID", "Id"),
    sector: get("Sector"),
    subSector: get("SubSector"),
    approvedBy: get("CourseApprover", "CourseApprovedBy"),
    courseCode: code,
    courseCategory: get("CourseCategory", "CourseCategoryName"),
    courseType: normCourseType(get("CourseType")),
    courseName: get("CourseName"),
    courseNameDisplay: nameDisplay,
    maxBatchesPerDay: get("MaxBatchesPerDay", "MaxBatchPerDay"),
    nsqfLevel: get("NSQFLevel"),
    trainingFeeCategory: get("TrainingFee", "TrainingFeeCategory"),
    minAge: get("MinAge"),
    intakePerUnit: get("IntakePerUnit"),
    trainingMode: parseTrainingModes(get),

    theory: get("TheoryDuration", "Theory", "TheoryHours"),
    practical: get("PracticalDuration", "Practical", "PracticalHours"),
    ojtMandatory: get("OJTMandatoryDuration", "OJTMandatory"),
    ojtOptional: get("OJTOptionalDuration", "OJTOptional"),
    total: get("TotalDuration", "Total"),

    floorPreference: get("FloorPreference", "WorkshopFloorPreferenceDisplay"),
    workshopArea: get(
      "WorkshopSpaceInSqlMtr",
      "WorkshopSpaceRequired",
      "WorkshopArea",
    ),
    powerType: get("PowerTypeDisplay", "PowerType"),
    powerKw: get("PowerInKW", "PowerKW"),

    facilities: {
      classRoom: facility(
        ["SeparateClassRoom", "SeparateClassRoomRequired"],
        ["ClassRoomArea"],
        [
          "ClassRoomUtilizationInHoursPerWeek",
          "ClassUtilizationperweekinHours",
        ],
      ),
      drawingHall: facility(
        ["SeparateDrawingHallRequired"],
        ["DrawingRoomArea"],
        [
          "DrawingHallUtilizationInHoursPerWeek",
          "DrawingUtilizationperweekinHours",
        ],
      ),
      computerLab: facility(
        ["SeparateComputerLabRequired"],
        ["ComputerLabArea"],
        [
          "ComputerLabUtilizationInHoursPerWeek",
          "ComputerLabUtilizationperweekinHours",
        ],
      ),
      agricultureLand: facility(
        ["SeparateAgricultureLandRequired"],
        ["AgricultureLandArea"],
        ["AgricultureLandUtilizationperweekinHours"],
      ),
      openGround: facility(
        ["SeparateOpenGroundRequired"],
        ["OpenGroundArea"],
        ["OpenGroundUtilizationperweekinHours"],
      ),
    },

    inspectionFees: get("InspectionFees"),
    securityDeposit: get("SecurityDeposit"),
    renewalFees: get("RenewalFees"),
    approvalGroup: get("ApprovalGroupName"),

    admissionFees: get("AdmissionFees"),
    examType: get("ExamType"),
    examFees: get("ExamAssesmentFee"),

    newAdmission: yn(get("NewAdmission")),
    displayOnPortal: yn(get("DisplayonPortal")),
    newUnitApplication: yn(get("NewUnitApplication")),
    itiShortTerm: yn(get("ITIShortTerm", "ShortTermITI", "IsITIShortTerm")),

    syllabusVersion: (() => {
      const shown = get("SyllabusVersionDisplay");
      const raw = get("SyllabusVersion");
      const src =
        shown ??
        (raw && !String(raw).startsWith("0001-01-01") ? raw : undefined);
      if (!src) return undefined;
      return toApiDate(src) ?? src;
    })(),
    modelCurriculum: doc(get("ModelCurriculum", "ModelCurriculumUrl")),
    qualificationPack: doc(get("QualificationPack", "QualificationPackUrl")),

    qualifications: mapQualifications(extras.qualifications),
    infrastructure: mapInfrastructure(extras.infrastructure),
  };

  // Original name + ID of every dropdown, so Save can send the ID back
  out.origIds = Object.fromEntries(
    ID_FIELDS.map(([field, key]) => [
      field,
      { name: out[field], id: get(key) },
    ]),
  );
  return out;
};

// First array-valued property whose name matches the regex
const findList = (obj, re) => {
  if (!obj || Array.isArray(obj) || typeof obj !== "object") return undefined;
  const hit = Object.entries(obj).find(
    ([k, v]) => re.test(k) && Array.isArray(v),
  );
  return hit?.[1];
};

// Property (any type) whose name matches the regex, case-insensitive
const pickKey = (obj, re) => {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return undefined;
  return Object.entries(obj).find(([k]) => re.test(k))?.[1];
};

// Array, or a JSON string of an array -> array. Anything else -> [].
const asList = (v) => {
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return [];
    }
  }
  return Array.isArray(v) ? v : [];
};

const parseCourseResponse = (data) => {
  let d = data?.Data ?? data?.data ?? data;
  if (typeof d === "string") {
    try {
      d = JSON.parse(d);
    } catch {
      d = null;
    }
  }
  const obj = Array.isArray(d) ? d[0] : d;
  const row = Array.isArray(d) ? d[0] : (d?.Course?.[0] ?? d?.Table?.[0] ?? d);

  const extras = {
    // look inside Data first, then at the response root (next to Data)
    qualifications: asList(
      pickKey(obj, /^minimumentryqualification/i) ??
        findList(obj, /qualif/i) ??
        findList(data, /qualif/i) ??
        obj?.Table1,
    ),
    infrastructure: asList(
      pickKey(obj, /^traininginfrastructure/i) ??
        findList(obj, /infra/i) ??
        findList(data, /infra/i) ??
        obj?.Table2,
    ),
  };

  console.log("GetCourseByID table rows", {
    qualifications: extras.qualifications.length,
    infrastructure: extras.infrastructure.length,
  });

  return row && typeof row === "object" ? mapCourse(row, extras) : null;
};

const isEmpty = (v) =>
  v === undefined ||
  v === null ||
  v === "" ||
  (Array.isArray(v) && v.length === 0);

const isZero = (v) => v === 0 || v === "0";

const mergeCourse = (api, local) => {
  if (!api) return local;
  if (!local) return api;
  const out = { ...local };
  for (const [k, v] of Object.entries(api)) {
    if (k === "facilities") {
      out.facilities = Object.fromEntries(
        FACILITY_KEYS.map(({ key }) => [
          key,
          {
            ...(local.facilities?.[key] ?? {}),
            ...Object.fromEntries(
              Object.entries(v?.[key] ?? {}).filter(([, x]) => !isEmpty(x)),
            ),
          },
        ]),
      );
    } else if (!isEmpty(v)) {
      const localHasRealValue = !isEmpty(local[k]) && !isZero(local[k]);
      // backend default "0" must not wipe a real value from the list row
      if (isZero(v) && localHasRealValue) continue;
      out[k] = v;
    }
  }
  return out;
};

/* ---------- Icon buttons ---------- */
const AddIconButton = ({ onClick }) => (
  <button
    type="button"
    title="Add Course"
    onClick={onClick}
    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white text-xl font-bold leading-none shadow-md transition hover:scale-110 hover:bg-gray-100 active:scale-95"
    style={{ color: NAVY }}
  >
    +
  </button>
);

const EditIconButton = ({ onClick }) => (
  <button
    type="button"
    title="Edit"
    onClick={(e) => {
      e.stopPropagation();
      onClick?.(e);
    }}
    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition hover:scale-110 active:scale-95"
    style={{ backgroundColor: "#E8EEF9", color: NAVY }}
    onMouseEnter={(e) => {
      e.currentTarget.style.backgroundColor = NAVY;
      e.currentTarget.style.color = "#fff";
    }}
    onMouseLeave={(e) => {
      e.currentTarget.style.backgroundColor = "#E8EEF9";
      e.currentTarget.style.color = NAVY;
    }}
  >
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  </button>
);

/* ---------- Columns ---------- */
const buildColumns = (onAdd) => [
  {
    key: "actions",
    header: (
      <div className="flex justify-start pl-2">
        <AddIconButton onClick={onAdd} />
      </div>
    ),
    ...l("50px"),
  },
  // { key: "srNo", header: "Sr. No.", ...w("70px") },
  { key: "courseCode", header: "Course Code", ...w("130px") },
  { key: "courseNameDisplay", header: "Course Name ", ...l("240px") },
  { key: "sector", header: "Sector", ...l("170px") },
  { key: "subSector", header: "Sub Sector", ...l("170px") },
  { key: "approvedBy", header: "Course Approved by", ...l("180px") },

  // { key: "courseCategory", header: "Course Category", ...l("170px") },
  { key: "courseType", header: "Course Type", ...l("160px") },
  // { key: "courseName", header: "Course Name", ...l("240px") },

  { key: "maxBatchesPerDay", header: "Max. batches per day", ...w("150px") },
  { key: "nsqfLevel", header: "NSQF Level", ...w("120px") },
  {
    key: "trainingFeeCategory",
    header: "Training Fee Category",
    ...l("180px"),
  },
  { key: "minAge", header: "Minimum Age", ...w("130px") },
  { key: "intakePerUnit", header: "Intake Per Unit", ...w("130px") },
  { key: "trainingModeText", header: "Training Mode", ...l("220px") },

  { key: "theory", header: "Theory", ...w("110px") },
  { key: "practical", header: "Practical", ...w("110px") },
  { key: "ojtMandatory", header: "OJT Mandatory", ...w("140px") },
  { key: "ojtOptional", header: "OJT Optional", ...w("130px") },
  { key: "total", header: "Total", ...w("100px") },

  { key: "floorPreference", header: "Floor Preference", ...l("170px") },
  { key: "workshopArea", header: "Workshop in Sq. Meter", ...w("170px") },
  { key: "powerType", header: "Power Type", ...l("140px") },
  { key: "powerKw", header: "Power in KW", ...w("120px") },

  ...FACILITY_KEYS.map(({ key, label }) => ({
    key,
    header: `${label} (Req / Sq.m / Hrs)`,
    ...w("220px"),
  })),

  { key: "inspectionFees", header: "Inspection Fees", ...w("150px") },
  { key: "securityDeposit", header: "Security Deposit", ...w("160px") },
  { key: "renewalFees", header: "Renewal Fees (3 Years)", ...w("180px") },
  { key: "approvalGroup", header: "Approval Group", ...l("160px") },

  { key: "admissionFees", header: "Admission Fees", ...w("150px") },
  { key: "examType", header: "Type of Exam", ...l("170px") },
  { key: "examFees", header: "Exam / Assessment Fees", ...w("190px") },

  { key: "syllabusVersion", header: "Syllabus Version", ...w("150px") },
  { key: "modelCurriculum", header: "Model Curriculum", ...l("190px") },
  { key: "qualificationPack", header: "Qualification Pack", ...l("190px") },

  { key: "newAdmission", header: "New Admission", ...w("140px") },
  { key: "displayOnPortal", header: "Display on Portal", ...w("150px") },
  { key: "newUnitApplication", header: "New Unit Application", ...w("180px") },
  { key: "itiShortTerm", header: "ITI Short Term", ...w("150px") },
];

const dash = (v) => (v === undefined || v === null || v === "" ? "-" : v);

const fmtDate = (v) => {
  const iso = toApiDate(v);
  if (!iso) return dash(v);
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
};

const facilityText = (f) =>
  f ? `${dash(f.required)} / ${dash(f.area)} / ${dash(f.utilization)}` : "-";

const DocLink = ({ doc }) => {
  if (!doc?.value) return "-";
  return doc.mode === "link" ? (
    <a
      href={doc.value}
      target="_blank"
      rel="noreferrer"
      className="text-blue-600 underline"
    >
      Open link
    </a>
  ) : (
    doc.value
  );
};

/* ---------- Yes/No flags (saved via UpdateCourseDisplayAdmissionNewUnit) ---------- */
const flagNum = (v) => (v === "Yes" ? 1 : 0);

const buildRenderCell = (onEdit) => (item, column) => {
  const { key } = column;

  if (key === "actions") {
    return (
      <div className="flex justify-start pl-2" data-course-id={item.id}>
        <EditIconButton onClick={() => onEdit(item)} />
      </div>
    );
  }
  if (key === "trainingModeText") {
    return dash(item.trainingModeText);
  }
  if (FACILITY_KEYS.some((f) => f.key === key)) {
    return facilityText(item.facilities?.[key]);
  }
  if (key === "syllabusVersion") {
    return fmtDate(item.syllabusVersion);
  }
  if (key === "modelCurriculum" || key === "qualificationPack") {
    return <DocLink doc={item[key]} />;
  }
  return undefined; // default rendering
};

const columnsWidth = (cols) =>
  `${cols.reduce((sum, c) => sum + parseInt(c.width, 10), 0) + 40}px`;

/* ---------- Dropdown options from master APIs ---------- */
const pickText = (r, textField) => {
  const direct = r?.[textField] ?? r?.Text ?? r?.text;
  if (direct != null) return String(direct);
  // Unknown column name: use the first string column that is not an ID/value
  const hit = Object.entries(r ?? {}).find(
    ([k, v]) => typeof v === "string" && !/(id|value)$/i.test(k),
  );
  return hit ? hit[1] : "";
};

const parseOptions = (data, textField) => {
  const rows = Array.isArray(data) ? data : [];
  const texts = rows
    .map((r) => pickText(r, textField).trim())
    .filter((t) => t && !/^-*\s*select/i.test(t));
  return [...new Set(texts)];
};

// Sector rows keep their ID so sub sectors can be linked to them
const parseSectorRows = (data) =>
  (Array.isArray(data) ? data : [])
    .map((r) => ({
      id: String(pickId(r, "SectorID") ?? "").trim(),
      name: String(r?.Sector ?? r?.Text ?? r?.text ?? "").trim(),
    }))
    .filter((s) => s.name && !/^-*\s*select/i.test(s.name));

const parseItemRows = (data, idField, textField) => {
  const seen = new Set();
  return (Array.isArray(data) ? data : [])
    .map((r) => ({
      id: pickId(r, idField),
      name: pickText(r, textField).trim(),
      raw: r,
    }))
    .filter(
      (o) =>
        o.name &&
        o.id != null &&
        !/^-*\s*select/i.test(o.name) &&
        !seen.has(o.id) &&
        seen.add(o.id),
    );
};

/* ---------- Caches (module level: survive leaving and re-opening the page) ---------- */

// Last loaded course list (cleared on full browser reload)
let coursesCache = null;

// Master dropdown lists: fetched once, reused on every visit.
// Pass fresh = true to skip the cache (e.g. after a "+" popup saved a record).
const masterCache = new Map();

// At most MAX_PARALLEL master requests run at once; the rest wait in a queue.
// (Firing ~12 at once made the API time out after ~20 s with HTTP 500.)
const MAX_PARALLEL = 3;
let activeMaster = 0;
const masterQueue = [];
const runLimited = (fn) =>
  new Promise((resolve, reject) => {
    const task = () => {
      activeMaster++;
      fn()
        .then(resolve, reject)
        .finally(() => {
          activeMaster--;
          masterQueue.shift()?.();
        });
    };
    if (activeMaster < MAX_PARALLEL) task();
    else masterQueue.push(task);
  });

// One retry after a short pause (covers a temporary 500 / timeout)
const withRetry = async (fn) => {
  try {
    return await fn();
  } catch {
    await new Promise((r) => setTimeout(r, 800));
    return fn();
  }
};

const getMaster = (url, config, fresh = false) => {
  const key = url + JSON.stringify(config?.params ?? {});
  if (!fresh && masterCache.has(key)) return masterCache.get(key);
  const p = runLimited(() => withRetry(() => agent.get(url, config))).catch(
    (err) => {
      masterCache.delete(key); // never cache a failed request
      throw err;
    },
  );
  masterCache.set(key, p);
  return p;
};

function EditCourse({
  courses,
  listLoading,
  sectors,
  approvers,
  courseCategories,
  nsqfLevels,
  feeCategories,
  approvalGroups,
  powerTypes,
  floorPreferences,
  sectorList,
  itemList,
  qualList,
  remarkList,
  fetchSubSectors,
  onMasterChanged,
  onSave,
  onBack,
  badSelects,
}) {
  const { id } = useParams();
  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  // true when GetCourseByID failed and the form shows only the list row
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setCourse(null);
    setLoadFailed(false);

    (async () => {
      try {
        // GET {baseURL}/api/CourseDetails/GetCourseByID?CourseID={id}
        const res = await agent.get(GetCourseByID, {
          params: { CourseID: id },
        });
        if (cancelled) return;

        const status = String(res.data?.Status ?? "").toLowerCase();
        if (status && status !== "success") {
          throw new Error(res.data?.Message || `Status: ${res.data?.Status}`);
        }

        const parsed = parseCourseResponse(res.data);
        if (!parsed) throw new Error("Empty data from GetCourseByID");
        setCourse(parsed);
      } catch (err) {
        console.error("GetCourseByID failed", err);
        if (!cancelled) {
          setLoadFailed(true);
          Swal.fire({
            toast: true,
            position: "top-end",
            icon: "warning",
            title:
              "Full course data could not be loaded. Showing list data only; saving is disabled.",
            showConfirmButton: false,
            timer: 5000,
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading || (!course && listLoading)) {
    return <div className="p-8 text-center text-gray-700">Loading…</div>;
  }

  const localCourse = courses.find((c) => String(c.id) === String(id)) ?? null;
  const merged = mergeCourse(course, localCourse);

  // The list row has no IDs, qualifications or infrastructure. Saving from it
  // would overwrite real data, so block Save until the full record loads.
  const guardedSave = async () => {
    await Swal.fire({
      icon: "error",
      title: "Cannot save this course",
      text: "The full course data failed to load (server error from GetCourseByID). Saving now could overwrite existing data. Please fix the server error and reopen this course.",
    });
  };

  return (
    <NewCourse
      key={id}
      courses={courses}
      sectors={sectors}
      approvers={approvers}
      courseCategories={courseCategories}
      nsqfLevels={nsqfLevels}
      feeCategories={feeCategories}
      approvalGroups={approvalGroups}
      powerTypes={powerTypes}
      floorPreferences={floorPreferences}
      sectorList={sectorList}
      itemList={itemList}
      qualList={qualList}
      remarkList={remarkList}
      fetchSubSectors={fetchSubSectors}
      onMasterChanged={onMasterChanged}
      course={merged}
      onSave={loadFailed ? guardedSave : onSave}
      onBack={onBack}
      badSelects={badSelects}
    />
  );
}

// UpdateCourseDisplayAdmissionNewUnit updates ONE column per call
const FLAG_API_COLS = {
  newAdmission: "NewAdmission",
  displayOnPortal: "DisplayonPortal",
  newUnitApplication: "NewUnitApplication",
};

const postFlag = async (courseId, fieldKey, value, createdBy, ip) => {
  const res = await agent.post(
    Endpoints.UpdateCourseDisplayAdmissionNewUnit,
    null,
    {
      params: {
        CourseID: courseId,
        UpdateCol: FLAG_API_COLS[fieldKey],
        Value: flagNum(value),
        CreatedBy: createdBy,
        CreatedByIPAddress: ip,
      },
    },
  );
  const status = String(res.data?.Status ?? "").toLowerCase();
  if (status && status !== "success") {
    throw new Error(res.data?.Message || `Status: ${res.data?.Status}`);
  }
  const body = res.data?.Data ?? res.data;
  const first = Array.isArray(body) ? body[0] : body;
  const isOk = first?.IsOk ?? first?.isOk;
  if (isOk !== undefined && String(isOk).trim().toUpperCase() !== "Y") {
    throw new Error("The server could not update the course flags.");
  }
  return res;
};

/* ---------- Page ---------- */
export default function MasterCourse() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { color } = useContext(ThemeContext);

  const BASE = pathname
    .replace(/\/(new|edit\/[^/]+)\/?$/, "")
    .replace(/\/$/, "");

  const goBack = () => navigate(BASE);
  const openAdd = () => navigate(`${BASE}/new`);
  const lastEditedId = useRef(null);
  const openEdit = (course) => {
    lastEditedId.current = course.id;
    navigate(`${BASE}/edit/${course.id}`);
  };

  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  // Bumped when a "+" popup saved a new master record -> master dropdowns reload
  const [masterKey, setMasterKey] = useState(0);
  const onMasterChanged = () => setMasterKey((k) => k + 1);

  const [sectors, setSectors] = useState([]);
  const [sectorList, setSectorList] = useState([]);
  const [approvers, setApprovers] = useState([]);
  const [courseCategories, setCourseCategories] = useState([]);
  const [nsqfLevels, setNsqfLevels] = useState([]);
  const [feeCategories, setFeeCategories] = useState([]);
  const [approvalGroups, setApprovalGroups] = useState([]);
  const [powerTypes, setPowerTypes] = useState([]);
  const [floorPreferences, setFloorPreferences] = useState([]);
  const [itemList, setItemList] = useState([]);
  const [qualList, setQualList] = useState([]);
  const [remarkList, setRemarkList] = useState([]);

  // Values that failed the "pick from dropdown" check -> red box in NewCourse
  const [badSelects, setBadSelects] = useState({
    qual: [],
    item: [],
    remark: [],
  });

  const tableData = useMemo(
    () =>
      courses.map((c, i) => ({
        ...c,
        srNo: i + 1,
        trainingModeText: Array.isArray(c.trainingMode)
          ? c.trainingMode.join(", ")
          : "",
      })),
    [courses],
  );

  // Keys are normKey(name, mapKey). Course Type has fixed IDs.
  const idMaps = useRef({ courseType: { FULLTIME: 1, PARTTIME: 2 } });
  const rememberIds = (mapKey, data, idField, textField) => {
    const map = {};
    (Array.isArray(data) ? data : []).forEach((r) => {
      const text = pickText(r, textField).trim();
      const id = pickId(r, idField);
      if (text && id != null && !/^-*\s*select/i.test(text))
        map[normKey(text, mapKey)] = id;
    });
    idMaps.current[mapKey] = { ...(idMaps.current[mapKey] ?? {}), ...map };
  };

  const buildPayload = (f) => {
    const unresolved = [];
    const ids = {};

    const idFromCourses = (field, mapKey, name) => {
      for (const c of courses) {
        const o = c.origIds?.[field];
        if (o?.id != null && normKey(o.name, mapKey) === name) return o.id;
      }
      return undefined;
    };

    ID_FIELDS.forEach(([field, key, mapKey, label]) => {
      const name = normKey(f[field], mapKey);
      const orig = f.origIds?.[field];
      let id;
      if (orig?.id != null && normKey(orig.name, mapKey) === name) {
        id = orig.id;
      } else if (name === "NA") {
        id = orig?.id ?? 0;
      } else {
        id =
          (mapKey ? idMaps.current[mapKey]?.[name] : undefined) ??
          idFromCourses(field, mapKey, name);
      }
      if (id === undefined) unresolved.push(label);
      ids[key] = id;
    });

    const n = (v) =>
      v === "" || v == null || isNaN(Number(v)) ? 0 : Number(v);
    const b = (v) => (v === "Yes" ? 1 : 0);
    const url = (d) => (/^https?:/i.test(d?.value ?? "") ? d.value : "");
    const fac = (k) => f.facilities?.[k] ?? {};
    const modes = f.trainingMode ?? [];
    const has = (m) => (modes.includes(m) ? 1 : 0);

    const str = (v) => (v == null ? "" : String(v));

    const byName = (list) =>
      Object.fromEntries(list.map((o) => [o.name.trim().toUpperCase(), o.id]));
    const itemIdByName = byName(itemList);
    const qualIdByName = byName(qualList);
    const remarkIdByName = byName(remarkList);
    const key = (v) =>
      String(v ?? "")
        .trim()
        .toUpperCase();

    const payload = {
      ...ids,

      Sector: str(f.sector),
      SubSector: str(f.subSector),
      CourseApprovedBy: str(f.approvedBy),
      CourseType: str(f.courseType),
      CourseCategory: str(f.courseCategory),
      NSQFLevel: str(f.nsqfLevel),
      TrainingFeeCategory: str(f.trainingFeeCategory),
      TrainingMode: modes.join(", "),
      Duration: str(n(f.total)),
      Hours: str(n(f.total)),
      TheoryDurationDisplay: str(f.theory),
      PracticalDurationDisplay: str(f.practical),
      OJTMandatoryDurationDisplay: str(f.ojtMandatory),
      OJTOptionalDurationDisplay: str(f.ojtOptional),
      TotalDurationDisplay: str(n(f.total)),
      WorkshopFloorPreferenceDisplay: str(f.floorPreference),
      PowerTypeDisplay: str(f.powerType),
      SyllabusVersionDisplay: toApiDate(f.syllabusVersion)
        ? fmtDate(f.syllabusVersion)
        : "",
      BoardCoursesDurationUnit: "",
      TheoryBoardDurationunitDisplay: "",
      PracticalBoardDurationunitDisplay: "",
      OJTMandatoryBoardDurationunitDisplay: "",
      OJTOptionalBoardDurationunitDisplay: "",
      TotalBoardDurationunitDisplay: "",
      CourseID: f.id ?? 0,
      CourseName: f.courseName,
      CourseCode: f.courseCode,
      CourseNameDisplay: f.courseNameDisplay,
      TrainingModeConventional: has("Conventional"),
      TrainingModeDualSystem: has("Dual System"),
      TrainingModeBlended: has("Blended"),
      TrainingModeOnline: has("Online"),
      TrainingModeAllMode: has("All Mode"),
      MaxBatchPerDay: str(n(f.maxBatchesPerDay)), // string in C#
      MinAge: n(f.minAge),
      IntakePerUnit: n(f.intakePerUnit),
      TheoryDuration: n(f.theory),
      PracticalDuration: n(f.practical),
      OJTMandatoryDuration: n(f.ojtMandatory),
      OJTOptionalDuration: n(f.ojtOptional),
      TotalDuration: n(f.total),
      WorkshopSpaceRequired: n(f.workshopArea),
      PowerInKW: n(f.powerKw),
      SeparateClassRoomRequired: b(fac("classRoom").required),
      ClassRoomArea: n(fac("classRoom").area),
      ClassUtilizationperweekinHours: n(fac("classRoom").utilization),
      SeparateDrawingHallRequired: b(fac("drawingHall").required),
      DrawingRoomArea: n(fac("drawingHall").area),
      DrawingUtilizationperweekinHours: n(fac("drawingHall").utilization),
      SeparateComputerLabRequired: b(fac("computerLab").required),
      ComputerLabArea: n(fac("computerLab").area),
      ComputerLabUtilizationperweekinHours: n(fac("computerLab").utilization),
      SeparateAgricultureLandRequired: b(fac("agricultureLand").required),
      AgricultureLandArea: n(fac("agricultureLand").area),
      AgricultureLandUtilizationperweekinHours: n(
        fac("agricultureLand").utilization,
      ),
      SeparateOpenGroundRequired: b(fac("openGround").required),
      OpenGroundArea: n(fac("openGround").area),
      OpenGroundUtilizationperweekinHours: n(fac("openGround").utilization),
      InspectionFees: n(f.inspectionFees),
      SecurityDeposit: n(f.securityDeposit),
      RenewalFees: n(f.renewalFees),
      AdmissionFees: n(f.admissionFees),
      ExamAssesmentFee: n(f.examFees),
      NewAdmission: b(f.newAdmission),
      DisplayonPortal: b(f.displayOnPortal),
      NewUnitApplication: b(f.newUnitApplication),

      SyllabusVersion: toApiDateTime(f.syllabusVersion),
      ModelCurriculumUrl: url(f.modelCurriculum),
      QualificationPackUrl: url(f.qualificationPack),

      MinimumEntryQualificationEntity: (f.qualifications ?? [])
        .filter((q) => String(q.qualification ?? "").trim())
        .map((q) => ({
          CourseID: f.id ?? 0,
          QualificationRowID: rowId(q.id),
          QualificationID:
            q.qualificationID ?? qualIdByName[key(q.qualification)] ?? 0,
          Qualification: q.qualification ?? "",
          // the API uses -1 for "no mandatory criteria"
          MandatoryCriteriaID: q.mandatory
            ? Number(q.mandatoryCriteriaID) > 0
              ? Number(q.mandatoryCriteriaID)
              : 1
            : -1,
          MandatoryCriteria: q.mandatoryCriteria ?? "",
          ExperienceInMonth: str(q.experience), // string in C#
          Remark: q.remark ?? "",
        })),

      trainingInfrastructureEntities: (f.infrastructure ?? [])
        .filter((i) => String(i.item ?? "").trim())
        .map((i) => ({
          TraningInfrastructureRowID: rowId(i.id),
          CourseID: f.id ?? 0,
          NameofItem: i.item ?? "",
          NameofItemID: n(i.nameofItemID) || n(itemIdByName[key(i.item)]),
          Category: str(i.category),
          CategoryID: n(i.categoryID),
          RemarkforUtilization: i.remark ?? "",
          RemarkforUtilizationID:
            n(i.remarkID) || n(remarkIdByName[key(i.remark)]),
          DSRItem: str(i.dsrItem),
          Mandatory: i.mandatory ? FLAG_YES : FLAG_NO,
          AlliedCourseItem: i.allied ? FLAG_YES : FLAG_NO,
          MoUItem: i.mou ? FLAG_YES : FLAG_NO,
          RequirePerunit: str(i.requiredPerUnit), // string in C#
          IsActive: 1,
        })),
    };
    return { payload, unresolved };
  };

  // After a "+" popup save (masterKey > 0) every master list is fetched fresh.
  const fresh = masterKey > 0;

  // Sector dropdown options
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await getMaster(
          GetMasterTableList,
          {
            params: {
              TableName: "Master_Sector",
              DataValueField: "SectorID",
              DataTextField: "Sector",
              HasSelect: true,
              orderByText: "SectorID",
            },
          },
          fresh,
        );
        if (cancelled) return;
        const rows = res.data?.Data ?? res.data;
        setSectors(parseOptions(rows, "Sector"));
        setSectorList(parseSectorRows(rows));
        rememberIds("sector", rows, "SectorID", "Sector");
      } catch (err) {
        console.error("GetMasterTableList (sector) failed", err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masterKey]);

  // Course Approved by dropdown options
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await getMaster(
          GetMasterTableList,
          {
            params: {
              TableName: "Master_CourseApprover",
              DataValueField: "CourseApproverID",
              DataTextField: "CourseApprover",
              HasSelect: true,
              orderByText: "CourseApproverID",
            },
          },
          fresh,
        );
        if (cancelled) return;
        const rows = res.data?.Data ?? res.data;
        setApprovers(parseOptions(rows, "CourseApprover"));
        rememberIds("approver", rows, "CourseApproverID", "CourseApprover");
      } catch (err) {
        console.error("GetMasterTableList (approver) failed", err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masterKey]);

  // Course Category dropdown options
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await getMaster(GetMasterCourseType, undefined, fresh);
        if (cancelled) return;
        const rows = res.data?.Data ?? res.data;
        setCourseCategories(parseOptions(rows, "CourseType"));
        rememberIds("category", rows, "CourseTypeID", "CourseType");
      } catch (err) {
        console.error("GetMasterCourseType failed", err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masterKey]);

  // NSQF Level dropdown options
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await getMaster(
          GetMasterTableList,
          {
            params: {
              TableName: "Master_NSQFLevel",
              DataValueField: "ID",
              DataTextField: "NSQFLEVEL",
              HasSelect: true,
              orderByText: "ID",
            },
          },
          fresh,
        );
        if (cancelled) return;
        const rows = res.data?.Data ?? res.data;
        setNsqfLevels(parseOptions(rows, "NSQFLEVEL"));
        rememberIds("nsqf", rows, "ID", "NSQFLEVEL");
      } catch (err) {
        console.error("GetMasterTableList (NSQF) failed", err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masterKey]);

  // Training Fee Category dropdown options
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await getMaster(
          GetMasterTableList,
          {
            params: {
              TableName: "Master_TrainingFeeCategory",
              DataValueField: "ID",
              DataTextField: "TrainingFeeCategory",
              HasSelect: true,
              orderByText: "ID",
            },
          },
          fresh,
        );
        if (cancelled) return;
        const rows = res.data?.Data ?? res.data;
        setFeeCategories(parseOptions(rows, "TrainingFeeCategory"));
        rememberIds("fee", rows, "ID", "TrainingFeeCategory");
      } catch (err) {
        console.error("GetMasterTableList (fee category) failed", err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masterKey]);

  // Approval Group dropdown options
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await getMaster(
          GetMasterTableList,
          {
            params: {
              TableName: "Master_ApprovalGroup",
              DataValueField: "ID",
              DataTextField: "ApprovalGroupName",
              HasSelect: false,
              orderByText: "ID",
            },
          },
          fresh,
        );
        if (cancelled) return;
        const rows = res.data?.Data ?? res.data;
        setApprovalGroups(parseOptions(rows, "ApprovalGroupName"));
        rememberIds("group", rows, "ID", "ApprovalGroupName");
      } catch (err) {
        console.error("GetMasterTableList (approval group) failed", err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masterKey]);

  // Power Type dropdown options
  // GET /Base/GetMasterTableList?TableName=Master_PowerSupplyType&DataValueField=ID
  //     &DataTextField=PowerSupplyTypeName&HasSelect=true&ParentField=IsActive
  //     &ParentFieldValue=1&orderByText=ID
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await getMaster(
          GetMasterTableList,
          {
            params: {
              TableName: "Master_PowerSupplyType",
              DataValueField: "ID",
              DataTextField: "PowerSupplyTypeName",
              HasSelect: true,
              ParentField: "IsActive",
              ParentFieldValue: 1,
              orderByText: "ID",
            },
          },
          fresh,
        );
        if (cancelled) return;
        const rows = res.data?.Data ?? res.data;
        setPowerTypes(parseOptions(rows, "PowerSupplyTypeName"));
        rememberIds("powerType", rows, "ID", "PowerSupplyTypeName");
      } catch (err) {
        console.error("GetMasterTableList (power type) failed", err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masterKey]);

  // Floor Preference dropdown options
  // GET {baseURL}/api/Master/GetMasterFloorPreferences
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await getMaster(
          GetMasterFloorPreferences,
          undefined,
          fresh,
        );
        if (cancelled) return;
        const rows = res.data?.Data ?? res.data;
        // Hide leftover test records (see HIDDEN_FLOOR_PREFERENCES)
        setFloorPreferences(
          parseOptions(rows, "FloorPreference").filter(
            (v) => !HIDDEN_FLOOR_PREFERENCES.includes(v.trim().toLowerCase()),
          ),
        );
        rememberIds(
          "floorPreference",
          rows,
          "FloorPreferenceID",
          "FloorPreference",
        );
      } catch (err) {
        console.error("GetMasterFloorPreferences failed", err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masterKey]);

  // Name of Item (training infrastructure) options
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await getMaster(
          GetMasterTableList,
          {
            params: {
              TableName: "Master_TrainingNameofItem",
              DataValueField: "ID",
              DataTextField: "TrainingNameofItem",
              HasSelect: true,
              ParentField: "IsActive",
              ParentFieldValue: 1,
            },
          },
          fresh,
        );
        if (cancelled) return;
        const rows = res.data?.Data ?? res.data;
        setItemList(parseItemRows(rows, "ID", "TrainingNameofItem"));
      } catch (err) {
        console.error("GetMasterTableList (name of item) failed", err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masterKey]);

  // Qualification options
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await getMaster(
          GetMasterTableList,
          {
            params: {
              TableName: "Master_Qualification",
              DataValueField: "QualificationID",
              DataTextField: "Qualification",
              HasSelect: true,
              orderByText: "QualificationID",
            },
          },
          fresh,
        );
        if (cancelled) return;
        const rows = res.data?.Data ?? res.data;
        setQualList(parseItemRows(rows, "QualificationID", "Qualification"));
      } catch (err) {
        console.error("GetMasterTableList (qualification) failed", err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masterKey]);

  // Remark for Utilization options
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await getMaster(
          GetMasterTableList,
          {
            params: {
              TableName: "Master_TrainingRemarkforUtilization",
              DataValueField: "ID",
              DataTextField: "RemarkforUtilization",
              HasSelect: true,
              ParentField: "IsActive",
              ParentFieldValue: 1,
            },
          },
          fresh,
        );
        if (cancelled) return;
        const rows = res.data?.Data ?? res.data;
        setRemarkList(parseItemRows(rows, "ID", "RemarkforUtilization"));
      } catch (err) {
        console.error("GetMasterTableList (remark) failed", err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masterKey]);

  // Sub Sector options for a sector (also re-fetched by NewCourse after a popup save)
  const fetchSubSectors = async (sectorId) => {
    try {
      const res = await agent.get(GetMasterSubSector, {
        params: { SectorID: sectorId },
      });
      const rows = res.data?.Data ?? res.data;
      rememberIds("subSector", rows, "SubSectorID", "SubSector");
      return parseOptions(rows, "SubSector");
    } catch (err) {
      console.error("GetMasterSubSector failed", err);
      return [];
    }
  };

  // Course list: page 1 first (fast first paint), then pages in parallel.
  // The last result is cached, so coming back to the page is instant.
  useEffect(() => {
    let cancelled = false;

    const PAGE_SIZE = 500;
    const MAX_PAGES = 100;
    const CONCURRENCY = 4; // pages fetched at once after page 1

    // Show the last result instantly, refresh quietly in the background
    const hasCache = Boolean(coursesCache);
    if (hasCache && reloadKey === 0) {
      setCourses(coursesCache);
      setLoading(false);
    }

    const loadPage = async (page) => {
      const res = await agent.get(GetMasterCourses, {
        params: {
          CourseID: -1,
          CourseCode: -1,
          PageNumber: page,
          PageSize: PAGE_SIZE,
        },
      });
      return res.data?.Status === "Success" ? (res.data.Data ?? []) : null;
    };

    const run = async () => {
      const seen = new Set();
      const all = [];

      // Map each row once; returns how many NEW rows were added
      const add = (rows) => {
        let added = 0;
        for (const row of rows) {
          const c = mapCourse(row);
          if (c.id != null) {
            if (seen.has(c.id)) continue; // backend ignored paging
            seen.add(c.id);
          }
          all.push(c);
          added++;
        }
        return added;
      };

      try {
        let page = 1;
        let done = false;

        while (!done && page <= MAX_PAGES) {
          const pages = Array.from(
            { length: page === 1 ? 1 : CONCURRENCY },
            (_, i) => page + i,
          );
          const results = await Promise.all(pages.map(loadPage));
          if (cancelled) return;

          for (const rows of results) {
            if (!rows?.length || add(rows) === 0 || rows.length < PAGE_SIZE) {
              done = true; // empty, duplicate, or last page
              break;
            }
          }

          // No cache: show rows as they arrive. With a cache: swap at the end.
          if (!hasCache || reloadKey > 0) setCourses([...all]);
          if (page === 1) setLoading(false); // table visible after first page
          page += pages.length;
        }

        coursesCache = [...all];
        if (!cancelled) setCourses(coursesCache);
      } catch (err) {
        console.error("GetMasterCourses failed", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    // Opened straight on a form page (first load only): let GetCourseByID go first
    const onFormPage = /\/(new|edit\/[^/]+)\/?$/.test(pathname);
    const t = setTimeout(run, onFormPage && reloadKey === 0 ? 1500 : 0);

    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  const handleSave = async (saved) => {
    const endpoint = Endpoints.SaveCourse;
    if (!endpoint) {
      Swal.fire({
        icon: "error",
        title: "SaveCourse endpoint missing",
        text: "Export SaveCourse from Courseendpoints.js",
      });
      return;
    }

    const { payload, unresolved } = buildPayload(saved);
    if (unresolved.length) {
      // Never send a guessed ID to the server.
      // Console shows exactly which value / master map failed to match.
      console.warn("ID lookup failed for:", unresolved, {
        nsqfLevel: saved.nsqfLevel,
        nsqfMap: idMaps.current.nsqf,
        floorPreference: saved.floorPreference,
        floorMap: idMaps.current.floorPreference,
      });
      Swal.fire({
        icon: "error",
        title: "Could not find an ID for",
        text: unresolved.join(", "),
      });
      return;
    }

    const badQual = payload.MinimumEntryQualificationEntity.filter(
      (q) => !(Number(q.QualificationID) > 0),
    );
    const badItem = payload.trainingInfrastructureEntities.filter(
      (i) => !(Number(i.NameofItemID) > 0),
    );
    // Remark is only enforced once its master list has loaded
    const badRemark = remarkList.length
      ? payload.trainingInfrastructureEntities.filter(
          (i) => !(Number(i.RemarkforUtilizationID) > 0),
        )
      : [];
    if (badQual.length || badItem.length || badRemark.length) {
      await Swal.fire({
        icon: "error",
        title: "Select these from the dropdown list",
        text: [
          ...badQual.map((q) => `Qualification: ${q.Qualification}`),
          ...badItem.map((i) => `Item: ${i.NameofItem}`),
          ...badRemark.map((i) => `Remark for Utilization: ${i.NameofItem}`),
        ].join("\n"),
      });

      // runs after the user clicks OK
      setBadSelects({
        qual: badQual.map((q) => q.Qualification),
        item: badItem.map((i) => i.NameofItem),
        remark: badRemark.map((i) => i.RemarkforUtilization),
      });
      return;
    }
    setBadSelects({ qual: [], item: [], remark: [] });

    const createdBy = getCreatedBy();
    if (!createdBy) {
      Swal.fire({
        icon: "error",
        title: "User not found",
        text: "Could not read the logged-in user ID. Please login again.",
      });
      return;
    }

    try {
      console.log("SaveCourse payload", payload);
      const ip = await getClientIP();
      const res = await agent.post(endpoint, payload, {
        params: {
          CreatedBy: createdBy,
          CreatedByIPAddress: ip,
        },
      });
      console.log("SaveCourse response", res.data);
      const status = String(res.data?.Status ?? "").toLowerCase();
      if (status && status !== "success") {
        throw new Error(res.data?.Message || `Status: ${res.data?.Status}`);
      }

      const body = res.data?.Data ?? res.data;
      const first = Array.isArray(body) ? body[0] : body;
      const isOk = first?.IsOk ?? first?.isOk;
      if (isOk !== undefined && String(isOk).trim().toUpperCase() !== "Y") {
        throw new Error(
          String(isOk).trim().toUpperCase() === "N"
            ? "The server could not save the course (see Log_ErrorDetails)."
            : String(isOk),
        );
      }

      // SaveCourse does not store the 3 flags (New Admission, Display on
      // Portal, New Unit Application), so send them to their own endpoint.
      const courseId =
        saved.id ?? first?.CourseID ?? first?.CourseId ?? first?.ID;
      if (courseId) {
        for (const k of Object.keys(FLAG_API_COLS)) {
          await postFlag(courseId, k, saved[k], createdBy, ip);
        }
      } else {
        console.warn(
          "No CourseID in SaveCourse response, flags not sent",
          res.data,
        );
      }

      Swal.fire({
        icon: "success",
        title: res.data?.Message || "Course saved",
        position: "center",
        showConfirmButton: false,
        timer: 2500,
      });

      // Drop the cached list so the reload below shows the saved course
      coursesCache = null;
      setReloadKey((k) => k + 1);
      // goBack();
    } catch (err) {
      const d = err?.response?.data ?? err;
      console.error("SaveCourse failed", err, payload);
      const fieldErrors = d?.errors
        ? Object.entries(d.errors)
            .map(([k, v]) => `${k}: ${[].concat(v).join(", ")}`)
            .join("\n")
        : "";
      Swal.fire({
        icon: "error",
        title: "Save failed",
        text: fieldErrors || d?.Message || d?.title || err?.message,
      });
    }
  };

  const columns = buildColumns(openAdd);
  useEffect(() => {
    const id = lastEditedId.current;
    const onList = !/\/(new|edit\/[^/]+)\/?$/.test(pathname);
    if (!id || !onList || loading || !courses.length) return;

    const t = setTimeout(() => {
      const tr = document
        .querySelector(`[data-course-id="${id}"]`)
        ?.closest("tr");
      if (!tr) return;
      lastEditedId.current = null;
      tr.scrollIntoView({ block: "center" });
      // tr.style.outline = `2px solid ${NAVY}`;
      tr.style.outlineOffset = "-2px";
      setTimeout(() => (tr.style.outline = ""), 2500);
    }, 150);

    return () => clearTimeout(t);
  }, [pathname, loading, courses]);

  return (
    <Routes>
      <Route
        index
        element={
          <div
            className="px-2 pt-8 pb-6 sm:px-6"
            style={{ fontFamily: "Poppins, sans-serif" }}
          >
            <div className="relative rounded-xl border border-gray-200 bg-white px-2 pb-5 pt-14 sm:px-5">
              <div
                className={`absolute -top-4 left-3 max-w-[calc(100%-1.5rem)] truncate rounded-md border border-gray-400 ${color} px-3 py-1 text-base font-semibold text-white shadow-md sm:left-5 sm:text-lg`}
              >
                Course List
              </div>

              <FilteredTableComponent
                data={tableData}
                columns={columns}
                filterColumns={FILTER_COLUMNS}
                renderCell={buildRenderCell(openEdit)}
                loading={loading}
                emptyStateMessage="No Course Added"
                minTableWidth={columnsWidth(columns)}
                maxHeight="500px"
                exportFileName="course_list"
              />
            </div>
          </div>
        }
      />
      <Route
        path="new"
        element={
          <NewCourse
            courses={courses}
            sectors={sectors}
            approvers={approvers}
            courseCategories={courseCategories}
            nsqfLevels={nsqfLevels}
            feeCategories={feeCategories}
            approvalGroups={approvalGroups}
            powerTypes={powerTypes}
            floorPreferences={floorPreferences}
            sectorList={sectorList}
            itemList={itemList}
            qualList={qualList}
            remarkList={remarkList}
            fetchSubSectors={fetchSubSectors}
            onMasterChanged={onMasterChanged}
            onSave={handleSave}
            onBack={goBack}
            badSelects={badSelects}
          />
        }
      />
      <Route
        path="edit/:id"
        element={
          <EditCourse
            courses={courses}
            listLoading={loading}
            sectors={sectors}
            approvers={approvers}
            courseCategories={courseCategories}
            nsqfLevels={nsqfLevels}
            feeCategories={feeCategories}
            approvalGroups={approvalGroups}
            powerTypes={powerTypes}
            floorPreferences={floorPreferences}
            sectorList={sectorList}
            itemList={itemList}
            qualList={qualList}
            remarkList={remarkList}
            fetchSubSectors={fetchSubSectors}
            onMasterChanged={onMasterChanged}
            onSave={handleSave}
            onBack={goBack}
            badSelects={badSelects}
          />
        }
      />
    </Routes>
  );
}
