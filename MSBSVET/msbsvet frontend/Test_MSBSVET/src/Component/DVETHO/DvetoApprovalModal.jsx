import React, { useState, useEffect } from "react";
import Swal from "sweetalert2";
import agent from "../../lib/api/agent";
import { GetCandidateIDByApplicationID } from "../../Endpoints_All/Base/masterData";
import {
    admissionApplicationStatus,
    IsLastDateOfAdmissionApprovalOver
} from "../../Endpoints_All/Admission/admission";
import { useAuth } from "../../Hooks/AuthContext";

/* ---------- small presentational helpers ---------- */

const escapeXml = (v) =>
    String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");

const Section = ({ title, children, noPadding }) => (
    <div className="border border-gray-300 rounded-md mb-4 bg-white shadow-sm">
        <div className="bg-gray-200 px-4 py-3 border-b border-gray-300">
            <h5 className="font-semibold text-[15px] text-gray-800 m-0">{title}</h5>
        </div>
        <div className={noPadding ? "" : "p-4"}>{children}</div>
    </div>
);

const Field = ({ label, value }) => (
    <div className="flex text-sm mb-2">
        <div className="w-52 shrink-0 text-gray-600">{label} :</div>
        <div className="font-semibold break-words">{value || "-"}</div>
    </div>
);

const Th = ({ children, width }) => (
    <th
        className="border border-gray-300 bg-gray-50 px-2 py-2 text-center font-semibold"
        style={width ? { width } : undefined}
    >
        {children}
    </th>
);

const Td = ({ children, center, right, colSpan }) => (
    <td
        colSpan={colSpan}
        className={`border border-gray-300 px-2 py-2 ${
            center ? "text-center" : right ? "text-right" : ""
        }`}
    >
        {children}
    </td>
);

// API returns true when the approval date is over (handles true/"true"/1/"1"/{Data})
const isTrue = (res) => {
    const v = res?.data?.Data ?? res?.data?.data ?? res?.data;
    return v === true || v === 1 || v === "1" || String(v).toLowerCase() === "true";
};

const verificationLabel = (v) =>
    v === "Y" ? "Verified" : v === "N" ? "Not Verified" : "-";

const submittedLabel = (v) => (v === "Y" ? "Yes" : v === "N" ? "No" : "-");

/* ---------- modal ---------- */

/**
 * Props
 *  open      : boolean
 *  item      : row from the candidate table (needs ApplicationID, CourseID, CollegeID)
 *  ipAddress : string
 *  onClose   : () => void
 *  onDone    : () => void   // called after a successful approve / reject
 */
