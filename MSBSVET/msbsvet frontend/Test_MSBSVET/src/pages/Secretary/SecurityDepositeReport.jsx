import React, {
    useState,
    useEffect,
    useContext,
    useMemo,
    useCallback,
} from "react";
import {
    FaBuilding,
    FaFileAlt,
    FaLayerGroup,
    FaReceipt,
    FaRupeeSign,
    FaCalendarDay,
} from "react-icons/fa";
import agent from "../../lib/api/agent";
import Swal from "sweetalert2";
import { Search, RotateCcw, FileSpreadsheet, FileText } from "lucide-react";
import FilteredTableComponent from "../../Component/formcomponent/FilteredTableComponent";
import DropdownComponent from "../../Component/formcomponent/DropdownComponent";
import { ThemeContext } from "../../Component/Context/ThemeContext";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import "jspdf-autotable";
import { GetSecurityDepositeDetails } from "../../Endpoints_All/Secretary/StaffManagement"; 

// TODO: move this into Endpoints_All/... like GetSecretaryDVETOInstituteStatus
// (path is relative to agent's baseURL - adjust if your baseURL does not include /api)
//const GetSecurityDepositeDetails = "ReportByInstitute/GetSecurityDepositeDetails";

const ALL = "ALL";

const initialFilters = {
    FromDate: "",
    ToDate: "",
    ApprovedCategory: ALL,
    PaymentStatus: ALL,
};

// ─── helpers ───────────────────────────────────────────────────────────────
const toNum = (v) => Number(v) || 0;

const inr = (n) =>
    new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
    }).format(n || 0);

// "2026-09-28 14:53:26.063" or ISO -> "2026-09-28"
const getDay = (v) => (v ? String(v).slice(0, 10) : "");

// -> "28-09-2026 14:53:26"
const formatDateTime = (v) => {
    if (!v) return "-";
    const [d, t = ""] = String(v).replace("T", " ").split(" ");
    const [y, m, dd] = d.split("-");
    return `${dd}-${m}-${y} ${t.slice(0, 8)}`.trim();
};

const todayStr = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

// handles slightly different column naming coming from the API
const normalise = (r) => ({
    CollegeRegistrationNo: r.CollegeRegistrationNo ?? "",
    CollegeName: r.CollegeName ?? "",
    Course: r.Course ?? "",
    Shift: r.Shift ?? "",
    Unit: r.Unit ?? "",
    UnitID: r.UnitID ?? "",
    OverAllTotal: toNum(r.OverAllTotal),
    TransactionID: r.TransactionID ?? "",
    PaymentDateTime: r.PaymentDateTime ?? "",
    ApprovedCategory: r.ApprovedCategory ?? "",
    PerUnit: toNum(
        r.PerUnitSecurityDeposit ??
        r["Per Unit SecurityDeposit"] ??
        r[" Per Unit SecurityDeposit "],
    ),
    PaymentStatus: r.PaymentStatus ?? "",
    PayeeApplicationID: r.PayeeApplicationID ?? "",
});

const distinct = (list, fn) => new Set(list.map(fn)).size;
const sumPerUnit = (list) => list.reduce((s, r) => s + r.PerUnit, 0);

// NOTE: OverAllTotal repeats on every course row of the same transaction,
// so all totals are built from the per-unit fee (never sum OverAllTotal).
function computeStats(list) {
    const byApp = new Map();
    const byCat = new Map();
    list.forEach((r) => {
        if (!byApp.has(r.PayeeApplicationID)) byApp.set(r.PayeeApplicationID, []);
        byApp.get(r.PayeeApplicationID).push(r);
        if (!byCat.has(r.ApprovedCategory)) byCat.set(r.ApprovedCategory, []);
        byCat.get(r.ApprovedCategory).push(r);
    });

    return {
        Colleges: distinct(list, (r) => r.CollegeRegistrationNo),
        Applications: byApp.size,
        Courses: distinct(list, (r) => r.Course),
        Units: distinct(list, (r) => r.UnitID),
        Transactions: distinct(list, (r) => r.TransactionID),
        TotalFee: sumPerUnit(list),
        byApplication: Array.from(byApp.entries())
            .map(([id, g]) => ({
                PayeeApplicationID: id,
                CollegeName: g[0].CollegeName,
                ApprovedCategory: g[0].ApprovedCategory,
                CourseCount: distinct(g, (r) => r.Course),
                UnitCount: distinct(g, (r) => r.UnitID),
                TransactionCount: distinct(g, (r) => r.TransactionID),
                PerUnitFee: Math.max(...g.map((r) => r.PerUnit)),
                TotalFee: sumPerUnit(g),
            }))
            .sort((a, b) => a.PayeeApplicationID.localeCompare(b.PayeeApplicationID)),
        byCategory: Array.from(byCat.entries()).map(([cat, g]) => ({
            ApprovedCategory: cat || "-",
            ApplicationCount: distinct(g, (r) => r.PayeeApplicationID),
            UnitCount: distinct(g, (r) => r.UnitID),
            TotalFee: sumPerUnit(g),
        })),
    };
}

