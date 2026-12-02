import { useState, useEffect, useContext, useRef, useMemo, useCallback } from "react";
import { Button } from "@mui/material";
import agent from "../../lib/api/agent";
import { ThemeContext } from "../Context/ThemeContext";
import { Search } from "lucide-react";
import Swal from "sweetalert2";
import FilteredTableComponent from "../formcomponent/FilteredTableComponent";
import OTPService from "../formcomponent/OTPService";
import { ITISpecification } from "../../Endpoints_All/ITISpecification/itiSpecification";
import { GetIsActivityValid } from "../../Endpoints_All/Base/masterData";
import DropdownComponent from "../formcomponent/DropdownComponent";
import { TradeRequirementsExporter } from "../formcomponent/TradeRequirementsExporter";
import {
    GetDPDCDetailsByCollegeRegNo,
    GetInstituteIDByInstituteCode,
    GetCurrentFinancialYear,
} from "../../Endpoints_All/Base/Institute";
import {
    GetInstituteAndManagementMobile,
    GetFinancialDataForPppFund,
} from "../../Endpoints_All/ITISpecification/itiSpecification";
import { getIp } from "../../Endpoints_All/Utils/fileUpload";
import { useAuth } from "../../Hooks/AuthContext";
import usePageAccess from "../../Hooks/activityManager";

// ============ CONSTANTS ============
const API_BASE_URL = ITISpecification;
const VALIDATION_DELAY = 2000;
const ALLOCATION_CHECK_DELAY = 500;
const AUTOSAVE_DELAY = 5000;
const SAVE_CONCURRENCY = 5;
const FUND_FIELDS = ["districtFund", "ppp", "stateFund"];

// TODO: hardcoded test number for UserTypeID 12 - confirm / remove before production
const USER_TYPE_12_MOBILE = "8097070713";

const EMPTY_PROPOSED = {
    DistrictItemsCount: 0,
    DistrictFund: 0,
    PPPItemsCount: 0,
    PPPFund: 0,
    StateItemsCount: 0,
    StateFund: 0,
};

const otpConfig = {
    MAX_ATTEMPTS: 3,
    RESEND_COOLDOWN: 30,
    OTP_LENGTH: 4,
    showDemo: true,
};

// ============ PURE HELPERS (outside component: no re-creation) ============
const num = (v) => Number(v) || 0;
const rowTotal = (i) => num(i.districtFund) + num(i.ppp) + num(i.stateFund);
const districtAmount = (list) =>
    list.reduce((s, i) => s + num(i.estimatedPrice) * num(i.districtFund), 0);
const hasSavedOrFilled = (i) => rowTotal(i) > 0 || !!i.requirementId;
const inr = (v) => num(v).toLocaleString("en-IN", { maximumFractionDigits: 2 });

