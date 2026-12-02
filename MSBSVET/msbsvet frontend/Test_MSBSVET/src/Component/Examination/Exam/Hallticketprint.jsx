import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
// Add this export to Endpoints_All/Examination/Exam.js:
//   export const GetHallTicket = "/api/Exam/hall-ticket";
import { GetHallTicket } from "../../../Endpoints_All/Examination/Exam";
import { useAuth } from "../../../Hooks/AuthContext";
import agent from "../../../lib/api/agent";
import { ASPXbaseURL } from "../../../Endpoints_All/Config/baseConfig";
import { SwalHelper } from "../../../utils/swalHelper";
import BoardLogo from "../../../assets/Board Logo - small size.jpg";
import independencedayindia20 from "../../../assets/independencedayindia20.jpg";

// ---------------------------------------------------------------------------
// Static text. The old page read these from resource files (Exam / HallTicket
// .resx) – replace with the exact values from there.
// ---------------------------------------------------------------------------
const HEADER_LINES = [
  "Government of Maharashtra",
  "Skill, Employment, Entrepreneurship and Innovation Department",
  "Maharashtra State Board of Skill, Vocational Education and Training",
  "Hall Ticket",
];

const L = {
  applicationId: "Application ID",
  primary: "Candidate Details",
  name: "Candidate Name",
  gender: "Gender",
  dob: "Date of Birth",
  aadhaar: "Aadhaar No.",
  examineeType: "Examinee Type",
  courseHeading: "Admitted Institute and Course Details",
  institute: "Institute",
  course: "Course",
  batchId: "Batch ID",
  duration: "Course Duration",
  timetable: "Sub Exam / Assessment Schedule",
  practicalHeading: "Practical Exam Center Details",
  theoryHeading: "Theory Exam Center Details",
  centerCode: "Center Code",
  address: "Address",
  city: "City/Village",
  pin: "Pin Code",
  taluka: "Taluka",
  district: "District",
  instructions: "Instructions to candidates,",
  printedOn: "Printed On",
  printedBy: "Printed By:",
  instituteHead: "Institute Head",
  signatureStamp: "Signature & Stamp",
  headName: "Name",
  systemGenerated: "This is a system generated Hall Ticket.",
  footer: "!! कौशल्यम् बलम् !!",
};

const INSTRUCTIONS = [
  "Candidate Photo and Signature are included in the Hall ticket and hence no separate identity card required",
  "Candidate should report Exam Center 15 minutes before the commencement of the examination.",
  "Candidate is not allowed to carry mobile phones, smart watches or any electronic storage devices into exam hall. Candidate shall be required to keep all these items outside Exam Center at their risk.",
  "Candidate shall not be permitted to enter Exam Hall after half an hour from the commencement of the exam.",
  "Candidate shall not be permitted to leave the Exam Hall before the end of the examination.",
  "If religion/ customs require candidate to wear specific attire then candidate should visit Exam Center early for thorough checking.",
  "Candidate should not adopt any unfair means or indulge in any unfair examination practices.",
];

const centerBlocks = [
  {
    heading: L.practicalHeading,
    code: (c) => c.Practical_InstituteCode,
    name: (c) => c.Practical_InstituteName,
    address: (c) => c.Practical_Address,
    city: (c) => c.Practical_City,
    pin: (c) => c.Practical_PinCode,
    taluka: (c) => c.Practical_Taluka,
    district: (c) => c.Practical_District,
  },
  {
    heading: L.theoryHeading,
    // the SP column is spelled "Theory_InstitteCode" – accept both spellings
    code: (c) => c.Theory_InstitteCode ?? c.Theory_InstituteCode,
    name: (c) => c.Theory_InstituteName,
    address: (c) => c.Theory_InstituteAddress,
    city: (c) => c.Theory_City,
    pin: (c) => c.Theory_PinCode,
    taluka: (c) => c.Theory_Taluka,
    district: (c) => c.Theory_District,
  },
];

const timetableColumns = [
  { key: "ExamDate", header: "Date", width: "15%" },
  { key: "ExamTime", header: "Timing", width: "20%" },
  { key: "SubjectName", header: "Subject", width: "40%" },
  { key: "SubjectCode", header: "Subject Code", width: "15%" },
  { key: "ExamSubjectType", header: "Exam", width: "10%" },
];