const TONES = {
    blue: {
        card: "bg-blue-50 border-blue-500",
        value: "text-blue-800",
        icon: "bg-blue-100 text-blue-600",
    },
    yellow: {
        card: "bg-yellow-50 border-yellow-500",
        value: "text-yellow-800",
        icon: "bg-yellow-100 text-yellow-600",
    },
    teal: {
        card: "bg-teal-50 border-teal-500",
        value: "text-teal-800",
        icon: "bg-teal-100 text-teal-600",
    },
    green: {
        card: "bg-green-50 border-green-500",
        value: "text-green-800",
        icon: "bg-green-100 text-green-600",
    },
    purple: {
        card: "bg-purple-50 border-purple-500",
        value: "text-purple-800",
        icon: "bg-purple-100 text-purple-600",
    },
    red: {
        card: "bg-red-50 border-red-500",
        value: "text-red-800",
        icon: "bg-red-100 text-red-600",
    },
};

const StatCard = ({ label, value, icon, tone = "blue" }) => {
    const t = TONES[tone];
    return (
        <div
            className={`${t.card} border-l-4 rounded-lg shadow-md p-4 flex items-center justify-between transition-all duration-200 hover:shadow-lg hover:-translate-y-1`}
        >
            <div>
                <p className="text-gray-600 text-sm">{label}</p>
                <p className={`text-2xl font-bold ${t.value}`}>{value}</p>
            </div>
            <div className={`${t.icon} rounded-full p-2.5`}>{icon}</div>
        </div>
    );
};

