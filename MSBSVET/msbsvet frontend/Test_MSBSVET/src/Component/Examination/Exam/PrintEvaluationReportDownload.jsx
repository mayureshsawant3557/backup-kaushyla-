import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { EvaluationReportDownloadApi } from "../../../Endpoints_All/Examination/Exam";
import agent from "../../../lib/api/agent";
import BoardLogo from "../../../assets/Board Logo - small size.jpg";
import independencedayindia from "../../../assets/independencedayindia20.jpg";

// ---------------------------------------------------------------------------
// Static text. The old page read these from resource files
// (Exam / ReadyforAssessment .resx) - replace with the exact values from there.
// ---------------------------------------------------------------------------
const HEADER_LINES = [
  "Government of Maharashtra",
  "Skill, Employment, Entrepreneurship and Innovation Department",
  "Maharashtra State Board of Skill, Vocational Education and Training",
  "Evaluation Report",
];

const L = {
  course: "Course",
  batchId: "Batch ID",
  batchStatus: "Batch Status",
  examType: "Exam Type",
  examination: "Examination",
  batchStart: "Batch Start Date",
  batchEnd: "Batch End Date",
  admissionLast: "Admission Last Date",
  hallTicketIssuance: "Hall Ticket Issuance Date",
  examStart: "Exam Start Date",
  admitted: "Admitted",
  approved: "Approved",
  examinee: "Examinee",
  evaluationCenter: "Evaluation Center",
  trainingInstitute: "Training Institute",
  subject: "Subject",
  subjectType: "Subject Type",
  date: "Date",
  time: "Time",
  maxMarks: "Maximum Marks",
  passMarks: "Passing Marks",
  totalCandidates: "Total Candidates",
  totalPresent: "Total Present",
  totalAbsent: "Total Absent",
};

const candidateColumns = [
  { key: "sr", header: "Sr. No.", cell: "w-16 text-center" },
  { key: "ApplicationIDDisplay", header: "Application ID", cell: "text-left" },
  { key: "CandidateName", header: "Candidate Name", cell: "text-left" },
  { key: "CandidateStatus", header: "Status", cell: "text-center" },
  { key: "Attendance", header: "Attendance", cell: "text-center" },
  { key: "ObtainedMarks", header: "Obtained Marks", cell: "text-center" },
];

// ---- helpers ----
const val = (v) => (v === null || v === undefined ? "" : String(v));
const show = (v) => (val(v).trim() === "" ? "—" : val(v));

