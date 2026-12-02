import { useEffect, useMemo, useState, useRef, useContext } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import agent from "../../lib/api/agent";
import { SwalHelper } from "../../utils/swalHelper";
import { ThemeContext } from "../Context/ThemeContext";
import {
    FiLayers, FiCalendar, FiCreditCard, FiUsers, FiArrowLeft, FiX,
    FiSave, FiTrash2, FiInfo, FiChevronDown, FiCheck,
} from "react-icons/fi";
import {
    GetSTTSchoolBatchByBatchIDORUnitID, InsertOrUpdateSTTSchoolBatchDetails,
    DeleteSTTSchoolBatchDetails
} from "../../Endpoints_All/Institute/shortTermCourse";

const UNIT_BATCHES_ROUTE = "/ShortTermCourse/STTUnitBatches";
const RESERVATION_OPTIONS = [
    { value: "1", label: "General" },
    { value: "2", label: "Woman" },
    { value: "3", label: "PWD" },
];

const INSTRUCTOR_TYPE_OPTIONS = [
    { value: "1", label: "ITI Regular Instructor" },
    { value: "2", label: "ITI Contractual Instructor" },
    { value: "3", label: "ITI CHB Instructor" },
];

const SCHEME_OPTIONS = [
    { value: "1", label: "Self-finance" },
    { value: "2", label: "DPDC" },
    { value: "3", label: "PMKVY" },
    { value: "4", label: "ACKVK" },
    { value: "5", label: "PMGKVK" },
    { value: "6", label: "CSR" },
    { value: "7", label: "NA" },
    { value: "8", label: "DAKSH" },
];
const isNotFound = (error) =>
    (error?.status ?? error?.response?.status) === 404;

const norm = (s) =>
    String(s)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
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
const toInputDate = (value) => {
    if (!value) return "";
    const str = String(value);
    const dmy = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    const d = new Date(str);
    if (Number.isNaN(d.getTime())) return "";
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${mm}-${dd}`;
};

// yyyy-mm-dd -> dd/mm/yyyy for read-only display
const formatDate = (value) => {
    const iso = toInputDate(value);
    if (!iso) return "";
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
};

// today as yyyy-mm-dd (local time), to compare with the input-date strings
const todayInputDate = () => {
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${mm}-${dd}`;
};

// UTC milliseconds for y-m-d (setUTCFullYear keeps years below 100 as typed;
// Date.UTC would turn the year 20 into 1920)
const utcMs = (y, m, d) => {
    const dt = new Date(0);
    dt.setUTCFullYear(y, m - 1, d);
    return dt.getTime();
};

// yyyy-mm-dd + N days -> yyyy-mm-dd (UTC math, so no timezone/DST shifts)
const addDaysToInputDate = (iso, days) => {
    if (!iso) return "";
    const [y, m, d] = iso.split("-").map(Number);
    if (!y || !m || !d) return "";
    const dt = new Date(utcMs(y, m, d));
    dt.setUTCDate(dt.getUTCDate() + days);
    const yyyy = String(dt.getUTCFullYear()).padStart(4, "0");
    const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(dt.getUTCDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
};

// whole days from date a to date b (both yyyy-mm-dd); negative if b is earlier
const daysBetweenInputDates = (a, b) => {
    if (!a || !b) return 0;
    const [ay, am, ad] = a.split("-").map(Number);
    const [by, bm, bd] = b.split("-").map(Number);
    return Math.round((utcMs(by, bm, bd) - utcMs(ay, am, ad)) / 86400000);
};

// A date is "complete" once all 4 year digits are typed. While the year is being typed
// the browser reports 0002, 0020, 0202 ... and those must not move the end date.
const isCompleteInputDate = (v) =>
    /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) && Number(String(v).slice(0, 4)) >= 2000;

const getTables = (response) => {
    const data = response?.data?.Data ?? response?.data?.data ?? response?.data;
    if (Array.isArray(data)) return [data];
    if (data && typeof data === "object") {
        return Object.keys(data)
            .filter((k) => Array.isArray(data[k]))
            .map((k) => data[k]);
    }
    return [];
};

const idOrEmpty = (v) =>
    v === "" || v === null || v === undefined || String(v) === "-1"
        ? ""
        : String(v);

const minDaysFor = (f) => {
    const hours = parseInt(String(f.duration).replace(/\D/g, ""), 10);
    const perDay = parseFloat(f.perDayHours);
    if (!hours || !perDay || perDay <= 0) return "";
    return String(Math.ceil(hours / perDay));
};

