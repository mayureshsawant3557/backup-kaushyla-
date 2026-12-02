import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { FaFileAlt } from "react-icons/fa";
import { useLocation, useNavigate } from "react-router-dom";

import { ThemeContext } from "../../Context/ThemeContext";
import { useAuth } from "../../../Hooks/AuthContext";
import agent from "../../../lib/api/agent";
import { SwalHelper } from "../../../utils/swalHelper";
import FilteredTableComponent from "../../formcomponent/FilteredTableComponent";
import useLoading from "../../../Hooks/useLoading";
import Loader from "../../formcomponent/Loader";
import {
  GetTwoYearResultStatusAPI,
  GetSixMonthOneYearResultStatusAPI,
} from "../../../Endpoints_All/Examination/Exam";

const ADMIN_USER_TYPES = [10, 11];
const DISTRICT_USER_TYPE = 14;
const INSTITUTE_USER_TYPE = 61;

const normalizeText = (value) =>
  String(value ?? "")
    .trim()
    .toUpperCase();

const isTwoYearDuration = (duration) => normalizeText(duration) === "2 YEAR";

const extractList = (data) => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.Table)) return data.Table;
  if (Array.isArray(data?.Table1)) return data.Table1;
  if (Array.isArray(data?.Data?.Table)) return data.Data.Table;
  if (Array.isArray(data?.Data)) return data.Data;
  return [];
};

const HIDDEN_KEYS = [
  "CollegeID",
  "CourseID",
  "SubjectTypeID",
  "ExamTypeID",
  "ExaminationID",
  "SubjectID",
  "EvaluationCenterID",
  "ID",
];

const HEADER_OVERRIDES = {
  Institute: "Institute",
  BatchID: "Batch ID",
  EvaluationCenter: "Evaluation Center",
  Course: "Course",
  Subject: "Subject",
  SubjectType: "Subject Type",
  ExamDate: "Exam Date",
  Examinee: "Examinee",
  SubmitMarks: "Submit Marks",
  SubmissionDate: "Submission Date",
  Passed: "Passed",
  Failed: "Failed",
  ResultHold: "Result Hold",
};

const toHeaderLabel = (key) =>
  HEADER_OVERRIDES[key] ||
  key
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (s) => s.toUpperCase())
    .trim();

const getUserScope = (auth) => ({
  userTypeId: Number(auth?.userInfo?.UserTypeID || 0),
  userLoginId: auth?.userInfo?.UserLoginID || auth?.userLoginId || "",
});

