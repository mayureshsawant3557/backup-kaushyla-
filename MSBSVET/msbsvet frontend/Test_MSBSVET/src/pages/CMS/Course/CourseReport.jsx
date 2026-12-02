import React, { useContext, useEffect, useMemo, useState } from "react";
import agent from "../../../lib/api/agent";
import {
  GetMasterCourses,
  GetCourseByID,
} from "../../../Endpoints_All/CMS/Courseendpoints";
import FilteredTableComponent from "../../../Component/formcomponent/FilteredTableComponent";
import { ThemeContext } from "../../../Component/Context/ThemeContext";

/* ---------- API row -> table row ---------- */

// The backend sends -1 for "nothing selected": never show it
const isSentinel = (v) => v === -1 || v === "-1" || v === "-";

// Case-insensitive getter for a raw API row
const rowGetter = (row) => {
  const lc = Object.fromEntries(
    Object.entries(row ?? {}).map(([k, v]) => [k.toLowerCase(), v]),
  );
  return (...keys) => {
    for (const k of keys) {
      let v = lc[k.toLowerCase()];
      if (typeof v === "string") v = v.trim();
      if (v !== undefined && v !== null && v !== "" && !isSentinel(v)) return v;
    }
    return undefined;
  };
};

const yn = (v) => {
  const s = String(v ?? "").trim();
  if (v === true || /^(y|yes|1|true)$/i.test(s)) return "Yes";
  if (v === false || /^(n|no|0|false)$/i.test(s)) return "No";
  return "-";
};

const mapRow = (row, index) => {
  const get = rowGetter(row);
  return {
    id: get("CourseID", "CourseId", "ID", "Id") ?? index,
    srNo: index + 1,
    courseCode: get("CourseCode") ?? "-",
    courseName: get("CourseNameDisplay", "CourseName") ?? "-",
    sector: get("Sector") ?? "-",
    subSector: get("SubSector") ?? "-",
    courseApprovedBy: get("CourseApprover", "CourseApprovedBy") ?? "-",
    courseType: get("CourseType") ?? "-",
    maxBatchesPerDay: get("MaxBatchesPerDay", "MaxBatchPerDay") ?? 0,
    newAdmission: yn(get("NewAdmission")),
    displayOnPortal: yn(get("DisplayonPortal", "DisplayOnPortal")),
    newUnitApplication: yn(get("NewUnitApplication")),
  };
};

/* ---------- Course detail (qualification + infrastructure) ---------- */

const findList = (obj, re) => {
  if (!obj || Array.isArray(obj) || typeof obj !== "object") return undefined;
  return Object.entries(obj).find(
    ([k, v]) => re.test(k) && Array.isArray(v),
  )?.[1];
};

const pickKey = (obj, re) => {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return undefined;
  return Object.entries(obj).find(([k]) => re.test(k))?.[1];
};

// Array, or a JSON string of an array -> array. Anything else -> [].
const asList = (v) => {
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return [];
    }
  }
  return Array.isArray(v) ? v : [];
};

const parseDetail = (data) => {
  let d = data?.Data ?? data?.data ?? data;
  if (typeof d === "string") {
    try {
      d = JSON.parse(d);
    } catch {
      d = null;
    }
  }
  const obj = Array.isArray(d) ? d[0] : d;

  const qualRows = asList(
    pickKey(obj, /^minimumentryqualification/i) ??
      findList(obj, /qualif/i) ??
      findList(data, /qualif/i) ??
      obj?.Table1,
  );
  const infraRows = asList(
    pickKey(obj, /^traininginfrastructure/i) ??
      findList(obj, /infra/i) ??
      findList(data, /infra/i) ??
      obj?.Table2,
  );

  const qualifications = qualRows.map((r, i) => {
    const g = rowGetter(r);
    return {
      id: i,
      sn: i + 1,
      qualification: g("Qualification", "QualificationName") ?? "-",
      mandatory:
        yn(g("Mandatory", "IsMandatory")) === "Yes" ||
        Number(g("MandatoryCriteriaID")) > 0
          ? "Yes"
          : "No",
      experience:
        g("ExperienceInMonth", "ExperienceInMonths", "Experience") ?? "-",
      remark: g("Remark") ?? "-",
    };
  });

  const infrastructure = infraRows.map((r, i) => {
    const g = rowGetter(r);
    return {
      id: i,
      sn: i + 1,
      item: g("NameofItem", "ItemName", "Item") ?? "-",
      requiredPerUnit: g("RequirePerunit", "RequiredPerUnit") ?? "-",
      remark: g("RemarkforUtilization", "Remark") ?? "-",
      mandatory: yn(g("Mandatory", "IsMandatory")),
      allied: yn(g("AlliedCourseItem", "Allied", "IsAllied")),
      mou: yn(g("MoUItem", "MouItem", "MoU", "IsMoU", "IsMou")),
    };
  });

  return { qualifications, infrastructure };
};

