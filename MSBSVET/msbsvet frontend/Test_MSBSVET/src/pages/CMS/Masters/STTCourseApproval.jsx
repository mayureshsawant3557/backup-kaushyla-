import React, { useCallback, useEffect, useMemo, useState, useContext } from "react";
import agent from "../../../lib/api/agent";
import Swal from "sweetalert2";
import {
    RefreshCw,
    CheckCircle2,
    Clock3,
    BookOpen,
    Filter,
    LoaderCircle,
} from "lucide-react";
import FilteredTableComponent from "../../../Component/formcomponent/FilteredTableComponent";
import {
    GetSTTCourseApprovalList,
    SaveSTTCourseApprovals,
} from "../../../Endpoints_All/STT/sttEndpoints";
import { GetInstituteIDByInstituteCode } from "../../../Endpoints_All/Base/Institute";
import { getIp } from "../../../Endpoints_All/Utils/fileUpload";
import { ThemeContext } from "../../../Component/Context/ThemeContext";

const getValue = (obj, ...keys) => {
    if (!obj) return undefined;

    for (const key of keys) {
        const actual = Object.keys(obj).find(
            (k) => k.toLowerCase() === key.toLowerCase()
        );

        if (actual !== undefined && obj[actual] != null) {
            return obj[actual];
        }
    }

    return undefined;
};

const getRows = (payload) => {
    let value = getValue(payload, "data", "result", "responseData") ?? payload;

    for (let i = 0; i < 4 && value && !Array.isArray(value); i++) {
        const nested = getValue(
            value,
            "data",
            "items",
            "records",
            "result",
            "rows"
        );

        if (nested === undefined || nested === value) break;

        value = nested;
    }

    if (Array.isArray(value)) return value;
    if (Array.isArray(value?.$values)) return value.$values;

    return [];
};

const getInstituteId = (row) =>
    Number(getValue(row, "InstituteID", "InstituteId", "CollegeID") || 0);

const getCourseId = (row) =>
    Number(getValue(row, "CourseID", "CourseId") || 0);

const getRowKey = (row) => `${getInstituteId(row)}-${getCourseId(row)}`;

const isApproved = (row) => {
    const value = getValue(row, "IsApproved", "isApproved");

    return (
        value === true ||
        value === 1 ||
        value === "1" ||
        String(value).toLowerCase() === "true"
    );
};

const fmt = (value) => Number(value || 0).toLocaleString("en-IN");

const fmtDate = (value) => {
    if (!value) return "—";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? String(value)
        : date.toLocaleString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
};

const getUser = () => {
    try {
        return JSON.parse(sessionStorage.getItem("userInfoAll") || "{}");
    } catch {
        return {};
    }
};

const inputClass =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200";

const readOnlyInputClass =
    "w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2.5 text-sm text-slate-700 outline-none cursor-not-allowed";

