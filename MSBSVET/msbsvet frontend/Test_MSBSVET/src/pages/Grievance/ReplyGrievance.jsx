import React, { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate, useLocation, useSearchParams } from "react-router-dom";
import Swal from "sweetalert2";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  Paperclip,
  Send,
  Tag,
} from "lucide-react";
import agent from "../../lib/api/agent";
import { useAuth } from "../../Hooks/AuthContext";
import UploadPdf from "../../Component/formcomponent/UploadPdf";
import {
  CheckGrievanceStatus,
  ReplyGrievance,
} from "../../Endpoints_All/Helpdesk/Grievances";
import { getIp } from "../../Endpoints_All/Utils/fileUpload";
import { pick } from "../Grievance/Grievanceutils";

const MAX_REPLY_LENGTH = 2000;

// ---------- helpers ----------

// "21 Jan, 2026 10:23:43 PM" - if the API already sends a formatted string
// it is shown as is; if it sends an ISO date it is formatted here.
const formatDateTime = (value) => {
  if (!value) return "";
  if (/^\d{1,2}\s+[A-Za-z]{3}/.test(String(value))) return String(value);
  const d = new Date(value);
  if (isNaN(d.getTime())) return String(value);
  const day = String(d.getDate()).padStart(2, "0");
  const month = d.toLocaleString("en-US", { month: "short" });
  const time = d.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return `${day} ${month}, ${d.getFullYear()} ${time}`;
};

// Raw API row -> view model
// TODO: if a field shows blank, add your real column name to its list.
const toViewModel = (row) => {
  const name = [
    pick(row, ["FirstName"]),
    pick(row, ["MiddleName"]),
    pick(row, ["LastName"]),
  ]
    .map((s) => String(s || "").trim())
    .filter(Boolean)
    .join(" ");

  return {
    raw: row, // untouched API row, sent back with the reply
    grievanceNo: pick(row, ["GrievanceID", "GrievanceNo", "GrievanceNumber"]),
    name: name || pick(row, ["CandidateName", "CandidateFullName", "FullName"]),
    profileId: pick(row, ["ProfileID", "CandidateProfileID"]),
    email: pick(row, ["EMailID", "EmailID", "Email"]),
    mobile: pick(row, ["MobileNo", "Mobile"]),
    category: pick(row, ["GrievanceCategory"]),
    // SP returns GrievanceDate ("01 Feb, 2026") and GrievanceTime ("04:07:01 PM") separately
    dateTime: formatDateTime(
      `${pick(row, ["GrievanceDate"])} ${pick(row, ["GrievanceTime"])}`.trim() ||
        pick(row, ["SentDateTime", "GrievanceDateTime", "CreatedDate"]),
    ),
    grievance: pick(row, ["Grievance", "GrievanceText"]),
    grievanceFileUrl: pick(row, ["GrievanceFileURL", "GrievanceFileUrl"]),
    reply: pick(row, ["RepliedGrievance", "ReplyText"]),
    replyFileUrl: pick(row, ["RepliedGrievanceFileURL", "RepliedGrievanceFileUrl"]),
    repliedDateTime: formatDateTime(
      `${pick(row, ["RepliedGrievanceDate"])} ${pick(row, ["RepliedGrievanceTime"])}`.trim(),
    ),
  };
};

// ---------- small UI pieces ----------

// "Label :  Value" row - label right-aligned, value bold (as in the original page)
const DetailRow = ({ label, children }) => (
  <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-[150px_1fr]">
    <dt className="text-gray-600 sm:text-right">{label} :</dt>
    <dd className="min-w-0 break-words font-bold text-gray-900">{children}</dd>
  </div>
);

// Pending / Replied chip
const StatusChip = ({ replied }) =>
  replied ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-green-100 px-3 py-1 text-sm font-medium text-green-700">
      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
      Replied
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-700">
      <Clock className="h-4 w-4" aria-hidden="true" />
      Pending
    </span>
  );

