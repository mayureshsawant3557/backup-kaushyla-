import React, { useState, useEffect, useContext, useMemo } from "react";
import { Link } from "react-router-dom";
import { Search, RotateCcw, FileDown } from "lucide-react";
import * as XLSX from "xlsx";
import { useAuth } from "../../Hooks/AuthContext";
import agent from "../../lib/api/agent";
import { ThemeContext } from "../../Component/Context/ThemeContext";
import { useLoading } from "../../Hooks/useLoading";
import FilteredTableComponent from "../../Component/formcomponent/FilteredTableComponent";
import DropdownComponent from "../../Component/formcomponent/DropdownComponent"; // adjust path to match your folder
import { SwalHelper } from "../../utils/SwalHelper";
import {
    GetTraningPartnerOBWCResultForInstiutte,
    GetCourseOBWCResultForInstitute,
    GetDistrictOBWCResultForInstitute,
    GetBatchOBWCResultForInstiutte,
    GetBatchStatusOBWCResult,
    GetBatchTypeOBWCResult,
    GetSearchResult,
    GetSearchResultExport,
    DownloadCertificate,
} from "../../Endpoints_All/Obwc/Obwc";

// TODO: set to the route where MbocwBatchwiseResult is registered
const BATCHWISE_ROUTE = "/obwc/batchwise-result";

// ---------- helpers ----------
const extractFileName = (headers, fallback) => {
    const disposition = headers?.["content-disposition"];
    if (disposition) {
        const match = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)/i);
        if (match?.[1]) return decodeURIComponent(match[1]);
    }
    return fallback;
};

const saveBlob = (blobData, headers, fallbackName) => {
    const filename = extractFileName(headers, fallbackName);
    const url = window.URL.createObjectURL(new Blob([blobData]));
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
};

const stripHtml = (s) => String(s ?? "").replace(/<[^>]*>/g, "").trim();

// Raw DropdownEntity list -> [{ value, label }].
// If your shared formatOption already does this, import it and delete this one.
const formatOption = (list) =>
    (list || []).map((i) => ({
        value: String(i.Value ?? i.value ?? ""),
        label: String(i.Text ?? i.text ?? ""),
    }));

// adds the "-- Select --" (-1) option the API/old validators expect
const withSelect = (list) => {
    const opts = formatOption(list);
    return opts.some((o) => o.value === "-1")
        ? opts
        : [{ value: "-1", label: "-- Select --" }, ...opts];
};

const EMPTY_FILTERS = {
    trainingPartner: "-1",
    course: "-1",
    district: "-1",
    batchCode: "-1",
    batchStatus: "-1",
    batchType: "-1",
};

const actionBtnClass =
    "inline-flex items-center justify-center whitespace-nowrap w-full min-w-[140px] px-4 py-2 " +
    "text-xs font-semibold text-white bg-green-600 hover:bg-green-700 " +
    "rounded-md transition-colors";

