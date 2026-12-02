import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  FaCalendarAlt,
  FaCalendarCheck,
  FaCalendarPlus,
  FaClock,
  FaEdit,
  FaPlus,
  FaTrash,
  FaSyncAlt,
} from "react-icons/fa";

import { useAuth } from "../../../Hooks/AuthContext";
import { useLoading } from "../../../Hooks/useLoading";

import Loader from "../../../Component/formcomponent/Loader";
import { DateInput } from "../../../Component/formcomponent/DateInputComponent";
import DropdownComponent from "../../../Component/formcomponent/DropdownComponent";
import agent from "../../../lib/api/agent";
import { SwalHelper } from "../../../utils/swalHelper";

import {
  GetHolidaysForInstitute,
  SaveCollegeHoliday,
  RemoveCollegeHoliday,
  SaveCollegeWeekOffException,
  // DeleteCollegeWeekOffException, // exception delete disabled: no backend route yet
} from "../../../Endpoints_All/Institute/Attendence";

const DAYS = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
  { value: 7, label: "Sunday" },
];

// -------------------------------------------------------
// DATE HELPERS
// DateInput works with "dd/mm/yyyy" strings; the API uses "yyyy-MM-dd".
// Form state keeps dd/mm/yyyy and is converted to yyyy-MM-dd only in the payload.
// -------------------------------------------------------
const pad2 = (n) => String(n).padStart(2, "0");

// Midnight today (local). Dates before this cannot be selected.
const startOfToday = () => {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
};

const dateToDisplay = (d) =>
  `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;

const todayDisplay = () => dateToDisplay(startOfToday());

// "2026-10-26" -> "26/10/2026" ("" when empty/invalid)
const isoToDisplay = (iso) => {
  if (!iso) return "";
  const [y, m, d] = String(iso).slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : "";
};

// "26/10/2026" -> "2026-10-26"
const displayToIso = (display) => {
  if (!display) return "";
  const [d, m, y] = display.split("/");
  return `${y}-${m}-${d}`;
};

// "dd/mm/yyyy" -> Date (midnight) or null if invalid
const parseDisplayDate = (display) => {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(display || "")) return null;
  const [d, m, y] = display.split("/").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
    ? dt
    : null;
};

const PAST_DATE_MESSAGE =
  "Past dates cannot be selected. Please choose today or a later date.";

// -------------------------------------------------------
// DROPDOWN OPTIONS
// -------------------------------------------------------
const CURRENT_YEAR = new Date().getFullYear();

// The year dropdown is locked to this year. Change it here to unlock another year.
const LOCKED_YEAR = 2026;

const YEAR_OPTIONS = [{ value: LOCKED_YEAR, label: String(LOCKED_YEAR) }];

const HOLIDAY_SOURCE_OPTIONS = [
  { value: "ALL", label: "All Holidays" },
  { value: "COMMON", label: "Common Holidays" },
  { value: "COLLEGE", label: "Institute Holidays" },
];

const HOLIDAY_TYPE_OPTIONS = [
  "Public",
  "Festival",
  "Institute",
  "State",
  "National",
  "Other",
].map((t) => ({ value: t, label: t }));

const OCCURRENCE_OPTIONS = [
  { value: "", label: "Every occurrence" },
  { value: "1", label: "1st occurrence" },
  { value: "2", label: "2nd occurrence" },
  { value: "3", label: "3rd occurrence" },
  { value: "4", label: "4th occurrence" },
  { value: "5", label: "5th occurrence" },
];

const RULE_OPTIONS = [
  { value: true, label: "Weekly Off" },
  { value: false, label: "Working Day" },
];

const DAY_OPTIONS = DAYS.map((d) => ({ value: d.value, label: d.label }));

const EMPTY_HOLIDAY = {
  CollegeHolidayId: null,
  HolidayDate: "", // dd/mm/yyyy
  OriginalDate: "", // date when editing (an unchanged past date is allowed)
  HolidayName: "",
  HolidayType: "Public",
  Description: "",
};

const EMPTY_EXCEPTION = {
  ExceptionId: null,
  DayOfWeek: 6,
  WeekOccurrence: "",
  IsWeekOff: true,
  EffectiveFrom: todayDisplay(), // dd/mm/yyyy
  EffectiveTo: "", // dd/mm/yyyy
  OriginalFrom: "",
  OriginalTo: "",
};

const getValue = (obj, ...keys) => {
  if (!obj) return undefined;

  for (const key of keys) {
    const foundKey = Object.keys(obj).find(
      (k) => k.toLowerCase() === key.toLowerCase(),
    );

    if (foundKey !== undefined) {
      return obj[foundKey];
    }
  }

  return undefined;
};

// The API returns a single OBJECT (not an array) when a result set has exactly one row.
const toArray = (value) => {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") return [value];
  return [];
};

const isTruthyFlag = (v) => v === true || v === 1 || v === "1";

// The controller returns a non-2xx status on failure (axios then throws),
// so a 2xx response is a success unless the body explicitly says otherwise.
const isSuccess = (body) => {
  if (!body) return false;

  const flag = getValue(body, "Success", "IsSuccess");
  if (flag !== undefined) return isTruthyFlag(flag);

  const result = getValue(body, "Result");
  if (result !== undefined) return result === "Y";

  return true;
};

const getMessage = (body) => getValue(body, "Message");

const getErrorMessage = (error) => {
  const body = error?.response?.data ?? error?.data ?? error;

  // ASP.NET model-binding errors: { errors: { "$.field": ["message"] }, title: "..." }
  const validationErrors = getValue(body, "errors");
  const firstValidationError =
    validationErrors && typeof validationErrors === "object"
      ? Object.values(validationErrors).flat()[0]
      : undefined;

  return (
    getValue(body, "Message") ??
    firstValidationError ??
    getValue(body, "title") ??
    error?.message
  );
};

const formatDate = (value) => {
  if (!value) return "-";

  const dateString = String(value).slice(0, 10);
  const parts = dateString.split("-");

  if (parts.length !== 3) return dateString;

  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const ordinalSuffix = (n) => {
  if (n === 1) return "st";
  if (n === 2) return "nd";
  if (n === 3) return "rd";
  return "th";
};

const normalizeHoliday = (holiday) => ({
  ...holiday,

  CommonHolidayId: getValue(holiday, "CommonHolidayId", "HolidayId"),
  CollegeHolidayId: getValue(holiday, "CollegeHolidayId"),

  HolidayDate: String(getValue(holiday, "HolidayDate") ?? "").slice(0, 10),

  HolidayName: getValue(holiday, "HolidayName") ?? "",
  HolidayType: getValue(holiday, "HolidayType") ?? "",
  Description: getValue(holiday, "Description") ?? "",

  IsCommonHoliday: isTruthyFlag(getValue(holiday, "IsCommonHoliday")),

  HolidaySource: getValue(holiday, "HolidaySource") ?? "",
});

const normalizeException = (exception) => {
  const rawOccurrence = getValue(exception, "WeekOccurrence");

  return {
    ...exception,

    ExceptionId: getValue(exception, "ExceptionId"),

    DayOfWeek: Number(getValue(exception, "DayOfWeek")),

    // Always a number or null, so the "1st/2nd/3rd" logic works.
    WeekOccurrence:
      rawOccurrence === null ||
      rawOccurrence === undefined ||
      rawOccurrence === ""
        ? null
        : Number(rawOccurrence),

    IsWeekOff: isTruthyFlag(getValue(exception, "IsWeekOff")),

    EffectiveFrom: String(getValue(exception, "EffectiveFrom") ?? "").slice(
      0,
      10,
    ),

    EffectiveTo: String(getValue(exception, "EffectiveTo") ?? "").slice(0, 10),
  };
};

// Shared class strings (module level, so they are not recreated each render).
const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50";

const secondaryButton =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50";

const sourceBadge = (isCommon) => (
  <span
    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
      isCommon ? "bg-blue-100 text-blue-700" : "bg-purple-100 text-purple-700"
    }`}
  >
    {isCommon ? "COMMON" : "INSTITUTE"}
  </span>
);