const EMPTY_FORM = {
    collegeId: "",
    courseId: "",
    course: "",
    batchStatus: "",
    shift: "",
    unitNo: "",
    unitId: "",
    batchId: "",
    courseType: "",
    duration: "",
    perDayHours: "",
    minBatchDays: "",
    startDate: "",
    endDate: "",
    admissionLastDate: "",
    reservationId: "",
    instructorTypeId: "",
    schemeId: "",
    feesAsPerNorms: "",
    applicableFees: "",
    intake: "",
    admitted: "",
    vacant: "",
    passed: "",
    failed: "",
    absent: "",
};

const mapBatchRow = (row) => {
    if (!row) return { ...EMPTY_FORM };
    return {
        collegeId: pick(row, ["CollegeID", "CollegeId"]),
        courseId: pick(row, ["CourseID"]),
        course: pick(row, ["CourseName"]),
        batchStatus: pick(row, ["BatchStatus"]),
        shift: pick(row, ["ShiftID"]),
        unitNo: pick(row, ["UnitNo"]),
        unitId: pick(row, ["UnitCode"]),
        batchId: pick(row, ["BatchID"]),
        courseType: pick(row, ["CourseType"]),
        duration: pick(row, ["Duration"]),
        // 0 means the hours were never saved -> keep the box empty so it can be filled in
        perDayHours: Number(pick(row, ["PerDayHours"])) > 0 ? pick(row, ["PerDayHours"]) : "",
        minBatchDays: pick(row, ["MinDays"]),
        startDate: toInputDate(pick(row, ["BatchStartDate"])),
        endDate: toInputDate(pick(row, ["BatchEndDate"])),
        admissionLastDate: toInputDate(pick(row, ["AdmissionEndDate"])),
        reservationId: idOrEmpty(pick(row, ["BatchReservation"])),
        instructorTypeId: idOrEmpty(pick(row, ["InstructorType"])),
        schemeId: idOrEmpty(pick(row, ["SchemeID"])),
        feesAsPerNorms: pick(row, ["CourseFee"]),
        applicableFees: pick(row, ["ApplicableFee"]),
        intake: pick(row, ["Intake"]),
        admitted: pick(row, ["Admitted"]),
        vacant: pick(row, ["Vacant"]),
        passed: pick(row, ["Pass"]),
        failed: pick(row, ["Fail"]),
        absent: pick(row, ["Absent"]),
    };
};
const fetchBatchByIdOrUnit = async (unitId, batchId) => {
    const response = await agent.post(
        `${GetSTTSchoolBatchByBatchIDORUnitID}?UnitID=${unitId}&BatchID=${batchId}`,
        null,
    );
    //console.log("BATCH raw response:", response?.data);
    const firstTable = getTables(response)[0] || [];
    return mapBatchRow(firstTable[0]);
};

// VIEW screen: UnitID + BatchID
const fetchBatchDetail = (batchId, unitId) =>
    fetchBatchByIdOrUnit(unitId || 0, batchId);

// CREATE screen
const fetchNewBatchInfo = (unitId) => fetchBatchByIdOrUnit(unitId, 0);
const USER_ID_FIELD = "UserID";

const getLoggedInUserId = () => {
    try {
        const info = JSON.parse(sessionStorage.getItem("userInfoAll") || "{}");
        const v = info?.[USER_ID_FIELD];
        return v === undefined || v === null ? "" : String(v);
    } catch {
        return "";
    }
};

const getClientIp = async () => {
    try {
        const res = await fetch("https://api.ipify.org?format=json");
        const json = await res.json();
        return json?.ip || "0.0.0.0";
    } catch {
        return "0.0.0.0";
    }
};

// "350 Hours" -> 350 (the C# entity's Duration is an int)
const durationNumber = (v) =>
    parseInt(String(v ?? "").replace(/\D/g, ""), 10) || 0;

// CREATE / UPDATE screen: save the batch
// Property names must match the C# STTBatchEntity exactly (case-insensitive)
const saveBatch = async (form) => {
    const createdBy = getLoggedInUserId();
    if (!createdBy) throw new Error("Logged-in user id (CreatedBy) not found.");
    const createdIp = await getClientIp();

    const payload = {
        // ids / text (entity: string BatchId, UnitId, Shift, Unit)
        BatchId: String(form.batchId ?? ""),
        UnitId: String(form.unitId ?? ""),
        Shift: String(form.shift ?? ""),
        Unit: String(form.unitNo ?? ""),
        BatchStatus: form.batchStatus || "Created",
        Course: form.course,
        CourseType: form.courseType,

        // numbers
        CollegeID: Number(form.collegeId),
        CourseID: Number(form.courseId),
        SchemeID: Number(form.schemeId), // 1..8
        Intake: Number(form.intake) || 0,
        Duration: durationNumber(form.duration),
        PerDayHours: Number(form.perDayHours),
        MinBatchDays: Number(minDaysFor(form) || form.minBatchDays || 0),
        BatchReservation: Number(form.reservationId), // 1 General, 2 Woman, 3 PWD
        InstructorType: Number(form.instructorTypeId), // 1 Regular, 2 Contractual, 3 CHB
        NormFees: Number(form.feesAsPerNorms) || 0, // Course Fees as per Norms
        ApplicableFees: Number(form.applicableFees),

        // dates (yyyy-mm-dd)
        BatchStartDate: form.startDate,
        BatchEndDate: form.endDate,
        AdmissionLastDate: form.startDate, // = batch start date

        // audit
        CreatedBy: createdBy,
        CreatedIpAddress: createdIp,
    };
    //console.log("SAVE payload:", payload);
    const response = await agent.post(
        InsertOrUpdateSTTSchoolBatchDetails,
        payload,
    );
    return response?.data;
};

