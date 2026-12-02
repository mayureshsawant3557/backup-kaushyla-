import { useEffect, useState, useCallback, useRef } from "react";
import { CheckCircle2, Clock, XCircle, ClipboardList, RefreshCw } from "lucide-react";
import agent from "../../lib/api/agent";
import {
    GetUnauthorizedRegisterComplaint,
    GetUnauthorizedInstituteDetails,
} from "../../Endpoints_All/Secretary/UnautorizedInstitute";

// Field holding the decision: 'Y' = approved, 'N' = rejected, empty = pending
const STATUS_FIELDS = [
    "ComplaintAcceptedbyFactFindingCommittee",
    "Status",
    "ComplaintStatus",
    "StatusName",
    "ComplaintStatusName",
];

const BATCH_SIZE = 10;

// ---------- helpers ----------
const findKey = (row, name) =>
    Object.keys(row || {}).find((k) => k.toLowerCase() === name.toLowerCase());

// true if the row has any status column (even when its value is empty)
const hasStatusColumn = (row) => STATUS_FIELDS.some((f) => findKey(row, f) !== undefined);

// first non-empty status value, lower-cased ("" if none)
const getRowStatus = (row) => {
    for (const f of STATUS_FIELDS) {
        const k = findKey(row, f);
        if (k !== undefined && row[k] !== null && String(row[k]).trim() !== "") {
            return String(row[k]).trim().toLowerCase();
        }
    }
    return "";
};

const classify = (status) => {
    if (["y", "1", "true", "a"].includes(status) || status.includes("approv")) return "Approved";
    if (["n", "0", "false", "r"].includes(status) || status.includes("reject")) return "Rejected";
    return "Pending"; // empty / unknown = still pending
};

// Fallback: the list API has no status column, so read it from the complaint's details
// (DataSet: Table = complaint, Table1 = documents, Table2 = proceedings / decision)
const fetchStatusFromDetails = async (complaintNo) => {
    const res = await agent.get(GetUnauthorizedInstituteDetails, { params: { complaintNo } });
    const data = res?.data?.Data ?? res?.data?.data;
    const tables = Array.isArray(data)
        ? data
        : [data?.Table ?? data?.table, data?.Table1 ?? data?.table1, data?.Table2 ?? data?.table2];
    const proceeding = Array.isArray(tables[2]) ? tables[2][0] : null;
    return proceeding ? getRowStatus(proceeding) : "";
};

const useCountUp = (target, duration = 900) => {
    const [value, setValue] = useState(0);

    useEffect(() => {
        const end = Number(target) || 0;
        if (end === 0) {
            setValue(0);
            return;
        }
        const start = performance.now();
        let frameId;
        const easeOutQuad = (t) => t * (2 - t);

        const step = (now) => {
            const progress = Math.min((now - start) / duration, 1);
            setValue(Math.floor(easeOutQuad(progress) * end));
            if (progress < 1) frameId = requestAnimationFrame(step);
            else setValue(end);
        };

        frameId = requestAnimationFrame(step);
        return () => cancelAnimationFrame(frameId);
    }, [target, duration]);

    return value;
};

// ---------- UI ----------
const THEMES = {
    green: {
        wrapper: "bg-[#EEF6EB] border-[#A8CD8E]",
        textMain: "text-[#2A591B]",
        textMuted: "text-[#4B753E]",
        badge: "bg-[#BBD9A6] text-[#2A591B]",
    },
    amber: {
        wrapper: "bg-[#FFFBF0] border-[#F0DC9C]",
        textMain: "text-[#855A1F]",
        textMuted: "text-[#A37B42]",
        badge: "bg-[#F0DC9C] text-[#855A1F]",
    },
    rose: {
        wrapper: "bg-[#FDF2F2] border-[#F0B4B4]",
        textMain: "text-[#9B2C2C]",
        textMuted: "text-[#C05656]",
        badge: "bg-[#F0B4B4] text-[#9B2C2C]",
    },
    navy: {
        wrapper: "bg-[#F2F7FD] border-[#C5D9F1]",
        textMain: "text-[#1B4D82]",
        textMuted: "text-[#4A729A]",
        badge: "bg-[#C5D9F1] text-[#1B4D82]",
    },
};

const StatusCard = ({ icon, theme, label, count, total }) => {
    const animatedCount = useCountUp(count);
    const t = THEMES[theme] || THEMES.navy;
    const share = total > 0 ? Math.round((count / total) * 100) : 0;

    return (
        <div
            className={`group relative flex h-full flex-col justify-between overflow-hidden rounded-[14px] border-[1.5px] p-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg ${t.wrapper}`}
        >
            <div className="flex items-start justify-between gap-2">
                <h3 className={`text-[15px] font-bold leading-tight tracking-wide ${t.textMain}`}>{label}</h3>
                <span className={`shrink-0 rounded-full px-2.5 py-[3px] text-[11px] font-bold uppercase tracking-wider shadow-sm ${t.badge}`}>
                    {share}%
                </span>
            </div>

            <div className="mt-6 flex items-end justify-between">
                <div className={`opacity-80 transition-transform duration-300 group-hover:scale-110 ${t.textMuted}`}>
                    {icon}
                </div>
                <div className={`text-4xl font-extrabold tracking-tight ${t.textMain}`}>
                    {animatedCount.toLocaleString("en-IN")}
                </div>
            </div>
        </div>
    );
};