const normalizeFinancialYear = (fy) => {
    if (!fy) return "";
    const parts = fy.trim().replace(/\//g, "-").split("-");
    if (parts.length !== 2) return fy.trim();
    let [start, end] = parts;
    if (end.length === 2) end = start.substring(0, 2) + end; // 27 -> 2027
    return `${start}-${end}`;
};

const addToSet = (setter, id) =>
    setter((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        return next;
    });

const removeFromSet = (setter, id) =>
    setter((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
    });

const runPool = async (tasks, limit) => {
    let idx = 0;
    const worker = async () => {
        while (idx < tasks.length) {
            const task = tasks[idx++];
            await task();
        }
    };
    await Promise.all(
        Array.from({ length: Math.min(limit, tasks.length) }, worker)
    );
};

const handleApiError = (error, defaultMessage, retryFunction = null) => {
    let message = defaultMessage;
    if (error?.response) {
        message += ` Server responded with: ${error.response.status} - ${error.response.data?.Message || error.response.statusText}`;
    } else if (error?.request) {
        message += " No response from server. Please check your connection.";
    } else if (error?.message) {
        message += ` ${error.message}`;
    }
    const cfg = { title: "Error", text: message, icon: "error" };
    if (retryFunction) {
        cfg.showCancelButton = true;
        cfg.confirmButtonText = "Retry";
        cfg.cancelButtonText = "Cancel";
    }
    Swal.fire(cfg).then((r) => {
        if (r.isConfirmed && retryFunction) retryFunction();
    });
};

/**
 * Rule 1: X <= Y  -> proposed fields disabled
 * Rule 2: X > Y and D <= (X - Y) -> valid
 * Rule 3: X > Y and D  > (X - Y) -> error popup
 * Validates ONE row only.
 */
const validateRow = (item) => {
    const x = num(item.requiredAsPerNorms);
    const y = num(item.available);
    const d = rowTotal(item);
    if (x <= y) return { isValid: true, errorMessage: "" };
    const maxAllowed = x - y;
    if (d > maxAllowed) {
        return {
            isValid: false,
            errorMessage: `Total Proposed items (${d} Qty) should not be more than actual Deficiency (Required as per norms - Available = ${maxAllowed} Qty).`,
        };
    }
    return { isValid: true, errorMessage: "" };
};

const buildMasterItems = (data) => {
    const seen = new Set();
    const out = [];
    data.forEach((item) => {
        const id = `${item.ItemId}_${item.SectorID}_${item.CategoryId}`;
        if (seen.has(id)) return;
        seen.add(id);
        const itemCode = item.ItemCode || "N/A";
        const name =
            item.NameofITem && item.ItemCode
                ? `${item.NameofITem} (${item.ItemCode})`
                : item.NameofITem || item.ItemCode || "Unknown Item";
        out.push({
            id,
            itemId: item.ItemId,
            sectorId: item.SectorID,
            categoryId: item.CategoryId,
            itemCode,
            name,
            sector: item.SectorName || "Unknown Sector",
            category: item.CategoryName || "Unknown Category",
            estimatedPrice: item.EstimatedPrice || 0,
            documentLink: item.SpecificationDocument || "",
            districtFund: 0,
            ppp: 0,
            stateFund: 0,
            requiredAsPerNorms: 0,
            available: 0,
        });
    });
    return out;
};

/**
 * Single-pass merge of server data into the pristine master list.
 * Rows the user is currently editing (dirty) keep their local values;
 * only requirementId/status are refreshed for them.
 */
const mergeServerData = (master, existing, currentItems, dirty) => {
    const byKey = new Map(
        existing.map((r) => [`${r.ItemID}_${r.SectorID}_${r.CategoryID}`, r])
    );
    const currentById = new Map(currentItems.map((i) => [i.id, i]));

    return master.map((base) => {
        const r = byKey.get(base.id);
        const isDirty = dirty.has(base.id);
        const source = isDirty && currentById.has(base.id) ? currentById.get(base.id) : base;

        if (!r) return isDirty ? { ...source, requirementId: undefined, status: "" } : base;

        const serverValues = {
            districtFund: r.DistrictFund || 0,
            ppp: r.PPP || 0,
            stateFund: r.StateFund || 0,
            requiredAsPerNorms: r.RequiredAsPerNorms || 0,
            available: r.Available || 0,
        };
        return {
            ...source,
            ...(isDirty ? {} : serverValues),
            requirementId: r.ID,
            status: r.Status || "",
        };
    });
};

// ============ FUND CARD ============
const FUND_THEMES = {
    pink: {
        card: "bg-pink-50 border-pink-500",
        title: "text-pink-800",
        iconWrap: "bg-pink-100",
        icon: "text-pink-600",
        badge: "text-pink-700 bg-pink-100",
        amount: "text-pink-700",
        divider: "border-pink-200",
        avail: "text-pink-800 bg-pink-200",
    },
    yellow: {
        card: "bg-yellow-50 border-yellow-500",
        title: "text-yellow-800",
        iconWrap: "bg-yellow-100",
        icon: "text-yellow-600",
        badge: "text-yellow-700 bg-yellow-100",
        amount: "text-yellow-700",
        divider: "border-yellow-200",
        avail: "text-yellow-800 bg-yellow-200",
    },
    green: {
        card: "bg-green-50 border-green-500",
        title: "text-green-800",
        iconWrap: "bg-green-100",
        icon: "text-green-600",
        badge: "text-green-700 bg-green-100",
        amount: "text-green-700",
        divider: "border-green-200",
        avail: "text-green-800 bg-green-200",
    },
};

const FundCard = ({ theme, title, items, amount, available }) => {
    const t = FUND_THEMES[theme];
    return (
        <div className={`${t.card} border-l-4 rounded-lg shadow-md p-4 hover:shadow-lg transition-shadow duration-200`}>
            <div className="flex items-center justify-between mb-3">
                <div className={`font-bold ${t.title} text-lg`}>{title}</div>
                <div className={`${t.iconWrap} rounded-full p-2`}>
                    <svg className={`w-6 h-6 ${t.icon}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"
                        />
                    </svg>
                </div>
            </div>
            <div className="space-y-2 text-sm">
                <div className="flex justify-between items-center">
                    <span className="text-gray-600">Items:</span>
                    <span className={`font-semibold ${t.badge} px-2 py-1 rounded`}>{items}</span>
                </div>
                <div className="flex justify-between items-center">
                    <span className="text-gray-600">Amount:</span>
                    <span className={`font-semibold ${t.amount}`}>₹{inr(amount)}</span>
                </div>
                <div className={`flex justify-between items-center border-t ${t.divider} pt-2`}>
                    <span className="text-gray-600">Available Fund:</span>
                    <span className={`font-semibold ${t.avail} px-2 py-1 rounded`}>₹{inr(available)}</span>
                </div>
            </div>
        </div>
    );
};

// ============ COMPONENT ============
const TradeRequirements = ({ onBack }) => {
    const { color } = useContext(ThemeContext);
    const { userInfo } = useAuth();
    const userId = userInfo?.UserID;
    const loginId = userInfo?.UserLoginID;

    // Page / activity access (kept for future use - see commented gate before the JSX return)
    const { access, load, error } = usePageAccess(userId, "Requirement");

    // ---- state ----
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(false);
    const [loadingApi, setLoadingApi] = useState(false);
    const [existingRequirements, setExistingRequirements] = useState([]);
    const [proposedTotals, setProposedTotals] = useState(EMPTY_PROPOSED);
    const [userMobile, setUserMobile] = useState("");
    const [isSubmitted, setIsSubmitted] = useState(false);
    const [isDeclared, setIsDeclared] = useState(false);

    const [availableFund, setAvailableFund] = useState(0);
    const [fundsLoaded, setFundsLoaded] = useState(false);
    const [pppAvailableFund, setPppAvailableFund] = useState(0);
    const [instituteId, setInstituteId] = useState(null);

    const [financialYearOptions, setFinancialYearOptions] = useState([]);
    const [financialYear, setFinancialYear] = useState("");

    const [isActivityValid, setIsActivityValid] = useState(null);
    const [checkingApis, setCheckingApis] = useState(false);
    const [ipAddress, setIpAddress] = useState("");

    const [autoSaveStatus, setAutoSaveStatus] = useState("");
    const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

    const [rowsWithValidationError, setRowsWithValidationError] = useState(new Set());
    const [rowsPendingValidation, setRowsPendingValidation] = useState(new Set());

    // ---- refs (always-latest values for timers / async code) ----
    const itemsRef = useRef([]);
    const masterPromiseRef = useRef(null);
    const loadSeqRef = useRef(0);
    const dirtyRef = useRef(new Map()); // rowId -> edit stamp
    const stampRef = useRef(0);
    const savingRef = useRef(false);
    const rowTimersRef = useRef({});
    const allocationTimerRef = useRef(null);
    const autoSaveTimerRef = useRef(null);

    const errorRowsRef = useRef(rowsWithValidationError);
    const pendingRowsRef = useRef(rowsPendingValidation);
    const availableFundRef = useRef(0);
    const fundsLoadedRef = useRef(false);
    const isSubmittedRef = useRef(false);
    const financialYearRef = useRef("");
    const ipRef = useRef("");

    errorRowsRef.current = rowsWithValidationError;
    pendingRowsRef.current = rowsPendingValidation;
    availableFundRef.current = availableFund;
    fundsLoadedRef.current = fundsLoaded;
    isSubmittedRef.current = isSubmitted;
    financialYearRef.current = financialYear;
    ipRef.current = ipAddress;

    // ---- derived values ----
    // In view-only (submitted) mode, show the user's filled/saved rows first,
    // then the remaining rows. Order is otherwise unchanged (stable sort),
    // and editing mode never reorders so rows don't jump while typing.
    const itemsWithCalculations = useMemo(() => {
        const list = isSubmitted
            ? [...items].sort(
                (a, b) => Number(hasSavedOrFilled(b)) - Number(hasSavedOrFilled(a))
            )
            : items;
        return list.map((item, index) => ({
            ...item,
            serialNumber: index + 1,
            total: rowTotal(item),
        }));
    }, [items, isSubmitted]);

    const realTimeTotals = useMemo(() => {
        const t = {
            DistrictItemsCount: 0, DistrictFundAmount: 0,
            PPPItemsCount: 0, PPPFundAmount: 0,
            StateItemsCount: 0, StateFundAmount: 0,
        };
        items.forEach((i) => {
            const p = num(i.estimatedPrice);
            t.DistrictItemsCount += num(i.districtFund);
            t.DistrictFundAmount += p * num(i.districtFund);
            t.PPPItemsCount += num(i.ppp);
            t.PPPFundAmount += p * num(i.ppp);
            t.StateItemsCount += num(i.stateFund);
            t.StateFundAmount += p * num(i.stateFund);
        });
        return t;
    }, [items]);

    const districtExceeded =
        fundsLoaded && realTimeTotals.DistrictFundAmount > availableFund;

    // ============ EXPORT ============
    const getExporter = () =>
        new TradeRequirementsExporter(
            userInfo,
            financialYear,
            userInfo?.UserName || userInfo?.Institute_Name || "Institute Name"
        );

    const runExport = (fn) => {
        try {
            fn(getExporter());
        } catch (error) {
            Swal.fire({ title: "Export Failed", text: error.message, icon: "warning" });
        }
    };
    const submissionDate = existingRequirements[0]?.SubmissionDate || "";
    const downloadExcelTemplate = () => runExport((e) => e.exportExcelTemplate(items));
    const downloadCSV = () => runExport((e) => e.exportToExcel(items, submissionDate));
    const downloadPDF = () => runExport((e) => e.exportToPDF(items, submissionDate));
    const exportFilter = (data) => data.filter((i) => (i.total || 0) > 0);

    // ============ API LAYER ============
    const getMasterItems = () => {
        if (!masterPromiseRef.current) {
            masterPromiseRef.current = agent
                .get(`${API_BASE_URL}/GetAllItems`)
                .then((res) => {
                    if (res.data?.Status === "Success" && Array.isArray(res.data.Data)) {
                        return buildMasterItems(res.data.Data);
                    }
                    return [];
                })
                .catch((e) => {
                    masterPromiseRef.current = null; // allow retry
                    throw e;
                });
        }
        return masterPromiseRef.current;
    };

    const fetchExisting = async (uid, fy) => {
        const res = await agent.get(`${API_BASE_URL}/GetUserRequirements`, {
            params: { userId: uid, financialYear: fy },
        });
        return res.data?.Status === "Success" && Array.isArray(res.data.Data)
            ? res.data.Data
            : [];
    };

    const fetchTotals = async (uid, fy) => {
        const res = await agent.get(`${API_BASE_URL}/GetProposedTotals`, {
            params: { userId: uid, financialYear: fy },
        });
        return res.data?.Status === "Success"
            ? res.data.Data?.[0] || EMPTY_PROPOSED
            : EMPTY_PROPOSED;
    };

    const resetEditingState = () => {
        Object.values(rowTimersRef.current).forEach(clearTimeout);
        rowTimersRef.current = {};
        clearTimeout(allocationTimerRef.current);
        clearTimeout(autoSaveTimerRef.current);
        dirtyRef.current = new Map();
        setRowsWithValidationError(new Set());
        setRowsPendingValidation(new Set());
        setHasUnsavedChanges(false);
        setAutoSaveStatus("");
    };

    /** ONE load path: master + existing + totals in parallel, merged once. */
    const loadAll = useCallback(
        async (fy) => {
            if (!userId || !fy) return;
            const seq = ++loadSeqRef.current;
            setLoadingApi(true);
            try {
                const [master, existing, totals] = await Promise.all([
                    getMasterItems(),
                    fetchExisting(userId, fy),
                    fetchTotals(userId, fy),
                ]);
                if (seq !== loadSeqRef.current) return; // stale response

                resetEditingState();
                const merged = mergeServerData(master, existing, [], new Map());
                itemsRef.current = merged;
                setItems(merged);
                setExistingRequirements(existing);
                setProposedTotals(totals);

                const submitted = existing.some((r) => r.Status === "Submitted");
                setIsSubmitted(submitted);

                if (master.length === 0) {
                    Swal.fire({ title: "No Data Found", text: "No items were found in the database.", icon: "info" });
                } else if (submitted) {
                    Swal.fire({
                        title: "View Only Mode",
                        text: "These requirements have been submitted and cannot be edited. Please contact DVET (desk 07) to unlock for editing.",
                        icon: "info",
                    });
                }
            } catch (error) {
                if (seq !== loadSeqRef.current) return;
                console.error("Error loading trade requirements:", error);
                itemsRef.current = [];
                setItems([]);
                handleApiError(error, "Failed to load trade requirements.", () => loadAll(fy));
            } finally {
                if (seq === loadSeqRef.current) setLoadingApi(false);
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [userId]
    );

    /** Light refresh after save: keeps rows the user is still editing. */
    const refreshAfterSave = async (fy) => {
        const seq = loadSeqRef.current;
        const [master, existing, totals] = await Promise.all([
            getMasterItems(),
            fetchExisting(userId, fy),
            fetchTotals(userId, fy),
        ]);
        if (seq !== loadSeqRef.current) return;
        const merged = mergeServerData(master, existing, itemsRef.current, dirtyRef.current);
        itemsRef.current = merged;
        setItems(merged);
        setExistingRequirements(existing);
        setProposedTotals(totals);
        setIsSubmitted(existing.some((r) => r.Status === "Submitted"));
    };

    // ============ SAVE ============
    const buildPayload = (item, fy, operation) => ({
        UserID: userId,
        CollegeID: loginId,
        ItemID: item.itemId,
        SectorID: item.sectorId,
        CategoryID: item.categoryId,
        DistrictFund: num(item.districtFund),
        PPP: num(item.ppp),
        StateFund: num(item.stateFund),
        RequiredAsPerNorms: num(item.requiredAsPerNorms),
        Available: num(item.available),
        FinancialYear: fy,
        IPAddress: ipRef.current,
        ...(operation ? { Operation: operation } : {}),
    });

    /** Posts rows with limited parallelism. Clears dirty flag only if row wasn't edited meanwhile. */
    const saveRows = async (rows, { fy, operation } = {}) => {
        const stamps = new Map(rows.map((r) => [r.id, dirtyRef.current.get(r.id)]));
        let saved = 0, deleted = 0, failed = 0, firstError = "";

        const tasks = rows.map((item) => async () => {
            try {
                const res = await agent.post(
                    `${API_BASE_URL}/SaveSingleRequirement`,
                    buildPayload(item, fy, operation)
                );
                if (res.data?.Status === "Success") {
                    res.data.Action === "DELETED" ? deleted++ : saved++;
                    if (dirtyRef.current.get(item.id) === stamps.get(item.id)) {
                        dirtyRef.current.delete(item.id);
                    }
                } else {
                    failed++;
                    firstError ||= res.data?.Message || "";
                }
            } catch (e) {
                failed++;
                firstError ||= e?.response?.data?.Message || e?.message || "";
                console.error(`Error saving item ${item.itemId}:`, e);
            }
        });

        await runPool(tasks, SAVE_CONCURRENCY);
        return { saved, deleted, failed, firstError };
    };

    const getAllItemsWithChanges = () => itemsRef.current.filter(hasSavedOrFilled);

    /** Dirty rows that are worth sending; prunes the rest. */
    const collectDirtyRows = () => {
        const rows = [];
        itemsRef.current.forEach((i) => {
            if (!dirtyRef.current.has(i.id)) return;
            if (hasSavedOrFilled(i)) rows.push(i);
            else dirtyRef.current.delete(i.id);
        });
        return rows;
    };

    const isDataValid = () =>
        errorRowsRef.current.size === 0 &&
        pendingRowsRef.current.size === 0 &&
        fundsLoadedRef.current &&
        districtAmount(itemsRef.current) <= availableFundRef.current;

    // ---- autosave ----
    const performAutoSave = async () => {
        if (isSubmittedRef.current || savingRef.current || !userId) return;
        const rows = collectDirtyRows();
        if (rows.length === 0) {
            setHasUnsavedChanges(false);
            return;
        }
        if (!isDataValid()) return; // re-scheduled when validation settles

        const fy = financialYearRef.current;
        savingRef.current = true;
        setAutoSaveStatus("saving");
        let result = null;
        try {
            result = await saveRows(rows, { fy });
            if (result.saved + result.deleted > 0) {
                await refreshAfterSave(fy);
                setAutoSaveStatus("saved");
                setTimeout(() => setAutoSaveStatus(""), 3000);
            } else {
                setAutoSaveStatus("");
            }
        } catch (error) {
            console.error("Autosave error:", error);
            setAutoSaveStatus("");
        } finally {
            savingRef.current = false;
            setHasUnsavedChanges(dirtyRef.current.size > 0);
            if (dirtyRef.current.size > 0 && result && result.failed === 0) scheduleAutoSave();
        }
    };

    function scheduleAutoSave() {
        clearTimeout(autoSaveTimerRef.current);
        if (isSubmittedRef.current) return;
        autoSaveTimerRef.current = setTimeout(performAutoSave, AUTOSAVE_DELAY);
    }

    // ============ VALIDATION ============
    const clearRowValidation = (rowId) => {
        if (rowTimersRef.current[rowId]) {
            clearTimeout(rowTimersRef.current[rowId]);
            delete rowTimersRef.current[rowId];
        }
        removeFromSet(setRowsWithValidationError, rowId);
        removeFromSet(setRowsPendingValidation, rowId);
    };

    const validateRowWithUpdatedData = (rowId, updatedItem) => {
        delete rowTimersRef.current[rowId];
        removeFromSet(setRowsPendingValidation, rowId);
        const v = validateRow(updatedItem);
        if (!v.isValid) {
            addToSet(setRowsWithValidationError, rowId);
            Swal.fire({
                title: "Validation Error",
                text: v.errorMessage,
                icon: "warning",
                confirmButtonText: "OK",
                confirmButtonColor: "#d33",
            });
        } else {
            removeFromSet(setRowsWithValidationError, rowId);
            // pending flag cleared -> autosave may now proceed
            pendingRowsRef.current = new Set([...pendingRowsRef.current].filter((id) => id !== rowId));
            scheduleAutoSave();
        }
    };

    const checkDistrictAllocation = (editedRowId) => {
        if (!fundsLoadedRef.current) return;
        const total = districtAmount(itemsRef.current);
        const available = availableFundRef.current;
        if (total <= available) return;

        Swal.fire({
            title: "Allocation Exceeded",
            html: `
                <div style="text-align:center; line-height:1.8;">
                    <p><b>Available Balance:</b>
                        <span style="color:#198754; font-weight:bold;">₹ ${available.toFixed(2)}</span></p>
                    <hr style="margin:10px 0;" />
                    <p><b>Proposed District Fund:</b>
                        <span style="color:#d33; font-weight:bold;">₹ ${total.toFixed(2)}</span></p>
                    <p><b>Excess Amount:</b>
                        <span style="color:#d33; font-weight:bold;">₹ ${(total - available).toFixed(2)}</span></p>
                    <p style="color:#d33; margin-top:10px;">
                        Proposed district fund exceeds the available balance.
                        Please reduce the allocation to continue.
                    </p>
                </div>`,
            icon: "warning",
            confirmButtonText: "OK",
            confirmButtonColor: "#d33",
            allowOutsideClick: false,
            allowEscapeKey: false,
        }).then((result) => {
            if (!result.isConfirmed || !editedRowId) return;
            const next = itemsRef.current.map((i) =>
                i.id === editedRowId ? { ...i, districtFund: 0 } : i
            );
            itemsRef.current = next;
            setItems(next);
            clearRowValidation(editedRowId);
            dirtyRef.current.set(editedRowId, ++stampRef.current);
            setHasUnsavedChanges(true);
            scheduleAutoSave();
        });
    };

    // ============ INPUT HANDLER ============
    const handleInputChange = (rowId, field, value) => {
        if (isSubmittedRef.current) return;

        const numeric = value === "" ? 0 : Math.max(0, parseFloat(value) || 0);
        const prev = itemsRef.current;
        const idx = prev.findIndex((i) => i.id === rowId);
        if (idx < 0) return;

        // compute synchronously from the ref - no side effects in setState updaters
        let updated = { ...prev[idx], [field]: numeric };
        if (field === "requiredAsPerNorms") {
            updated = { ...updated, districtFund: 0, ppp: 0, stateFund: 0 };
        } else if (
            field === "available" &&
            num(updated.requiredAsPerNorms) <= num(updated.available) &&
            !updated.requirementId
        ) {
            updated = { ...updated, districtFund: 0, ppp: 0, stateFund: 0 };
        }

        const next = prev.slice();
        next[idx] = updated;
        itemsRef.current = next;
        setItems(next);

        dirtyRef.current.set(rowId, ++stampRef.current);
        setHasUnsavedChanges(true);

        // ---- per-row validation ----
        const x = num(updated.requiredAsPerNorms);
        const y = num(updated.available);
        clearRowValidation(rowId);

        if (x > y && field !== "requiredAsPerNorms") {
            addToSet(setRowsPendingValidation, rowId);
            pendingRowsRef.current = new Set(pendingRowsRef.current).add(rowId);
            const snapshot = { ...updated };
            rowTimersRef.current[rowId] = setTimeout(
                () => validateRowWithUpdatedData(rowId, snapshot),
                VALIDATION_DELAY
            );
        }

        // ---- district allocation ----
        if (field === "districtFund") {
            clearTimeout(allocationTimerRef.current);
            allocationTimerRef.current = setTimeout(
                () => checkDistrictAllocation(rowId),
                ALLOCATION_CHECK_DELAY
            );
        }

        scheduleAutoSave();
    };

    // ============ MANUAL SAVE ============
    const handleSave = async () => {
        if (rowsWithValidationError.size > 0 || rowsPendingValidation.size > 0) {
            Swal.fire({
                title: "Invalid Data",
                text: "Please correct highlighted rows before saving or wait for validation to complete.",
                icon: "warning",
            });
            return;
        }
        if (!isDataValid()) {
            Swal.fire({
                title: "Validation Error",
                text: "Please ensure all data is valid before saving. Proposed District Fund must be less than or equal to the Available Fund.",
                icon: "warning",
            });
            return;
        }
        clearTimeout(autoSaveTimerRef.current);

        const rows = collectDirtyRows();
        if (rows.length === 0) {
            setHasUnsavedChanges(false);
            Swal.fire({
                title: "No Changes to Save",
                text: "All changes are already saved.",
                icon: "info",
            });
            return;
        }

        const fy = financialYearRef.current;
        try {
            setLoading(true);
            const { saved, deleted, failed } = await saveRows(rows, { fy });
            await refreshAfterSave(fy);
            setHasUnsavedChanges(dirtyRef.current.size > 0);

            if (saved + deleted > 0) {
                const parts = [];
                if (saved) parts.push(`saved ${saved} items`);
                if (deleted) parts.push(`cleared ${deleted} items`);
                let message = `Successfully ${parts.join(" and ")}`;
                if (failed) message += ` (${failed} failed)`;
                Swal.fire({
                    title: "Save Complete!",
                    text: message,
                    icon: saved + deleted === rows.length ? "success" : "warning",
                    timer: 2000,
                    showConfirmButton: false,
                });
            } else {
                Swal.fire({ title: "Save Failed", text: "No items were saved successfully.", icon: "error" });
            }
        } catch (error) {
            console.error("Error saving:", error);
            Swal.fire({ title: "Save Failed", text: "An error occurred while saving requirements.", icon: "error" });
        } finally {
            setLoading(false);
        }
    };

    // ============ SUBMIT (no zero-value submission) ============
    const handleSubmit = async () => {
        if (rowsWithValidationError.size > 0 || rowsPendingValidation.size > 0) {
            Swal.fire({
                title: "Invalid Data",
                text: "Please correct highlighted rows before submitting or wait for validation to complete.",
                icon: "warning",
            });
            return;
        }
        if (!itemsRef.current.some((i) => rowTotal(i) > 0)) {
            Swal.fire({
                title: "No Funding Amount Entered",
                text: "Please enter a proposed quantity for at least one item before submitting.",
                icon: "warning",
            });
            return;
        }
        if (isActivityValid !== 1) {
            Swal.fire({
                title: "Activity Not Available",
                text: "This activity is currently not available for submission. Please contact DVET for more information.",
                icon: "error",
            });
            return;
        }
        if (!isDataValid()) {
            Swal.fire({
                title: "Validation Error",
                text: "Please ensure all data is valid before submitting. Proposed District Fund must be less than or equal to the Available Fund.",
                icon: "warning",
            });
            return;
        }

        try {
            setLoading(true);
            let mobileNo = "";

            if (userInfo?.UserTypeID === 12) {
                mobileNo = USER_TYPE_12_MOBILE;
            } else {
                if (!instituteId) {
                    Swal.fire({ title: "Institute ID Not Found", text: "Unable to find institute ID. Please try again.", icon: "error" });
                    return;
                }
                const res = await agent.get(`${GetInstituteAndManagementMobile}/${instituteId}/2`, {
                    headers: { accept: "*/*", "Content-Type": "application/json" },
                });
                if (res.data?.Status === "Success" && res.data.Data?.length > 0) {
                    mobileNo = res.data.Data[0].MobileNo || "";
                }
                if (!mobileNo) {
                    Swal.fire({
                        title: "Mobile Number Not Found",
                        text: "No mobile number found for management. Please update your profile.",
                        icon: "error",
                    });
                    return;
                }
            }

            setUserMobile(mobileNo);
            const result = await otpService.startVerification(mobileNo);
            if (!result.success) {
                Swal.fire({
                    title: "OTP Error",
                    text: result.error || "Failed to send OTP. Please try again.",
                    icon: "error",
                });
            }
        } catch (error) {
            console.error("Error getting management mobile number:", error);
            handleApiError(error, "Failed to get mobile number for OTP.");
        } finally {
            setLoading(false);
        }
    };

    const submitRequirements = async () => {
        if (errorRowsRef.current.size > 0 || pendingRowsRef.current.size > 0) {
            Swal.fire({ title: "Invalid Data", text: "Please correct validation errors before submitting.", icon: "warning" });
            return false;
        }
        const rows = getAllItemsWithChanges();
        if (!rows.some((i) => rowTotal(i) > 0)) {
            Swal.fire({
                title: "No Items to Submit",
                text: "Please enter a proposed quantity for at least one item.",
                icon: "warning",
            });
            return false;
        }

        // stop autosave from racing with the submit
        clearTimeout(autoSaveTimerRef.current);
        const fy = financialYearRef.current;

        try {
            setLoading(true);
            const { failed, firstError } = await saveRows(rows, { fy, operation: "SUBMIT" });
            if (failed > 0) {
                throw new Error(firstError || `${failed} item(s) failed to submit. Please try again.`);
            }

            dirtyRef.current = new Map();
            setHasUnsavedChanges(false);
            setIsSubmitted(true);
            await refreshAfterSave(fy);

            await Swal.fire({ title: "Success", text: "Requirements submitted successfully.", icon: "success" });
            return true;
        } catch (error) {
            console.error("Submission error:", error);
            Swal.fire({
                title: "Submission Failed",
                text: error?.response?.data?.Message || error?.message || "Failed to submit requirements.",
                icon: "error",
            });
            return false;
        } finally {
            setLoading(false);
        }
    };

    // ============ OTP ============
    const otpService = OTPService({
        mobileNo: userMobile,
        purpose: "SubmitTradeRequirements",
        isVerifyRequired: true,
        messege:
            "Information filled in Trade Requirement table shall be submitted to respective Regional Office and DVET. Once information is submitted, user shall not be able to edit the information. So recheck information and then submit. ",
        isDuplicateCheck: false,
        config: otpConfig,
        onSuccess: async () => {
            await submitRequirements();
        },
        onError: (error) => {
            Swal.fire({
                title: "Verification Failed",
                text: error.message || "OTP verification failed. Please try again.",
                icon: "error",
            });
        },
        onCancel: () => { },
    });

    // ============ FINANCIAL YEAR ============
    const handleFinancialYearChange = async (value) => {
        if (value === financialYear) return;

        if (dirtyRef.current.size > 0) {
            // try to flush pending edits to the CURRENT year first
            clearTimeout(autoSaveTimerRef.current);
            await performAutoSave();
            if (dirtyRef.current.size > 0) {
                const r = await Swal.fire({
                    title: "Unsaved Changes",
                    text: "You have unsaved changes that could not be saved. Switch year and discard them?",
                    icon: "warning",
                    showCancelButton: true,
                    confirmButtonText: "Discard & Switch",
                    cancelButtonText: "Stay",
                });
                if (!r.isConfirmed) return;
            }
        }
        setFinancialYear(value); // the load effect does the rest - no manual loading here
    };

    // ============ DOCUMENT VIEWER ============
    const handleDocumentDownload = (documentUrl, itemName) => {
        if (!documentUrl || documentUrl.trim() === "") {
            Swal.fire({
                title: "Document Not Available",
                text: "No specification document available for this item.",
                icon: "warning",
            });
            return;
        }
        try {
            const w = 800, h = 600;
            const left = (window.screen.width - w) / 2;
            const top = (window.screen.height - h) / 2;
            const popup = window.open(
                "",
                "PDF_Viewer",
                `width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes,toolbar=no,menubar=no,location=no,status=no`
            );
            if (!popup) {
                Swal.fire({ title: "Popup Blocked", text: "Please allow popups for this website to view the PDF.", icon: "error" });
                return;
            }
            // DOM APIs instead of document.write + string interpolation (no HTML injection)
            popup.document.title = `${itemName} Document Viewer`;
            popup.document.body.style.cssText = "margin:0;overflow:hidden;";
            popup.document.body.innerHTML = "";
            const iframe = popup.document.createElement("iframe");
            iframe.src = documentUrl;
            iframe.style.cssText = "border:none;width:100vw;height:100vh;";
            popup.document.body.appendChild(iframe);
            popup.focus();
        } catch (error) {
            console.error("Document open error:", error);
            Swal.fire({ title: "Error Opening Document", text: "There was an error opening the document. Please try again.", icon: "error" });
        }
    };

    // ============ EFFECTS ============
    // 1) financial year list (once)
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await agent.get(GetCurrentFinancialYear);
                const data = res.data?.Data || [];
                if (cancelled) return;
                setFinancialYearOptions(
                    data.map((x) => ({ value: x.YearDisplayName, label: x.YearDisplayName }))
                );
                const current = data.find((x) => x.isCurrent) || data[0];
                if (current) setFinancialYear(current.YearDisplayName);
                else {
                    Swal.fire({ title: "Financial Year Not Found", text: "No financial year is configured. Please contact DVET.", icon: "error" });
                }
            } catch (error) {
                if (!cancelled) handleApiError(error, "Failed to load financial years.");
            }
        })();
        return () => { cancelled = true; };
    }, []);

    // 2) THE load effect - the only place that loads table data
    useEffect(() => {
        if (userId && financialYear) loadAll(financialYear);
    }, [userId, financialYear, loadAll]);

    // 3) DPDC (district) available fund - per year
    const fetchDpdcFund = useCallback(
        async (isCancelled = () => false) => {
            setFundsLoaded(false);
            try {
                const res = await agent.get(GetDPDCDetailsByCollegeRegNo, {
                    params: { CollegeRegistrationNo: loginId },
                });
                if (isCancelled()) return;
                const fy = normalizeFinancialYear(financialYear);
                const match = (res.data?.Data || []).find(
                    (x) => normalizeFinancialYear(x.FinancialYear) === fy
                );
                setAvailableFund(num(match?.TotalAllottedToInstitute));
                setFundsLoaded(true);
            } catch (error) {
                if (isCancelled()) return;
                console.error("Error fetching DPDC fund:", error);
                handleApiError(error, "Failed to load available district fund.", () => fetchDpdcFund());
            }
        },
        [loginId, financialYear]
    );

    useEffect(() => {
        if (!loginId || !financialYear) return;
        let cancelled = false;
        fetchDpdcFund(() => cancelled);
        return () => { cancelled = true; };
    }, [loginId, financialYear, fetchDpdcFund]);

    // 4) PPP available fund - per year
    useEffect(() => {
        if (!instituteId || !financialYear) return;
        let cancelled = false;
        (async () => {
            try {
                const res = await agent.get(GetFinancialDataForPppFund, {
                    params: { InstituID: instituteId },
                });
                if (cancelled) return;
                const fy = normalizeFinancialYear(financialYear);
                const match = (res?.data?.Data || []).find(
                    (x) => normalizeFinancialYear(x.FinancialYear) === fy
                );
                setPppAvailableFund(num(match?.BalanceasonDate));
            } catch (error) {
                console.error("Error fetching PPP fund:", error);
            }
        })();
        return () => { cancelled = true; };
    }, [instituteId, financialYear]);

    // 5) institute id
    useEffect(() => {
        if (!loginId) return;
        let cancelled = false;
        (async () => {
            try {
                const res = await agent.get(GetInstituteIDByInstituteCode, {
                    params: { InstituteCode: loginId },
                });
                if (!cancelled) setInstituteId(res?.data?.Data ?? res?.data?.InstituteID ?? null);
            } catch (error) {
                console.error("Error fetching Institute ID:", error);
            }
        })();
        return () => { cancelled = true; };
    }, [loginId]);

    // 6) activity validity
    useEffect(() => {
        if (!loginId) return;
        let cancelled = false;
        (async () => {
            setCheckingApis(true);
            try {
                const res = await agent.get(`${GetIsActivityValid}?ActivityName=TradeRequirementsSubmit`);
                if (cancelled) return;
                if (res.data?.Status === "Success" && res.data.Data?.length > 0) {
                    setIsActivityValid(res.data.Data[0].IsValid);
                } else {
                    setIsActivityValid(0);
                }
            } catch (error) {
                console.error("Error checking activity:", error);
                if (!cancelled) setIsActivityValid(0);
            } finally {
                if (!cancelled) setCheckingApis(false);
            }
        })();
        return () => { cancelled = true; };
    }, [loginId]);

    // 7) IP address
    useEffect(() => {
        (async () => {
            try {
                const response = await agent.get(getIp, { headers: { accept: "*/*" } });
                setIpAddress(response?.ip ?? response?.data?.ip ?? "");
            } catch (error) {
                console.error("Error fetching IP:", error);
            }
        })();
    }, []);

    // 8) cleanup
    useEffect(
        () => () => {
            loadSeqRef.current++;
            Object.values(rowTimersRef.current).forEach(clearTimeout);
            clearTimeout(allocationTimerRef.current);
            clearTimeout(autoSaveTimerRef.current);
        },
        []
    );

    // ============ TABLE ============
    const inputColumn = (key, header, width, extra = {}) => ({
        key,
        header,
        type: isSubmitted ? "text" : "input",
        inputType: "number",
        min: 0,
        step: 1,
        placeholder: "0",
        headerClassName: "text-center",
        className: "text-center",
        sortable: false,
        width,
        readonly: isSubmitted,
        ...extra,
    });

    const tableColumns = useMemo(
        () => [
            { key: "serialNumber", header: "S.N.", headerClassName: "text-center", className: "text-center", sortable: false, width: "60px" },
            { key: "name", header: "Name of Item (with Code)", type: "custom", headerClassName: "text-left", className: "text-left", width: "320px" },
            { key: "sector", header: "Sector", headerClassName: "text-center", className: "text-center", width: "120px" },
            { key: "category", header: "Category", headerClassName: "text-center", className: "text-center", width: "140px" },
            { key: "estimatedPrice", header: "Estimated Price", type: "currency", headerClassName: "text-right", className: "text-center", width: "120px" },
            inputColumn("requiredAsPerNorms", "Required as per norms", "120px"),
            inputColumn("available", "Available", "110px"),
            inputColumn("deficiency", "Deficiency", "110px"),
            inputColumn("districtFund", "Proposed in DPDC", "110px"),
            inputColumn("ppp", "Proposed in PPP", "110px"),
            inputColumn("stateFund", "Proposed in State Fund", "120px"),
            { key: "total", header: "Total", type: "currency", headerClassName: "text-center", className: "text-center font-semibold", width: "100px" },
        ],
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [isSubmitted]
    );

    const renderCell = (item, column) => {
        const x = num(item.requiredAsPerNorms);
        const y = num(item.available);
        const isFundCol = FUND_FIELDS.includes(column.key);

        if (column.key === "name" && rowTotal(item) > 0) {
            return <span className="text-green-500 font-semibold">{item.name}</span>;
        }

        if (isSubmitted && isFundCol) {
            return (
                <span className="font-medium text-gray-700 bg-gray-100 px-2 py-1 rounded">
                    {item[column.key] || 0}
                </span>
            );
        }

        if (isFundCol && x <= y) {
            const saved = item[column.key] || 0;
            const hasSaved = saved > 0 || item.requirementId;
            return (
                <input
                    type="number"
                    className={`w-full border text-center cursor-not-allowed ${hasSaved ? "border-gray-300 bg-gray-50 text-gray-700" : "border-gray-200 bg-gray-100 text-gray-500"}`}
                    value={hasSaved ? saved : 0}
                    disabled
                    readOnly
                />
            );
        }

        if (isFundCol && (rowsWithValidationError.has(item.id) || rowsPendingValidation.has(item.id))) {
            const isError = rowsWithValidationError.has(item.id);
            return (
                <input
                    type="number"
                    className={`w-full border-2 text-center ${isError ? "border-red-500 bg-red-50" : "border-yellow-400 bg-yellow-50"}`}
                    value={item[column.key] || 0}
                    onChange={(e) => handleInputChange(item.id, column.key, e.target.value)}
                    min="0"
                    step="1"
                />
            );
        }

        if (column.key === "sector") {
            return (
                <button
                    onClick={() => handleDocumentDownload(item.documentLink, item.sector)}
                    className="text-blue-600 hover:text-blue-800 hover:underline text-center w-full"
                    title="Click to download specification document"
                    disabled={!item.documentLink || item.documentLink.trim() === ""}
                >
                    {item.sector}
                </button>
            );
        }

        if (column.key === "deficiency") {
            return (
                <input
                    type="number"
                    className="w-full border border-gray-200 bg-gray-100 text-center text-gray-500 cursor-not-allowed"
                    value={Math.max(0, x - y)}
                    disabled
                    readOnly
                />
            );
        }

        return undefined;
    };

    // ============ JSX RETURN ============

    if (access?.IsAllowed !== 1) {
        return (
            <div className="min-h-[60vh] flex items-center justify-center p-6">
                <div className="max-w-md text-center rounded-xl border bg-white p-8 shadow-sm">
                    <div className="text-4xl mb-4">🔒</div>
                    <h2 className="text-xl font-bold text-gray-800">
                        {access?.activityStatus || "Activity Closed"}
                    </h2>
                    <p className="mt-3 text-gray-600">
                        This activity is currently unavailable.
                        Please contact the administrator for assistance.
                    </p>
                </div>
            </div>
        );
    }
    return (
        <div className="space-y-6 p-4">
            <fieldset className="rounded border border-gray-300 p-4">
                <legend className={`rounded border border-gray-300 ${color} px-4 py-1 text-xl font-bold text-white`}>
                    <div className="flex items-center gap-2">
                        <Search className="w-5 h-5" />
                        Trade Requirements - All Items
                    </div>
                </legend>

                {!isSubmitted && (
                    <div className="flex justify-end items-center mb-2 text-sm">
                        {autoSaveStatus === "saving" && <span className="text-blue-600">Saving...</span>}
                        {autoSaveStatus === "saved" && <span className="text-green-600">Auto saved</span>}
                        {autoSaveStatus === "" && hasUnsavedChanges && <span className="text-red-500">Unsaved changes</span>}
                    </div>
                )}

                {isSubmitted && (
                    <div className="mb-4 bg-yellow-100 border-l-4 border-yellow-500 text-yellow-700 p-4 rounded">
                        <p className="text-sm font-medium">
                            This data has been submitted and is in <strong>View Only Mode</strong>.
                        </p>
                    </div>
                )}

                <div className="p-4 rounded-lg mb-6 border border-gray-300 shadow-sm">
                    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
                        <div className="lg:col-span-1">
                            <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
                                <DropdownComponent
                                    label="Financial Year"
                                    options={financialYearOptions}
                                    value={financialYear}
                                    onChange={handleFinancialYearChange}
                                    required={true}
                                    disabled={loadingApi}
                                    loading={false}
                                    error=""
                                />
                            </div>
                        </div>

                        <div className="lg:col-span-3">
                            <div className="grid gap-4 grid-cols-1 md:grid-cols-3">
                                <FundCard
                                    theme="pink"
                                    title="Proposed in District Fund"
                                    items={realTimeTotals.DistrictItemsCount}
                                    amount={realTimeTotals.DistrictFundAmount}
                                    available={availableFund}
                                />
                                <FundCard
                                    theme="yellow"
                                    title="Proposed in PPP Fund"
                                    items={realTimeTotals.PPPItemsCount}
                                    amount={realTimeTotals.PPPFundAmount}
                                    available={pppAvailableFund}
                                />
                                <FundCard
                                    theme="green"
                                    title="Proposed in State Fund"
                                    items={realTimeTotals.StateItemsCount}
                                    amount={realTimeTotals.StateFundAmount}
                                    available={0}
                                />
                            </div>
                            {districtExceeded && (
                                <p className="mt-3 text-sm font-medium text-red-600">
                                    Proposed District Fund exceeds the available balance. Please reduce the allocation.
                                </p>
                            )}
                        </div>
                    </div>
                </div>

                {loadingApi && (
                    <div className="text-center py-8">
                        <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                        <p className="mt-2 text-gray-600">Loading all trade requirements...</p>
                    </div>
                )}

                {!loadingApi && items.length === 0 && (
                    <div className="text-center py-8">
                        <p className="text-gray-600">No trade requirements found. Please check your database connection.</p>
                        <Button variant="outlined" onClick={() => loadAll(financialYear)} className="mt-4">
                            Retry Loading
                        </Button>
                    </div>
                )}

                {!loadingApi && items.length > 0 && (
                    <FilteredTableComponent
                        data={itemsWithCalculations}
                        columns={tableColumns}
                        filterColumns={["sector", "category", "name", "districtFund"]}
                        onRowChange={isSubmitted ? null : handleInputChange}
                        customButtons={[]}
                        title={`Trade Requirements - Financial Year ${financialYear}`}
                        exportFileName={`Trade_Requirements_${financialYear}`}
                        onExportFilter={exportFilter}
                        tableId="trade-requirements-table"
                        searchable={true}
                        sortable={true}
                        showExcelTemplate={!isSubmitted}
                        exportable={true}
                        showSearch={true}
                        showExport={true}
                        className="mt-4"
                        downloadCSV={downloadCSV}
                        downloadPDF={downloadPDF}
                        downloadTemplate={downloadExcelTemplate}
                        renderCell={renderCell}
                        maxHeight="500px"
                        stickyHeader={true}
                        readOnly={isSubmitted}
                    />
                )}

                <div className="mt-4 rounded-md border border-blue-200 bg-blue-50 p-4">
                    <div className="mt-4 flex items-start gap-2">
                        <input
                            type="checkbox"
                            id="declaration"
                            className="mt-1 h-4 w-4 cursor-pointer"
                            checked={isDeclared}
                            onChange={(e) => setIsDeclared(e.target.checked)}
                        />
                        <label htmlFor="declaration" className="text-sm text-blue-800 cursor-pointer">
                            I hereby declare that the above information is true and correct to the best of my knowledge.
                        </label>
                    </div>
                    <ol className="list-decimal list-inside mt-2 space-y-1 text-sm text-blue-700">
                        <li>The demand has been proposed for sanctioned affiliated and to be affiliated CTS units.</li>
                        <li>The demand covers 652 units sanctioned vide Government of Maharashtra resolution dated 22.06.2023.</li>
                        <li>The demand is based as per norms for CTS Trades.</li>
                        <li>
                            The institute has planned to create common facilities as CNC Lab, Computer Lab, Drawing Hall,
                            Library, Class Room, Store Room, Office, Conference Room, Seminar Hall, etc. for optimum
                            utilization of resources.
                        </li>
                        <li>The demand is placed after utilization of existing available training infrastructure.</li>
                        <li>
                            The institute has taken necessary administrative approval for procurement through DPDC fund and
                            IMC approval for procurement through PPP fund.
                        </li>
                        <li>The demand also covers training infrastructure required for Short Term Training (STEP).</li>
                    </ol>
                </div>

                <div className="mt-4 rounded-md border border-blue-200 bg-blue-50 p-4 text-sm text-blue-700">
                    <span className="font-medium">Note:</span>
                    <ol className="list-decimal list-inside mt-1 space-y-1">
                        <li>
                            Click on <span className="font-medium">"Submit"</span> button to Submit Information to Regional Office and Head Office.
                        </li>
                        <li>
                            OTP confirmation on Head of Institute/Principal/Director Primary Mobile Number required to submit filled information.
                        </li>
                        <li>Information once submitted shall not be available for editing.</li>
                        <li>Contact DVET (desk 07) to unlock information and resubmission.</li>
                    </ol>
                </div>

                {!loadingApi && items.length > 0 && (
                    <div className="mt-4 flex flex-col justify-center gap-4 sm:flex-row">
                        <button
                            className="bg-green-600 text-white px-6 py-2 font-bold rounded-md hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            onClick={handleSave}
                            disabled={loading || isSubmitted || rowsWithValidationError.size > 0}
                        >
                            Save
                        </button>

                        <button
                            className="bg-blue-600 text-white px-6 py-2 font-bold rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            onClick={handleSubmit}
                            disabled={
                                !isDeclared ||
                                loading ||
                                isSubmitted ||
                                checkingApis ||
                                isActivityValid !== 1 ||
                                rowsWithValidationError.size > 0 ||
                                districtExceeded
                            }
                            title={
                                !isDeclared
                                    ? "Please accept the declaration"
                                    : isActivityValid !== 1
                                        ? "Activity not available for submission"
                                        : ""
                            }
                        >
                            {loading ? "Submitting..." : checkingApis ? "Checking..." : "Submit"}
                        </button>
                    </div>
                )}
            </fieldset>
        </div>
    );
};

export default TradeRequirements;