const deleteBatch = async (batchId) => {
    const deletedBy = getLoggedInUserId();
    if (!deletedBy) throw new Error("Logged-in user id (DeletedBy) not found.");
    const ipAddress = await getClientIp();
    const response = await agent.post(
        `${DeleteSTTSchoolBatchDetails}?batchId=${batchId}&deletedBy=${encodeURIComponent(deletedBy)}&ipAddress=${encodeURIComponent(ipAddress)}`,
        null,
    );
    return response?.data;
};

const getErrorMessage = (error, fallback = "Something went wrong.") => {
    const data = error?.response?.data ?? error?.data ?? error;

    const errs = data?.errors ?? data?.Errors;
    if (errs && typeof errs === "object") {
        const list = Object.values(errs).flat().filter(Boolean);
        if (list.length) return list.join("\n");
    }

    return (
        (typeof data === "string" ? data : "") ||
        data?.message ||
        data?.Message ||
        data?.title ||
        error?.message ||
        fallback
    );
};
const SECTION_TONES = {
    blue: { bar: "bg-blue-50 border-blue-100", chip: "bg-blue-600 text-white" },
    violet: {
        bar: "bg-violet-50 border-violet-100",
        chip: "bg-violet-600 text-white",
    },
    emerald: {
        bar: "bg-emerald-50 border-emerald-100",
        chip: "bg-emerald-600 text-white",
    },
    amber: {
        bar: "bg-amber-50 border-amber-100",
        chip: "bg-amber-500 text-white",
    },
};

const Section = ({ title, icon: Icon, tone = "blue", children }) => (
    <section>
        <div
            className={`flex items-center gap-2.5 border-y px-4 py-2 ${SECTION_TONES[tone].bar}`}
        >
            <span
                className={`flex h-6 w-6 items-center justify-center rounded ${SECTION_TONES[tone].chip}`}
            >
                <Icon size={14} aria-hidden="true" />
            </span>
            <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
        </div>
        <div className="p-4">{children}</div>
    </section>
);

const STAT_TONES = {
    blue: "bg-blue-50 text-blue-700 border-blue-200",
    green: "bg-green-50 text-green-700 border-green-200",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
    red: "bg-red-50 text-red-700 border-red-200",
    slate: "bg-slate-50 text-slate-700 border-slate-200",
};

const StatTile = ({ label, value, tone }) => (
    <div className={`rounded-md border px-3 py-2 ${STAT_TONES[tone]}`}>
        <p className="text-xs">{label}</p>
        <p className="text-lg font-bold leading-tight tabular-nums">
            {value === "" || value === undefined || value === null ? "—" : value}
        </p>
    </div>
);

const READONLY_STYLE = { backgroundColor: "#e9ecef", borderColor: "#ced4da" };

const boxBase =
    "flex h-10 w-full items-center rounded-md border px-3 text-sm outline-none transition";

const editableBox = (error) =>
    error
        ? "border-red-500 bg-white text-gray-900 focus-within:ring-2 focus-within:ring-red-500/30"
        : "border-blue-700 bg-white text-gray-900 hover:border-blue-800 focus-within:ring-2 focus-within:ring-blue-600/30";

const FieldLabel = ({ htmlFor, id, label, required }) => (
    <label htmlFor={htmlFor} id={id} className="mb-1 block text-sm text-gray-700">
        {label}
        {required && <span className="text-red-600"> *</span>}
    </label>
);

const FieldError = ({ name, error }) =>
    error ? (
        <p id={`${name}-error`} className="mt-1 text-xs text-red-600">
            {error}
        </p>
    ) : null;

