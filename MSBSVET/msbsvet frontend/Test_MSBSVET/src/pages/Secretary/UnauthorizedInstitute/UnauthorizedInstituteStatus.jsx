import { useState, useEffect, useContext } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Swal from "sweetalert2";
import {
    FileText,
    Building2,
    User,
    Paperclip,
    ArrowLeft,
    RefreshCw,
    Eye,
    Pencil,
    ClipboardCheck,
    CheckCircle2,
    XCircle,
    Clock
} from "lucide-react";
import agent from "../../../lib/api/agent";
import { ThemeContext } from "../../../Component/Context/ThemeContext";
import { useAuth } from "../../../Hooks/AuthContext";
import { getIp } from "../../../Endpoints_All/Utils/fileUpload";

import {
    GetUnauthorizedInstituteDetails,
    UpdateUnauthorizedComplaintStatus
} from "../../../Endpoints_All/Secretary/UnautorizedInstitute";

// ======================= Helpers =======================
const joinName = (...parts) =>
    parts.filter(p => p && String(p).trim() !== "").join(" ");

const formatDate = (value) => {
    if (!value) return "";
    const d = new Date(value);
    return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB"); // dd/mm/yyyy
};

const isYes = (value) => ["Y", "y", "1", "true", "True"].includes(String(value));

// The API returns a DataSet: Table = complaint row, Table1 = documents, Table2 = decision / proceedings
const parseDataSet = (data) => {
    const tables = Array.isArray(data) ? data : [data?.Table, data?.Table1, data?.Table2];
    const complaint = Array.isArray(tables[0]) ? tables[0][0] ?? null : null;
    const docs = Array.isArray(tables[1]) ? tables[1] : [];
    const detail = Array.isArray(tables[2]) ? tables[2][0] ?? null : null;
    return { complaint, docs, detail };
};

// ComplaintAcceptedbyFactFindingCommittee: 'Y' = approved, 'N' = rejected, anything else = pending
const getDecisionStatus = (value) => {
    const v = String(value ?? "").trim().toLowerCase();
    if (["y", "1", "true", "a", "approved"].includes(v)) return "A";
    if (["n", "0", "false", "r", "rejected"].includes(v)) return "R";
    return "";
};