// ---- helpers ----
const stripHtml = (html) =>
  String(html ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .trim();

const val = (v) => (v === null || v === undefined ? "" : String(v));

// Show only the last 4 digits. The API should already return a masked value –
// this is a safety net in case it doesn't.
const maskAadhaar = (v) => {
  const digits = val(v).replace(/\D/g, "");
  return digits.length >= 8 ? `XXXX XXXX ${digits.slice(-4)}` : val(v);
};

// The old ASPX page set `ImageUrl = PhotoFilePath`, and ASP.NET resolved paths like
// "~/Uploads/x.jpg" or "../Uploads/x.jpg" against the site. In React those paths
// would point at the React app, so resolve them against the ASPX site instead.
const resolveImageUrl = (path) => {
  const p = val(path).trim();
  if (!p) return "";
  if (/^(https?:)?\/\//i.test(p) || /^data:/i.test(p) || /^blob:/i.test(p)) {
    return p;
  }
  const base = String(ASPXbaseURL || "").replace(/\/+$/, "");
  if (!base) return p;
  if (p.startsWith("~/")) return `${base}/${p.slice(2)}`;
  if (p.startsWith("/")) return `${base}${p}`;
  return `${base}/${p.replace(/^(\.\.?\/)+/, "")}`;
};

// Photo / signature with a visible placeholder (and a console warning that shows
// the exact URL) when the image can't be loaded.
const FileImage = ({ src, alt, width, height, fit, label, style }) => {
  const [failed, setFailed] = useState(false);
  const url = resolveImageUrl(src);

  if (!url || failed) {
    return (
      <div
        style={{
          width: `${width}px`,
          height: `${height}px`,
          margin: "0 auto",
          border: "1px dashed #9ca3af",
          fontSize: "10px",
          color: "#6b7280",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          ...style,
        }}
      >
        {label}
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="eager"
      style={{
        width: `${width}px`,
        height: `${height}px`,
        objectFit: fit,
        display: "block",
        margin: "0 auto",
        // Tailwind's reset sets img { max-width: 100% }, which makes an auto-width
        // table cell collapse the image to ~0px. Opt out.
        maxWidth: "none",
        flexShrink: 0,
        ...style,
      }}
      onError={() => {
        console.warn(`[HallTicket] ${alt} failed to load:`, url);
        setFailed(true);
      }}
    />
  );
};

// The API wraps a DataSet: arrays in order = candidate, course, timetable, centers.
const pickTables = (data) => {
  const arrays = !data
    ? []
    : Array.isArray(data)
      ? data.filter(Array.isArray)
      : Object.values(data).filter(Array.isArray);
  return [0, 1, 2, 3].map((i) => arrays[i] || []);
};

const runInChunks = async (items, size, worker, onProgress) => {
  const results = [];
  for (let i = 0; i < items.length; i += size) {
    const part = items.slice(i, i + size);
    const res = await Promise.allSettled(part.map(worker));
    results.push(...res);
    onProgress(Math.min(i + size, items.length));
  }
  return results;
};

// ---- inline styles (same approach as the receipt page) ----
const S = {
  tbl: {
    width: "100%",
    fontSize: "12px",
    border: "1px solid #c5d3d3",
    marginBottom: "0px",
    borderCollapse: "collapse",
    color: "#000",
  },
  th: {
    border: "1px solid #c5d3d3",
    backgroundColor: "#f0f1f4",
    padding: "0.1rem",
    fontWeight: 600,
    textAlign: "center",
  },
  td: {
    border: "1px solid #c5d3d3",
    verticalAlign: "middle",
    padding: "0.1rem",
  },
  ttTh: {
    border: "1px solid #eeeeee",
    backgroundColor: "#f0f1f4",
    padding: "0.1rem",
    fontSize: "12px",
    fontWeight: 500,
    textAlign: "center",
  },
  ttTd: {
    border: "1px solid #eeeeee",
    padding: "0.1rem",
    fontSize: "10px",
    textAlign: "center",
  },
};

// Old page: .india-logo / .logo-image { width: 45px }
const logoStyle = {
  width: "45px",
  height: "auto",
  maxWidth: "none",
  objectFit: "contain",
  display: "block",
  margin: "0 auto",
};

const HallTicketSheet = ({ t, printedBy, printedOn }) => {
  const { candidate: c, course, timetable, centers } = t;

  return (
    <div
      className="ticket"
      style={{
        maxWidth: "794px",
        margin: "0 auto",
        padding: "8px",
        backgroundColor: "#fff",
      }}
    >
      {/* Header */}
      <table style={S.tbl}>
        <tbody>
          <tr>
            <td style={{ ...S.td, width: "8%", textAlign: "center" }}>
              <img
                src={independencedayindia20}
                alt="Left Logo"
                style={logoStyle}
              />
            </td>
            <td style={{ ...S.td, textAlign: "center" }}>
              <div style={{ fontSize: "12px" }}>{HEADER_LINES[0]}</div>
              <div style={{ fontSize: "12px" }}>{HEADER_LINES[1]}</div>
              <div style={{ fontSize: "14px" }}>{HEADER_LINES[2]}</div>
              <div style={{ fontSize: "18px" }}>{HEADER_LINES[3]}</div>
            </td>
            <td style={{ ...S.td, width: "8%", textAlign: "center" }}>
              <img src={BoardLogo} alt="Right Logo" style={logoStyle} />
            </td>
          </tr>
          <tr>
            <td
              colSpan={3}
              style={{ ...S.td, textAlign: "center", fontSize: "16px" }}
            >
              {L.applicationId} :{" "}
              <span style={{ fontWeight: 600 }}>
                {stripHtml(c.ApplicationIDDisplay)}
              </span>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Candidate + institute + course (one table, photo spans down – like the old page) */}
      <table style={S.tbl}>
        <tbody>
          <tr>
            <th style={S.th} colSpan={5}>
              {L.primary}
            </th>
          </tr>
          <tr>
            <td style={{ ...S.td, width: "20%", textAlign: "right" }}>
              {L.name}
            </td>
            <td style={{ ...S.td, fontWeight: 600 }} colSpan={3}>
              {stripHtml(c.CandidateName)}
            </td>
            <td
              style={{
                ...S.td,
                width: "110px",
                minWidth: "110px",
                textAlign: "center",
              }}
              rowSpan={6}
            >
              <FileImage
                src={c.PhotoFilePath}
                alt="Photograph"
                width={93}
                height={120}
                fit="cover"
                label="Photo not available"
              />
              <FileImage
                src={c.SignFilePath}
                alt="Signature"
                width={93}
                height={40}
                fit="contain"
                label="Signature"
                style={{ marginTop: "4px" }}
              />
            </td>
          </tr>
          <tr>
            <td style={{ ...S.td, textAlign: "right" }}>{L.gender}</td>
            <td style={{ ...S.td, width: "30%", fontWeight: 600 }}>
              {val(c.Gender)}
            </td>
            <td style={{ ...S.td, width: "20%", textAlign: "right" }}>
              {L.dob}
            </td>
            <td style={{ ...S.td, width: "30%", fontWeight: 600 }}>
              {val(c.DOB)}
            </td>
          </tr>
          <tr>
            <td style={{ ...S.td, textAlign: "right" }}>{L.aadhaar}</td>
            <td style={{ ...S.td, fontWeight: 600 }}>
              {maskAadhaar(c.AadhaarNo)}
            </td>
            <td style={{ ...S.td, textAlign: "right" }}>{L.examineeType}</td>
            <td style={{ ...S.td, fontWeight: 600 }}>
              {val(course.ExamineeType)}
            </td>
          </tr>
          <tr>
            <th style={S.th} colSpan={4}>
              {L.courseHeading}
            </th>
          </tr>
          <tr>
            <td style={{ ...S.td, textAlign: "right" }}>{L.institute}</td>
            <td style={{ ...S.td, fontWeight: 600 }} colSpan={3}>
              {val(course.CollegeRegistrationNo)} - {val(course.CollegeName)}
            </td>
          </tr>
          <tr>
            <td style={{ ...S.td, textAlign: "right" }}>{L.course}</td>
            <td style={{ ...S.td, fontWeight: 600 }} colSpan={3}>
              {val(course.CourseCode)} - {val(course.CourseName)}
            </td>
          </tr>
          <tr>
            <td style={{ ...S.td, textAlign: "right" }}>{L.batchId}</td>
            <td style={{ ...S.td, fontWeight: 600 }}>{val(course.BatchID)}</td>
            <td style={S.td}>{L.duration}</td>
            <td style={{ ...S.td, fontWeight: 600 }}>
              {val(course.CourseDuration)}
            </td>
            <td style={S.td} />
          </tr>
        </tbody>
      </table>

      {/* Time table */}
      <table style={S.tbl}>
        <tbody>
          <tr>
            <th style={S.th}>{L.timetable}</th>
          </tr>
          <tr>
            <td style={{ padding: 0 }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    {timetableColumns.map((col) => (
                      <th key={col.key} style={{ ...S.ttTh, width: col.width }}>
                        {col.header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {timetable.map((row, i) => (
                    <tr key={i}>
                      {timetableColumns.map((col) => (
                        <td
                          key={col.key}
                          style={S.ttTd}
                          // these columns were HtmlEncode="false" in the old grid
                          dangerouslySetInnerHTML={{
                            __html: val(row[col.key]),
                          }}
                        />
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Exam centers */}
      {centerBlocks.map((b) => (
        <table key={b.heading} style={S.tbl}>
          <tbody>
            <tr>
              <th style={S.th} colSpan={2}>
                {b.heading}
              </th>
            </tr>
            <tr>
              <td style={{ ...S.td, width: "20%" }}>{L.centerCode}</td>
              <td style={{ ...S.td, width: "80%", textAlign: "left" }}>
                {val(b.code(centers))} - {val(b.name(centers))}
              </td>
            </tr>
            <tr>
              <td style={{ ...S.td, width: "20%" }}>{L.address}</td>
              <td style={{ ...S.td, width: "80%", textAlign: "left" }}>
                <div>{val(b.address(centers))}</div>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    columnGap: "32px",
                  }}
                >
                  <span>
                    {L.city}: {val(b.city(centers))}
                  </span>
                  <span>
                    {L.pin}: {val(b.pin(centers))}
                  </span>
                  <span>
                    {L.taluka}: {val(b.taluka(centers))}
                  </span>
                  <span>
                    {L.district}: {val(b.district(centers))}
                  </span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      ))}

      {/* Instructions + signature */}
      <table style={S.tbl}>
        <tbody>
          <tr>
            <td style={S.td} colSpan={2}>
              <p style={{ textAlign: "justify", margin: 0 }}>
                {L.instructions}
              </p>
              <ol
                style={{
                  margin: 0,
                  paddingLeft: "20px",
                  listStyleType: "decimal",
                }}
              >
                {INSTRUCTIONS.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ol>
            </td>
          </tr>
          <tr>
            <td style={S.td}>
              {L.printedOn} :{" "}
              <span style={{ fontWeight: 600 }}>{printedOn}</span>
            </td>
            <td style={S.td}>
              {L.printedBy} <span style={{ fontWeight: 600 }}>{printedBy}</span>
            </td>
          </tr>
          <tr>
            <td style={{ ...S.td, textAlign: "center" }} colSpan={2}>
              {L.instituteHead}
            </td>
          </tr>
          <tr>
            <td style={{ ...S.td, height: "60px", width: "35%" }}>
              {L.signatureStamp} :
            </td>
            <td style={{ ...S.td, height: "60px", width: "65%" }} />
          </tr>
          <tr>
            <td style={S.td}>{L.headName} :</td>
            <td style={S.td} />
          </tr>
          <tr>
            <th style={S.th} colSpan={2}>
              {L.systemGenerated}
            </th>
          </tr>
          <tr>
            <th style={S.th} colSpan={2}>
              {L.footer}
            </th>
          </tr>
        </tbody>
      </table>
    </div>
  );
};

const HallTicketPrint = () => {
  const [searchParams] = useSearchParams();
  const { userInfo } = useAuth();

  const batchId = searchParams.get("BatchID");

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  const printedBy = userInfo?.UserLoginID || "";
  const printedOn = useMemo(
    () =>
      new Date()
        .toLocaleString("en-GB", {
          timeZone: "Asia/Kolkata",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        })
        .replace(",", ""),
    [],
  );

  // IDs come from ?ApplicationIDs=1,2,3 or, for long lists, from sessionStorage
  // (the opener sets it just before window.open, and the popup gets a copy).
  const getApplicationIds = () => {
    const fromQuery = (searchParams.get("ApplicationIDs") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (fromQuery.length) return fromQuery;
    try {
      const stored = sessionStorage.getItem(`hallTicketPrint_${batchId}`);
      const parsed = stored ? JSON.parse(stored) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const fetchTicket = async (applicationId) => {
    const response = await agent.get(
      `${GetHallTicket}?applicationId=${encodeURIComponent(applicationId)}&batchId=${encodeURIComponent(batchId)}`,
    );
    const body = response.data;

    if (body?.Status && body.Status !== "Success") {
      throw new Error(body.Message || "Failed to load hall ticket");
    }

    const [cand, course, timetable, centers] = pickTables(body?.Data ?? body);
    if (!cand[0]) throw new Error("Candidate not found");

    return {
      candidate: cand[0],
      course: course[0] || {},
      timetable,
      centers: centers[0] || {},
    };
  };

  useEffect(() => {
    const load = async () => {
      const ids = getApplicationIds();

      if (!batchId || ids.length === 0) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setProgress({ done: 0, total: ids.length });

        const results = await runInChunks(ids, 5, fetchTicket, (done) =>
          setProgress({ done, total: ids.length }),
        );

        const ok = [];
        let failed = 0;
        results.forEach((r) =>
          r.status === "fulfilled" ? ok.push(r.value) : failed++,
        );

        // Wait for the popup to be dismissed *before* showing the tickets, so the
        // auto print dialog doesn't open on top of the warning.
        if (failed > 0) {
          await SwalHelper.warning(
            "Some hall tickets could not be loaded",
            `${failed} of ${ids.length} hall ticket(s) failed to load.`,
          );
        }
        setTickets(ok);
      } catch (err) {
        SwalHelper.error("Error", err.response?.data?.Message || err.message);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [batchId]);

  // Auto-trigger the print dialog once the hall tickets (and their photos) have loaded
  useEffect(() => {
    if (loading || tickets.length === 0) return;
    let cancelled = false;

    const run = async () => {
      const imgs = Array.from(
        document.querySelectorAll("#hallTicketPageWrapper img"),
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

      document.title =
        tickets.length === 1
          ? `${stripHtml(tickets[0].candidate.ApplicationIDDisplay).replaceAll("/", "_")} – HallTicket`
          : `HallTickets_${batchId}`;
      window.print();
    };

    const timer = setTimeout(run, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [loading, tickets]);

  if (loading) {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          height: "100vh",
          fontSize: "16px",
        }}
      >
        Loading hall tickets… {progress.done} of {progress.total}
      </div>
    );
  }

  if (tickets.length === 0) {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          height: "100vh",
          fontSize: "16px",
          color: "red",
        }}
      >
        Hall tickets not found.
      </div>
    );
  }

  return (
    <div
      id="hallTicketPageWrapper"
      style={{
        lineHeight: "normal",
        fontFamily: "'Poppins', sans-serif",
        backgroundColor: "#f3f4f6",
        padding: "8px 0",
      }}
    >
      <style>{hallTicketStyles}</style>

      {tickets.map((t, i) => {
        const isLast = i === tickets.length - 1;
        return (
          // The page break lives on this wrapper (not on the inner .ticket) so
          // it is a plain sibling break and works reliably in Chrome.
          <div
            key={t.candidate.ApplicationID ?? i}
            className="ticket-wrap"
            style={{
              marginBottom: isLast ? 0 : "16px",
              pageBreakAfter: isLast ? "auto" : "always",
              breakAfter: isLast ? "auto" : "page",
            }}
          >
            <HallTicketSheet
              t={t}
              printedBy={printedBy}
              printedOn={printedOn}
            />
          </div>
        );
      })}
    </div>
  );
};

// Print CSS — shows only the hall tickets, one per A4 page
const hallTicketStyles = `
    @media print {
        @page {
            size: A4 portrait;
            margin: 5mm;
        }

        /* Force exact colors in print */
        * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
        }

        /* Hide everything on the page first */
        body * {
            visibility: hidden;
        }

        /* Show only the hall tickets */
        #hallTicketPageWrapper,
        #hallTicketPageWrapper * {
            visibility: visible !important;
        }

        #hallTicketPageWrapper {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
            background: #fff !important;
            line-height: normal !important;
            font-family: 'Poppins', sans-serif !important;
        }

        #hallTicketPageWrapper .ticket-wrap {
            margin: 0 !important;
        }

        #hallTicketPageWrapper .ticket {
            padding: 0 !important;
        }

        /* Hide buttons, sidebar, navbar, footer, etc */
        .no-print,
        nav, header, footer, aside,
        .sidebar, .navbar, .header, .footer {
            display: none !important;
        }
    }
`;

export default HallTicketPrint;