const SelectField = ({
    label,
    name,
    value,
    onChange,
    options,
    required,
    className = "",
    error,
}) => {
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const wrapRef = useRef(null);

    const all = useMemo(
        () => [{ value: "", label: "-- Select --" }, ...options],
        [options],
    );
    const selectedIndex = Math.max(
        0,
        all.findIndex((o) => o.value === String(value ?? "")),
    );
    const selected = all[selectedIndex];

    // Close on outside click
    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => {
            if (wrapRef.current && !wrapRef.current.contains(e.target)) {
                setOpen(false);
            }
        };
        document.addEventListener("mousedown", onDown);
        return () => document.removeEventListener("mousedown", onDown);
    }, [open]);

    // Keep the highlighted option visible when using the keyboard
    useEffect(() => {
        if (open) {
            document
                .getElementById(`${name}-opt-${active}`)
                ?.scrollIntoView({ block: "nearest" });
        }
    }, [open, active, name]);

    const toggle = () => {
        setActive(selectedIndex);
        setOpen((o) => !o);
    };

    const choose = (val) => {
        onChange(name, val);
        setOpen(false);
    };

    const onKeyDown = (e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) {
                setActive(selectedIndex);
                setOpen(true);
                return;
            }
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive((i) => (i + step + all.length) % all.length);
        } else if ((e.key === "Enter" || e.key === " ") && open) {
            e.preventDefault();
            choose(all[active].value);
        } else if (e.key === "Escape" || e.key === "Tab") {
            setOpen(false);
        }
    };

    return (
        <div ref={wrapRef} className={`relative ${className}`}>
            <FieldLabel
                htmlFor={name}
                id={`${name}-label`}
                label={label}
                required={required}
            />

            <button
                type="button"
                id={name}
                role="combobox"
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={`${name}-list`}
                aria-invalid={Boolean(error)}
                onClick={toggle}
                onKeyDown={onKeyDown}
                className={`${boxBase} justify-between gap-2 text-left ${editableBox(error)} ${open ? "ring-2 ring-blue-600/30" : ""
                    }`}
            >
                <span className={selected.value ? "text-gray-900" : "text-gray-500"}>
                    {selected.label}
                </span>
                <FiChevronDown
                    size={16}
                    aria-hidden="true"
                    className={`flex-none text-blue-700 transition-transform ${open ? "rotate-180" : ""}`}
                />
            </button>

            {open && (
                <ul
                    id={`${name}-list`}
                    role="listbox"
                    aria-labelledby={`${name}-label`}
                    className="absolute left-0 right-0 z-30 mt-1 max-h-60 overflow-auto rounded-md border border-blue-700 bg-white py-1 shadow-lg"
                >
                    {all.map((opt, i) => {
                        const isSelected = i === selectedIndex;
                        return (
                            <li
                                key={opt.value || "none"}
                                id={`${name}-opt-${i}`}
                                role="option"
                                aria-selected={isSelected}
                                onMouseEnter={() => setActive(i)}
                                onClick={() => choose(opt.value)}
                                className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm ${i === active ? "bg-blue-100 text-blue-900" : "text-gray-800"
                                    } ${isSelected ? "font-semibold" : ""} ${opt.value === "" ? "text-gray-500" : ""
                                    }`}
                            >
                                {opt.label}
                                {isSelected && (
                                    <FiCheck
                                        size={15}
                                        aria-hidden="true"
                                        className="flex-none text-blue-700"
                                    />
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            <FieldError name={name} error={error} />
        </div>
    );
};

const Field = ({
    label,
    name,
    value,
    displayValue,
    onChange,
    editable = false,
    type = "text",
    options = [],
    required = false,
    className = "",
    min,
    suffix,
    error,
}) => {
    if (!editable) {
        const shown =
            displayValue !== undefined
                ? displayValue
                : type === "date"
                    ? formatDate(value)
                    : value;
        return (
            <div className={className}>
                <FieldLabel label={label} />
                <div
                    className={`${boxBase} justify-between gap-2 text-gray-900`}
                    style={READONLY_STYLE}
                >
                    <span className="truncate">{shown ?? ""}</span>
                    {suffix && shown !== "" && shown !== undefined && (
                        <span className="flex-none text-xs text-gray-500">{suffix}</span>
                    )}
                </div>
            </div>
        );
    }

    if (type === "select") {
        return (
            <SelectField
                label={label}
                name={name}
                value={value}
                onChange={onChange}
                options={options}
                required={required}
                className={className}
                error={error}
            />
        );
    }

    return (
        <div className={className}>
            <FieldLabel htmlFor={name} label={label} required={required} />
            <div className={`${boxBase} gap-2 ${editableBox(error)}`}>
                <input
                    id={name}
                    name={name}
                    type={type}
                    min={min}
                    autoComplete="off"
                    value={value ?? ""}
                    onChange={(e) => onChange(name, e.target.value)}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? `${name}-error` : undefined}
                    className="h-full w-full min-w-0 border-0 bg-transparent p-0 text-sm text-gray-900 outline-none focus:ring-0"
                />
                {suffix && (
                    <span className="flex-none text-xs text-gray-500">{suffix}</span>
                )}
            </div>
            <FieldError name={name} error={error} />
        </div>
    );
};

const labelOf = (options, id, fallback) =>
    options.find((o) => o.value === String(id))?.label || fallback || "";

const STTBatchDetail = () => {
    const { color } = useContext(ThemeContext);
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();

    const mode = (searchParams.get("mode") || "view").toLowerCase();
    const isCreate = mode === "create";
    const unitIdParam = searchParams.get("UnitID");
    const batchIdParam = searchParams.get("BatchID");

    const [form, setForm] = useState(EMPTY_FORM);
    // End date as loaded from the server (not changed by typing), used for the edit check
    const [originalEndDate, setOriginalEndDate] = useState("");
    // Start date as saved on the server; in view mode the start date can't go before this
    const [originalStartDate, setOriginalStartDate] = useState("");
    const [loading, setLoading] = useState(false);
    // Bumped after every load: the form is re-created so the browser cannot put old values back
    const [loadCount, setLoadCount] = useState(0);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [errors, setErrors] = useState({});

    useEffect(() => {
        loadPage();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, unitIdParam, batchIdParam]);

    const loadPage = async () => {
        try {
            setLoading(true);
            setErrors({});

            if (isCreate) {
                if (!unitIdParam) throw new Error("UnitID is missing in the URL.");
                const data = await fetchNewBatchInfo(unitIdParam);
                setOriginalEndDate("");
                setOriginalStartDate("");
                setForm({
                    ...data,
                    unitId: data.unitId || unitIdParam,
                    // SP sends -1 for a new batch -> leave these empty so the user must select them
                    reservationId: "",
                    instructorTypeId: "",
                    schemeId: "",
                    // the API sends a date for a new batch -> start empty (dd-mm-yyyy)
                    // so the user picks the start date, and the end date follows from it
                    startDate: "",
                    endDate: "",
                    admissionLastDate: "",
                });
            } else {
                if (!batchIdParam) throw new Error("BatchID is missing in the URL.");
                const data = await fetchBatchDetail(batchIdParam, unitIdParam);
                setOriginalEndDate(data.endDate || "");
                setOriginalStartDate(data.startDate || "");
                setForm({ ...data, unitId: data.unitId || unitIdParam || "" });
            }
        } catch (error) {
            if (isNotFound(error)) {
                setOriginalEndDate("");
                setOriginalStartDate("");
                setForm(EMPTY_FORM);
                return;
            }
            //console.error("Batch detail load failed:", error);
            SwalHelper.error("Failed to load batch details", getErrorMessage(error));
        } finally {
            setLoading(false);
            setLoadCount((c) => c + 1);
        }
    };

    const handleChange = (name, value) => {
        setForm((prev) => {
            const next = { ...prev, [name]: value };

            // Minimum batch days for the current form (Create: from hours, View: saved value)
            const minDays = Number(
                minDaysFor(next) || (isCreate ? "" : prev.minBatchDays),
            );

            if (name === "startDate" && isCompleteInputDate(value)) {
                // End date = start date + minimum batch days (same rule on Create and View)
                const minEnd = minDays > 0 ? addDaysToInputDate(value, minDays) : "";
                const allowed =
                    isCreate || !originalStartDate || value >= originalStartDate;

                if (allowed) {
                    if (minEnd) {
                        next.endDate = minEnd;
                    } else if (!isCreate) {
                        // View, minimum days not known yet (no hours): keep the batch
                        // length by moving the end date by the same number of days.
                        // If the previous start date was not valid, shift from the saved dates.
                        const prevValid =
                            prev.startDate &&
                            prev.endDate &&
                            (!originalStartDate || prev.startDate >= originalStartDate);
                        const baseStart = prevValid ? prev.startDate : originalStartDate;
                        const baseEnd = prevValid ? prev.endDate : originalEndDate;
                        if (baseStart && baseEnd) {
                            next.endDate = addDaysToInputDate(
                                baseEnd,
                                daysBetweenInputDates(baseStart, value),
                            );
                        }
                    }
                }
                // Debug: shows exactly how the end date was worked out
                // console.log("START DATE changed:", {
                //     mode,
                //     startDate: value,
                //     perDayHours: next.perDayHours,
                //     duration: next.duration,
                //     minDays,
                //     endDateBefore: prev.endDate,
                //     endDateAfter: next.endDate,
                // });
            }

            // Create: if the start date is already chosen and the end date is still
            // empty when the hours are entered, fill the end date automatically.
            if (
                name === "perDayHours" &&
                isCreate &&
                isCompleteInputDate(next.startDate) &&
                !next.endDate &&
                minDays > 0
            ) {
                next.endDate = addDaysToInputDate(next.startDate, minDays);
            }

            return next;
        });
        // Clear the inline error as soon as the user edits that field
        // (a start date change also moves the end date, so clear that error too)
        setErrors((prev) => {
            const next = { ...prev, [name]: undefined };
            if (name === "startDate") next.endDate = undefined;
            return next;
        });
    };

    /* ---- edit permissions ---- */
    // View mode: all editable fields (hours, dates, reservation, instructor type,
    // scheme, applicable fees) can be edited only while the batch end date
    // (as loaded) has not passed yet (today <= end date).
    const isBeforeEndDate =
        originalEndDate !== "" && todayInputDate() <= originalEndDate;

    const canEditDates = !isCreate && form.batchId !== "" && isBeforeEndDate;
    // Create, or View on/before the end date
    const canEdit = isCreate || canEditDates;
    // Per Day Training hours follow the same rule as the dates
    const hoursEditable = canEdit;

    /* ---- calculated (read-only) fields ---- */
    const computedMinDays = useMemo(
        () => minDaysFor(form),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [form.duration, form.perDayHours],
    );

    const minBatchDays = isCreate
        ? computedMinDays
        : hoursEditable
            ? computedMinDays || form.minBatchDays
            : form.minBatchDays || computedMinDays;

    // Earliest selectable end date = start date + minimum batch days
    // (e.g. 117 days from 04-11-2026 -> 01-03-2027; 28-02-2027 is one day short).
    const minBatchDaysNum = Number(minBatchDays);
    const minEndDate =
        form.startDate && minBatchDaysNum > 0
            ? addDaysToInputDate(form.startDate, minBatchDaysNum)
            : form.startDate;

    // Live remark: per day training hours must be above 0 (0, negative or non-numeric is rejected)
    const perDayHoursRemark =
        hoursEditable &&
        String(form.perDayHours ?? "") !== "" &&
        !(Number(form.perDayHours) > 0)
            ? "Per day training hours must be greater than 0."
            : "";

    // Live remark: shown as soon as the selected end date is too early, e.g. when the
    // per-day hours change and the minimum batch days (and so the earliest end date) change.
    const endDateRemark =
        form.startDate && form.endDate && minEndDate && form.endDate < minEndDate
            ? `Minimum batch days is ${minBatchDaysNum}${form.perDayHours ? ` (${form.perDayHours} hours per day)` : ""}. End date must be ${formatDate(minEndDate)} or later.`
            : "";

    // View mode: the start date can't be moved earlier than the saved start date
    const startDateRemark =
        !isCreate &&
        originalStartDate &&
        form.startDate &&
        form.startDate < originalStartDate
            ? `Start date cannot be earlier than the saved start date (${formatDate(originalStartDate)}). Select ${formatDate(originalStartDate)} or a later date.`
            : "";

    // Admission last date follows the start date on Create and when dates are editable
    const admissionLastDate =
        canEdit ? form.startDate : form.admissionLastDate || form.startDate;

    const vacant =
        form.vacant !== "" && form.vacant !== undefined
            ? form.vacant
            : form.intake !== "" && form.admitted !== ""
                ? String(Number(form.intake) - Number(form.admitted))
                : "";

    /* ---- save ---- */
    // Selected value must be one of the real options ("-- Select --" and -1 are not valid)
    const hasOption = (options, v) =>
        options.some((o) => o.value === String(v ?? ""));

    // Returns { fieldName: message } for every problem found ({} when the form is valid)
    const validate = () => {
        const e = {};

        if (hoursEditable) {
            if (String(form.perDayHours ?? "") === "")
                e.perDayHours = "Enter the per day training hours.";
            else if (!(Number(form.perDayHours) > 0))
                e.perDayHours = "Per day training hours must be greater than 0.";
        }

        if (!form.startDate) e.startDate = "Select the batch start date.";
        else if (startDateRemark) e.startDate = startDateRemark;

        if (!form.endDate) e.endDate = "Select the batch end date.";
        else if (form.startDate && form.endDate < form.startDate)
            e.endDate = "End date cannot be before the start date.";
        else if (endDateRemark) e.endDate = endDateRemark;

        // Create, or View on/before the end date (these fields are editable then)
        if (canEdit) {
            if (!hasOption(RESERVATION_OPTIONS, form.reservationId))
                e.reservationId = "Select a batch reservation.";
            if (!hasOption(INSTRUCTOR_TYPE_OPTIONS, form.instructorTypeId))
                e.instructorTypeId = "Select an instructor type.";
            if (!hasOption(SCHEME_OPTIONS, form.schemeId))
                e.schemeId = "Select a scheme.";
            if (
                form.applicableFees === "" ||
                form.applicableFees === null ||
                form.applicableFees === undefined ||
                Number.isNaN(Number(form.applicableFees)) ||
                Number(form.applicableFees) < 0
            )
                e.applicableFees = "Enter the applicable course fees.";
        }

        return e;
    };

    const handleSave = async () => {
        const found = validate();
        const messages = Object.values(found);
        if (messages.length) {
            // Every invalid field turns red at once
            setErrors(found);
            SwalHelper.error(
                "Validation",
                messages.length === 1 ? messages[0] : messages.join("\n"),
            );
            return;
        }
        setErrors({});

        try {
            setSaving(true);
            const result = await saveBatch(form);
            SwalHelper.success(
                "Success",
                result?.Message || "Batch saved successfully.",
            );
            goToUnitBatches();
        } catch (error) {
            //console.error("Batch save failed:", error);
            SwalHelper.error("Save failed", getErrorMessage(error));
        } finally {
            setSaving(false);
        }
    };

    const goToUnitBatches = () =>
        navigate(`${UNIT_BATCHES_ROUTE}?P1=${form.unitId || unitIdParam || ""}`);

    /* ---- delete (view mode, Active batch only) ---- */
    const canDelete =
        !isCreate && String(form.batchStatus).trim().toLowerCase() === "active";

    const handleDelete = async () => {
        if (Number(form.admitted) > 0) {
            SwalHelper.error(
                "Cannot delete",
                "Batch with admitted candidates cannot be deleted. Cancel admission of all admitted candidates first.",
            );
            return;
        }

        const confirm = await SwalHelper.confirm({
            title: "Delete batch?",
            text: "This action cannot be undone",
            confirmText: "Yes, delete",
            cancelText: "Cancel",
        });
        if (!confirm.isConfirmed) return;

        try {
            setDeleting(true);
            const result = await deleteBatch(form.batchId || batchIdParam);
            SwalHelper.success(
                "Success",
                result?.Message || result?.message || "Batch deleted successfully.",
            );
            goToUnitBatches();
        } catch (error) {
            //console.error("Batch delete failed:", error);
            SwalHelper.error("Delete failed", getErrorMessage(error));
        } finally {
            setDeleting(false);
        }
    };

    // Create, or View on/before the batch end date: hours, dates, reservation,
    // instructor type, scheme and applicable fees are all editable
    const ed = canEdit;
    const edDates = canEdit;
    const showSave = canEdit;

    const btnBase =
        "inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

    return (
        <div className="min-h-screen bg-gray-100 px-3 py-4 sm:px-8 sm:py-6 lg:px-24">
            <fieldset
                key={loadCount}
                disabled={loading}
                aria-busy={loading}
                style={{ maxWidth: 1600 }}
                className={`mx-auto w-full min-w-0 space-y-4 ${loading ? "animate-pulse opacity-60" : ""}`}
            >
                <legend className="sr-only">
                    {isCreate ? "Create Batch" : "Batch Detail"}
                </legend>

                {/* One merged card: course + colour-divided sections */}
                <div className="relative mt-4 rounded-lg border border-gray-200 bg-white shadow-sm">
                    <h2
                        className={`${color} absolute -top-4 left-4 z-10 rounded px-4 py-1 text-white`}
                    >
                        {isCreate ? "Create Batch" : "Batch Detail"}
                    </h2>
                    <div className="px-4 pb-4 pt-6">
                        <Field
                            label="Course (Course Code)"
                            name="course"
                            value={form.course}
                        />
                    </div>

                    {/* Unit & batch */}
                    <Section title="Unit and batch" icon={FiLayers} tone="blue">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <Field label="Shift" name="shift" value={form.shift} />
                            <Field label="Unit" name="unitNo" value={form.unitNo} />
                            <Field label="Unit ID" name="unitId" value={form.unitId} />
                            <Field label="Batch ID" name="batchId" value={form.batchId} />
                            <Field
                                label="Course Type"
                                name="courseType"
                                value={form.courseType}
                            />
                            <Field label="Duration" name="duration" value={form.duration} />
                        </div>
                    </Section>

                    {/* Schedule */}
                    <Section title="Schedule" icon={FiCalendar} tone="violet">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <Field
                                label="Per Day Training (Hours)"
                                name="perDayHours"
                                type="number"
                                min="1"
                                suffix="hours"
                                value={form.perDayHours}
                                onChange={handleChange}
                                editable={hoursEditable}
                                required
                                error={errors.perDayHours || perDayHoursRemark}
                            />
                            <Field
                                label="Minimum Batch Days"
                                name="minBatchDays"
                                suffix="days"
                                value={minBatchDays}
                            />
                            <Field
                                label="Batch Start Date"
                                name="startDate"
                                type="date"
                                min={isCreate ? undefined : originalStartDate || undefined}
                                value={form.startDate}
                                onChange={handleChange}
                                editable={edDates}
                                required
                                error={errors.startDate || startDateRemark}
                            />
                            <Field
                                label="Batch End Date"
                                name="endDate"
                                type="date"
                                min={minEndDate}
                                value={form.endDate}
                                onChange={handleChange}
                                editable={edDates}
                                required
                                error={errors.endDate || endDateRemark}
                            />
                            <Field
                                label="Admission Last Date"
                                name="admissionLastDate"
                                type="date"
                                value={admissionLastDate}
                            />
                        </div>
                    </Section>

                    {/* Reservation, instructor, fees */}
                    <Section
                        title="Reservation, instructor and fees"
                        icon={FiCreditCard}
                        tone="emerald"
                    >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <Field
                                label="Batch Reservation"
                                name="reservationId"
                                type="select"
                                options={RESERVATION_OPTIONS}
                                value={form.reservationId}
                                displayValue={labelOf(RESERVATION_OPTIONS, form.reservationId)}
                                onChange={handleChange}
                                editable={ed}
                                required
                                error={errors.reservationId}
                            />
                            <Field
                                label="Instructor Type"
                                name="instructorTypeId"
                                type="select"
                                options={INSTRUCTOR_TYPE_OPTIONS}
                                value={form.instructorTypeId}
                                displayValue={labelOf(
                                    INSTRUCTOR_TYPE_OPTIONS,
                                    form.instructorTypeId,
                                )}
                                onChange={handleChange}
                                editable={ed}
                                required
                                error={errors.instructorTypeId}
                            />
                            <Field
                                label="Scheme"
                                name="schemeId"
                                type="select"
                                options={SCHEME_OPTIONS}
                                value={form.schemeId}
                                displayValue={labelOf(SCHEME_OPTIONS, form.schemeId)}
                                onChange={handleChange}
                                editable={ed}
                                required
                                error={errors.schemeId}
                            />
                            <Field
                                label="Course Fees as per Norms"
                                name="feesAsPerNorms"
                                value={form.feesAsPerNorms}
                            />
                            <Field
                                label="Applicable Course Fees"
                                name="applicableFees"
                                type="number"
                                min="0"
                                value={form.applicableFees}
                                onChange={handleChange}
                                editable={ed}
                                required
                                error={errors.applicableFees}
                            />
                        </div>
                    </Section>

                    {/* Seats & results */}
                    <Section title="Seats and results" icon={FiUsers} tone="amber">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            <StatTile label="Intake" value={form.intake} tone="blue" />
                            <StatTile label="Admitted" value={form.admitted} tone="green" />
                            <StatTile label="Vacant" value={vacant} tone="amber" />
                            <StatTile label="Passed" value={form.passed} tone="emerald" />
                            <StatTile label="Failed" value={form.failed} tone="red" />
                            <StatTile label="Absent" value={form.absent} tone="slate" />
                        </div>
                    </Section>
                    {/* Actions - last row of the merged card */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-lg border-t border-gray-200 bg-gray-50 px-4 py-3">
                        <div>
                            {canDelete && (
                                <button
                                    type="button"
                                    onClick={handleDelete}
                                    disabled={deleting}
                                    className={`${btnBase} bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-500`}
                                >
                                    <FiTrash2 size={16} aria-hidden="true" />
                                    {deleting ? "Deleting…" : "Delete Batch"}
                                </button>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={() => navigate(-1)}
                                className={`${btnBase} bg-gray-600 text-white hover:bg-gray-700 focus-visible:ring-gray-500`}
                            >
                                <FiArrowLeft size={16} aria-hidden="true" />
                                Back
                            </button>

                            <button
                                type="button"
                                onClick={goToUnitBatches}
                                className={`${btnBase} bg-yellow-400 text-gray-900 hover:bg-yellow-500 focus-visible:ring-yellow-500`}
                            >
                                <FiX size={16} aria-hidden="true" />
                                Close
                            </button>

                            {showSave && (
                                <button
                                    type="button"
                                    onClick={handleSave}
                                    disabled={saving}
                                    className={`${btnBase} bg-green-700 px-5 text-white hover:bg-green-800 focus-visible:ring-green-600`}
                                >
                                    <FiSave size={16} aria-hidden="true" />
                                    {saving ? "Saving…" : "Save"}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </fieldset>
        </div>
    );
};

export default STTBatchDetail;