// Placeholder shown while the grievance loads
const DetailsSkeleton = () => (
  <div className="animate-pulse space-y-4" aria-label="Loading grievance">
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-5">
      <div className="mb-4 h-5 w-40 rounded bg-gray-200" />
      <div className="grid gap-3 lg:grid-cols-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-4 w-3/4 rounded bg-gray-200" />
        ))}
      </div>
      <div className="mt-5 h-20 rounded bg-gray-200" />
    </div>
    <div className="grid gap-6 lg:grid-cols-[1fr_390px]">
      <div className="h-48 rounded bg-gray-100" />
      <div className="h-40 rounded bg-gray-100" />
    </div>
  </div>
);

// GrievanceEntity has non-nullable string properties, so ASP.NET rejects the
// request (400 "... field is required") when they are missing from the body.
// The page already loaded all of them from CheckGrievanceStatus, so they are
// sent back with their real values. GRS_ReplyGrievance only uses 5 of them;
// the rest are ignored by the API.
const ENTITY_STRING_FIELDS = {
  firstName: ["FirstName"],
  middleName: ["MiddleName"],
  lastName: ["LastName"],
  profileID: ["ProfileID"],
  eMailID: ["EMailID", "EmailID"],
  mobileNo: ["MobileNo"],
  grievance: ["Grievance"],
  grievanceFileURL: ["GrievanceFileURL"],
  grievanceCategory: ["GrievanceCategory"],
  otherGrievanceCategory: ["OtherGrievanceCategory"], // not returned by the SP -> ""
  grievanceDate: ["GrievanceDate"],
  grievanceTime: ["GrievanceTime"],
  repliedGrievanceDate: ["RepliedGrievanceDate"],
  repliedGrievanceTime: ["RepliedGrievanceTime"],
};

const buildEntityFields = (row) =>
  Object.fromEntries(
    Object.entries(ENTITY_STRING_FIELDS).map(([key, names]) => [
      key,
      String(pick(row || {}, names) ?? ""),
    ]),
  );

// The ReplyGrievance API can return the raw SP code ("Y" / "N") as its message.
// "Y" means the reply WAS saved; anything very short is not a readable message.
const isSavedMessage = (m) => {
  const t = String(m ?? "").trim();
  return t.toUpperCase() === "Y" || /success/i.test(t);
};
// Message from the API: our ApiResponse "Message", or the first ASP.NET
// validation error ({ errors: { Field: ["The Field is required."] } })
const getApiError = (data) => {
  if (data?.Message && String(data.Message).trim().length > 2) return data.Message;
  const firstValidation = data?.errors ? Object.values(data.errors).flat()[0] : "";
  return firstValidation || data?.title || "";
};
const readableError = (m) => {
  const t = String(m ?? "").trim();
  return t.length > 2 ? t : "Could not save the reply. Please try again.";
};

// ---------- file upload settings ----------

const ALLOWED_TYPES = "jpg, jpeg, png, bmp, pdf";
const MAX_FILE_SIZE = "1 MB";

// Red notice shown under the upload button
const UploadNotice = () => (
  <div className="mt-3 space-y-1 rounded-md bg-[#f8d7da] px-4 py-3 text-sm text-[#842029]">
    <p>
      File Types Allowed : <strong>{ALLOWED_TYPES}</strong>
    </p>
    <p>
      Maximum File Size Allowed : <strong>{MAX_FILE_SIZE}</strong>
    </p>
  </div>
);

// ---------- page ----------