// ApplicationIDDisplay / CandidateName were HtmlEncode="false" in the old grid.
// Strip tags so the printed sheet shows clean text.
const stripHtml = (html) =>
  String(html ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .trim();

const formatDate = (value) => {
  const s = val(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return s; // leave non-ISO text as is
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString("en-GB");
};

const joinCode = (code, name) =>
  [code, name].filter((x) => val(x).trim() !== "").join(" - ");

// Tables come back in order: [batch header, subject, candidates]
const pickTables = (data) => {
  const arrays = !data
    ? []
    : Array.isArray(data)
      ? data.filter(Array.isArray)
      : Object.values(data).filter(Array.isArray);
  return [0, 1, 2].map((i) => arrays[i] || []);
};

// Attendance may come back as a code (1 = present, 2 = absent) or as text.
// Confirm the real values returned by the API and tighten these if needed.
const attendanceKey = (v) => val(v).trim().toLowerCase();
const isPresent = (v) => ["1", "p", "present"].includes(attendanceKey(v));
const isAbsent = (v) => ["2", "a", "absent"].includes(attendanceKey(v));

// ---- small building blocks (same look as the Inspection Application form) ----
const Table = ({ title, children }) => (
  <table className="w-full border-collapse border border-black text-sm">
    {title && (
      <tbody>
        <tr className="bg-gray-50">
          <th
            colSpan={4}
            className="text-left p-2 border border-black font-bold"
          >
            {title}
          </th>
        </tr>
      </tbody>
    )}
    {children}
  </table>
);

// One label cell + one value cell
const Pair = ({ label, value, colSpan = 1 }) => (
  <>
    <td className="p-2 border border-black font-semibold bg-gray-50 w-1/4">
      {label}
    </td>
    <td colSpan={colSpan} className="p-2 border border-black">
      {show(value)}
    </td>
  </>
);

const SectionHeader = ({ title }) => (
  <div className="bg-gray-100 p-2 border border-black font-bold text-sm mt-2 mb-0">
    {title}
  </div>
);

const readHandoff = () => {
  try {
    return JSON.parse(
      sessionStorage.getItem("evaluationReportPrint") || "null",
    );
  } catch {
    return null;
  }
};

const PrintEvaluationReportDownload = () => {
  const [searchParams] = useSearchParams();

  const handoff = readHandoff();
  const batchId =
    handoff?.BatchID ?? searchParams.get("BatchID") ?? searchParams.get("P1");
  const subjectType =
    handoff?.SubjectType ??
    searchParams.get("SubjectType") ??
    searchParams.get("P2");
  const subjectCode =
    handoff?.SubjectCode ??
    searchParams.get("SubjectCode") ??
    searchParams.get("P3") ??
    "";
  const electiveSubjectId =
    handoff?.ElectiveSubjectID ??
    searchParams.get("ElectiveSubjectID") ??
    searchParams.get("P5") ??
    "0";

  const [batch, setBatch] = useState(null);
  const [subject, setSubject] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    // Same checks as the old page: BatchID > 0, SubjectCode numeric > 0, SubjectType present
    const valid =
      Number(batchId) > 0 && Number(subjectCode) > 0 && !!subjectType;
    if (!valid) {
      setError("Your url has been modified.");
      setLoading(false);
      return;
    }

    let cancelled = false;
    const load = async () => {
      try {
        setLoading(true);
        const params = new URLSearchParams({
          batchId,
          examSubjectType: subjectType,
          subjectCode,
          electiveSubjectId: electiveSubjectId || 0,
        });
        const response = await agent.get(
          `${EvaluationReportDownloadApi}?${params}`,
        );
        const body = response.data;
        if (body?.Status && body.Status !== "Success") {
          throw new Error(body.Message || "Failed to load evaluation report");
        }
        const [headerRows, subjectRows, candidateRows] = pickTables(
          body?.Data ?? body,
        );
        if (cancelled) return;
        if (!headerRows[0]) {
          setError("No batch details found.");
          return;
        }
        setBatch(headerRows[0]);
        setSubject(subjectRows[0] || null);
        setRows(candidateRows);
      } catch (err) {
        if (cancelled) return;
        const data = err.response?.data;
        setError(data?.Message || data?.message || err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [batchId, subjectType, subjectCode, electiveSubjectId]);

  // Old page printed on load: do the same once the data (and logos) are ready
  useEffect(() => {
    if (loading || !batch) return;
    let cancelled = false;

    const run = async () => {
      const imgs = Array.from(
        document.querySelectorAll("#evaluationReportPrintRoot img"),
      );
      await Promise.race([
        Promise.all(
          imgs.map((img) =>
            img.complete
              ? null
              : new Promise((res) => {
                  img.onload = img.onerror = res;
                }),
          ),
        ),
        new Promise((res) => setTimeout(res, 4000)), // don't wait forever on a broken image
      ]);
      if (cancelled) return;
      document.title = `EvaluationReport_${batchId}`;
      window.print();
    };

    const timer = setTimeout(run, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [loading, batch, batchId]);

  if (loading) {
    return (
      <div className="bg-gray-100 min-h-screen flex items-center justify-center">
        <div className="flex items-center justify-center p-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
          <span className="ml-2 text-gray-600">Loading...</span>
        </div>
      </div>
    );
  }

  if (error || !batch) {
    return (
      <div className="bg-gray-100 min-h-screen flex items-center justify-center">
        <div className="bg-red-50 border border-red-300 text-red-700 p-6 rounded">
          {error || "Evaluation report not found."}
        </div>
      </div>
    );
  }

  return (
    <div
      id="evaluationReportPrintRoot"
      className="eval-print-root bg-white p-4 md:p-10 min-h-screen"
    >
      <style dangerouslySetInnerHTML={{ __html: printStyles }} />

      <div className="max-w-full mx-auto bg-white border border-black shadow-sm">
        {/* Header */}
        <div className="p-4 border-b border-black">
          <div className="flex justify-between items-center text-center">
            <img src={independencedayindia} alt="Emblem" className="h-20" />
            <div className="flex-1 px-4">
              <h1 className="text-sm font-semibold">{HEADER_LINES[0]}</h1>
              <h2 className="text-sm">{HEADER_LINES[1]}</h2>
              <h2 className="text-sm font-bold text-blue-900">
                {HEADER_LINES[2]}
              </h2>
              <h3 className="text-lg font-bold mt-1">{HEADER_LINES[3]}</h3>
            </div>
            <img src={BoardLogo} alt="Logo" className="h-20" />
          </div>
        </div>

        {/* Batch + subject details */}
        <div className="overflow-x-auto p-4">
          <Table title="Batch Details">
            <tbody>
              <tr>
                <Pair
                  label={L.course}
                  value={joinCode(batch.CourseCode, batch.CourseName)}
                  colSpan={3}
                />
              </tr>
              <tr>
                <Pair label={L.batchId} value={batch.BatchID} />
                <Pair label={L.batchStatus} value={batch.BatchStatusName} />
              </tr>
              <tr>
                <Pair label={L.examType} value={batch.ExamType} />
                <Pair label={L.examination} value={batch.Examination} />
              </tr>
              <tr>
                <Pair
                  label={L.batchStart}
                  value={formatDate(batch.BatchStartDate)}
                />
                <Pair
                  label={L.batchEnd}
                  value={formatDate(batch.BatchEndDate)}
                />
              </tr>
              <tr>
                <Pair
                  label={L.admissionLast}
                  value={formatDate(batch.AdmissionLastDate)}
                />
                <Pair
                  label={L.hallTicketIssuance}
                  value={formatDate(batch.HallTicketIssuanceDate)}
                />
              </tr>
              <tr>
                <Pair
                  label={L.examStart}
                  value={formatDate(batch.ExamStartDate)}
                />
                <Pair label={L.admitted} value={batch.Admitted} />
              </tr>
              <tr>
                <Pair label={L.approved} value={batch.Approved} />
                <Pair label={L.examinee} value={batch.Examinee} />
              </tr>
              <tr>
                <Pair
                  label={L.evaluationCenter}
                  value={joinCode(batch.TheoryCenterCode, batch.TheoryCenter)}
                  colSpan={3}
                />
              </tr>
              <tr>
                <Pair
                  label={L.trainingInstitute}
                  value={joinCode(
                    batch.InstituteCenterCode,
                    batch.InstituteCenter,
                  )}
                  colSpan={3}
                />
              </tr>
            </tbody>
          </Table>

          <div className="mt-2">
            <Table title="Subject Details">
              <tbody>
                <tr>
                  <Pair
                    label={L.subject}
                    value={subject?.SubjectCodeName}
                    colSpan={3}
                  />
                </tr>
                <tr>
                  <Pair
                    label={L.subjectType}
                    value={subject?.ExamSubjectType}
                  />
                  <Pair label={L.date} value={formatDate(subject?.ExamDate)} />
                </tr>
                <tr>
                  <Pair label={L.time} value={subject?.ExamTime} />
                  <Pair label={L.maxMarks} value={subject?.MaximumMarks} />
                </tr>
                <tr>
                  <Pair
                    label={L.passMarks}
                    value={subject?.MinimumMarks}
                    colSpan={3}
                  />
                </tr>
              </tbody>
            </Table>
          </div>

          {/* Candidates */}
          <SectionHeader title="Candidates" />
          <table className="w-full border-collapse border border-black text-xs">
            <thead>
              <tr className="bg-gray-100">
                {candidateColumns.map((col) => (
                  <th
                    key={col.key}
                    className="border border-black p-2 font-semibold text-center"
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={candidateColumns.length}
                    className="border border-black p-2 text-center text-gray-400 italic"
                  >
                    No candidates were found for this batch and subject.
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={r.ApplicationID ?? i}>
                    {candidateColumns.map((col) => {
                      let content;
                      if (col.key === "sr") content = `${i + 1}.`;
                      else if (
                        col.key === "ApplicationIDDisplay" ||
                        col.key === "CandidateName"
                      )
                        content = stripHtml(r[col.key]);
                      else content = val(r[col.key]);
                      return (
                        <td
                          key={col.key}
                          className={`border border-black p-2 ${col.cell}`}
                        >
                          {show(content)}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {/* Totals: Total Candidates / Total Present / Total Absent */}
          <table className="w-full border-collapse border border-black text-sm">
            <tbody>
              <tr>
                {[
                  [L.totalCandidates, rows.length],
                  [
                    L.totalPresent,
                    rows.filter((r) => isPresent(r.Attendance)).length,
                  ],
                  [
                    L.totalAbsent,
                    rows.filter((r) => isAbsent(r.Attendance)).length,
                  ],
                ].map(([label, value]) => (
                  <React.Fragment key={label}>
                    <td className="p-2 border border-black font-semibold bg-gray-50">
                      {label}
                    </td>
                    <td className="p-2 border border-black text-center">
                      {value}
                    </td>
                  </React.Fragment>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// Print CSS - A4 portrait, exact colors, candidate header repeats on every page
const printStyles = `
  @page { size: A4 portrait; margin: 5mm; }
  @media print {
    .no-print { display: none; }
    body { background-color: white !important; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .eval-print-root { padding: 0 !important; min-height: 0 !important; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
  }
`;

export default PrintEvaluationReportDownload;