const center = "text-center";
const qualColumns = [
  {
    key: "sn",
    header: "Sr. No.",
    width: "80px",
    sortable: false,
    className: center,
  },
  { key: "qualification", header: "Qualification", className: center },
  { key: "mandatory", header: "Mandatory Criteria", className: center },
  { key: "experience", header: "Experience in Months", className: center },
  { key: "remark", header: "Remark", className: center },
];
const infraColumns = [
  {
    key: "sn",
    header: "Sr. No.",
    width: "80px",
    sortable: false,
    className: center,
  },
  { key: "item", header: "Name of Item", className: center },
  { key: "requiredPerUnit", header: "Required per unit", className: center },
  { key: "remark", header: "Remark for Utilization", className: center },
  { key: "mandatory", header: "Mandatory", className: center },
  { key: "allied", header: "Allied Course Item", className: center },
  { key: "mou", header: "MoU Item", className: center },
];

// Table wrapper: full width on desktop, scrolls sideways on small screens
const TABLE_WRAP_CLS =
  "overflow-x-auto [&_table]:!w-full [&_table]:!table-fixed [&_th]:!text-center";
const QUAL_MIN = "[&_table]:!min-w-[640px]";
const INFRA_MIN = "[&_table]:!min-w-[860px]";

const Section = ({ title, children }) => (
  <section className="mt-8">
    <div className="border-b border-gray-200 pb-2">
      <h3 className="text-base font-medium text-gray-800">{title}</h3>
    </div>
    <div className="mt-4">{children}</div>
  </section>
);

/* ---------- View button ---------- */
const NAVY = "#002060";

const ViewIconButton = ({ onClick }) => (
  <button
    type="button"
    title="View"
    onClick={onClick}
    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition hover:scale-110 active:scale-95"
    style={{ backgroundColor: "#E8EEF9", color: NAVY }}
    onMouseEnter={(e) => {
      e.currentTarget.style.backgroundColor = NAVY;
      e.currentTarget.style.color = "#fff";
    }}
    onMouseLeave={(e) => {
      e.currentTarget.style.backgroundColor = "#E8EEF9";
      e.currentTarget.style.color = NAVY;
    }}
  >
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  </button>
);

/* ---------- Columns ---------- */

// Same cell style as the Master Course list: Poppins, centered, no forced
// uppercase / bold. Compact widths so all 11 columns fit on a normal screen.
const COL_GAP = 28;
const col = (key, header, width) => ({
  key,
  header,
  width: `${width + COL_GAP}px`,
  className: "px-4 text-center align-middle whitespace-normal break-words",
});

const columns = [
  {
    key: "actions",
    header: "View",
    width: "80px",
    sortable: false,
    excludeFromExport: true,
    className: "px-4 text-center align-middle",
  },
  col("courseCode", "Course Code", 130),
  col("courseName", "Course Name", 340),
  col("sector", "Sector", 150),
  col("subSector", "Sub Sector", 170),
  col("courseApprovedBy", "Course Approved By", 280),
  col("courseType", "Course Type", 180),
  // col("maxBatchesPerDay", "Max. Batches Per Day", 100),
  col("newAdmission", "New Admission", 100),
  col("displayOnPortal", "Display on Portal", 110),
  col("newUnitApplication", "New Unit Application", 120),
];


const tableWidth = `${
  columns.reduce((sum, c) => sum + parseInt(c.width, 10), 0) + 40
}px`;

const FILTER_COLUMNS = [
  "courseCode",
  "courseName",
  "sector",
  "subSector",
  "courseApprovedBy",
  "courseType",
  "maxBatchesPerDay",
  "newAdmission",
  "displayOnPortal",
  "newUnitApplication",
];

const PAGE_SIZE = 500;
const MAX_PAGES = 100;
const CONCURRENCY = 4;

let coursesCache = null;