const HolidayAttendenceManage = () => {
  const { userInfo, userLoginId, loading: authLoading } = useAuth();
  const { startLoading, stopLoading, isLoading } = useLoading();

  // -------------------------------------------------------
  // FIX FOR THE REPEATED FETCH / RE-RENDER LOOP
  //
  // Previously fetchSettings depended on startLoading and
  // stopLoading. If useLoading returns new function instances
  // on every render, then:
  //   fetchSettings changes -> useEffect re-runs -> fetch
  //   -> loading state changes -> re-render -> new functions
  //   -> fetchSettings changes -> ... (infinite loop)
  //
  // Keeping them in a ref makes fetchSettings stable. It now
  // changes only when collegeId or selectedYear change.
  // -------------------------------------------------------
  const loadingRef = useRef({ startLoading, stopLoading });
  loadingRef.current = { startLoading, stopLoading };

  // CollegeID is the institute's login id (e.g. "MSB110383"), which is a STRING.
  // Never wrap it in Number(): that would turn it into NaN -> null in the payload.
  const collegeId = userInfo?.UserLoginID ?? userLoginId ?? null;

  const modifiedBy = String(userInfo?.UserLoginID ?? userLoginId ?? "Admin");

  const [activeTab, setActiveTab] = useState("holidays");
  const [selectedYear, setSelectedYear] = useState(LOCKED_YEAR);

  const [holidays, setHolidays] = useState([]);
  const [defaultWeeklyOffDays, setDefaultWeeklyOffDays] = useState([]);
  const [exceptions, setExceptions] = useState([]);

  const [holidayForm, setHolidayForm] = useState(EMPTY_HOLIDAY);
  const [exceptionForm, setExceptionForm] = useState(EMPTY_EXCEPTION);

  const [showHolidayForm, setShowHolidayForm] = useState(false);
  const [showExceptionForm, setShowExceptionForm] = useState(false);

  const [searchText, setSearchText] = useState("");
  const [holidaySourceFilter, setHolidaySourceFilter] = useState("ALL");

  // Tracks the latest request so a slow, older response can't overwrite newer data.
  const requestIdRef = useRef(0);

  // -------------------------------------------------------
  // LOAD HOLIDAYS + WEEKLY OFF SETTINGS
  // -------------------------------------------------------

  const fetchSettings = useCallback(async () => {
    if (authLoading || !collegeId) return;

    const requestId = ++requestIdRef.current;

    try {
      loadingRef.current.startLoading();

      const response = await agent.get(GetHolidaysForInstitute, {
        params: { year: selectedYear },
      });

      console.log("Holiday settings response:", response?.data);

      // Ignore stale responses.
      if (requestId !== requestIdRef.current) return;

      const responseData = response?.data;

      // Adjust this if your API wraps the payload differently.
      const data = responseData?.Data ?? responseData?.data ?? responseData;

      if (responseData?.Result === "N" || responseData?.Success === false) {
        throw new Error(
          getMessage(responseData) ?? "Failed to fetch holiday settings.",
        );
      }

      setHolidays(
        toArray(getValue(data, "Holidays", "HolidayList")).map(
          normalizeHoliday,
        ),
      );

      setDefaultWeeklyOffDays(
        toArray(getValue(data, "DefaultWeeklyOffDays", "DefaultWeekOffDays")),
      );

      setExceptions(
        toArray(getValue(data, "WeeklyOffExceptions", "Exceptions")).map(
          normalizeException,
        ),
      );
    } catch (error) {
      if (requestId !== requestIdRef.current) return;

      console.error("Fetch holiday settings:", error);

      SwalHelper.error(
        getErrorMessage(error) || "Failed to load holiday settings.",
      );
    } finally {
      loadingRef.current.stopLoading();
    }
  }, [authLoading, collegeId, selectedYear]);

  // Runs only on mount and when collegeId / selectedYear change.
  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  // -------------------------------------------------------
  // HOLIDAY SUMMARY
  // -------------------------------------------------------

  const commonHolidayCount = useMemo(
    () => holidays.filter((h) => h.IsCommonHoliday).length,
    [holidays],
  );

  const collegeHolidayCount = useMemo(
    () => holidays.filter((h) => !h.IsCommonHoliday).length,
    [holidays],
  );

  const filteredHolidays = useMemo(() => {
    const term = searchText.toLowerCase();

    return holidays.filter((holiday) => {
      const matchesSearch =
        holiday.HolidayName.toLowerCase().includes(term) ||
        holiday.HolidayType.toLowerCase().includes(term);

      const matchesSource =
        holidaySourceFilter === "ALL" ||
        (holidaySourceFilter === "COMMON" && holiday.IsCommonHoliday) ||
        (holidaySourceFilter === "COLLEGE" && !holiday.IsCommonHoliday);

      return matchesSearch && matchesSource;
    });
  }, [holidays, searchText, holidaySourceFilter]);

  // -------------------------------------------------------
  // ADD / EDIT HOLIDAY
  // -------------------------------------------------------

  const openAddHoliday = () => {
    setHolidayForm(EMPTY_HOLIDAY);
    setShowHolidayForm(true);
  };

  const openEditHoliday = (holiday) => {
    if (holiday.IsCommonHoliday) {
      SwalHelper.warning(
        "Common holiday",
        "Common holidays cannot be edited by an institute.",
      );
      return;
    }

    setHolidayForm({
      CollegeHolidayId: holiday.CollegeHolidayId,
      HolidayDate: isoToDisplay(holiday.HolidayDate),
      OriginalDate: isoToDisplay(holiday.HolidayDate),
      HolidayName: holiday.HolidayName,
      HolidayType: holiday.HolidayType || "Public",
      Description: holiday.Description || "",
    });

    setShowHolidayForm(true);
  };

  const handleHolidaySave = async (event) => {
    event.preventDefault();

    if (!collegeId) {
      SwalHelper.error("Institute information is missing.");
      return;
    }

    if (!holidayForm.HolidayDate || !holidayForm.HolidayName.trim()) {
      SwalHelper.warning(
        "Validation",
        "Holiday date and holiday name are required.",
      );
      return;
    }

    const holidayDate = parseDisplayDate(holidayForm.HolidayDate);

    if (!holidayDate) {
      SwalHelper.warning(
        "Validation",
        "Please enter a valid holiday date (dd/mm/yyyy).",
      );
      return;
    }

    // Past dates are not allowed (an unchanged date on an existing holiday is kept as-is).
    if (
      holidayDate < startOfToday() &&
      holidayForm.HolidayDate !== holidayForm.OriginalDate
    ) {
      SwalHelper.warning("Validation", PAST_DATE_MESSAGE);
      return;
    }

    const payload = {
      HolidayDate: displayToIso(holidayForm.HolidayDate),
      HolidayName: holidayForm.HolidayName.trim(),
      HolidayType: holidayForm.HolidayType || null,
      Description: holidayForm.Description.trim() || null,

      // NULL means ADD; existing ID means EDIT.
      CollegeHolidayId: holidayForm.CollegeHolidayId
        ? Number(holidayForm.CollegeHolidayId)
        : null,

      ModifiedBy: modifiedBy,
    };

    try {
      loadingRef.current.startLoading();

      const response = await agent.post(SaveCollegeHoliday, payload);
      const result = response?.data;

      if (!isSuccess(result)) {
        throw new Error(getMessage(result) ?? "Unable to save the holiday.");
      }

      setShowHolidayForm(false);
      setHolidayForm(EMPTY_HOLIDAY);

      await SwalHelper.success(
        "Success",
        getMessage(result) ?? "Holiday saved successfully.",
      );

      await fetchSettings();
    } catch (error) {
      console.error("Save holiday:", error);

      SwalHelper.error(getErrorMessage(error) || "Failed to save the holiday.");
    } finally {
      loadingRef.current.stopLoading();
    }
  };

  // -------------------------------------------------------
  // REMOVE COMMON / INSTITUTE HOLIDAY
  // -------------------------------------------------------

  const handleRemoveHoliday = async (holiday) => {
    if (!collegeId) return;

    const isCommon = holiday.IsCommonHoliday;

    const confirmation = await SwalHelper.confirm({
      title: isCommon ? "Remove common holiday?" : "Delete institute holiday?",
      text: isCommon
        ? `"${holiday.HolidayName}" will be removed from your institute's calendar.`
        : `"${holiday.HolidayName}" will be deleted from your institute's calendar.`,
      confirmText: isCommon ? "Yes, remove" : "Yes, delete",
      cancelText: "Cancel",
    });

    if (!confirmation.isConfirmed) return;

    const payload = {
      IsCommonHoliday: isCommon,
      CommonHolidayId: isCommon ? Number(holiday.CommonHolidayId) : null,
      CollegeHolidayId: isCommon ? null : Number(holiday.CollegeHolidayId),
      ModifiedBy: modifiedBy,
    };

    try {
      loadingRef.current.startLoading();

      const response = await agent.post(RemoveCollegeHoliday, payload);
      const result = response?.data;

      if (!isSuccess(result)) {
        throw new Error(getMessage(result) ?? "Unable to remove the holiday.");
      }

      await SwalHelper.success(
        "Success",
        getMessage(result) ?? "Holiday removed successfully.",
      );

      await fetchSettings();
    } catch (error) {
      console.error("Remove holiday:", error);

      SwalHelper.error(
        getErrorMessage(error) || "Failed to remove the holiday.",
      );
    } finally {
      loadingRef.current.stopLoading();
    }
  };

  // -------------------------------------------------------
  // ADD / EDIT WEEKLY-OFF EXCEPTION
  // -------------------------------------------------------

  const openAddException = () => {
    setExceptionForm({
      ...EMPTY_EXCEPTION,
      // Jan 1 of a future year, otherwise today (past dates are not allowed).
      EffectiveFrom:
        selectedYear > CURRENT_YEAR ? `01/01/${selectedYear}` : todayDisplay(),
    });

    setShowExceptionForm(true);
  };

  const openEditException = (exception) => {
    setExceptionForm({
      ExceptionId: exception.ExceptionId,
      DayOfWeek: exception.DayOfWeek,
      WeekOccurrence:
        exception.WeekOccurrence == null
          ? ""
          : String(exception.WeekOccurrence),
      IsWeekOff: exception.IsWeekOff,
      EffectiveFrom: isoToDisplay(exception.EffectiveFrom),
      EffectiveTo: isoToDisplay(exception.EffectiveTo),
      OriginalFrom: isoToDisplay(exception.EffectiveFrom),
      OriginalTo: isoToDisplay(exception.EffectiveTo),
    });

    setShowExceptionForm(true);
  };

  const handleExceptionSave = async (event) => {
    event.preventDefault();

    if (!collegeId) return;

    const today = startOfToday();
    const fromDate = parseDisplayDate(exceptionForm.EffectiveFrom);

    if (!fromDate) {
      SwalHelper.warning(
        "Validation",
        "Please enter a valid Effective From date (dd/mm/yyyy).",
      );
      return;
    }

    if (
      fromDate < today &&
      exceptionForm.EffectiveFrom !== exceptionForm.OriginalFrom
    ) {
      SwalHelper.warning("Validation", PAST_DATE_MESSAGE);
      return;
    }

    if (exceptionForm.EffectiveTo) {
      const toDate = parseDisplayDate(exceptionForm.EffectiveTo);

      if (!toDate) {
        SwalHelper.warning(
          "Validation",
          "Please enter a valid Effective To date (dd/mm/yyyy).",
        );
        return;
      }

      if (
        toDate < today &&
        exceptionForm.EffectiveTo !== exceptionForm.OriginalTo
      ) {
        SwalHelper.warning("Validation", PAST_DATE_MESSAGE);
        return;
      }

      if (toDate < fromDate) {
        SwalHelper.warning(
          "Validation",
          "Effective To cannot be earlier than Effective From.",
        );
        return;
      }
    }

    const payload = {
      DayOfWeek: Number(exceptionForm.DayOfWeek),

      // Empty means every occurrence (SQL NULL).
      WeekOccurrence:
        exceptionForm.WeekOccurrence === ""
          ? null
          : Number(exceptionForm.WeekOccurrence),

      IsWeekOff: exceptionForm.IsWeekOff,

      EffectiveFrom: displayToIso(exceptionForm.EffectiveFrom),
      EffectiveTo: exceptionForm.EffectiveTo
        ? displayToIso(exceptionForm.EffectiveTo)
        : null,

      ModifiedBy: modifiedBy,

      // NULL means insert; otherwise update.
      ExceptionId: exceptionForm.ExceptionId
        ? Number(exceptionForm.ExceptionId)
        : null,
    };

    try {
      loadingRef.current.startLoading();

      const response = await agent.post(SaveCollegeWeekOffException, payload);
      const result = response?.data;

      if (!isSuccess(result)) {
        throw new Error(
          getMessage(result) ?? "Unable to save the weekly-off exception.",
        );
      }

      setShowExceptionForm(false);
      setExceptionForm(EMPTY_EXCEPTION);

      await SwalHelper.success(
        "Success",
        getMessage(result) ?? "Weekly-off exception saved successfully.",
      );

      await fetchSettings();
    } catch (error) {
      console.error("Save weekly-off exception:", error);

      SwalHelper.error(
        getErrorMessage(error) || "Failed to save the weekly-off exception.",
      );
    } finally {
      loadingRef.current.stopLoading();
    }
  };

  // -------------------------------------------------------
  // DELETE WEEKLY-OFF EXCEPTION
  // -------------------------------------------------------

  // DELETE WORKFLOW DISABLED FOR NOW (backend has no delete-exception route yet)
  /*
  const handleDeleteException = async (exception) => {
    if (!collegeId) return;

    const confirmation = await SwalHelper.confirm({
      title: "Delete weekly-off exception?",
      text: "This weekly-off exception will be deleted.",
      confirmText: "Yes, delete",
      cancelText: "Cancel",
    });

    if (!confirmation.isConfirmed) return;

    try {
      loadingRef.current.startLoading();

      const response = await agent.post(DeleteCollegeWeekOffException, {
        ExceptionId: Number(exception.ExceptionId),
        ModifiedBy: modifiedBy,
      });

      const result = response?.data;

      if (!isSuccess(result)) {
        throw new Error(
          getMessage(result) ?? "Unable to delete the weekly-off exception.",
        );
      }

      await SwalHelper.success(
        "Success",
        getMessage(result) ?? "Weekly-off exception deleted successfully.",
      );

      await fetchSettings();
    } catch (error) {
      console.error("Delete weekly-off exception:", error);

      SwalHelper.error(
        getErrorMessage(error) || "Failed to delete the weekly-off exception.",
      );
    } finally {
      loadingRef.current.stopLoading();
    }
  };
  */

  // Earliest selectable date: today.
  const minSelectableDate = startOfToday();

  // "Effective To" cannot be before "Effective From" (or today).
  const effectiveFromDate = parseDisplayDate(exceptionForm.EffectiveFrom);
  const minEffectiveToDate =
    effectiveFromDate && effectiveFromDate > minSelectableDate
      ? effectiveFromDate
      : minSelectableDate;

  // Show the full-page loader only on the very first load.
  if (isLoading && holidays.length === 0 && exceptions.length === 0) {
    return <Loader />;
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-6">
      {/* PAGE HEADER */}
      <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <div className="mb-2 flex items-center gap-3">
            <div className="rounded-xl bg-blue-100 p-3 text-blue-700">
              <FaCalendarAlt size={23} />
            </div>

            <div>
              <h1 className="text-2xl font-bold text-gray-800">
                Holiday & Attendance Management
              </h1>

              <p className="mt-1 text-sm text-gray-500">
                Manage institute holidays and weekly-off settings.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-40">
            <DropdownComponent
              label="Year"
              disabled
              options={YEAR_OPTIONS}
              value={selectedYear}
              onChange={(year) => setSelectedYear(Number(year))}
            />
          </div>

          <button
            type="button"
            className={secondaryButton}
            onClick={fetchSettings}
            disabled={isLoading}
          >
            <FaSyncAlt />
            Refresh
          </button>
        </div>
      </div>

      {/* SUMMARY CARDS */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            title: "Total Holidays",
            value: holidays.length,
            icon: <FaCalendarCheck />,
            color: "bg-blue-100 text-blue-700",
          },
          {
            title: "Common Holidays",
            value: commonHolidayCount,
            icon: <FaCalendarAlt />,
            color: "bg-green-100 text-green-700",
          },
          {
            title: "Institute Holidays",
            value: collegeHolidayCount,
            icon: <FaCalendarPlus />,
            color: "bg-purple-100 text-purple-700",
          },
          {
            title: "Weekly-Off Exceptions",
            value: exceptions.length,
            icon: <FaClock />,
            color: "bg-orange-100 text-orange-700",
          },
        ].map((card) => (
          <div
            key={card.title}
            className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">{card.title}</p>

                <p className="mt-2 text-3xl font-bold text-gray-800">
                  {card.value}
                </p>
              </div>

              <div className={`rounded-xl p-3 ${card.color}`}>{card.icon}</div>
            </div>
          </div>
        ))}
      </div>

      {/* TABS */}
      <div className="mb-5 flex gap-2 border-b border-gray-200">
        <button
          type="button"
          onClick={() => setActiveTab("holidays")}
          className={`border-b-2 px-5 py-3 text-sm font-semibold ${
            activeTab === "holidays"
              ? "border-blue-600 text-blue-700"
              : "border-transparent text-gray-500 hover:text-gray-800"
          }`}
        >
          <FaCalendarAlt className="mr-2 inline" />
          Holidays
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("weekly")}
          className={`border-b-2 px-5 py-3 text-sm font-semibold ${
            activeTab === "weekly"
              ? "border-blue-600 text-blue-700"
              : "border-transparent text-gray-500 hover:text-gray-800"
          }`}
        >
          <FaClock className="mr-2 inline" />
          Weekly Off
        </button>
      </div>

      {/* ================================================== */}
      {/* HOLIDAYS TAB */}
      {/* ================================================== */}

      {activeTab === "holidays" && (
        <div className="space-y-5">
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm md:p-5">
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
              <div>
                <h2 className="text-lg font-bold text-gray-800">
                  Institute Holiday Calendar
                </h2>

                <p className="mt-1 text-sm text-gray-500">
                  Common holidays are set centrally and can be removed from your
                  calendar. Institute holidays are yours to edit or remove.
                </p>
              </div>

              <button
                type="button"
                className={primaryButton}
                onClick={openAddHoliday}
              >
                <FaPlus />
                Add Institute Holiday
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 items-end gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  Search
                </label>

                <input
                  type="text"
                  className={inputClass}
                  placeholder="Search holiday name or type..."
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                />
              </div>

              <DropdownComponent
                label="Source"
                options={HOLIDAY_SOURCE_OPTIONS}
                value={holidaySourceFilter}
                onChange={setHolidaySourceFilter}
              />

              <div className="flex items-center pb-2 text-sm text-gray-500">
                Showing {filteredHolidays.length} holidays for {selectedYear}
              </div>
            </div>
          </div>

          {/* HOLIDAY TABLE */}
          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-gray-100 text-xs uppercase text-gray-600">
                  <tr>
                    <th className="px-5 py-4">Date</th>
                    <th className="px-5 py-4">Holiday</th>
                    <th className="px-5 py-4">Type</th>
                    <th className="px-5 py-4">Source</th>
                    <th className="px-5 py-4">Description</th>
                    <th className="px-5 py-4 text-center">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {filteredHolidays.map((holiday, index) => (
                    <tr
                      key={
                        holiday.IsCommonHoliday
                          ? `common-${holiday.CommonHolidayId ?? index}`
                          : `college-${holiday.CollegeHolidayId ?? index}`
                      }
                      className="hover:bg-gray-50"
                    >
                      <td className="whitespace-nowrap px-5 py-4 font-medium text-gray-700">
                        {formatDate(holiday.HolidayDate)}
                      </td>

                      <td className="px-5 py-4">
                        <div className="font-semibold text-gray-800">
                          {holiday.HolidayName}
                        </div>
                      </td>

                      <td className="px-5 py-4 text-gray-600">
                        {holiday.HolidayType || "-"}
                      </td>

                      <td className="px-5 py-4">
                        {sourceBadge(holiday.IsCommonHoliday)}
                      </td>

                      <td className="max-w-xs px-5 py-4 text-gray-500">
                        <span className="line-clamp-2">
                          {holiday.Description || "-"}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center justify-center gap-2">
                          {!holiday.IsCommonHoliday && (
                            <>
                              <button
                                type="button"
                                title="Edit holiday"
                                className="rounded-lg bg-blue-50 p-2 text-blue-700 hover:bg-blue-100"
                                onClick={() => openEditHoliday(holiday)}
                              >
                                <FaEdit />
                              </button>

                              <button
                                type="button"
                                title="Remove holiday"
                                className="rounded-lg bg-red-50 p-2 text-red-600 hover:bg-red-100"
                                onClick={() => handleRemoveHoliday(holiday)}
                              >
                                <FaTrash />
                              </button>
                            </>
                          )}

                          {holiday.IsCommonHoliday && (
                            <>
                              {/* Same size as the Edit button, keeps the remove icons aligned */}
                              <span
                                aria-hidden="true"
                                className="invisible rounded-lg p-2"
                              >
                                <FaEdit />
                              </span>

                              <button
                                type="button"
                                title="Remove common holiday for this institute"
                                className="rounded-lg bg-orange-50 p-2 text-orange-700 hover:bg-orange-100"
                                onClick={() => handleRemoveHoliday(holiday)}
                              >
                                <FaTrash />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}

                  {filteredHolidays.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-5 py-12 text-center text-gray-500"
                      >
                        <FaCalendarAlt className="mx-auto mb-3 text-3xl text-gray-300" />

                        <p className="font-medium">No holidays found.</p>

                        <p className="mt-1 text-xs">
                          Try another search or add an institute holiday.
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* HOLIDAY ADD / EDIT FORM */}
          {showHolidayForm && (
            <div className="rounded-xl border border-blue-200 bg-white p-5 shadow-sm">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-gray-800">
                    {holidayForm.CollegeHolidayId
                      ? "Edit Institute Holiday"
                      : "Add Institute Holiday"}
                  </h3>

                  <p className="mt-1 text-sm text-gray-500">
                    This holiday will apply to the entire institute, not to an
                    individual course.
                  </p>
                </div>

                <button
                  type="button"
                  className="text-sm font-medium text-gray-500 hover:text-gray-800"
                  onClick={() => setShowHolidayForm(false)}
                >
                  Cancel
                </button>
              </div>

              <form
                onSubmit={handleHolidaySave}
                className="grid grid-cols-1 gap-4 md:grid-cols-2"
              >
                <DateInput
                  label="Holiday Date"
                  required
                  value={holidayForm.HolidayDate}
                  onChange={(value) =>
                    setHolidayForm((p) => ({ ...p, HolidayDate: value }))
                  }
                  minDate={minSelectableDate}
                />

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    Holiday Name *
                  </label>

                  <input
                    type="text"
                    className={inputClass}
                    placeholder="e.g. Institute Foundation Day"
                    value={holidayForm.HolidayName}
                    onChange={(e) =>
                      setHolidayForm((p) => ({
                        ...p,
                        HolidayName: e.target.value,
                      }))
                    }
                    maxLength={200}
                    required
                  />
                </div>

                <DropdownComponent
                  label="Holiday Type"
                  options={HOLIDAY_TYPE_OPTIONS}
                  value={holidayForm.HolidayType}
                  onChange={(value) =>
                    setHolidayForm((p) => ({ ...p, HolidayType: value }))
                  }
                />

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    Description
                  </label>

                  <textarea
                    className={inputClass}
                    rows={3}
                    maxLength={500}
                    placeholder="Optional description"
                    value={holidayForm.Description}
                    onChange={(e) =>
                      setHolidayForm((p) => ({
                        ...p,
                        Description: e.target.value,
                      }))
                    }
                  />
                </div>

                <div className="flex flex-wrap gap-3 md:col-span-2">
                  <button
                    type="submit"
                    className={primaryButton}
                    disabled={isLoading}
                  >
                    {holidayForm.CollegeHolidayId
                      ? "Update Holiday"
                      : "Save Holiday"}
                  </button>

                  <button
                    type="button"
                    className={secondaryButton}
                    onClick={() => setShowHolidayForm(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ================================================== */}
      {/* WEEKLY OFF TAB */}
      {/* ================================================== */}

      {activeTab === "weekly" && (
        <div className="space-y-5">
          {/* DEFAULT WEEKLY OFF */}
          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-green-100 p-3 text-green-700">
                <FaCalendarCheck size={21} />
              </div>

              <div>
                <h2 className="text-lg font-bold text-gray-800">
                  Default Weekly Off
                </h2>

                <p className="mt-1 text-sm text-gray-500">
                  These days are off every week by default. If your institute
                  follows a different schedule, add an exception below.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              {defaultWeeklyOffDays.map((day, index) => {
                const dayNumber = Number(getValue(day, "DayOfWeek", "value"));

                const dayName =
                  getValue(day, "DayName", "label") ??
                  DAYS.find((d) => d.value === dayNumber)?.label ??
                  "Unknown";

                return (
                  <div
                    key={`${dayNumber}-${index}`}
                    className="flex min-w-32 items-center gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3"
                  >
                    <FaCalendarCheck className="text-green-600" />

                    <div>
                      <p className="font-semibold text-green-800">{dayName}</p>

                      <p className="text-xs text-green-700">Default off</p>
                    </div>
                  </div>
                );
              })}

              {defaultWeeklyOffDays.length === 0 && (
                <p className="text-sm text-gray-500">
                  No default weekly-off days are set.
                </p>
              )}
            </div>
          </div>

          {/* EXCEPTION HEADER + TABLE */}
          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div>
                <h2 className="text-lg font-bold text-gray-800">
                  Institute Weekly-Off Exceptions
                </h2>

                <p className="mt-1 text-sm text-gray-500">
                  Override default weekly offs for particular weekdays,
                  occurrences, and date ranges.
                </p>
              </div>

              <button
                type="button"
                className={primaryButton}
                onClick={openAddException}
              >
                <FaPlus />
                Add Exception
              </button>
            </div>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-gray-100 text-xs uppercase text-gray-600">
                  <tr>
                    <th className="px-4 py-4">Day</th>
                    <th className="px-4 py-4">Occurrence</th>
                    <th className="px-4 py-4">Rule</th>
                    <th className="px-4 py-4">Effective From</th>
                    <th className="px-4 py-4">Effective To</th>
                    <th className="px-4 py-4 text-center">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {exceptions.map((exception, index) => {
                    const dayName =
                      DAYS.find((d) => d.value === exception.DayOfWeek)
                        ?.label ?? "Unknown";

                    const occurrence =
                      exception.WeekOccurrence == null
                        ? "Every occurrence"
                        : `${exception.WeekOccurrence}${ordinalSuffix(
                            exception.WeekOccurrence,
                          )} occurrence`;

                    return (
                      <tr
                        key={exception.ExceptionId ?? `exception-${index}`}
                        className="hover:bg-gray-50"
                      >
                        <td className="px-4 py-4 font-semibold text-gray-800">
                          {dayName}
                        </td>

                        <td className="px-4 py-4 text-gray-600">
                          {occurrence}
                        </td>

                        <td className="px-4 py-4">
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${
                              exception.IsWeekOff
                                ? "bg-green-100 text-green-700"
                                : "bg-orange-100 text-orange-700"
                            }`}
                          >
                            {exception.IsWeekOff ? "Weekly Off" : "Working Day"}
                          </span>
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-gray-600">
                          {formatDate(exception.EffectiveFrom)}
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-gray-600">
                          {exception.EffectiveTo
                            ? formatDate(exception.EffectiveTo)
                            : "No end date"}
                        </td>

                        <td className="px-4 py-4">
                          <div className="flex justify-center gap-2">
                            <button
                              type="button"
                              title="Edit exception"
                              className="rounded-lg bg-blue-50 p-2 text-blue-700 hover:bg-blue-100"
                              onClick={() => openEditException(exception)}
                            >
                              <FaEdit />
                            </button>

                            {/* DELETE DISABLED: delete exception
                            <button
                              type="button"
                              title="Delete exception"
                              className="rounded-lg bg-red-50 p-2 text-red-600 hover:bg-red-100"
                              onClick={() => handleDeleteException(exception)}
                            >
                              <FaTrash />
                            </button>
*/}
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {exceptions.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-5 py-12 text-center text-gray-500"
                      >
                        <FaClock className="mx-auto mb-3 text-3xl text-gray-300" />

                        <p className="font-medium">
                          No weekly-off exceptions configured.
                        </p>

                        <p className="mt-1 text-xs">
                          The institute will use the default weekly-off
                          settings.
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* EXCEPTION ADD / EDIT FORM */}
          {showExceptionForm && (
            <div className="rounded-xl border border-blue-200 bg-white p-5 shadow-sm">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-gray-800">
                    {exceptionForm.ExceptionId
                      ? "Edit Weekly-Off Exception"
                      : "Add Weekly-Off Exception"}
                  </h3>

                  <p className="mt-1 text-sm text-gray-500">
                    The exception applies to the institute during the selected
                    date range.
                  </p>
                </div>

                <button
                  type="button"
                  className="text-sm font-medium text-gray-500 hover:text-gray-800"
                  onClick={() => setShowExceptionForm(false)}
                >
                  Cancel
                </button>
              </div>

              <form
                onSubmit={handleExceptionSave}
                className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
              >
                <DropdownComponent
                  label="Day of Week"
                  required
                  options={DAY_OPTIONS}
                  value={exceptionForm.DayOfWeek}
                  onChange={(value) =>
                    setExceptionForm((p) => ({
                      ...p,
                      DayOfWeek: Number(value),
                    }))
                  }
                />

                <DropdownComponent
                  label="Week Occurrence"
                  options={OCCURRENCE_OPTIONS}
                  value={exceptionForm.WeekOccurrence}
                  onChange={(value) =>
                    setExceptionForm((p) => ({ ...p, WeekOccurrence: value }))
                  }
                />

                <DropdownComponent
                  label="Exception Rule"
                  required
                  options={RULE_OPTIONS}
                  value={exceptionForm.IsWeekOff}
                  onChange={(value) =>
                    setExceptionForm((p) => ({ ...p, IsWeekOff: value }))
                  }
                />

                <DateInput
                  label="Effective From"
                  required
                  value={exceptionForm.EffectiveFrom}
                  onChange={(value) =>
                    setExceptionForm((p) => ({ ...p, EffectiveFrom: value }))
                  }
                  minDate={minSelectableDate}
                />

                <div>
                  <DateInput
                    label="Effective To"
                    value={exceptionForm.EffectiveTo}
                    onChange={(value) =>
                      setExceptionForm((p) => ({ ...p, EffectiveTo: value }))
                    }
                    minDate={minEffectiveToDate}
                  />

                  <p className="mt-1 text-xs text-gray-500">
                    Leave empty for no end date.
                  </p>
                </div>

                <div className="flex items-end gap-3">
                  <button
                    type="submit"
                    className={primaryButton}
                    disabled={isLoading}
                  >
                    {exceptionForm.ExceptionId
                      ? "Update Exception"
                      : "Save Exception"}
                  </button>

                  <button
                    type="button"
                    className={secondaryButton}
                    onClick={() => setShowExceptionForm(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default HolidayAttendenceManage;