const SecurityDepositReportPage = () => {
    const { color } = useContext(ThemeContext);

    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(false);
    const [hasLoaded, setHasLoaded] = useState(false);
    const [resetKey, setResetKey] = useState(0);

    const [filters, setFilters] = useState(initialFilters); // what user is editing
    const [applied, setApplied] = useState(initialFilters); // what is applied on Search
    const [searchTerm, setSearchTerm] = useState("");

    const [currentPage, setCurrentPage] = useState(1);
    const [rowsPerPage, setRowsPerPage] = useState(100);

    // ─── Fetch ─────────────────────────────────────────────────────────────
    const fetchData = useCallback(async () => {
        setLoading(true);
        setCurrentPage(1);
        try {
            const response = await agent.get(GetSecurityDepositeDetails, {
                timeout: 300000,
            });

            // supports { Status:"Success", Data:[...] } and a plain array
            const payload = response.data;
            const list = Array.isArray(payload)
                ? payload
                : payload?.Status === "Success"
                    ? payload.Data || []
                    : [];
            setRows(list.map(normalise));
        } catch (error) {
            Swal.fire({
                icon: "error",
                title: "Error",
                text: `Error loading security deposit details: ${error.message}`,
            });
            setRows([]);
        } finally {
            setLoading(false);
            setHasLoaded(true);
        }
    }, []);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    // ─── Handlers ──────────────────────────────────────────────────────────
    const handleChange = useCallback((name, value) => {
        setFilters((prev) => ({ ...prev, [name]: value }));
    }, []);

    const handleSearch = useCallback(() => {
        if (
            filters.FromDate &&
            filters.ToDate &&
            filters.FromDate > filters.ToDate
        ) {
            Swal.fire({
                icon: "warning",
                title: "Invalid Dates",
                text: "From Date cannot be after To Date.",
            });
            return;
        }
        setApplied(filters);
        setCurrentPage(1);
    }, [filters]);

    const handleToday = useCallback(() => {
        const t = todayStr();
        const next = { ...filters, FromDate: t, ToDate: t };
        setFilters(next);
        setApplied(next);
        setCurrentPage(1);
    }, [filters]);

    const handleReset = useCallback(() => {
        setFilters(initialFilters);
        setApplied(initialFilters);
        setSearchTerm("");
        setResetKey((k) => k + 1);
        fetchData();
    }, [fetchData]);

    // ─── Dropdown options (built from data) ────────────────────────────────
    const categoryOptions = useMemo(
        () => [
            { value: ALL, label: "All" },
            ...Array.from(new Set(rows.map((r) => r.ApprovedCategory)))
                .filter(Boolean)
                .map((c) => ({ value: c, label: c })),
        ],
        [rows],
    );

    const statusOptions = useMemo(
        () => [
            { value: ALL, label: "All" },
            ...Array.from(new Set(rows.map((r) => r.PaymentStatus)))
                .filter(Boolean)
                .map((s) => ({ value: s, label: s })),
        ],
        [rows],
    );

    // ─── Filtering ─────────────────────────────────────────────────────────
    const filteredRows = useMemo(() => {
        const term = searchTerm.trim().toLowerCase();
        return rows.filter((r) => {
            const day = getDay(r.PaymentDateTime);
            if (applied.FromDate && day < applied.FromDate) return false;
            if (applied.ToDate && day > applied.ToDate) return false;
            if (
                applied.ApprovedCategory !== ALL &&
                r.ApprovedCategory !== applied.ApprovedCategory
            )
                return false;
            if (
                applied.PaymentStatus !== ALL &&
                r.PaymentStatus !== applied.PaymentStatus
            )
                return false;
            if (term) {
                return (
                    r.CollegeName.toLowerCase().includes(term) ||
                    r.Course.toLowerCase().includes(term) ||
                    String(r.PayeeApplicationID).toLowerCase().includes(term) ||
                    String(r.CollegeRegistrationNo).toLowerCase().includes(term) ||
                    String(r.TransactionID).toLowerCase().includes(term)
                );
            }
            return true;
        });
    }, [rows, applied, searchTerm]);

    const stats = useMemo(() => computeStats(filteredRows), [filteredRows]);

    // today's payments - always from the full data, independent of filters
    const today = useMemo(() => {
        const t = todayStr();
        const list = rows.filter((r) => getDay(r.PaymentDateTime) === t);
        return {
            Transactions: distinct(list, (r) => r.TransactionID),
            TotalFee: sumPerUnit(list),
        };
    }, [rows]);

    const paginatedRows = useMemo(() => {
        const start = (currentPage - 1) * rowsPerPage;
        return filteredRows.slice(start, start + rowsPerPage);
    }, [filteredRows, currentPage, rowsPerPage]);

    const totalPages = useMemo(
        () => Math.max(1, Math.ceil(filteredRows.length / rowsPerPage)),
        [filteredRows, rowsPerPage],
    );

    // ─── Export (Excel / PDF) ──────────────────────────────────────────────
    const buildDetailExport = (source) =>
        source.map((r, i) => ({
            "Sr. No.": i + 1,
            "Application ID": r.PayeeApplicationID,
            "College Reg No": r.CollegeRegistrationNo,
            "College Name": r.CollegeName,
            Course: r.Course,
            Shift: r.Shift,
            Unit: r.Unit,
            "Unit ID": r.UnitID,
            "Transaction ID": r.TransactionID,
            "Payment Date": formatDateTime(r.PaymentDateTime),
            "Approval Category": r.ApprovedCategory,
            "Per Unit Fee": r.PerUnit,
            "Transaction Total": r.OverAllTotal,
            "Payment Status": r.PaymentStatus,
        }));

    const buildAppExport = () =>
        stats.byApplication.map((a, i) => ({
            "Sr. No.": i + 1,
            "Application ID": a.PayeeApplicationID,
            "College Name": a.CollegeName,
            "Approval Category": a.ApprovedCategory,
            Courses: a.CourseCount,
            Units: a.UnitCount,
            Transactions: a.TransactionCount,
            "Per Unit Fee": a.PerUnitFee,
            "Total Fee": a.TotalFee,
        }));

    const downloadExcel = useCallback(
        (complete = false) => {
            const source = complete ? filteredRows : paginatedRows;
            if (!source.length) {
                Swal.fire({
                    title: "No Data",
                    text: "No data available to export.",
                    icon: "warning",
                });
                return;
            }

            const wb = XLSX.utils.book_new();

            const summarySheet = XLSX.utils.json_to_sheet([
                { Metric: "Colleges", Value: stats.Colleges },
                { Metric: "Applications", Value: stats.Applications },
                { Metric: "Courses", Value: stats.Courses },
                { Metric: "Units", Value: stats.Units },
                { Metric: "Transactions", Value: stats.Transactions },
                { Metric: "Total Security Deposit", Value: stats.TotalFee },
                ...stats.byCategory.map((c) => ({
                    Metric: `${c.ApprovedCategory} (${c.UnitCount} units)`,
                    Value: c.TotalFee,
                })),
            ]);
            summarySheet["!cols"] = [{ wch: 36 }, { wch: 18 }];
            XLSX.utils.book_append_sheet(wb, summarySheet, "Summary");

            const appSheet = XLSX.utils.json_to_sheet(buildAppExport());
            appSheet["!cols"] = [
                { wch: 8 },
                { wch: 18 },
                { wch: 45 },
                { wch: 20 },
                { wch: 10 },
                { wch: 10 },
                { wch: 14 },
                { wch: 14 },
                { wch: 14 },
            ];
            XLSX.utils.book_append_sheet(wb, appSheet, "Application Wise");

            const detailSheet = XLSX.utils.json_to_sheet(buildDetailExport(source));
            detailSheet["!cols"] = [
                { wch: 8 },
                { wch: 18 },
                { wch: 15 },
                { wch: 40 },
                { wch: 50 },
                { wch: 8 },
                { wch: 8 },
                { wch: 16 },
                { wch: 16 },
                { wch: 22 },
                { wch: 20 },
                { wch: 14 },
                { wch: 16 },
                { wch: 14 },
            ];
            XLSX.utils.book_append_sheet(wb, detailSheet, "Details");

            XLSX.writeFile(
                wb,
                `Security_Deposit_${complete ? "Complete" : "Page" + currentPage}_${new Date().toISOString().split("T")[0]}.xlsx`,
            );
            Swal.fire({
                title: "Success!",
                text: "Excel file downloaded.",
                icon: "success",
                timer: 1500,
                showConfirmButton: false,
            });
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [filteredRows, paginatedRows, stats, currentPage],
    );

    const downloadPDF = useCallback(() => {
        if (!paginatedRows.length) {
            Swal.fire({
                title: "No Data",
                text: "No data available to export.",
                icon: "warning",
            });
            return;
        }
        const doc = new jsPDF("landscape", "mm", "a4");
        doc.setFontSize(16);
        doc.text("Security Deposit Report", 14, 15);
        doc.setFontSize(10);
        doc.text(`Generated on: ${new Date().toLocaleString("en-IN")}`, 14, 22);
        doc.text(
            `Colleges: ${stats.Colleges}   Applications: ${stats.Applications}   Courses: ${stats.Courses}   Units: ${stats.Units}   Transactions: ${stats.Transactions}   Total: Rs. ${stats.TotalFee.toLocaleString("en-IN")}`,
            14,
            28,
        );

        // application wise summary
        doc.autoTable({
            startY: 33,
            head: [
                [
                    "Sr.",
                    "Application ID",
                    "College",
                    "Category",
                    "Courses",
                    "Units",
                    "Txns",
                    "Per Unit",
                    "Total Fee",
                ],
            ],
            body: stats.byApplication.map((a, i) => [
                i + 1,
                a.PayeeApplicationID,
                a.CollegeName,
                a.ApprovedCategory,
                a.CourseCount,
                a.UnitCount,
                a.TransactionCount,
                a.PerUnitFee,
                a.TotalFee,
            ]),
            styles: { fontSize: 7, cellPadding: 1.5 },
            headStyles: { fillColor: [41, 128, 185], textColor: 255, fontStyle: "bold" },
        });

        // details (current page)
        doc.autoTable({
            startY: doc.lastAutoTable.finalY + 8,
            head: [
                [
                    "Sr.",
                    "Application ID",
                    "College",
                    "Course",
                    "Shift",
                    "Unit",
                    "Transaction ID",
                    "Payment Date",
                    "Category",
                    "Per Unit",
                    "Status",
                ],
            ],
            body: paginatedRows.map((r, i) => [
                i + 1,
                r.PayeeApplicationID,
                r.CollegeName,
                r.Course,
                r.Shift,
                r.Unit,
                r.TransactionID,
                formatDateTime(r.PaymentDateTime),
                r.ApprovedCategory,
                r.PerUnit,
                r.PaymentStatus,
            ]),
            styles: { fontSize: 6.5, cellPadding: 1.5 },
            headStyles: { fillColor: [41, 128, 185], textColor: 255, fontStyle: "bold" },
        });

        doc.save(
            `Security_Deposit_Page${currentPage}_${new Date().toISOString().split("T")[0]}.pdf`,
        );
        Swal.fire({
            title: "Success!",
            text: "PDF file downloaded.",
            icon: "success",
            timer: 1500,
            showConfirmButton: false,
        });
    }, [paginatedRows, stats, currentPage]);

    // ─── Table columns ─────────────────────────────────────────────────────
    const detailColumns = [
        { key: "PayeeApplicationID", header: "Application ID", headerClassName: `text-center ${color}`, className: "text-center", width: "150px" },
        { key: "CollegeRegistrationNo", header: "College Reg No", headerClassName: "text-center", className: "text-center", width: "130px" },
        { key: "CollegeName", header: "College Name", headerClassName: "text-left", className: "text-left", width: "240px" },
        { key: "Course", header: "Course", headerClassName: "text-left", className: "text-left", width: "300px" },
        { key: "Shift", header: "Shift", headerClassName: "text-center", className: "text-center", width: "70px" },
        { key: "Unit", header: "Unit", headerClassName: "text-center", className: "text-center", width: "70px" },
        { key: "TransactionID", header: "Transaction ID", headerClassName: "text-center", className: "text-center", width: "150px" },
        { key: "PaymentDateTime", header: "Payment Date", headerClassName: "text-center", className: "text-center", width: "160px" },
        { key: "ApprovedCategory", header: "Approval Category", headerClassName: "text-center", className: "text-center", width: "150px" },
        { key: "PerUnit", header: "Per Unit Fee", headerClassName: "text-right", className: "text-right", width: "120px" },
        { key: "OverAllTotal", header: "Transaction Total", headerClassName: "text-right", className: "text-right", width: "130px" },
        { key: "PaymentStatus", header: "Status", headerClassName: "text-center", className: "text-center", width: "100px" },
    ];

    const appColumns = [
        { key: "PayeeApplicationID", header: "Application ID", headerClassName: `text-center ${color}`, className: "text-center", width: "160px" },
        { key: "CollegeName", header: "College Name", headerClassName: "text-left", className: "text-left", width: "260px" },
        { key: "ApprovedCategory", header: "Approval Category", headerClassName: "text-center", className: "text-center", width: "150px" },
        { key: "CourseCount", header: "Courses", headerClassName: "text-center", className: "text-center", width: "90px" },
        { key: "UnitCount", header: "Units", headerClassName: "text-center", className: "text-center", width: "90px" },
        { key: "TransactionCount", header: "Transactions", headerClassName: "text-center", className: "text-center", width: "110px" },
        { key: "PerUnitFee", header: "Per Unit Fee", headerClassName: "text-right", className: "text-right", width: "120px" },
        { key: "TotalFee", header: "Total Fee", headerClassName: "text-right", className: "text-right", width: "130px" },
    ];

    // ─── renderCell ────────────────────────────────────────────────────────
    const renderDetailCell = (row, column) => {
        switch (column.key) {
            case "PerUnit":
            case "OverAllTotal":
                return <span>{inr(row[column.key])}</span>;
            case "PaymentDateTime":
                return <span>{formatDateTime(row.PaymentDateTime)}</span>;
            case "PaymentStatus":
                return (
                    <span
                        className={`px-2 py-0.5 rounded text-xs font-semibold ${row.PaymentStatus === "Paid"
                            ? "bg-green-100 text-green-800"
                            : "bg-yellow-100 text-yellow-800"
                            }`}
                    >
                        {row.PaymentStatus || "-"}
                    </span>
                );
            default:
                return <span>{row[column.key] ?? "-"}</span>;
        }
    };

    const renderAppCell = (row, column) => {
        if (column.key === "PerUnitFee" || column.key === "TotalFee") {
            return <span>{inr(row[column.key])}</span>;
        }
        return <span>{row[column.key] ?? "-"}</span>;
    };

    // ─── Render ────────────────────────────────────────────────────────────
    return (
        <div className="space-y-6 p-4">
            {/* Filters */}
            <fieldset className="rounded border border-gray-300 p-4">
                <legend
                    className={`rounded border border-gray-300 ${color} px-4 py-1 text-xl font-bold text-white`}
                >
                    <div className="flex items-center gap-2">
                        <Search className="w-5 h-5" />
                        Security Deposit Report
                    </div>
                </legend>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            From Date
                        </label>
                        <input
                            type="date"
                            value={filters.FromDate}
                            onChange={(e) => handleChange("FromDate", e.target.value)}
                            className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            To Date
                        </label>
                        <input
                            type="date"
                            value={filters.ToDate}
                            onChange={(e) => handleChange("ToDate", e.target.value)}
                            className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                        />
                    </div>

                    <DropdownComponent
                        key={`cat-${resetKey}`}
                        label="Approval Category"
                        name="ApprovedCategory"
                        options={categoryOptions}
                        value={filters.ApprovedCategory}
                        onChange={(value) => handleChange("ApprovedCategory", value)}
                    />

                    <DropdownComponent
                        key={`status-${resetKey}`}
                        label="Payment Status"
                        name="PaymentStatus"
                        options={statusOptions}
                        value={filters.PaymentStatus}
                        onChange={(value) => handleChange("PaymentStatus", value)}
                    />
                </div>

                <div className="flex justify-center gap-4 mt-6">
                    <button
                        onClick={handleSearch}
                        disabled={loading}
                        className={`flex items-center gap-2 ${color} text-white px-6 py-2 rounded hover:opacity-90 transition-opacity disabled:bg-gray-400 disabled:cursor-not-allowed min-w-[120px] justify-center`}
                    >
                        {loading ? (
                            "Loading..."
                        ) : (
                            <>
                                <Search className="w-5 h-5" />
                                Search
                            </>
                        )}
                    </button>

                    <button
                        onClick={handleToday}
                        disabled={loading}
                        className="flex items-center gap-2 bg-indigo-600 text-white px-6 py-2 rounded hover:bg-indigo-700 transition-colors disabled:bg-gray-300 disabled:cursor-not-allowed min-w-[120px] justify-center"
                    >
                        <FaCalendarDay className="w-4 h-4" />
                        Today
                    </button>

                    <button
                        onClick={handleReset}
                        disabled={loading}
                        className="flex items-center gap-2 bg-gray-500 text-white px-6 py-2 rounded hover:bg-gray-600 transition-colors disabled:bg-gray-300 disabled:cursor-not-allowed min-w-[120px] justify-center"
                    >
                        <RotateCcw className="w-5 h-5" />
                        Reset
                    </button>
                </div>
            </fieldset>

            {/* Summary cards (follow the applied filters) */}
            {rows.length > 0 && (
                <div className="space-y-3">
                    <div>
                        <p className="text-sm font-semibold text-gray-500 mb-1">
                            Security Deposit Statistics
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
                            <StatCard label="Colleges" value={stats.Colleges} icon={<FaBuilding size={20} />} tone="blue" />
                            <StatCard label="Applications" value={stats.Applications} icon={<FaFileAlt size={20} />} tone="purple" />
                            <StatCard label="Courses" value={stats.Courses} icon={<FaLayerGroup size={20} />} tone="yellow" />
                            <StatCard label="Units" value={stats.Units} icon={<FaLayerGroup size={20} />} tone="teal" />
                            <StatCard label="Transactions" value={stats.Transactions} icon={<FaReceipt size={20} />} tone="red" />
                            <StatCard label="Total Security Deposit" value={inr(stats.TotalFee)} icon={<FaRupeeSign size={20} />} tone="green" />
                        </div>
                    </div>

                    <div>
                        <p className="text-sm font-semibold text-gray-500 mb-1">
                            Approval Category &amp; Today
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            {stats.byCategory.map((c, i) => (
                                <StatCard
                                    key={c.ApprovedCategory}
                                    label={`${c.ApprovedCategory} - ${c.ApplicationCount} apps, ${c.UnitCount} units`}
                                    value={inr(c.TotalFee)}
                                    icon={<FaRupeeSign size={20} />}
                                    tone={i % 2 === 0 ? "teal" : "blue"}
                                />
                            ))}
                            <StatCard
                                label={`Today's Payments (${today.Transactions} txns)`}
                                value={inr(today.TotalFee)}
                                icon={<FaCalendarDay size={20} />}
                                tone="yellow"
                            />
                        </div>
                    </div>
                </div>
            )}

            {/* Application wise summary */}
            {stats.byApplication.length > 0 && (
                <fieldset className="rounded border border-gray-300 p-4">
                    <legend
                        className={`rounded border border-gray-300 ${color} px-4 py-1 text-xl font-bold text-white`}
                    >
                        Application Wise Summary
                    </legend>
                    <FilteredTableComponent
                        data={stats.byApplication}
                        columns={appColumns}
                        renderCell={renderAppCell}
                        filterColumns={["PayeeApplicationID", "CollegeName"]}
                        title="Application Wise Security Deposit"
                        exportFileName="Security_Deposit_Application_Wise"
                        tableId="security-deposit-application-table"
                        searchable={true}
                        sortable={true}
                        exportable={true}
                        showSearch={true}
                        showPDF={true}
                        showExport={true}
                        className="mt-4"
                        maxHeight="350px"
                        stickyHeader={true}
                        readOnly={true}
                    />
                </fieldset>
            )}

            {/* Detail table */}
            {rows.length > 0 && (
                <fieldset className="rounded border border-gray-300 p-4">
                    <legend
                        className={`rounded border border-gray-300 ${color} px-4 py-1 text-xl font-bold text-white`}
                    >
                        Payment Details
                    </legend>

                    <div className="mb-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="relative w-full md:w-72">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Search college, course, application, txn.."
                                value={searchTerm}
                                onChange={(e) => {
                                    setSearchTerm(e.target.value);
                                    setCurrentPage(1);
                                }}
                                className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                            />
                        </div>

                        
                    </div>

                    <FilteredTableComponent
                        data={paginatedRows}
                        columns={detailColumns}
                        renderCell={renderDetailCell}
                        filterColumns={["CollegeName", "Course", "PayeeApplicationID"]}
                        title="Security Deposit Details"
                        exportFileName="Security_Deposit"
                        tableId="security-deposit-details-table"
                        searchable={false}
                        sortable={true}
                        exportable={true}
                        showSearch={true}
                        showPDF={true}
                        showExport={true}
                        className="mt-4"
                        downloadCSV={() => downloadExcel(false)}
                        downloadPDF={downloadPDF}
                        maxHeight="500px"
                        stickyHeader={true}
                        readOnly={true}
                    />

                    <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-300">
                        <div className="flex items-center gap-4">
                            <span className="text-gray-600">
                                Showing {paginatedRows.length} of {filteredRows.length} rows
                                (Page {currentPage} of {totalPages})
                            </span>
                            <select
                                value={rowsPerPage}
                                onChange={(e) => {
                                    setRowsPerPage(Number(e.target.value));
                                    setCurrentPage(1);
                                }}
                                className="px-3 py-1 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                                <option value={50}>50 rows</option>
                                <option value={100}>100 rows</option>
                                <option value={200}>200 rows</option>
                                <option value={500}>500 rows</option>
                            </select>
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => setCurrentPage((p) => p - 1)}
                                disabled={currentPage === 1}
                                className="px-3 py-1 bg-gray-200 rounded disabled:bg-gray-100 disabled:cursor-not-allowed hover:bg-gray-300"
                            >
                                Previous
                            </button>
                            <span className="px-3 py-1 bg-blue-100 rounded text-blue-800">
                                {currentPage}
                            </span>
                            <button
                                onClick={() => setCurrentPage((p) => p + 1)}
                                disabled={currentPage >= totalPages}
                                className="px-3 py-1 bg-gray-200 rounded disabled:bg-gray-100 disabled:cursor-not-allowed hover:bg-gray-300"
                            >
                                Next
                            </button>
                        </div>
                    </div>
                </fieldset>
            )}

            {hasLoaded && !loading && rows.length === 0 && (
                <div className="bg-yellow-50 border-l-4 border-yellow-400 p-6 rounded-lg shadow-md">
                    <h3 className="text-lg font-bold text-yellow-800">No Data Found</h3>
                    <p className="text-yellow-700 mt-1">
                        No security deposit data found.
                    </p>
                </div>
            )}

            {hasLoaded && !loading && rows.length > 0 && filteredRows.length === 0 && (
                <div className="bg-yellow-50 border-l-4 border-yellow-400 p-6 rounded-lg shadow-md">
                    <h3 className="text-lg font-bold text-yellow-800">
                        No Records For Selected Filters
                    </h3>
                    <p className="text-yellow-700 mt-1">
                        Change the date range, category or status and search again.
                    </p>
                </div>
            )}
        </div>
    );
};

export default SecurityDepositReportPage;