export default function CourseReport() {
  const { color } = useContext(ThemeContext);
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);

  // GET {baseURL}/Base/GetMasterCourses  (loaded page by page)
  useEffect(() => {
    let cancelled = false;
    const hasCache = Boolean(coursesCache);

    // Show last result instantly, refresh in the background
    if (hasCache) {
      setCourses(coursesCache);
      setLoading(false);
    }

    const loadPage = async (page) => {
      const res = await agent.get(GetMasterCourses, {
        params: {
          CourseID: -1,
          CourseCode: -1,
          PageNumber: page,
          PageSize: PAGE_SIZE,
        },
      });
      return res.data?.Status === "Success" ? (res.data.Data ?? []) : null;
    };

    (async () => {
      const seen = new Set();
      const all = [];

      // Map each row only once; returns how many NEW rows were added
      const add = (rows) => {
        const before = all.length;
        for (const r of rows) {
          const id = r.CourseID ?? r.CourseId ?? r.ID;
          if (id != null) {
            if (seen.has(id)) continue; // backend ignored paging
            seen.add(id);
          }
          all.push(mapRow(r, all.length));
        }
        return all.length - before;
      };

      try {
        let page = 1;
        let done = false;

        while (!done && page <= MAX_PAGES) {
          // Page 1 alone (fast first paint), then batches in parallel
          const pages = Array.from(
            { length: page === 1 ? 1 : CONCURRENCY },
            (_, i) => page + i,
          );
          const results = await Promise.all(pages.map(loadPage));
          if (cancelled) return;

          for (const rows of results) {
            if (!rows?.length || add(rows) === 0 || rows.length < PAGE_SIZE) {
              done = true; // empty, duplicate, or last page
              break;
            }
          }

          // One state update per batch; with a cache, swap only at the end
          if (!hasCache) setCourses([...all]);
          if (page === 1) setLoading(false);
          page += pages.length;
        }

        coursesCache = [...all];
        if (!cancelled) setCourses(coursesCache);
      } catch (err) {
        console.error("GetMasterCourses failed", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const data = useMemo(() => courses, [courses]);

  // View: load this course's qualification + infrastructure and show them
  const [selected, setSelected] = useState(null); // list row | null
  const [detail, setDetail] = useState(null); // { qualifications, infrastructure }
  const [detailLoading, setDetailLoading] = useState(false);

  const openCourse = async (course) => {
    setSelected(course);
    setDetail(null);
    setDetailLoading(true);
    try {
      // GET {baseURL}/api/CourseDetails/GetCourseByID?CourseID={id}
      const res = await agent.get(GetCourseByID, {
        params: { CourseID: course.id },
      });
      setDetail(parseDetail(res.data));
    } catch (err) {
      console.error("GetCourseByID failed", err);
      setDetail({ qualifications: [], infrastructure: [] });
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetail = () => {
    setSelected(null);
    setDetail(null);
  };

  const renderCell = (item, column) =>
    column.key === "actions" ? (
      <div className="flex justify-center">
        <ViewIconButton onClick={() => openCourse(item)} />
      </div>
    ) : undefined;

  return (
    <div
      className="px-2 pt-8 pb-6"
      style={{ fontFamily: "Poppins, sans-serif" }}
    >
      <div className="relative rounded-xl border border-gray-200 bg-white px-3 pb-5 pt-14">
        <div
          className={`absolute -top-4 left-3 max-w-[calc(100%-1.5rem)] truncate rounded-md border border-gray-400 ${color} px-3 py-1 text-base font-semibold text-white shadow-md sm:left-5 sm:text-lg`}
        >
          {selected ? `Course Details - ${selected.courseCode}` : "Course List"}
        </div>

        {selected ? (
          detailLoading || !detail ? (
            <div className="p-8 text-center text-gray-700">Loading…</div>
          ) : (
            <>
              <Section title="Minimum Entry Qualification">
                <div className={`${TABLE_WRAP_CLS} ${QUAL_MIN}`}>
                  <FilteredTableComponent
                    data={detail.qualifications}
                    columns={qualColumns}
                    sortable={false}
                    maxHeight="none"
                    minTableWidth="100%"
                    tableId="view-qualifications-table"
                    showExport={false}
                    exportFileName="minimum_entry_qualification"
                    emptyStateMessage="No Qualification Added"
                  />
                </div>
              </Section>

              <Section title="Training Infrastructure">
                <div className={`${TABLE_WRAP_CLS} ${INFRA_MIN}`}>
                  <FilteredTableComponent
                    data={detail.infrastructure}
                    columns={infraColumns}
                    sortable={false}
                    maxHeight="none"
                    minTableWidth="100%"
                    tableId="view-infrastructure-table"
                    showExport={false}
                    exportFileName="training_infrastructure"
                    emptyStateMessage="No Training Infrastructure Added"
                  />
                </div>
              </Section>

              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={closeDetail}
                  className={`rounded ${color} px-3 py-1 text-sm text-white shadow-md hover:opacity-90`}
                >
                  Back to list
                </button>
              </div>
            </>
          )
        ) : (
          <FilteredTableComponent
            data={data}
            columns={columns}
            exportFileName="course_list"
            filterColumns={FILTER_COLUMNS}
            renderCell={renderCell}
            loading={loading}
            emptyStateMessage="No Course Added"
            minTableWidth={tableWidth}
            maxHeight="500px"
          />
        )}
      </div>
    </div>
  );
}