// ---------- page ----------
const ResultAndCertificateInstitute = () => {
    const { color } = useContext(ThemeContext);
    const { startLoading, stopLoading, isLoading } = useLoading();
    const { userLoginId } = useAuth();

    const [master, setMaster] = useState({
        trainingPartners: [],
        courses: [],
        districts: [],
        batches: [],
        batchStatuses: [],
        batchTypes: [],
    });
    const [filters, setFilters] = useState(EMPTY_FILTERS);
    const [defaultTP, setDefaultTP] = useState("-1"); // institute's own training partner
    const [errors, setErrors] = useState({});
    const [rows, setRows] = useState([]);

    // ----- dropdowns (old Page_Load -> LoadMaster) -----
    useEffect(() => {
        if (userLoginId) loadMaster();
    }, [userLoginId]);

    const loadMaster = async () => {
        startLoading();
        try {
            const p = new URLSearchParams({ InstituteCode: userLoginId });
            const [tp, course, district, batch, status, type] = await Promise.all([
                agent.get(`${GetTraningPartnerOBWCResultForInstiutte}?${p}`),
                agent.get(`${GetCourseOBWCResultForInstitute}?${p}`),
                agent.get(`${GetDistrictOBWCResultForInstitute}?${p}`),
                agent.get(`${GetBatchOBWCResultForInstiutte}?${p}`),
                agent.get(GetBatchStatusOBWCResult),
                agent.get(GetBatchTypeOBWCResult),
            ]);

            const tpOptions = withSelect(tp?.data?.Data);

            setMaster({
                trainingPartners: tpOptions,
                courses: withSelect(course?.data?.Data),
                districts: withSelect(district?.data?.Data),
                batches: withSelect(batch?.data?.Data),
                batchStatuses: withSelect(status?.data?.Data),
                batchTypes: withSelect(type?.data?.Data),
            });

            // default Training Partner = first real option (not "-1")
            const first = tpOptions.find((o) => o.value !== "-1");
            if (first) {
                setDefaultTP(first.value);
                setFilters((f) => ({ ...f, trainingPartner: first.value }));
            }
        } catch (err) {
            console.error("Load filters failed:", err);
            SwalHelper.error("Error", "Failed to load filter options.");
        } finally {
            stopLoading();
        }
    };

    const handleDropdownChange = (name, value) => {
        setFilters((f) => ({ ...f, [name]: value?.toString() ?? "-1" }));
        setErrors((e) => ({ ...e, [name]: undefined }));
    };

    // parameter names exactly as ObwcController expects ("CoureseID" is the API's spelling)
    const buildParams = () =>
        new URLSearchParams({
            InstituteID: Number(filters.trainingPartner), // default Training Partner goes here
            CoureseID: Number(filters.course),
            District: filters.district,
            batch_id: filters.batchCode,
            batch_status: filters.batchStatus,
            batch_type: filters.batchType,
        });

    // Training Partner must be present (it is the institute scope for every API call)
    const validate = () => {
        if (!filters.trainingPartner || filters.trainingPartner === "-1") {
            setErrors({ trainingPartner: "Please Select Training Partner." });
            return false;
        }
        setErrors({});
        return true;
    };

    // ----- Search (old btnUpdate_Click) -----
    const handleSearch = async () => {
        if (!validate()) return;
        startLoading();
        try {
            const res = await agent.get(`${GetSearchResult}?${buildParams()}`);
            setRows(res?.data?.Data || []);
        } catch (err) {
            console.error("Search failed:", err);
            SwalHelper.error("Search Failed", "Failed to load results.");
        } finally {
            stopLoading();
        }
    };

    // Reset keeps the default Training Partner
    const handleReset = () => {
        setFilters({ ...EMPTY_FILTERS, trainingPartner: defaultTP });
        setErrors({});
        setRows([]);
    };

    // ----- Export (old btnExportToExcel_Click) -----
    const handleExportToExcel = async () => {
        if (!validate()) return;
        startLoading();
        try {
            const res = await agent.get(`${GetSearchResultExport}?${buildParams()}`);
            const data = res?.data?.Data || [];

            if (data.length === 0) {
                SwalHelper.warning("No Data", "There is no data available to export.");
                return;
            }

            const worksheet = XLSX.utils.json_to_sheet(data);
            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, worksheet, "MBOCWRPL");
            XLSX.writeFile(workbook, "MBOCWRPL.xlsx");
        } catch (err) {
            console.error("Export failed:", err);
            SwalHelper.error("Export Failed", "Failed to export.");
        } finally {
            stopLoading();
        }
    };

    // ----- Certificate zip (old gvReport_RowCommand "Certificate") -----
    const handleCertificate = async (row) => {
        startLoading();
        try {
            const params = new URLSearchParams({
                BatchID: row.batch_id,
                SiteID: row.site_id,
                CandidateID: row.InstituteID,
                BatchType: row.batch_type || filters.batchType,
            });
            const res = await agent.get(`${DownloadCertificate}?${params}`, {
                responseType: "blob",
            });
            saveBlob(res.data, res.headers, `${row.batch_id}_Certificates.zip`);
        } catch (err) {
            console.error("Certificate download failed:", err);
            let message = "Failed to download certificate.";
            const errData = err?.response?.data;
            if (errData instanceof Blob) {
                try {
                    const text = await errData.text();
                    const parsed = JSON.parse(text);
                    message = parsed?.message || parsed?.title || message;
                } catch {
                    // not JSON, keep generic message
                }
            }
            SwalHelper.error("Download Failed", message);
        } finally {
            stopLoading();
        }
    };

    // ---- FilteredTableComponent setup ----
    const tableData = useMemo(
        () => rows.map((r, i) => ({ ...r, SrNo: i + 1 })),
        [rows],
    );

    const renderCell = (row, column) => {
        switch (column.key) {
            case "SrNo":
                return <span>{row.SrNo}.</span>;

            case "TrainingPartner":
                return <span className="text-left">{stripHtml(row.TrainingPartner) || "-"}</span>;

            case "BatchCodeURL": {
                const text = stripHtml(row.BatchCodeURL) || row.batch_code || "-";
                return (
                    <Link
                        className="text-blue-600 hover:underline whitespace-nowrap"
                        
                    >
                        {text}
                    </Link>
                );
            }

            case "batch_status":
                return <span>{stripHtml(row.batch_status) || "-"}</span>;

            case "SystemCertificate":
                return (
                    <button className={actionBtnClass} onClick={() => handleCertificate(row)}>
                        Download Certificate
                    </button>
                );

            default:
                return <span>{row[column.key] ?? "-"}</span>;
        }
    };

    const columns = [
        { key: "SrNo", header: "Sr. No." },
        { key: "TrainingPartner", header: "TP Name" },
        { key: "District", header: "Site District" },
        { key: "CourseName", header: "Course" },
        { key: "BatchCodeURL", header: "Batch Code" },
        { key: "batch_status", header: "Batch Status" },
        { key: "Enrolled", header: "Enrolled" },
        { key: "Appeared", header: "Appeared" },
        { key: "Passed", header: "Passed" },
        { key: "SystemCertificate", header: "System Certificate" },
        { key: "DispatchDateTime", header: "Certificate Dispatch Date" },
    ];

    return (
        <div className="p-4">
            <fieldset className="rounded border p-4 mb-6 bg-white shadow-sm">
                <legend className={`rounded ${color} px-4 py-1 text-xl text-white`}>
                    Result and Certificate OBWC
                </legend>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                    {/* Training Partner: defaulted from the logged-in institute, locked, sent as InstituteID */}
                    <DropdownComponent
                        label="Training Partner"
                        name="trainingPartner"
                        options={master.trainingPartners}
                        value={filters.trainingPartner}
                        onChange={(value) => handleDropdownChange("trainingPartner", value)}
                        error={errors.trainingPartner}
                        loading={isLoading}
                        disabled={defaultTP !== "-1"}
                    />

                    <DropdownComponent
                        label="Course"
                        name="course"
                        options={master.courses}
                        value={filters.course}
                        onChange={(value) => handleDropdownChange("course", value)}
                        error={errors.course}
                        loading={isLoading}
                        disabled={false}
                    />

                    <DropdownComponent
                        label="District"
                        name="district"
                        options={master.districts}
                        value={filters.district}
                        onChange={(value) => handleDropdownChange("district", value)}
                        error={errors.district}
                        loading={isLoading}
                        disabled={false}
                    />

                    <DropdownComponent
                        label="Batch Code"
                        name="batchCode"
                        options={master.batches}
                        value={filters.batchCode}
                        onChange={(value) => handleDropdownChange("batchCode", value)}
                        error={errors.batchCode}
                        loading={isLoading}
                        disabled={false}
                    />

                    <DropdownComponent
                        label="Batch Status"
                        name="batchStatus"
                        options={master.batchStatuses}
                        value={filters.batchStatus}
                        onChange={(value) => handleDropdownChange("batchStatus", value)}
                        error={errors.batchStatus}
                        loading={isLoading}
                        disabled={false}
                    />

                    <DropdownComponent
                        label="Batch Type"
                        name="batchType"
                        options={master.batchTypes}
                        value={filters.batchType}
                        onChange={(value) => handleDropdownChange("batchType", value)}
                        error={errors.batchType}
                        loading={isLoading}
                        disabled={false}
                    />
                </div>

                <div className="flex flex-wrap justify-center items-center gap-3 mt-6 pt-5 border-t border-slate-100">
                    <button
                        onClick={handleSearch}
                        disabled={isLoading}
                        className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-green-600 hover:bg-green-700 disabled:opacity-60 rounded-md transition-colors"
                    >
                        <Search size={16} />
                        Search Institute
                    </button>

                    <button
                        onClick={handleReset}
                        disabled={isLoading}
                        className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-slate-500 hover:bg-slate-600 disabled:opacity-60 rounded-md transition-colors"
                    >
                        <RotateCcw size={16} />
                        Reset
                    </button>

                    
                </div>
            </fieldset>

            <fieldset className="rounded border p-4 bg-white shadow-sm">
                <legend className={`rounded ${color} px-4 py-1 text-white`}>
                    Result Status
                </legend>

                <FilteredTableComponent
                    data={tableData}
                    columns={columns}
                    renderCell={renderCell}
                    loading={isLoading}
                    searchable
                />
            </fieldset>
        </div>
    );
};

export default ResultAndCertificateInstitute;