// ---------- Audit value: "223.185.37.202/Chrome/Windows 10/N" ----------
const getBrowserName = () => {
    const ua = navigator.userAgent;
    if (/Edg\//.test(ua)) return "Edge";
    if (/OPR\/|Opera/.test(ua)) return "Opera";
    if (/Firefox\//.test(ua)) return "Firefox";
    if (/Chrome\//.test(ua)) return "Chrome";
    if (/Safari\//.test(ua)) return "Safari";
    if (/MSIE|Trident\//.test(ua)) return "IE";
    return "Unknown";
};

const getOsName = () => {
    const ua = navigator.userAgent;
    if (/Windows NT 10\.0/.test(ua)) return "Windows 10"; // Windows 11 also reports NT 10.0
    if (/Windows NT 6\.3/.test(ua)) return "Windows 8.1";
    if (/Windows NT 6\.2/.test(ua)) return "Windows 8";
    if (/Windows NT 6\.1/.test(ua)) return "Windows 7";
    if (/Android/.test(ua)) return "Android";
    if (/iPhone|iPad|iPod/.test(ua)) return "iOS";
    if (/Mac OS X/.test(ua)) return "Mac OS";
    if (/Linux/.test(ua)) return "Linux";
    return "Unknown";
};

// Last part: Y when opened on a mobile device, otherwise N
const isMobileDevice = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

const buildIpAddressInfo = (ip) =>
    `${ip}/${getBrowserName()}/${getOsName()}/${isMobileDevice() ? "Y" : "N"}`;

// Public IP of the user (same endpoint the apply-course page uses)
const getClientIp = async () => {
    try {
        const response = await agent.get(getIp, { headers: { accept: "*/*" } });
        return response?.data?.ip || null; // API returns: { "ip": "152.57.248.36" }
    } catch (err) {
        console.error("Error fetching IP address:", err);
        return null;
    }
};

// Works whether the API error is an Axios error or the response body itself
const getErrorMessage = (err, fallback) =>
    err?.response?.data?.Message ||
    err?.response?.data?.message ||
    err?.Message ||
    err?.data?.Message ||
    fallback;

// Only http(s) links are made clickable; anything else (javascript:, data: ...) is shown as plain text
const toSafeUrl = (value) => {
    const v = String(value || "").trim();
    if (!v) return null;
    if (/^https?:\/\//i.test(v)) return v;
    if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return null;
    return `https://${v}`;
};

const getExtension = (doc) => {
    for (const source of [doc?.DocumentName, doc?.DocumentUrl]) {
        const match = String(source || "").split("?")[0].match(/\.([a-z0-9]{2,5})$/i);
        if (match) return match[1].toUpperCase();
    }
    return "FILE";
};

// Link helpers: return null for empty values so <Field> shows the placeholder
const mailLink = (value) =>
    value ? (
        <a href={`mailto:${value}`} className="text-blue-600 hover:underline">{value}</a>
    ) : null;

const phoneLink = (value) =>
    value ? (
        <a href={`tel:${String(value).replace(/[^\d+]/g, "")}`} className="text-blue-600 hover:underline">{value}</a>
    ) : null;

const webLink = (value) => {
    const url = toSafeUrl(value);
    if (!value) return null;
    return url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">{value}</a>
    ) : (
        value
    );
};

// ======================= Small components =======================
// Label above value, with a muted dash for empty values
const Field = ({ label, children, wide = false }) => {
    const isEmpty = children == null || (typeof children === "string" && children.trim() === "");
    return (
        <div className={wide ? "sm:col-span-2 lg:col-span-3" : ""}>
            <dt className="text-xs font-medium uppercase tracking-wider text-gray-500">{label}</dt>
            <dd className={`mt-1 text-sm break-words ${isEmpty ? "text-gray-400" : "text-gray-900"}`}>
                {isEmpty ? "—" : children}
            </dd>
        </div>
    );
};

// A titled card that holds a group of fields
const Section = ({ icon: Icon, title, badge, children }) => (
    <section className="rounded-lg border border-gray-200 bg-white shadow-sm overflow-hidden">
        <header className="flex items-center gap-2 border-b border-gray-200 bg-gray-50 px-4 py-3">
            {Icon && <Icon className="h-4 w-4 text-gray-600" aria-hidden="true" />}
            <h2 className="text-sm font-semibold text-gray-800">{title}</h2>
            {badge != null && (
                <span className="ml-1 rounded-full bg-gray-200 px-2 py-0.5 text-xs font-semibold text-gray-700">
                    {badge}
                </span>
            )}
        </header>
        <div className="p-4">{children}</div>
    </section>
);

const FieldGrid = ({ children }) => (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">{children}</dl>
);

const Pill = ({ tone = "gray", children }) => {
    const tones = {
        green: "bg-green-100 text-green-800",
        gray: "bg-gray-100 text-gray-700",
        blue: "bg-blue-100 text-blue-800",
        amber: "bg-amber-100 text-amber-800",
        red: "bg-red-100 text-red-800"
    };
    return (
        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>
            {children}
        </span>
    );
};

// Look of the status banner for each state ('A' approved, 'R' rejected, '' pending)
const STATUS_STYLES = {
    A: {
        label: "Approved",
        icon: CheckCircle2,
        box: "border-green-200 border-l-green-500 bg-green-50",
        iconWrap: "bg-green-100 text-green-700",
        title: "text-green-800"
    },
    R: {
        label: "Rejected",
        icon: XCircle,
        box: "border-red-200 border-l-red-500 bg-red-50",
        iconWrap: "bg-red-100 text-red-700",
        title: "text-red-800"
    },
    "": {
        label: "Pending",
        icon: Clock,
        box: "border-amber-200 border-l-amber-500 bg-amber-50",
        iconWrap: "bg-amber-100 text-amber-700",
        title: "text-amber-800"
    }
};

// Current decision on the complaint, with the rejection reason when rejected
const StatusBanner = ({ status, remark }) => {
    const style = STATUS_STYLES[status] || STATUS_STYLES[""];
    const Icon = style.icon;
    const hasRemark = remark && String(remark).trim() !== "";

    return (
        <section aria-label="Complaint status" className={`rounded-lg border border-l-4 p-4 ${style.box}`}>
            <div className="flex items-center gap-3">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${style.iconWrap}`}>
                    <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Complaint Status</p>
                    <p className={`text-lg font-semibold leading-tight ${style.title}`}>{style.label}</p>
                </div>
            </div>

            {status === "R" && (
                <div className="mt-4 rounded-md border border-red-200 bg-white p-3">
                    <p className="text-xs font-medium uppercase tracking-wider text-red-700">Reason for Rejection</p>
                    {hasRemark ? (
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-900">
                            {remark}
                        </p>
                    ) : (
                        <p className="mt-1 text-sm text-gray-400">No remark was recorded.</p>
                    )}
                </div>
            )}
        </section>
    );
};

// Radio-style card for Approve / Reject
const DecisionOption = ({ value, label, icon: Icon, tone, selected, disabled, onChange }) => {
    const selectedStyles = tone === "green"
        ? "border-green-500 bg-green-50 text-green-800"
        : "border-red-500 bg-red-50 text-red-800";
    return (
        <label
            className={`flex items-center gap-3 rounded-lg border-2 p-3 transition-colors ${
                selected ? selectedStyles : "border-gray-200 bg-white text-gray-700 hover:border-gray-300"
            } ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
        >
            <input
                type="radio"
                name="complaintDecision"
                value={value}
                checked={selected}
                disabled={disabled}
                onChange={() => onChange(value)}
                className="h-4 w-4"
            />
            <Icon className="h-5 w-5" aria-hidden="true" />
            <span className="text-sm font-semibold">{label}</span>
        </label>
    );
};

const LoadingSkeleton = () => (
    <div className="space-y-4" role="status" aria-busy="true" aria-label="Loading complaint details">
        {[0, 1, 2].map(i => (
            <div key={i} className="animate-pulse rounded-lg border border-gray-200 bg-white p-4">
                <div className="mb-4 h-4 w-48 rounded bg-gray-200" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {[0, 1, 2, 3, 4, 5].map(j => (
                        <div key={j}>
                            <div className="mb-2 h-3 w-24 rounded bg-gray-200" />
                            <div className="h-4 w-40 rounded bg-gray-100" />
                        </div>
                    ))}
                </div>
            </div>
        ))}
    </div>
);

// ======================= Page =======================
const UnauthorizedInstituteStatus = () => {
    const { state } = useLocation();
    const navigate = useNavigate();
    const { color } = useContext(ThemeContext);
    const { userInfo } = useAuth();
    const userLoginID = userInfo?.UserLoginID; // login name saved in ModifiedBy / CreatedBy (e.g. "Secretary")

    // Sent by the list page: { mode: 'view' | 'edit', unauthorizedID, complaintNo }
    const { mode = "view", complaintNo } = state || {};
    const isEdit = mode === "edit";

    const [details, setDetails] = useState(null);
    const [documents, setDocuments] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);

    // Decision (edit mode)
    const [statusDetail, setStatusDetail] = useState(null);
    const [decision, setDecision] = useState("");          // 'A' | 'R' | ''
    const [rejectResponse, setRejectResponse] = useState("");
    const [decisionError, setDecisionError] = useState("");
    const [remarkError, setRemarkError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!complaintNo) return;

        let cancelled = false;

        const loadDetails = async () => {
            try {
                setLoading(true);
                setError("");

                const response = await agent.get(GetUnauthorizedInstituteDetails, {
                    params: { complaintNo }
                });

                if (cancelled) return;

                const data = response?.data;
                const { complaint, docs, detail } =
                    data?.Status === "Success" && data?.Data
                        ? parseDataSet(data.Data)
                        : { complaint: null, docs: [], detail: null };

                if (complaint) {
                    setDetails(complaint);
                    setDocuments(docs);
                    setStatusDetail(detail);
                } else {
                    setDetails(null);
                    setError(`No complaint was found for complaint number ${complaintNo}.`);
                }
            } catch (err) {
                if (cancelled) return;
                console.error("Error fetching complaint details:", err);
                setDetails(null);
                setError(
                    (err?.response?.status ?? err?.status) === 404
                        ? `No complaint was found for complaint number ${complaintNo}.`
                        : "We could not load the complaint details. Please try again."
                );
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        loadDetails();
        return () => { cancelled = true; };
    }, [complaintNo, reloadKey]);

    // Open a document in a popup window (real URL not shown in the address bar)
    const openDocumentPopup = async (doc) => {
        if (!doc?.DocumentUrl) return;

        const width = 900;
        const height = 700;
        const left = Math.max(0, Math.round((window.screen.width - width) / 2));
        const top = Math.max(0, Math.round((window.screen.height - height) / 2));

        // Open synchronously on click so the browser does not block the popup
        const popup = window.open(
            "",
            "DocumentWindow",
            `width=${width},height=${height},top=${top},left=${left},scrollbars=yes,resizable=yes`
        );

        if (!popup) {
            Swal.fire({
                icon: "warning",
                title: "Popup blocked",
                text: "Please allow popups for this site to view the document.",
                confirmButtonText: "OK"
            });
            return;
        }

        popup.document.write(
            '<!DOCTYPE html><html><head><meta charset="utf-8">' +
            "<style>html,body{margin:0;height:100%;font-family:sans-serif}" +
            "iframe{border:0;width:100%;height:100%}p{padding:16px}</style>" +
            "</head><body><p>Loading document...</p></body></html>"
        );
        popup.document.close();
        popup.document.title = doc.DocumentName || "Document";

        // Prefer a blob so the original URL is not exposed; fall back to the direct URL
        let src = doc.DocumentUrl;
        let blobUrl = null;
        try {
            const res = await fetch(doc.DocumentUrl);
            if (res.ok) {
                blobUrl = URL.createObjectURL(await res.blob());
                src = blobUrl;
            }
        } catch (err) {
            console.warn("Could not load document as blob, using direct URL:", err);
        }

        if (popup.closed) {
            if (blobUrl) URL.revokeObjectURL(blobUrl);
            return;
        }

        const frame = popup.document.createElement("iframe");
        frame.src = src;
        popup.document.body.innerHTML = "";
        popup.document.body.appendChild(frame);

        // Free the blob when the popup is closed
        if (blobUrl) {
            popup.addEventListener("pagehide", () => URL.revokeObjectURL(blobUrl));
        }
    };

    // Pre-select the saved decision when the details load
    useEffect(() => {
        const saved = getDecisionStatus(statusDetail?.ComplaintAcceptedbyFactFindingCommittee);
        setDecision(saved);
        setRejectResponse(saved === "R" ? (statusDetail?.Reasonforrejectionofcomplaint || "") : "");
        setDecisionError("");
        setRemarkError("");
    }, [statusDetail]);

    const handleDecisionChange = (value) => {
        setDecision(value);
        setDecisionError("");
        setRemarkError("");
    };

    const handleSubmitDecision = async () => {
        if (!decision) {
            setDecisionError("Please select Approve or Reject.");
            return;
        }

        const remark = rejectResponse.trim();
        if (decision === "R" && !remark) {
            setRemarkError("Remark is required when rejecting a complaint.");
            return;
        }

        if (!userLoginID) {
            Swal.fire({
                icon: "error",
                title: "Session Expired",
                text: "User information not found. Please login again.",
                confirmButtonText: "OK"
            });
            return;
        }

        const isApprove = decision === "A";
        const confirm = await Swal.fire({
            icon: "question",
            title: isApprove ? "Approve this complaint?" : "Reject this complaint?",
            text: `Complaint No. ${complaintNo}`,
            showCancelButton: true,
            confirmButtonText: isApprove ? "Yes, approve" : "Yes, reject",
            confirmButtonColor: isApprove ? "#16a34a" : "#dc2626",
            cancelButtonText: "Cancel",
            reverseButtons: true,
            focusCancel: true
        });
        if (!confirm.isConfirmed) return;

        try {
            setSubmitting(true);

            // "ip/Browser/OS/N"; if the IP cannot be read the server falls back to its own view of the address
            const ip = await getClientIp();

            const payload = {
                complaintNo,
                approveRejectFlag: decision,
                rejectResponse: isApprove ? null : remark,
                userLoginID,
                ipAddress: ip ? buildIpAddressInfo(ip) : undefined
            };

            const response = await agent.post(UpdateUnauthorizedComplaintStatus, payload, {
                headers: { "Content-Type": "application/json" }
            });

            if (response?.data?.Status === "Success") {
                await Swal.fire({
                    icon: "success",
                    title: "Success",
                    text: response?.data?.Message || (isApprove
                        ? "Complaint approved successfully."
                        : "Complaint rejected successfully.")
                });
                setReloadKey(k => k + 1); // reload so the status shown is the saved one
            } else {
                Swal.fire({
                    icon: "error",
                    title: "Could not save",
                    text: response?.data?.Message || "Failed to update the complaint status. Please try again."
                });
            }
        } catch (err) {
            console.error("Error updating complaint status:", err);
            Swal.fire({
                icon: "error",
                title: "Could not save",
                text: getErrorMessage(err, "An error occurred while updating the complaint status. Please try again.")
            });
        } finally {
            setSubmitting(false);
        }
    };

    const goBack = () => navigate(-1);

    const backButton = (
        <button
            type="button"
            onClick={goBack}
            className="inline-flex items-center gap-2 rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Complaint List
        </button>
    );

    // ---------- Opened without a complaint number ----------
    if (!complaintNo) {
        return (
            <div className="max-w-full mx-auto p-6 bg-gray-50 min-h-screen">
                <div className="rounded-lg border bg-white p-6 text-center text-gray-700 shadow-sm">
                    Complaint number not found. Please open this page from the complaint list.
                </div>
                <div className="mt-6 flex justify-center">{backButton}</div>
            </div>
        );
    }

    const d = details || {};
    const currentStatus = getDecisionStatus(statusDetail?.ComplaintAcceptedbyFactFindingCommittee);

    return (
        <div className="max-w-full mx-auto p-6 bg-gray-50 min-h-screen">
            <fieldset className="rounded border p-4 bg-white shadow-sm">
                <legend className={`rounded ${color} px-4 py-1 text-white`}>
                    <FileText className="inline mr-2" />
                    Complaint Details
                </legend>

                {/* Top bar: back button + mode */}
                <div className="mt-4 mb-4 flex flex-wrap items-center justify-between gap-3">
                    {backButton}
                    {isEdit ? (
                        <Pill tone="amber"><Pencil className="h-3.5 w-3.5" aria-hidden="true" />Edit mode</Pill>
                    ) : (
                        <Pill tone="blue"><Eye className="h-3.5 w-3.5" aria-hidden="true" />View mode</Pill>
                    )}
                </div>

                {loading && <LoadingSkeleton />}

                {!loading && error && (
                    <div
                        role="alert"
                        className="flex flex-col items-center gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-10 text-center"
                    >
                        <p className="text-red-700">{error}</p>
                        <button
                            type="button"
                            onClick={() => setReloadKey(k => k + 1)}
                            className="inline-flex items-center gap-2 rounded bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
                        >
                            <RefreshCw className="h-4 w-4" aria-hidden="true" />
                            Try again
                        </button>
                    </div>
                )}

                {!loading && !error && details && (
                    <div className="space-y-4">
                        {/* Summary */}
                        <div className="rounded-lg border border-blue-100 bg-blue-50 p-4">
                            <FieldGrid>
                                <Field label="Complaint No.">
                                    <span className="font-semibold">{d.ComplaintNo}</span>
                                </Field>
                                <Field label="Complaint Date">{formatDate(d.ComplaintDate)}</Field>
                                <Field label="Complaint Against">{d.NameofInstitute}</Field>
                            </FieldGrid>
                        </div>

                        {/* Current decision */}
                        <StatusBanner
                            status={currentStatus}
                            remark={statusDetail?.Reasonforrejectionofcomplaint}
                        />

                        {/* Institute / person the complaint is against */}
                        <Section icon={Building2} title="Institute / Person Complained Against">
                            <FieldGrid>
                                <Field label="Name of Institute">{d.NameofInstitute}</Field>
                                <Field label="Type of Institute">{d.OtherTypeofInstitute}</Field>
                                <Field label="Person who owns / runs Institute">
                                    {joinName(
                                        d.NameofPersonwhoownsInstituteFirstName,
                                        d.NameofPersonwhoownsInstituteMiddleName,
                                        d.NameofPersonwhoownsInstituteLastName
                                    )}
                                </Field>
                                <Field label="E-Mail ID">{mailLink(d.NameofPersonwhoownsInstituteEMailID)}</Field>
                                <Field label="Phone / Mobile Number">{phoneLink(d.NameofPersonwhoownsInstituteMobileNo)}</Field>
                                <Field label="Institute Website">{webLink(d.NameofPersonwhoownsInstituteWebSite)}</Field>
                                <Field label="Institute Address" wide>{d.NameofPersonwhoownsInstituteAddress}</Field>
                                <Field label="City / Village">{d.NameofPersonwhoownsInstituteOtherCity}</Field>
                                <Field label="Pin Code">{d.NameofPersonwhoownsInstitutePincode}</Field>
                                <Field label="Taluka">{d.NameofPersonwhoownsInstituteTaluka}</Field>
                                <Field label="District">{d.NameofPersonwhoownsInstituteDistrict}</Field>
                                <Field label="State">{d.NameofPersonwhoownsInstituteState}</Field>
                            </FieldGrid>
                        </Section>

                        {/* Complaint text */}
                        <Section icon={FileText} title="Details of the Complaint (facts and grounds)">
                            {d.Detailsofthecomplaint && d.Detailsofthecomplaint.trim() !== "" ? (
                                <p className="whitespace-pre-wrap break-words text-justify text-sm leading-relaxed text-gray-900">
                                    {d.Detailsofthecomplaint}
                                </p>
                            ) : (
                                <p className="text-sm text-gray-400">—</p>
                            )}
                        </Section>

                        {/* Complainant */}
                        <Section icon={User} title="Complainant">
                            <FieldGrid>
                                <Field label="Name">{joinName(d.FirstName, d.MiddleName, d.LastName)}</Field>
                                <Field label="Registered on MSBSVET Portal">
                                    {isYes(d.IsMSBSVETPortal)
                                        ? <Pill tone="green">Yes</Pill>
                                        : <Pill tone="gray">No</Pill>}
                                </Field>
                                {isYes(d.IsMSBSVETPortal) && (
                                    <Field label="MSBSVET Registration No.">{d.MSBSVETRegistrationNumber}</Field>
                                )}
                                <Field label="E-Mail ID">{mailLink(d.EMailID)}</Field>
                                <Field label="Mobile Number">{phoneLink(d.MobileNo)}</Field>
                                <Field label="Alt. Mobile Number">{phoneLink(d.AltMobileNo)}</Field>
                                <Field label="Address" wide>{d.Address}</Field>
                                <Field label="City / Village">{d.OtherCity}</Field>
                                <Field label="Pin Code">{d.Pincode}</Field>
                                <Field label="Taluka">{d.Taluka}</Field>
                                <Field label="District">{d.District}</Field>
                                <Field label="State">{d.State}</Field>
                                <Field label="Place">{d.Place}</Field>
                            </FieldGrid>
                        </Section>

                        {/* Documents */}
                        <Section icon={Paperclip} title="Documents" badge={documents.length}>
                            {documents.length > 0 ? (
                                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                    {documents.map((doc, i) => (
                                        <li key={doc.ID ?? i}>
                                            <button
                                                type="button"
                                                onClick={() => openDocumentPopup(doc)}
                                                title={doc.DocumentName}
                                                className="flex w-full items-center gap-3 rounded-lg border border-gray-200 bg-white p-3 text-left transition-colors hover:border-blue-300 hover:bg-blue-50"
                                            >
                                                <FileText className="h-6 w-6 shrink-0 text-blue-600" aria-hidden="true" />
                                                <span className="min-w-0 flex-1">
                                                    <span className="block truncate text-sm font-medium text-gray-900">
                                                        {doc.DocumentName || `Document ${i + 1}`}
                                                    </span>
                                                    <span className="text-xs text-gray-500">Click to view</span>
                                                </span>
                                                <span className="rounded bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-600">
                                                    {getExtension(doc)}
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="text-sm text-gray-500">No documents were uploaded with this complaint.</p>
                            )}
                        </Section>

                        {/* Decision: only in edit mode */}
                        {isEdit && (
                            <Section icon={ClipboardCheck} title="Complaint Decision">
                                <div className="space-y-4">
                                    <div
                                        role="radiogroup"
                                        aria-label="Decision"
                                        className="grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-2"
                                    >
                                        <DecisionOption
                                            value="A"
                                            label="Approve"
                                            icon={CheckCircle2}
                                            tone="green"
                                            selected={decision === "A"}
                                            disabled={submitting}
                                            onChange={handleDecisionChange}
                                        />
                                        <DecisionOption
                                            value="R"
                                            label="Reject"
                                            icon={XCircle}
                                            tone="red"
                                            selected={decision === "R"}
                                            disabled={submitting}
                                            onChange={handleDecisionChange}
                                        />
                                    </div>

                                    {decisionError && (
                                        <p role="alert" className="text-sm text-red-600">{decisionError}</p>
                                    )}

                                    {decision === "R" && (
                                        <div className="max-w-3xl">
                                            <label
                                                htmlFor="rejectResponse"
                                                className="mb-1 block text-sm font-medium text-gray-700"
                                            >
                                                Reject Remark <span className="text-red-600">*</span>
                                            </label>
                                            <textarea
                                                id="rejectResponse"
                                                rows={4}
                                                maxLength={2000}
                                                value={rejectResponse}
                                                disabled={submitting}
                                                onChange={(e) => {
                                                    setRejectResponse(e.target.value);
                                                    if (remarkError) setRemarkError("");
                                                }}
                                                placeholder="Enter the reason for rejecting this complaint"
                                                aria-invalid={!!remarkError}
                                                aria-describedby="rejectResponseHelp"
                                                className={`w-full rounded-md border px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 ${
                                                    remarkError
                                                        ? "border-red-500 focus:ring-red-500"
                                                        : "border-gray-300 focus:ring-blue-600 focus:border-blue-600"
                                                } disabled:opacity-60`}
                                            />
                                            <div id="rejectResponseHelp" className="mt-1 flex justify-between text-xs">
                                                <span className="text-red-600">{remarkError}</span>
                                                <span className="text-gray-500">{rejectResponse.length}/2000</span>
                                            </div>
                                        </div>
                                    )}

                                    <div>
                                        <button
                                            type="button"
                                            onClick={handleSubmitDecision}
                                            disabled={submitting || !decision}
                                            className={`inline-flex items-center gap-2 rounded px-6 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50 ${
                                                decision === "R"
                                                    ? "bg-red-600 hover:bg-red-700"
                                                    : "bg-green-600 hover:bg-green-700"
                                            }`}
                                        >
                                            {submitting ? (
                                                <>
                                                    <div className="h-4 w-4 animate-spin rounded-full border-b-2 border-white"></div>
                                                    Saving...
                                                </>
                                            ) : (
                                                "Submit Decision"
                                            )}
                                        </button>
                                    </div>
                                </div>
                            </Section>
                        )}
                    </div>
                )}

                {/* Bottom back button for long pages */}
                {!loading && !error && details && (
                    <div className="mt-6 flex justify-center">{backButton}</div>
                )}
            </fieldset>
        </div>
    );
};

export default UnauthorizedInstituteStatus;