const GrievanceReply = () => {
  const [searchParams] = useSearchParams();
  const grievanceId = searchParams.get("GrievanceID");

  // Candidate's mobile number, passed from the list page (not shown in the URL)
  const location = useLocation();
  const mobileNo = location.state?.mobileNo || "";

  const navigate = useNavigate();
  const { userInfo } = useAuth();
  const replyRef = useRef(null);

  const [item, setItem] = useState(null);
  const [loadingItem, setLoadingItem] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [ipAddress, setIpAddress] = useState("0.0.0.0");
  const [replyText, setReplyText] = useState("");
  const [file, setFile] = useState({ path: "", name: "" });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const userLoginID = userInfo?.UserLoginID;
  const userTypeID = userInfo?.UserTypeID || localStorage.getItem("userTypeID");

  const goToList = () => navigate("/Grievance/GrievanceHome");

  // IP address (same approach as the Success Stories page)
  useEffect(() => {
    (async () => {
      try {
        const res = await agent.get(getIp, { headers: { accept: "*/*" } });
        setIpAddress(res.data?.ip || "0.0.0.0");
      } catch {
        setIpAddress("0.0.0.0");
      }
    })();
  }, []);

  // Fetch every detail using only the grievance number from the URL
  const loadItem = useCallback(async () => {
    if (!grievanceId) {
      setLoadError("Grievance number is missing in the link.");
      setLoadingItem(false);
      return;
    }

    try {
      setLoadingItem(true);
      setLoadError("");

      // The API validates MobileNo; the SP filters by it when it is not empty
      const res = await agent.get(CheckGrievanceStatus, {
        params: { GrievanceID: grievanceId, MobileNo: mobileNo },
      });

      // { Status, StatusCode, Message, Data: { ...GrievanceEntity... } }
      const data = res.data?.Data;
      const row = Array.isArray(data) ? data[0] : data;

      if (!row) {
        setLoadError("This grievance could not be found.");
        return;
      }

      const vm = toViewModel(row);
      setItem(vm);

      // already replied -> pre-fill so it can be updated
      if (vm.reply) setReplyText(String(vm.reply));
      if (vm.replyFileUrl) setFile({ path: vm.replyFileUrl, name: "" });
    } catch (err) {
      if (err.response?.status === 404) {
        setLoadError("This grievance could not be found.");
      } else {
        console.error("Error loading grievance:", err);
        setLoadError(
          err.response?.data?.Message ||
            "Could not load the grievance. Please try again.",
        );
      }
    } finally {
      setLoadingItem(false);
    }
  }, [grievanceId, mobileNo]);

  useEffect(() => {
    loadItem();
  }, [loadItem]);

  // Put the cursor in the reply box once the grievance has loaded
  useEffect(() => {
    if (item) replyRef.current?.focus({ preventScroll: true });
  }, [item]);

  const handleFileChange = (fileData) => {
    setFile({
      path: fileData.filePath || fileData.uniqueFileName || "",
      name: fileData.fileName || "",
    });
  };

  const validate = () => {
    const e = {};
    if (!replyText.trim()) e.replyText = "Please enter your reply.";
    else if (replyText.length > MAX_REPLY_LENGTH)
      e.replyText = `Reply cannot exceed ${MAX_REPLY_LENGTH} characters.`;
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const showPublished = async () => {
    await Swal.fire({
      icon: "success",
      title: "Reply published",
      text: "Your reply has been saved and the grievance is now addressed.",
      confirmButtonColor: "#3085d6",
    });
    goToList();
  };

  const handleSubmit = async () => {
    if (saving || !validate()) {
      if (!replyText.trim()) replyRef.current?.focus();
      return;
    }

    const confirm = await Swal.fire({
      icon: "question",
      title: "Publish reply?",
      text: "The candidate's grievance will be marked as addressed.",
      showCancelButton: true,
      confirmButtonColor: "#198754",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "Yes, publish",
    });
    if (!confirm.isConfirmed) return;

    try {
      setSaving(true);

      // Body of POST ReplyGrievance (GrievanceEntity) - property names map to
      // the GRS_ReplyGrievance parameters; ASP.NET binding is case-insensitive.
      const payload = {
        ...buildEntityFields(item?.raw),
        grievanceID: Number(grievanceId) || 0,
        repliedGrievance: replyText.trim(),
        repliedGrievanceFileURL: file.path || "",
        userLoginID: userLoginID || "",
        ipAddress,
      };

      // The API returns 200 with a "success" message, or 400 with the error
      // message (axios throws on 400, handled in the catch below).
      await agent.post(ReplyGrievance, payload, {
        headers: {
          "Content-Type": "application/json",
          accept: "application/json",
        },
      });

      await showPublished();
    } catch (err) {
      console.error("ReplyGrievance failed:", err.response?.status, err.response?.data);
      const apiMessage = err.response?.data?.Message;

      // The reply is already saved when the API only returns the code "Y"
      if (isSavedMessage(apiMessage)) {
        await showPublished();
      } else {
        Swal.fire({
          icon: "error",
          title: "Error",
          text: readableError(getApiError(err.response?.data)),
          confirmButtonColor: "#d33",
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const alreadyReplied = !!item?.reply;
  const remaining = MAX_REPLY_LENGTH - replyText.length;
  const counterTone =
    remaining <= 0
      ? "text-red-600 font-semibold"
      : remaining <= 100
        ? "text-amber-600"
        : "text-gray-400";

  return (
    <div className="relative">
      {/* Title tab */}
      <div className="absolute left-[26px] top-0 z-10 rounded-md bg-[#7f8396] px-3 py-1 text-2xl font-medium text-white shadow">
        Reply Grievance
      </div>

      {/* Back - top right, level with the title tab */}
      <div className="absolute right-[26px] top-[3px] z-10">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 rounded-md bg-[#001f60] px-4 py-1.5 text-sm font-medium text-white shadow-md transition hover:-translate-y-0.5 hover:bg-[#0a2f86] hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-[#001f60] focus:ring-offset-2"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
      </div>

      {/* Panel */}
      <div className="mt-[23px] rounded-md bg-white px-4 pb-8 pt-12 shadow-[0_2px_10px_rgba(0,0,0,0.18)] md:px-8">
        {loadingItem && <DetailsSkeleton />}

        {!loadingItem && loadError && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-lg border-l-4 border-red-500 bg-red-50 p-4 shadow-sm"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div className="flex-1">
              <p className="text-sm text-red-700">{loadError}</p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={loadItem}
                  className="rounded bg-gray-600 px-3 py-1.5 text-sm text-white transition hover:bg-gray-700"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={goToList}
                  className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 transition hover:bg-gray-100"
                >
                  Go to list
                </button>
              </div>
            </div>
          </div>
        )}

        {!loadingItem && item && (
          <div className="space-y-6">
            {/* Grievance details */}
            <section
              aria-labelledby="grievance-details-heading"
              className="rounded-lg border border-gray-200 bg-gray-50/70 p-4 md:p-5"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-3">
                <h2
                  id="grievance-details-heading"
                  className="text-lg font-semibold text-gray-800"
                >
                  Grievance Details
                </h2>
                <StatusChip replied={alreadyReplied} />
              </div>

              <dl className="space-y-2.5">
                <div className="grid grid-cols-1 gap-x-8 gap-y-2.5 lg:grid-cols-2">
                  <div className="space-y-2.5">
                    <DetailRow label="Grievance No.">
                      <span className="tabular-nums">{item.grievanceNo}</span>
                    </DetailRow>
                    <DetailRow label="Name">{item.name || "—"}</DetailRow>
                    <DetailRow label="E-Mail ID">
                      {item.email ? (
                        <a
                          href={`mailto:${item.email}`}
                          className="text-blue-700 hover:underline"
                        >
                          {item.email}
                        </a>
                      ) : (
                        "—"
                      )}
                    </DetailRow>
                  </div>
                  <div className="space-y-2.5">
                    <DetailRow label="Date and Time">{item.dateTime || "—"}</DetailRow>
                    <DetailRow label="Profile ID">{item.profileId}</DetailRow>
                    <DetailRow label="Mobile No.">
                      {item.mobile ? (
                        <a
                          href={`tel:${item.mobile}`}
                          className="text-blue-700 hover:underline"
                        >
                          {item.mobile}
                        </a>
                      ) : (
                        "—"
                      )}
                    </DetailRow>
                  </div>
                </div>

                {item.category && (
                  <DetailRow label="Category">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-sm font-medium text-blue-700">
                      <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                      {item.category}
                    </span>
                  </DetailRow>
                )}

                <DetailRow label="Grievance">
                  <div className="max-h-64 max-w-4xl overflow-y-auto whitespace-pre-wrap break-words text-justify font-medium text-gray-900">
                    {item.grievance}
                  </div>
                  {item.grievanceFileUrl && (
                    <a
                      href={item.grievanceFileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="View attachment"
                      className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-1 text-sm font-medium text-blue-700 transition hover:bg-blue-100 focus:outline-none focus:ring-2 focus:ring-blue-300"
                    >
                      <Paperclip className="h-4 w-4" aria-hidden="true" />
                      View attachment
                    </a>
                  )}
                </DetailRow>
              </dl>

            {/* Reply section - inside the details card */}
            <section
              aria-labelledby="reply-heading"
              className="mt-5 border-t border-gray-200 pt-5"
            >
              <h2
                id="reply-heading"
                className="mb-3 text-lg font-semibold text-gray-800"
              >
                {alreadyReplied ? "Update Reply" : "Your Reply"}
              </h2>

              {alreadyReplied && (
                <div className="mb-4 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    This grievance was already replied
                    {item.repliedDateTime ? ` on ${item.repliedDateTime}` : ""}.
                    Publishing will update the reply.
                  </span>
                </div>
              )}

              <div className="grid max-w-5xl grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
                <div>
                  <label htmlFor="replyText" className="mb-1 block text-gray-700">
                    Reply Grievance <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    id="replyText"
                    ref={replyRef}
                    rows={8}
                    value={replyText}
                    maxLength={MAX_REPLY_LENGTH}
                    onChange={(e) => {
                      setReplyText(e.target.value);
                      if (errors.replyText) setErrors((p) => ({ ...p, replyText: "" }));
                    }}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") handleSubmit();
                    }}
                    placeholder="Type your reply to the candidate…"
                    aria-invalid={!!errors.replyText}
                    aria-describedby="reply-help"
                    className={`w-full resize-y rounded-md border bg-white px-3 py-2 text-gray-800 shadow-sm transition focus:outline-none focus:ring-2 ${
                      errors.replyText
                        ? "border-red-400 focus:ring-red-300"
                        : "border-gray-300 focus:border-[#00c3f9] focus:ring-[#00c3f9]/40"
                    }`}
                  />
                  <div
                    id="reply-help"
                    className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    {errors.replyText ? (
                      <span role="alert" className="flex items-center gap-1 text-red-500">
                        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        {errors.replyText}
                      </span>
                    ) : (
                      <span className="text-gray-400">
                        Tip: press Ctrl + Enter to publish
                      </span>
                    )}
                    <span className={`tabular-nums ${counterTone}`}>
                      {replyText.length} / {MAX_REPLY_LENGTH}
                    </span>
                  </div>
                </div>

                <div>
                  <UploadPdf
                    file={file.name}
                    onFileChange={handleFileChange}
                    buttonClassName="bg-[#00c3f9]"
                    buttonText="Upload Document"
                    label="Upload Document"
                    showLabel={true}
                    allowedFileTypes={ALLOWED_TYPES}
                    maxFileSize={MAX_FILE_SIZE}
                    userTypeId={userTypeID}
                    userLoginID={userLoginID}
                    linkName="View Document"
                    uniquefilepath={file.path}
                    id="grievanceReplyUpload"
                  />
                  <UploadNotice />
                </div>
              </div>
            </section>
            </section>


            {/* Actions */}
            <div className="flex flex-wrap items-center justify-center gap-3 border-t border-gray-200 pt-6">
              <button
                type="button"
                onClick={handleSubmit}
                disabled={saving}
                className="flex min-w-[170px] items-center justify-center gap-2 rounded-md bg-[#198754] px-6 py-2.5 font-semibold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-[#157347] hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-[#198754] focus:ring-offset-2 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                {saving ? "Publishing…" : alreadyReplied ? "Update Reply" : "Publish Reply"}
              </button>
              <button
                type="button"
                onClick={() => navigate(-1)}
                disabled={saving}
                className="rounded-md border border-gray-300 bg-white px-6 py-2.5 font-medium text-gray-700 transition hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-gray-300 focus:ring-offset-2 disabled:opacity-60"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default GrievanceReply;