export default function STTShortTermCourseApproval() {
    const [rows, setRows] = useState([]);
    const [selected, setSelected] = useState({});
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const [collegeCode, setCollegeCode] = useState("");
    const [courseCode, setCourseCode] = useState("");

    const [instituteId, setInstituteId] = useState("0");
    const [courseId, setCourseId] = useState("0");
    const [approvalStatus, setApprovalStatus] = useState("2");

    const [pageNumber, setPageNumber] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [totalRecords, setTotalRecords] = useState(0);

    const user = getUser();

    const userLoginId = String(
       // user.UserID ??
        user.UserLoginID ??
        user.userloginid ??
        user.userId ??
        ""
    );

    const [approvedBy, setApprovedBy] = useState(userLoginId);
    const [createdByIPAddress, setCreatedByIPAddress] = useState("");

    const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
    const { color } = useContext(ThemeContext);

    // Fetch current user IP address for Created By IP Address
    useEffect(() => {
        const fetchIP = async () => {
            try {
                const response = await agent.get(getIp, {
                    headers: { accept: "*/*" },
                });

                const ip =
                    response?.ip ||
                    response?.data?.ip ||
                    response?.data?.IPAddress ||
                    response?.data?.ipAddress ||
                    "";

                setCreatedByIPAddress(String(ip || ""));
            } catch (error) {
                console.error("Error fetching IP:", error);
                setCreatedByIPAddress("");
            }
        };

        fetchIP();
    }, []);

    const fetchCourses = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const response = await agent.get(GetSTTCourseApprovalList, {
                params: {
                    instituteId: Number(instituteId || 0),
                    courseId: Number(courseId || 0),
                    isApproved: Number(approvalStatus),
                    pageNumber,
                    pageSize,
                },
            });


            console.log("Course Approval API response:", response);
            console.log("Course Approval API data:", response?.data);

            const payload = response.data;
            const resultRows = getRows(payload);

            setRows(resultRows);

            const envelope = getValue(payload, "data", "result") ?? payload;

            const total =
                getValue(envelope, "totalRecords", "TotalRecords") ??
                getValue(payload, "totalRecords", "TotalRecords") ??
                (resultRows.length
                    ? getValue(
                        resultRows[0],
                        "totalRecords",
                        "TotalRecords"
                    )
                    : undefined);

            setTotalRecords(Number(total ?? resultRows.length));
        } catch (e) {
            setRows([]);
            setTotalRecords(0);

            setError(
                e.response?.data?.message ||
                e.response?.data?.Message ||
                e.message ||
                "Unable to load course approvals."
            );
        } finally {
            setLoading(false);
        }
    }, [instituteId, courseId, approvalStatus, pageNumber, pageSize]);

    useEffect(() => {
        fetchCourses();
    }, [fetchCourses]);

    const pendingRows = useMemo(
        () => Object.values(selected).filter((row) => !isApproved(row)),
        [selected]
    );

    const visiblePendingRows = useMemo(
        () => rows.filter((row) => !isApproved(row)),
        [rows]
    );

    const visibleKeys = visiblePendingRows.map(getRowKey);

    const allPageSelected =
        visibleKeys.length > 0 &&
        visibleKeys.every((key) => Boolean(selected[key]));

    const approvedCount = rows.filter(isApproved).length;

    const toggleRow = (row) => {
        if (isApproved(row)) return;

        const key = getRowKey(row);

        setSelected((previous) => {
            const next = { ...previous };

            if (next[key]) {
                delete next[key];
            } else {
                next[key] = row;
            }

            return next;
        });
    };

    const togglePage = () => {
        setSelected((previous) => {
            const next = { ...previous };

            if (allPageSelected) {
                visibleKeys.forEach((key) => delete next[key]);
            } else {
                visiblePendingRows.forEach((row) => {
                    next[getRowKey(row)] = row;
                });
            }

            return next;
        });
    };

    const openCodeSearch = async () => {
        const enteredCollege = collegeCode.trim();
        const enteredCourse = courseCode.trim();

        if (!enteredCollege && !enteredCourse) {
            await Swal.fire({
                icon: "info",
                title: "Enter code",
                text: "Please enter College Code or Course Code to search.",
            });

            return;
        }

        setSelected({});
        setPageNumber(1);

        try {
            let resolvedInstituteId = 0;
            let resolvedCourseId = 0;

            // Resolve College Code to InstituteID
            if (enteredCollege) {
                const instituteResponse = await agent.get(
                    GetInstituteIDByInstituteCode,
                    {
                        params: {
                            InstituteCode: enteredCollege,
                        },
                    }
                );

                const institutePayload = instituteResponse?.data;
                const instituteValue =
                    getValue(institutePayload, "data", "Data") ??
                    institutePayload;

                resolvedInstituteId = Number(
                    getValue(
                        instituteValue,
                        "InstituteID",
                        "InstituteId",
                        "Data"
                    ) ??
                    (typeof instituteValue === "number" ||
                        typeof instituteValue === "string"
                        ? instituteValue
                        : 0)
                );

                if (!resolvedInstituteId) {
                    await Swal.fire({
                        icon: "warning",
                        title: "College not found",
                        text: `No institute ID was returned for college code ${enteredCollege}.`,
                    });

                    return;
                }
            }

            // Resolve Course Code to CourseID
            if (enteredCourse) {
                const lookupResponse = await agent.get(
                    GetSTTCourseApprovalList,
                    {
                        params: {
                            instituteId: resolvedInstituteId,
                            courseId: 0,
                            isApproved: 2,
                            pageNumber: 1,
                            pageSize: 1000,
                        },
                    }
                );

                const lookupRows = getRows(lookupResponse?.data);

                const match = lookupRows.find((row) => {
                    const code = String(
                        getValue(
                            row,
                            "CourseCode",
                            "Course_Code",
                            "CourseWithCourseCode"
                        ) ?? ""
                    )
                        .trim()
                        .toLowerCase();

                    return code === enteredCourse.toLowerCase();
                });

                resolvedCourseId = getCourseId(match || {});

                if (!resolvedCourseId) {
                    await Swal.fire({
                        icon: "warning",
                        title: "Course code not found",
                        text: `Could not map course code ${enteredCourse} to a CourseID.`,
                    });

                    return;
                }
            }

            setInstituteId(String(resolvedInstituteId));
            setCourseId(String(resolvedCourseId));
        } catch (e) {
            await Swal.fire({
                icon: "error",
                title: "Search failed",
                text:
                    e.response?.data?.message ||
                    e.response?.data?.Message ||
                    e.message ||
                    "Unable to resolve college/course codes.",
            });
        }
    };

    const resetFilters = () => {
        setCollegeCode("");
        setCourseCode("");
        setInstituteId("0");
        setCourseId("0");
        setApprovalStatus("0");
        setSelected({});
        setPageNumber(1);
    };

    const approveSelected = async () => {
        if (!pendingRows.length) {
            await Swal.fire({
                icon: "info",
                title: "No courses selected",
                text: "Select at least one pending course.",
            });

            return;
        }

        if (!approvedBy.trim()) {
            await Swal.fire({
                icon: "warning",
                title: "Missing approval details",
                text: "Approved By user login ID is required.",
            });

            return;
        }

        if (!createdByIPAddress.trim()) {
            await Swal.fire({
                icon: "warning",
                title: "Missing approval details",
                text: "Created By IP Address is required. Please refresh the page and try again.",
            });

            return;
        }

        const groups = Object.values(
            pendingRows.reduce((acc, row) => {
                const institute = getInstituteId(row);
                const course = getCourseId(row);

                if (!institute || !course) return acc;

                if (!acc[institute]) {
                    acc[institute] = {
                        InstituteID: institute,
                        CourseIDs: [],
                    };
                }

                if (!acc[institute].CourseIDs.includes(course)) {
                    acc[institute].CourseIDs.push(course);
                }

                return acc;
            }, {})
        );

        if (!groups.length) {
            await Swal.fire({
                icon: "error",
                title: "Invalid selection",
                text: "Selected rows must contain valid InstituteID and CourseID values.",
            });

            return;
        }

        const confirmation = await Swal.fire({
            icon: "question",
            title: "Approve selected courses?",
            text: `Approve ${pendingRows.length} course(s) across ${groups.length} institute(s)?`,
            showCancelButton: true,
            confirmButtonText: "Confirm Approval",
            cancelButtonText: "Cancel",
            confirmButtonColor: "#334155",
            cancelButtonColor: "#64748b",
        });

        if (!confirmation.isConfirmed) return;

        setSaving(true);

        try {
            const response = await agent.post(SaveSTTCourseApprovals, {
                approvalJson: JSON.stringify(groups),
                approvedBy: approvedBy.trim(),
                createdByIPAddress: createdByIPAddress.trim(),
            });

            const payload = response.data;
            const envelope = getValue(payload, "data", "result") ?? payload;
            const first = Array.isArray(envelope) ? envelope[0] : envelope;

            const message =
                getValue(first, "message", "Message") ??
                getValue(payload, "message", "Message") ??
                "Course approvals saved successfully.";

            const success = getValue(first, "success", "Success");

            if (
                success === false ||
                success === 0 ||
                String(success).toLowerCase() === "false"
            ) {
                throw new Error(message);
            }

            setSelected({});

            await Swal.fire({
                icon: "success",
                title: "Approval completed",
                text: message,
                confirmButtonColor: "#334155",
            });

            await fetchCourses();
        } catch (e) {
            await Swal.fire({
                icon: "error",
                title: "Approval failed",
                text:
                    e.response?.data?.message ||
                    e.response?.data?.Message ||
                    e.message ||
                    "Unable to save course approvals.",
            });
        } finally {
            setSaving(false);
        }
    };

    const columns = useMemo(() => [
        { key: "select", header: "Select", width: "70px", sortable: false, excludeFromExport: true },
        { key: "InstituteRegistrationNo", header: "College Code" },
        { key: "InstituteName", header: "Institute" },
      
        { key: "CourseWithCourseCode", header: "Course" },
        //{ key: "CourseCode", header: "Course Code" },
        { key: "ApprovedUnits", header: "Approved Units" },
        { key: "ProposedUnits", header: "Proposed Units" },
        { key: "TotalUnits", header: "Total Units" },
        { key: "Duration", header: "Duration" },
        { key: "IsApproved", header: "Status", sortable: false },
        { key: "Approvedby", header: "Approved By" },
        { key: "ApprovedDateTime", header: "Approval Date" },
    ], []);

    const renderCell = (item, column) => {
        if (column.key === "select") {
            const key = getRowKey(item);
            const approved = isApproved(item);

            return (
                <input
                    type="checkbox"
                    aria-label={`Select course ${getCourseId(item)}`}
                    checked={Boolean(selected[key])}
                    disabled={approved || saving}
                    onChange={() => toggleRow(item)}
                    className="h-4 w-4 cursor-pointer accent-slate-800 disabled:opacity-40"
                />
            );
        }

        if (column.key === "InstituteName") {
            return (
                getValue(item, "InstituteName", "CollegeName", "InstitutionName") ||
                `Institute ${getInstituteId(item)}`
            );
        }

        if (column.key === "InstituteRegistrationNo") {
            return (
                getValue(
                    item,
                    "InstituteRegistrationNo",
                    "CollegeRegistrationNo",
                    "RegistrationNo"
                ) || "—"
            );
        }

        if (column.key === "CourseWithCourseCode") {
            return (
                getValue(
                    item,
                    "CourseWithCourseCode",
                    "NameofCourse",
                    "CourseName"
                ) || `Course ${getCourseId(item)}`
            );
        }

        if (column.key === "CourseCode") {
            return getValue(item, "CourseCode", "Course_Code") || "—";
        }

        if (column.key === "ApprovedUnits") {
            return getValue(item, "ApprovedUnits") ?? "—";
        }

        if (column.key === "ProposedUnits") {
            return getValue(item, "ProposedUnits") ?? "—";
        }

        if (column.key === "TotalUnits") {
            return getValue(item, "TotalUnits") ?? "—";
        }

        if (column.key === "Duration") {
            return getValue(item, "Duration") ?? "—";
        }

        if (column.key === "IsApproved") {
            const approved = isApproved(item);

            return (
                <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${approved
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-amber-200 bg-amber-50 text-amber-700"
                        }`}
                >
                    {approved ? (
                        <CheckCircle2 size={13} />
                    ) : (
                        <Clock3 size={13} />
                    )}
                    {approved ? "Approved" : "Pending"}
                </span>
            );
        }

        if (column.key === "Approvedby") {
            return getValue(item, "Approvedby", "ApprovedBy") || "—";
        }

        if (column.key === "ApprovedDateTime") {
            return fmtDate(
                getValue(
                    item,
                    "ApprovedDateTime",
                    "ApprovalDate",
                    "ApprovedOn"
                )
            );
        }

        return item[column.key] ?? "—";
    };

    return (
        <div className="space-y-6 p-4 sm:px-6 lg:px-8">
            <fieldset className="rounded border border-gray-300 p-4">

                <legend
                    className={`rounded border border-black  ${color} px-4 py-1 text-xl font-bold text-white`}
                >
                    <div className="flex items-center gap-2">

                        Short-Term Course Approval
                    </div>
                </legend>
            <div className="mx-auto max-w-[1600px] space-y-5">
                <header className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
                    

                   

                        {/*<button
                        type="button"
                        onClick={fetchCourses}
                        disabled={loading || saving}
                        className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50"
                    >
                        <RefreshCw
                            size={16}
                            className={loading ? "animate-spin" : ""}
                        />
                        Refresh
                    </button> */}
                </header>

                <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {[
                        ["Records on page", rows.length],
                        ["Pending", rows.length - approvedCount],
                        ["Approved", approvedCount],
                        ["Selected", pendingRows.length],
                    ].map(([label, value]) => (
                        <div
                            key={label}
                            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                        >
                            <p className="text-sm text-slate-500">{label}</p>

                            <p className="mt-1 text-2xl font-bold text-slate-900">
                                {fmt(value)}
                            </p>
                        </div>
                    ))}
                </section>

                <fieldset className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <legend className="px-2 text-sm font-bold text-slate-800">
                        <span className="inline-flex items-center gap-2">
                            <Filter size={16} /> Search and filters
                        </span>
                    </legend>

                    <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-end">
                        <div className="min-w-0 flex-1">
                            <label className="mb-1 block text-sm font-medium text-slate-700">
                                College Code
                            </label>

                            <input
                                className={inputClass}
                                value={collegeCode}
                                onChange={(e) =>
                                    setCollegeCode(e.target.value)
                                }
                                placeholder="e.g. MSB..."
                            />
                        </div>

                        <div className="min-w-0 flex-1">
                            <label className="mb-1 block text-sm font-medium text-slate-700">
                                Course Code
                            </label>

                            <input
                                className={inputClass}
                                value={courseCode}
                                onChange={(e) => setCourseCode(e.target.value)}
                                placeholder="Enter course code"
                            />
                        </div>

                        <div className="min-w-[180px]">
                            <label className="mb-1 block text-sm font-medium text-slate-700">
                                Approval Status
                            </label>

                            <select
                                className={inputClass}
                                value={approvalStatus}
                                onChange={(e) => {
                                    setApprovalStatus(e.target.value);
                                    setPageNumber(1);
                                    setSelected({});
                                }}
                            >
                                <option value="2">All</option>
                                <option value="0">
                                    Pending 
                                </option>
                                <option value="1">Approved</option>
                               
                            </select>
                        </div>

                        <button
                            type="button"
                            onClick={openCodeSearch}
                            className="rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
                        >
                            Search by codes
                        </button>

                        <button
                            type="button"
                            onClick={resetFilters}
                            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"
                        >
                            Reset
                        </button>
                    </div>

                    <p className="mt-2 text-xs text-slate-500">
                        Use “Search by codes” to resolve College Code and Course
                        Code to their IDs before loading results.
                    </p>
                </fieldset>

                <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                    <div className="mb-4 flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h2 className="font-semibold text-slate-900">
                                Proposed courses
                            </h2>

                            <p className="mt-1 text-sm text-slate-500">
                                Select pending courses using checkboxes;
                                selection is retained across pages.
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                                <input
                                    type="checkbox"
                                    checked={allPageSelected}
                                    disabled={
                                        loading ||
                                        saving ||
                                        visiblePendingRows.length === 0
                                    }
                                    onChange={togglePage}
                                    className="h-4 w-4 accent-slate-800"
                                />
                                Select pending on page
                            </label>

                            <button
                                type="button"
                                onClick={() => setSelected({})}
                                disabled={!pendingRows.length || saving}
                                className="text-sm font-medium text-slate-600 underline disabled:opacity-40"
                            >
                                Clear selection
                            </button>

                            <button
                                type="button"
                                onClick={approveSelected}
                                disabled={
                                    saving ||
                                    !pendingRows.length ||
                                    !approvedBy.trim() ||
                                    !createdByIPAddress.trim()
                                }
                                className="inline-flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                            >
                                {saving && (
                                    <LoaderCircle
                                        size={16}
                                        className="animate-spin"
                                    />
                                )}
                                Approve {pendingRows.length} course(s)
                            </button>
                        </div>
                    </div>

                    <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                            <label className="mb-1 block text-sm font-medium text-slate-700">
                                Approved By
                            </label>

                            <input
                                className={readOnlyInputClass}
                                value={approvedBy}
                                readOnly
                                placeholder="User login ID"
                            />
                        </div>

                        {/*<div>
                            <label className="mb-1 block text-sm font-medium text-slate-700">
                                Created By IP Address
                            </label>

                            <input
                                className={readOnlyInputClass}
                                value={createdByIPAddress}
                                readOnly
                                placeholder="Fetching IP address..."
                            />
                        </div> */}
                    </div>

                    {loading ? (
                        <div className="flex items-center justify-center gap-3 py-12 text-slate-500">
                            <LoaderCircle className="animate-spin" />
                            Loading course approvals...
                        </div>
                    ) : error ? (
                        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                            {error}
                        </div>
                    ) : (
                        <FilteredTableComponent
                            data={rows}
                            columns={columns}
                            filterColumns={[
                                "institute",
                                "registration",
                                "course",
                                "courseCode",
                                "status",
                            ]}
                            renderCell={renderCell}
                            searchable
                            sortable
                            exportable
                            showSearch
                            showExport
                            showExcelTemplate={false}
                            title="Short-Term Course Approval"
                            exportFileName="STT_Course_Approval"
                            tableId="stt-course-approval-table"
                            className="mt-2"
                            maxHeight="600px"
                            stickyHeader
                        />
                    )}

                    {!loading && !error && rows.length === 0 && (
                        <p className="py-8 text-center text-sm text-slate-500">
                            No courses found for the selected filters.
                        </p>
                    )}

                    <div className="mt-4 flex flex-col justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
                        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
                            <label htmlFor="stt-page-size">
                                Rows per page
                            </label>

                            <select
                                id="stt-page-size"
                                value={pageSize}
                                onChange={(e) => {
                                    setPageSize(Number(e.target.value));
                                    setPageNumber(1);
                                }}
                                className="rounded-lg border border-slate-300 bg-white px-2 py-2"
                            >
                                <option value={10}>10</option>
                                <option value={20}>20</option>
                                <option value={50}>50</option>
                                <option value={100}>100</option>
                            </select>

                            <span>
                                Showing{" "}
                                {totalRecords
                                    ? (pageNumber - 1) * pageSize + 1
                                    : 0}
                                –
                                {Math.min(
                                    pageNumber * pageSize,
                                    totalRecords
                                )}{" "}
                                of {fmt(totalRecords)}
                            </span>
                        </div>

                        <div className="flex items-center gap-2">
                            <span className="mr-2 text-sm text-slate-500">
                                Page {pageNumber} of {totalPages}
                            </span>

                            <button
                                type="button"
                                disabled={pageNumber <= 1 || loading}
                                onClick={() =>
                                    setPageNumber((p) => Math.max(1, p - 1))
                                }
                                className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-40"
                            >
                                Previous
                            </button>

                            <button
                                type="button"
                                disabled={pageNumber >= totalPages || loading}
                                onClick={() =>
                                    setPageNumber((p) =>
                                        Math.min(totalPages, p + 1)
                                    )
                                }
                                className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-40"
                            >
                                Next
                            </button>
                        </div>
                    </div>
                </section>
                </div>
            </fieldset>
        </div>
    );
}