const DvetoApprovalModal = ({ open, item, ipAddress = "0.0.0.0", onClose, onDone }) => {
    const { userInfo } = useAuth();
    const user = userInfo;

    const [data, setData] = useState(null);
    const [courseDetails, setCourseDetails] = useState(null);
    const [errorMessage, setErrorMessage] = useState("");
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [remark, setRemark] = useState("");
    const [viewerDoc, setViewerDoc] = useState(null); // document shown in side popup
    const [viewerFull, setViewerFull] = useState(false);

    const applicationID = item?.ApplicationID;
    const courseID = item?.CourseID;
    const collegeID = item?.CollegeID;

    // Load data every time the popup opens for a candidate
    useEffect(() => {
        if (!open || !item || !user) return;

        let cancelled = false;

        const load = async () => {
            setLoading(true);
            setData(null);
            setCourseDetails(null);
            setErrorMessage("");
            setRemark("");
            setViewerDoc(null);
            setViewerFull(false);

            try {
                // Last date of admission approval check (DVETO)
                const overRes = await agent.get(IsLastDateOfAdmissionApprovalOver, {
                    params: { userTypeID: user?.UserTypeID }
                });
                if (isTrue(overRes)) {
                    if (!cancelled) {
                        setErrorMessage("Last Date of Admission Approval is Over !!");
                    }
                    return;
                }

                const candidateRes = await agent.get(
                    `${GetCandidateIDByApplicationID}?applicationID=${applicationID}`
                );
                const candidateID = candidateRes.data?.Data;

                // DVETO parameters (same as ConfirmAdmissionDetails when isDVETO)
                const response = await agent.get("/api/Admission/admission-summary", {
                    params: {
                        candidateID,
                        applicationID,
                        courseID,
                        collegeID,
                        roundID: 0,
                        userLoginID: user?.UserLoginID,
                        reportingStatus: "Y",
                        flag: "null",
                        CreatedByIPAddress: ipAddress
                    }
                });

                const responseData = response.data?.Data || response.data;

                if (
                    !responseData ||
                    !responseData.AllotmentSummary ||
                    Object.keys(responseData.AllotmentSummary).length === 0
                ) {
                    let statusMessage = "";
                    try {
                        const statusRes = await agent.get(admissionApplicationStatus, {
                            params: {
                                ApplicationID: applicationID,
                                CollegeID: collegeID,
                                UserTypeID: user?.UserTypeID
                            }
                        });
                        statusMessage = statusRes.data || "";
                    } catch (e) {
                        /* ignore */
                    }
                    if (!cancelled) {
                        setErrorMessage(
                            typeof statusMessage === "string" && statusMessage
                                ? statusMessage
                                : "No admission details found."
                        );
                    }
                    return;
                }

                // De-duplicate documents
                if (Array.isArray(responseData.ListRequiredDocumentSummary)) {
                    const seen = new Set();
                    responseData.ListRequiredDocumentSummary =
                        responseData.ListRequiredDocumentSummary.filter((doc) => {
                            if (seen.has(doc.DocumentID)) return false;
                            seen.add(doc.DocumentID);
                            return true;
                        });
                }

                if (cancelled) return;
                setData(responseData);

                // Course details
                const cId = responseData?.AllotmentSummary?.CourseID ?? courseID;
                if (cId) {
                    try {
                        const courseRes = await agent.get(
                            `/api/InstituteBase/GetCourseDetails/${cId}`
                        );
                        if (!cancelled) {
                            setCourseDetails(
                                courseRes.data?.Data ||
                                    courseRes.data?.data ||
                                    courseRes.data
                            );
                        }
                    } catch (e) {
                        /* course details are optional */
                    }
                }
            } catch (error) {
                if (!cancelled) {
                    Swal.fire({
                        icon: "error",
                        title: "Error!",
                        text: "Failed to fetch admission details. Please try again.",
                        confirmButtonColor: "#3085d6"
                    });
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        load();
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, applicationID, courseID, collegeID, user]);

    // Close on Escape + lock background scroll while open
    useEffect(() => {
        if (!open) return;
        const onKey = (e) => {
            if (e.key !== "Escape" || Swal.isVisible()) return;
            // Esc closes the innermost layer first: fullscreen -> viewer -> main popup
            if (viewerFull) setViewerFull(false);
            else if (viewerDoc) setViewerDoc(null);
            else if (!submitting) onClose?.();
        };
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        window.addEventListener("keydown", onKey);
        return () => {
            window.removeEventListener("keydown", onKey);
            document.body.style.overflow = prevOverflow;
        };
    }, [open, submitting, onClose, viewerDoc, viewerFull]);

    const submitDecision = async (flag) => {
        const xmlDoc = `
        <SelectedCandidates>
            <Candidate>
                <ApplicationID>${escapeXml(applicationID)}</ApplicationID>
                <CourseID>${escapeXml(courseID)}</CourseID>
                <CollegeID>${escapeXml(collegeID)}</CollegeID>
                <RejectReason>${escapeXml(remark)}</RejectReason>
                <ARFlag>${flag}</ARFlag>
            </Candidate>
        </SelectedCandidates>`;

        return agent.post("/api/Admission/save-candidate-devto-approval", {
            UserLoginID: user?.UserLoginID,
            IPAddress: ipAddress,
            XmlDoc: xmlDoc
        });
    };

    const isSuccess = (res) =>
        res.data === "Y" || res.data?.Data === "Y" || res.data?.message === "Y";

    const handleApprove = async () => {
        const result = await Swal.fire({
            title: "Approve Admission",
            text: "Are you sure you want to approve this admission?",
            icon: "question",
            showCancelButton: true,
            confirmButtonText: "Yes, Approve"
        });
        if (!result.isConfirmed) return;

        setSubmitting(true);
        try {
            const response = await submitDecision("A");
            if (isSuccess(response)) {
                await Swal.fire({
                    icon: "success",
                    title: "Success!",
                    text: "Admission Approved Successfully",
                    confirmButtonColor: "#28a745"
                });
                onDone?.();
            } else {
                await Swal.fire({
                    icon: "error",
                    title: "Error",
                    text: "Failed to approve admission"
                });
            }
        } catch (error) {
            Swal.fire(
                "Error",
                error?.response?.data?.title || "Failed to approve admission",
                "error"
            );
        } finally {
            setSubmitting(false);
        }
    };

    const handleReject = async () => {
        if (!remark.trim()) {
            Swal.fire("Validation", "Please Enter Remark", "warning");
            return;
        }

        const result = await Swal.fire({
            title: "Reject Admission",
            text: "Are you sure you want to reject this admission?",
            icon: "warning",
            showCancelButton: true,
            confirmButtonText: "Yes, Reject"
        });
        if (!result.isConfirmed) return;

        setSubmitting(true);
        try {
            const response = await submitDecision("R");
            if (isSuccess(response)) {
                await Swal.fire({
                    icon: "success",
                    title: "Success!",
                    text: "Admission Rejected Successfully",
                    confirmButtonColor: "#28a745"
                });
                onDone?.();
            } else {
                await Swal.fire({
                    icon: "error",
                    title: "Error",
                    text: "Failed to reject admission"
                });
            }
        } catch (error) {
            Swal.fire(
                "Error",
                error?.response?.data?.title || "Failed to reject admission",
                "error"
            );
        } finally {
            setSubmitting(false);
        }
    };

    if (!open) return null;

    const primary = data?.CandidatePrimarySummary;
    const category = data?.CandidateCategorySummary;
    const allotment = data?.AllotmentSummary;
    const qualifications = data?.CandidateQualificationSummaryList || [];
    const isGroupB = qualifications.some((d) => d?.QualificationGroup === "B");
    const documents = data?.ListRequiredDocumentSummary || [];

    const noDocFile = (url) => {
        const v = String(url ?? "").trim().toUpperCase();
        return v === "" || v === "NA" || v === "N/A";
    };

    const isImageUrl = (url) =>
        /\.(png|jpe?g|gif|webp|bmp|svg)(\?|#|$)/i.test(String(url || ""));

    const openDoc = (doc) => {
        setViewerDoc(doc);
        setViewerFull(false);
    };

    const closeViewer = () => {
        setViewerDoc(null);
        setViewerFull(false);
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center gap-4 bg-black/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Confirm Admission"
        >
            <div
                className={`bg-gray-50 rounded-lg shadow-2xl flex flex-col min-w-0 transition-all ${
                    viewerDoc
                        ? "w-1/2 h-[92vh]"
                        : "w-full max-w-6xl max-h-[92vh]"
                }`}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-3 bg-[#002060] text-white rounded-t-lg">
                    <h3 className="text-lg font-medium m-0">☰ Confirm Admission</h3>
                    <button
                        onClick={onClose}
                        disabled={submitting}
                        className="text-2xl leading-none px-2 hover:text-gray-300 disabled:opacity-50"
                        aria-label="Close"
                    >
                        ×
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-5">
                    {loading && (
                        <div className="flex justify-center py-16">
                            <div className="h-10 w-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
                        </div>
                    )}

                    {!loading && errorMessage && !data && (
                        <div
                            role="alert"
                            className="bg-red-100 text-red-900 border border-red-300 rounded-md px-4 py-3 text-sm font-medium"
                        >
                            {errorMessage}
                        </div>
                    )}

                    {!loading && data && (
                        <>
                            {/* Profile strip */}
                            <div className="bg-gray-200 text-center font-semibold text-base text-gray-800 rounded-md py-3 mb-4 shadow-inner">
                                Profile ID :{" "}
                                <span className="font-bold text-black">
                                    {primary?.ApplicationID || "-"}
                                </span>
                            </div>

                            {/* Primary details */}
                            <div className="grid grid-cols-12 gap-4 mb-4 bg-white border border-gray-300 rounded-md p-4 shadow-sm">
                                <div className="col-span-12 md:col-span-9">
                                    <Field label="ITI Registration No." value={primary?.ITIRegistrationNo} />
                                    <Field
                                        label="Candidate's Name"
                                        value={[primary?.FirstName, primary?.MiddleName, primary?.LastName]
                                            .filter(Boolean)
                                            .join(" ")}
                                    />
                                    <Field label="Gender" value={primary?.Gender} />
                                    <Field label="Date Of Birth (DD/MM/YYYY)" value={primary?.DOB} />
                                    <Field label="Aadhaar Number" value={primary?.AadhaarNo} />
                                    <Field label="Primary Mobile Number" value={primary?.MobileNo} />
                                    <Field label="Secondary Mobile Number" value={primary?.AltMobileNo} />
                                    <Field label="E-Mail ID" value={primary?.EMailID} />
                                </div>
                                <div className="col-span-12 md:col-span-3 flex flex-col items-center">
                                    {primary?.PhotoFilePath && (
                                        <img
                                            src={primary.PhotoFilePath}
                                            alt="photo"
                                            className="border mb-3"
                                            style={{ width: 140, height: 170, objectFit: "cover" }}
                                        />
                                    )}
                                    {primary?.SignFilePath && (
                                        <img
                                            src={primary.SignFilePath}
                                            alt="sign"
                                            className="border"
                                            style={{ width: 140, height: 60, objectFit: "contain" }}
                                        />
                                    )}
                                </div>
                            </div>

                            {/* Category */}
                            <Section title="Category Details">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 text-sm">
                                    <Field label="Nationality" value={category?.Nationality} />
                                    <Field label="MH Domiciled" value={category?.IsMHDomiciled} />
                                    <Field label="Religion" value={category?.Religion} />
                                    <Field
                                        label="Caste Category"
                                        value={`${category?.Category || ""}${
                                            category?.Caste && category.Caste !== "NA"
                                                ? ` (${category.Caste})`
                                                : ""
                                        }`}
                                    />
                                    <Field label="Belong to PWD" value={category?.IsBelongToPWD} />
                                </div>
                            </Section>

                            {/* Qualification */}
                            <Section title="Qualification Details" noPadding>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm border-collapse">
                                        <thead>
                                            {isGroupB ? (
                                                <tr>
                                                    <Th>Highest Standard Attended</Th>
                                                    <Th>Year Of Appearing</Th>
                                                    <Th>Marks Obtained</Th>
                                                    <Th>Maximum Marks</Th>
                                                    <Th>Result</Th>
                                                </tr>
                                            ) : (
                                                <tr>
                                                    <Th>Qualification Type</Th>
                                                    <Th>Name of Degree</Th>
                                                    <Th>Subject / Branch / Trade</Th>
                                                    <Th>Board / University</Th>
                                                    <Th>Marks Obtained</Th>
                                                    <Th>Maximum Marks</Th>
                                                    <Th>Class / Grade</Th>
                                                </tr>
                                            )}
                                        </thead>
                                        <tbody>
                                            {qualifications.length > 0 ? (
                                                qualifications.map((q, i) =>
                                                    isGroupB ? (
                                                        <tr key={i}>
                                                            <Td>{q.Qualification || "-"}</Td>
                                                            <Td center>{q.AppearingYear || "-"}</Td>
                                                            <Td center>{q.MarksObtained || "-"}</Td>
                                                            <Td center>{q.MaximumMarks || "-"}</Td>
                                                            <Td center>{q.Class || "-"}</Td>
                                                        </tr>
                                                    ) : (
                                                        <tr key={i}>
                                                            <Td>{q.Qualification || "-"}</Td>
                                                            <Td>{q.Degree || "-"}</Td>
                                                            <Td>{q.Subject || "-"}</Td>
                                                            <Td>{q.University || "-"}</Td>
                                                            <Td center>{q.MarksObtained || "-"}</Td>
                                                            <Td center>{q.MaximumMarks || "-"}</Td>
                                                            <Td center>{q.Class || "-"}</Td>
                                                        </tr>
                                                    )
                                                )
                                            ) : (
                                                <tr>
                                                    <Td colSpan={isGroupB ? 5 : 7} center>
                                                        <span className="block py-6">
                                                            No qualification data available
                                                        </span>
                                                    </Td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </Section>

                            {/* Training */}
                            <Section title="Training Details">
                                {data?.CandidateTrainingSummaryList?.length > 0 ? (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-sm border-collapse">
                                            <thead>
                                                <tr>
                                                    <Th>Course Name</Th>
                                                    <Th>Course Conducted By</Th>
                                                    <Th>From Date</Th>
                                                    <Th>To Date</Th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {data.CandidateTrainingSummaryList.map((t, i) => (
                                                    <tr key={i}>
                                                        <Td>{t.Course || "-"}</Td>
                                                        <Td>{t.CourseConductedby || "-"}</Td>
                                                        <Td center>{t.FromDate || "-"}</Td>
                                                        <Td center>{t.ToDate || "-"}</Td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                ) : (
                                    <div className="py-6 text-center text-gray-500 text-sm">
                                        No Training Completed
                                    </div>
                                )}
                            </Section>

                            {/* Work experience */}
                            <Section title="Work Experience">
                                {data?.CandidateWorkExperienceSummaryList?.length > 0 ? (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-sm border-collapse">
                                            <thead>
                                                <tr>
                                                    <Th width="20%">Name of Establishment</Th>
                                                    <Th width="30%">Address</Th>
                                                    <Th width="15%">Job Role</Th>
                                                    <Th width="10%">From Date</Th>
                                                    <Th width="10%">To Date</Th>
                                                    <Th width="15%">Stipend/Salary (₹)</Th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {data.CandidateWorkExperienceSummaryList.map((w, i) => (
                                                    <tr key={i}>
                                                        <Td>{w.EstablishmentName || "-"}</Td>
                                                        <Td>{w.Address || "-"}</Td>
                                                        <Td center>{w.JobRole || "-"}</Td>
                                                        <Td center>{w.FromDate || "-"}</Td>
                                                        <Td center>{w.ToDate || "-"}</Td>
                                                        <Td right>{w.SalaryPerMonth || "-"}</Td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                ) : (
                                    <div className="py-6 text-center text-gray-500 text-sm">
                                        No Work Experience
                                    </div>
                                )}
                            </Section>

                            {/* Allotted institute */}
                            <Section title="Allotted Institute">
                                <div className="text-sm font-medium text-gray-800 break-words">
                                    <span className="mr-1.5">Institute Name :</span>
                                    {allotment?.AllottedCollege || "-"}
                                </div>
                            </Section>

                            {/* Course details */}
                            {courseDetails && (
                                <Section title="Course Details">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6">
                                        <Field label="Course Name" value={courseDetails?.Course} />
                                        <Field label="Course Code" value={courseDetails?.CourseCode} />
                                        <Field label="Course Approved By" value={courseDetails?.CourseApprover} />
                                        <Field label="Sector" value={courseDetails?.Sector} />
                                        <Field label="Duration" value={courseDetails?.Duration} />
                                        <Field label="Minimum Entry Qualification" value={courseDetails?.MinimumEntryQualification} />
                                        <Field label="Minimum Age" value={courseDetails?.MinimumAge} />
                                        <Field label="NSQF Level" value={courseDetails?.NSQFLevel} />
                                        <Field label="Full Time / Part Time" value={courseDetails?.FullTimePartTime} />
                                        <Field label="Mandatory Criteria At Entry Qualification" value={courseDetails?.MandatoryCriteriaAtEntryQualification} />
                                        <Field label="Intake Per Unit" value={courseDetails?.IntakePerUnit} />
                                        <Field label="Training Fee Category" value={courseDetails?.TrainingFeeCategory} />
                                        <Field label="Course Type" value={courseDetails?.CourseType} />
                                    </div>
                                </Section>
                            )}

                            {/* Required documents (read-only for DVETO) */}
                            {documents.length > 0 && (
                                <Section
                                    title={
                                        <>
                                            Required Documents List
                                            <span className="ml-2 text-xs font-normal text-gray-500">
                                                (Documents marked with{" "}
                                                <span className="text-red-600 font-bold">*</span> are
                                                compulsory)
                                            </span>
                                        </>
                                    }
                                    noPadding
                                >
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-sm border-collapse">
                                            <thead>
                                                <tr>
                                                    <Th width="8%">Sr. No.</Th>
                                                    <Th width="42%">Document Name</Th>
                                                    <Th width="10%">View</Th>
                                                    <Th width="20%">Verified By Institute</Th>
                                                    <Th width="20%">Original Document Submitted at Institute</Th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {documents.map((doc, index) => (
                                                    <tr
                                                        key={doc.DocumentID || index}
                                                        className={
                                                            viewerDoc?.DocumentID === doc.DocumentID
                                                                ? "bg-blue-50"
                                                                : ""
                                                        }
                                                    >
                                                        <Td center>{index + 1}</Td>
                                                        <Td>
                                                            {doc.IsDocumentCompulsory && (
                                                                <span className="text-red-600 font-bold mr-1.5">*</span>
                                                            )}
                                                            {doc.DocumentName || "-"}
                                                        </Td>
                                                        <Td center>
                                                            {noDocFile(doc.DocumentUrl) ? (
                                                                <span className="text-xs text-gray-500">No File</span>
                                                            ) : (
                                                                <button
                                                                    onClick={() => openDoc(doc)}
                                                                    className="text-2xl leading-none"
                                                                    title="View Document"
                                                                >
                                                                    📄
                                                                </button>
                                                            )}
                                                        </Td>
                                                        <Td center>
                                                            {doc.DocumentUrl
                                                                ? verificationLabel(doc.InstituteVerificationStatus)
                                                                : "-"}
                                                        </Td>
                                                        <Td center>
                                                            {doc.DocumentUrl && doc.IsDocumentCompulsory
                                                                ? submittedLabel(doc.IsOrignalDocumentSubmitted)
                                                                : !doc.DocumentUrl
                                                                ? "-"
                                                                : "Not Applicable"}
                                                        </Td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </Section>
                            )}

                            {/* Admission confirmation (DVETO view) */}
                            <Section title="Admission Confirmation">
                                <table className="w-full text-sm border-collapse bg-white mb-4">
                                    <tbody>
                                        <tr>
                                            <td className="border border-gray-300 p-2 w-1/4">
                                                <strong>Unit</strong>
                                                <div>{allotment?.UnitNo || "-"}</div>
                                            </td>
                                            <td className="border border-gray-300 p-2 w-1/4">
                                                <strong>Shift</strong>
                                                <div>{allotment?.ShiftNo || "-"}</div>
                                            </td>
                                            <td className="border border-gray-300 p-2 w-1/4" />
                                            <td className="border border-gray-300 p-2 w-1/4" />
                                        </tr>
                                        <tr>
                                            <td className="border border-gray-300 p-2">
                                                <strong>Total Course Fees</strong>
                                                <div>{allotment?.CourseFee || "0.00"}</div>
                                            </td>
                                            <td className="border border-gray-300 p-2">
                                                <strong>Amount paid by Candidate</strong>
                                                <div>{allotment?.PaidCourseFee || "0.00"}</div>
                                            </td>
                                            <td className="border border-gray-300 p-2">
                                                <strong>Course Start Date</strong>
                                                <div>{allotment?.CourseStartDate || "-"}</div>
                                            </td>
                                            <td className="border border-gray-300 p-2" />
                                        </tr>
                                    </tbody>
                                </table>

                                <label className="block font-bold mb-2 text-sm" htmlFor="dveto-remark">
                                    Remark
                                </label>
                                <textarea
                                    id="dveto-remark"
                                    rows={5}
                                    value={remark}
                                    onChange={(e) => setRemark(e.target.value)}
                                    placeholder="Enter remarks..."
                                    className="w-full border border-gray-300 rounded p-2.5 bg-gray-50 resize-y min-h-[120px] text-sm"
                                />
                            </Section>
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="flex justify-center gap-4 px-5 py-3 border-t border-gray-300 bg-white rounded-b-lg">
                    {data && (
                        <>
                            <button
                                onClick={handleApprove}
                                disabled={submitting}
                                className="px-6 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-60"
                            >
                                Approve Admission
                            </button>
                            <button
                                onClick={handleReject}
                                disabled={submitting}
                                className="px-6 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-60"
                            >
                                Reject Admission
                            </button>
                        </>
                    )}
                    <button
                        onClick={onClose}
                        disabled={submitting}
                        className="px-6 py-2 bg-gray-200 text-gray-800 rounded-md hover:bg-gray-300 disabled:opacity-60"
                    >
                        Close
                    </button>
                </div>
            </div>

            {/* Document viewer popup (beside the main popup, optional fullscreen) */}
            {viewerDoc && (
                <div
                    className={`bg-white shadow-2xl flex flex-col min-w-0 ${
                        viewerFull
                            ? "fixed inset-0 z-[60] rounded-none"
                            : "w-1/2 h-[92vh] rounded-lg max-lg:fixed max-lg:inset-0 max-lg:z-[60] max-lg:w-auto max-lg:h-auto max-lg:rounded-none"
                    }`}
                    role="dialog"
                    aria-label="Document viewer"
                >
                    <div
                        className={`flex items-center justify-between gap-2 px-4 py-2.5 bg-[#002060] text-white ${
                            viewerFull ? "" : "rounded-t-lg"
                        }`}
                    >
                        <h4 className="text-base font-medium m-0 truncate" title={viewerDoc.DocumentName}>
                            📄 {viewerDoc.DocumentName || "Document"}
                        </h4>
                        <div className="flex items-center gap-1 shrink-0">
                            <button
                                onClick={() => window.open(viewerDoc.DocumentUrl, "_blank")}
                                className="px-2 py-1 text-sm rounded hover:bg-white/20"
                                title="Open in new tab"
                            >
                                ↗ New tab
                            </button>
                            <button
                                onClick={() => setViewerFull((f) => !f)}
                                className="px-2 py-1 text-sm rounded hover:bg-white/20"
                                title={viewerFull ? "Exit full screen" : "Full screen"}
                            >
                                {viewerFull ? "🗗 Exit full screen" : "⛶ Full screen"}
                            </button>
                            <button
                                onClick={closeViewer}
                                className="text-2xl leading-none px-2 hover:text-gray-300"
                                aria-label="Close document"
                            >
                                ×
                            </button>
                        </div>
                    </div>

                    <div className="flex-1 min-h-0 bg-gray-100 overflow-auto">
                        {isImageUrl(viewerDoc.DocumentUrl) ? (
                            <div className="h-full flex items-center justify-center p-2">
                                <img
                                    src={viewerDoc.DocumentUrl}
                                    alt={viewerDoc.DocumentName || "document"}
                                    className="max-w-full max-h-full object-contain"
                                />
                            </div>
                        ) : (
                            <iframe
                                key={viewerDoc.DocumentUrl}
                                src={viewerDoc.DocumentUrl}
                                title={viewerDoc.DocumentName || "document"}
                                className="w-full h-full border-0 bg-white"
                            />
                        )}
                    </div>

                    <div className="px-4 py-1.5 text-xs text-gray-500 border-t border-gray-200">
                        If the document does not load here, use “New tab”.
                    </div>
                </div>
            )}
        </div>
    );
};

export default DvetoApprovalModal;