const ResultStatus = () => {
  const { color } = useContext(ThemeContext);
  const auth = useAuth();
  const scope = useMemo(() => getUserScope(auth), [auth]);
  const location = useLocation();
  const navigate = useNavigate();
  const { startLoading, stopLoading, isLoading } = useLoading();

  const routeData = location.state || {};
  const [resultData, setResultData] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const resultRef = useRef(null);

  const instituteId = routeData.instituteId ?? routeData.CollegeID;
  const courseId = routeData.courseId ?? routeData.CourseID;
  const examTypeId = routeData.examTypeId ?? routeData.ExamTypeID;
  const examinationId = routeData.examinationId ?? routeData.ExaminationID;
  const examDuration =
    routeData.examDuration ?? routeData.ExamCourseDuration ?? "";

  useEffect(() => {
    // This page is designed to be opened from the summary row action.
    if (
      routeData.source !== "institute-course-summary" ||
      !examinationId ||
      !examTypeId ||
      instituteId == null ||
      courseId == null
    ) {
      setLoadError(true);
      SwalHelper.warning(
        "Missing Details",
        "Open Result Status using the View Details button from the Institute Course Result Summary page.",
      );
      return;
    }

    let cancelled = false;

    const loadResultStatus = async () => {
      if (!scope.userLoginId) {
        SwalHelper.error(
          "Error",
          "Unable to determine the logged-in user's login ID.",
        );
        return;
      }

      startLoading();
      setHasSearched(true);
      setLoadError(false);

      try {
        const endpoint = isTwoYearDuration(examDuration)
          ? GetTwoYearResultStatusAPI
          : GetSixMonthOneYearResultStatusAPI;

        const params = {
          userTypeId: scope.userTypeId,
          examTypeId,
          examinationId,
          marksSubmissionStatus:
            !routeData.marksSubmissionStatus ||
            routeData.marksSubmissionStatus === "ALL"
              ? 0
              : Number(routeData.marksSubmissionStatus),
          instituteId,
          evaluationCenterId: 0,
          courseId,
          subjectCode: "0",
          subjectTypeId: 0,
          userLoginId: scope.userLoginId,
          districtId: 0,
        };

        const response = await agent.get(endpoint, { params });
        const rows = extractList(response?.data?.Data ?? response?.data);

        if (!cancelled) {
          setResultData(rows);
          if (rows.length === 0) {
            SwalHelper.warning(
              "No Data",
              "No detailed result status found for the selected institute and course.",
            );
          }
        }
      } catch (error) {
        console.error("Result Status API failed:", error);
        if (!cancelled) {
          setResultData([]);
          SwalHelper.error(
            "Error",
            error?.response?.data?.Message || "Failed to load result status.",
          );
        }
      } finally {
        stopLoading();
      }
    };

    loadResultStatus();

    return () => {
      cancelled = true;
    };
    // Route data identifies the selected summary row; avoid re-fetching on unrelated renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    routeData.source,
    examinationId,
    examTypeId,
    instituteId,
    courseId,
    examDuration,
    scope.userTypeId,
    scope.userLoginId,
  ]);

  const resultColumns = useMemo(() => {
    if (resultData.length === 0) return [];
    return Object.keys(resultData[0])
      .filter((key) => !HIDDEN_KEYS.includes(key))
      .map((key) => ({ key, header: toHeaderLabel(key) }));
  }, [resultData]);

  const renderResultCell = (item, column) => {
    const value = item[column.key];

    if (column.key === "BatchID") {
      const raw = item.BatchID ?? item.batchId ?? item.batchID ?? "-";
      const match = String(raw).match(/<a[^>]*>(.*?)<\/a>/i);
      const id = match ? match[1] : raw;
      return (
        <button
          type="button"
          // onClick={() => navigate(`/Exam/ResultStatusShowDetails?batchId=${id}`)}
          onClick={() =>
            navigate(`/Exam/ResultStatusShowDetails?batchId=${id}`, {
              state: {
                returnTo: "/Exam/ResultStatus",
                returnState: routeData, // the same state this page was opened with
              },
            })
          }
          className="rounded bg-cyan-500 px-3 py-1.5 text-sm font-medium text-black transition-colors hover:bg-cyan-600"
        >
          {id}
        </button>
      );
    }

    if (typeof value === "string" && value.includes("<a")) {
      const match = value.match(/href\s*=\s*"([^"]+)"[^>]*>([^<]*)<\/a>/i);
      if (match) {
        return (
          <a
            href={match[1]}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block rounded bg-sky-500 px-2 py-1 text-xs font-semibold text-white"
          >
            {match[2]}
          </a>
        );
      }
    }

    if (typeof value === "boolean") return value ? "YES" : "NO";
    return value ?? "-";
  };

  if (isLoading) return <Loader />;

  if (loadError) {
    return (
      <div className="w-full p-4 justify-end">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="rounded bg-red-600 px-4 py-2 text-white hover:bg-red-700"
        >
          Back to Summary
        </button>
      </div>
    );
  }

  return (
    <div className="w-full p-4">
      <fieldset className="mb-6 rounded-lg border border-gray-300 bg-white shadow-lg">
        <legend
          className={`ml-4 flex items-center rounded-md px-3 py-1.5 text-base font-semibold text-white ${color}`}
        >
          <FaFileAlt className="mr-2" />
          Result Status
        </legend>

        <div className="flex flex-col gap-2 px-5 py-4">
          <div className="text-sm text-gray-700">
            <div>
              <strong>Institute:</strong>{" "}
              {routeData.instituteName || instituteId}
            </div>
            <div>
              <strong>Course:</strong> {routeData.courseName || courseId}
            </div>
            {/* <div><strong>Examination ID:</strong> {examinationId}</div> */}
          </div>
          {/* <div className="flex justify-end">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700"
            >
              Back to Summary
            </button>
          </div> */}
        </div>
      </fieldset>

      {hasSearched && (
        <div ref={resultRef} className="scroll-mt-4">
          <FilteredTableComponent
            data={resultData}
            columns={[{ key: "sn", header: "Sr. No." }, ...resultColumns]}
            filterColumns={resultColumns.map((column) => column.key)}
            loading={isLoading}
            searchable
            sortable
            exportable
            showSearch
            showExport
            showPDF
            showExcel
            renderCell={(item, column) =>
              column.key === "sn"
                ? resultData.indexOf(item) + 1
                : renderResultCell(item, column)
            }
            exportFileName="ResultStatus"
            tableTitle="Result Status"
            maxHeight="550px"
            stickyHeader
            emptyStateMessage="No Data Found"
            emptyStateSubMessage="No detailed result status is available for this institute and course."
          />
        </div>
      )}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => navigate("/Exam/SummaryResultStatus")}
          className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700"
        >
          Back to Summary
        </button>
      </div>
    </div>
  );
};

export default ResultStatus;