const CardSkeleton = () => (
    <div className="flex h-[130px] flex-col justify-between rounded-[14px] border-[1.5px] border-gray-200 bg-gray-50 p-5 shadow-sm animate-pulse">
        <div className="h-4 w-3/4 rounded bg-gray-300" />
        <div className="mt-6 flex items-end justify-between">
            <div className="h-8 w-8 rounded bg-gray-300" />
            <div className="h-10 w-16 rounded bg-gray-300" />
        </div>
    </div>
);

/**
 * Self-fetching dashboard: Approved / Pending / Rejected / Total.
 * Change `refreshKey` to reload the counts.
 */
const ComplaintStatusDashboard = ({ title = "Complaint Status", refreshKey = 0 }) => {
    const [counts, setCounts] = useState({ Approved: 0, Pending: 0, Rejected: 0 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const runId = useRef(0);

    const load = useCallback(async () => {
        const id = ++runId.current;
        const isStale = () => id !== runId.current;

        try {
            setLoading(true);
            setError("");

            const response = await agent.get(GetUnauthorizedRegisterComplaint, {
                params: { regionID: 0, districtID: 0, talukaID: 0 },
            });

            const rows =
                response?.data?.Status === "Success" && Array.isArray(response?.data?.Data)
                    ? response.data.Data
                    : [];

            const c = { Approved: 0, Pending: 0, Rejected: 0 };

            if (rows.length === 0 || rows.some(hasStatusColumn)) {
                // List API already returns the status column
                rows.forEach((row) => {
                    c[classify(getRowStatus(row))]++;
                });
            } else {
                // No status column in the list: read each complaint's decision from its details
                for (let i = 0; i < rows.length; i += BATCH_SIZE) {
                    const batch = rows.slice(i, i + BATCH_SIZE);
                    const results = await Promise.allSettled(
                        batch.map((row) => {
                            const key = findKey(row, "ComplaintNo");
                            return fetchStatusFromDetails(key ? row[key] : "");
                        })
                    );
                    if (isStale()) return;
                    results.forEach((r) => {
                        c[classify(r.status === "fulfilled" ? r.value : "")]++;
                    });
                }
            }

            if (isStale()) return;
            setCounts(c);
        } catch (err) {
            if (isStale()) return;
            console.error("Status dashboard error:", err);
            setError("Could not load complaint status.");
        } finally {
            if (!isStale()) setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
        return () => {
            runId.current++; // ignore results after unmount
        };
    }, [load, refreshKey]);

    const total = counts.Approved + counts.Pending + counts.Rejected;

    return (
        <div className="w-full p-4 mt-6">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-2 border-b border-slate-200 pb-3">
                <h5 className="mt-0.5 text-[19px] font-bold tracking-tight text-slate-800">{title}</h5>
                <div className="flex items-center gap-3">
                    {!loading && !error && (
                        <p className="text-sm text-slate-500">
                            Total Cases:{" "}
                            <span className="font-semibold text-slate-700">{total.toLocaleString("en-IN")}</span>
                        </p>
                    )}
                    <button
                        type="button"
                        onClick={load}
                        disabled={loading}
                        title="Refresh"
                        className="text-slate-500 hover:text-slate-700 disabled:opacity-50"
                    >
                        <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
                    </button>
                </div>
            </div>

            {error ? (
                <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    {error}{" "}
                    <button onClick={load} className="underline font-medium">Retry</button>
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
                    {loading ? (
                        [...Array(4)].map((_, i) => <CardSkeleton key={i} />)
                    ) : (
                        <>
                            <StatusCard icon={<CheckCircle2 size={28} strokeWidth={2.5} />} theme="green" label="Approved" count={counts.Approved} total={total} />
                            <StatusCard icon={<Clock size={28} strokeWidth={2.5} />} theme="amber" label="Pending" count={counts.Pending} total={total} />
                            <StatusCard icon={<XCircle size={28} strokeWidth={2.5} />} theme="rose" label="Rejected" count={counts.Rejected} total={total} />
                            <StatusCard icon={<ClipboardList size={28} strokeWidth={2.5} />} theme="navy" label="Total" count={total} total={total} />
                        </>
                    )}
                </div>
            )}
        </div>
    );
};

export default ComplaintStatusDashboard;