import { useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  batchesforattendance,
  GetInstituteIDByInstituteCode,
} from "../../../Endpoints_All/Examination/Exam";
import FilteredTableComponent from "../../formcomponent/FilteredTableComponent";
import agent from "../../../lib/api/agent";
import useLoading from "../../../Hooks/useLoading";
import { useAuth } from "../../../Hooks/AuthContext";
import { ThemeContext } from "../../Context/ThemeContext";
import { SwalHelper } from "../../../utils/swalHelper";

// React route of the details page (AttendanceReportDetails.jsx)
const BATCH_DETAILS_ROUTE = "/Exam/AttendanceReportDetails";

// Old ASPX allowed only these user types
const ALLOWED_USER_TYPES = [61, 62];

const columns = [
  {
    key: "SrNo",
    header: "Sr. No.",
    width: "80px",
    sortable: false,
    excludeFromExport: true,
    className: "text-center",
  },
  {
    key: "InstituteCode",
    header: "Institute Code",
    width: "130px",
    className: "text-center",
  },
  {
    key: "SubjectTypeExamName",
    header: "Subject Type",
    width: "120px",
    className: "text-center",
  },
  {
    key: "BatchID",
    header: "Batch ID",
    width: "170px",
    className: "text-center",
  },
  {
    key: "CourseName",
    header: "Course Name",
    className: "text-left",
    headerClassName: "text-left",
  },
  {
    key: "ExamType",
    header: "Exam Type",
    width: "110px",
    className: "text-center",
  },
  {
    key: "BatchStartDate",
    header: "Batch Start Date",
    width: "140px",
    className: "text-center",
  },
  {
    key: "BatchEndDate",
    header: "Batch End Date",
    width: "140px",
    className: "text-center",
  },
  {
    key: "Admitted",
    header: "Admitted",
    width: "100px",
    className: "text-center",
  },
  {
    key: "Approved",
    header: "Approved",
    width: "100px",
    className: "text-center",
  },
  {
    key: "Examinee",
    header: "Examinee",
    width: "100px",
    className: "text-center",
  },
  {
    key: "BatchStatusName",
    header: "Batch Status",
    width: "150px",
    className: "text-center",
  },
];

// BatchID arrives as an HTML anchor string; keep the plain number.
const stripHtml = (html) =>
  String(html ?? "")
    .replace(/<[^>]*>/g, "")
    .trim();

// Keeps "--" / empty as "--", formats real dates as dd/mm/yyyy,
// and returns the original text if it isn't a parsable date.
const formatDate = (value) => {
  if (!value || String(value).trim() === "--") return "--";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("en-GB");
};

const AttendanceReport = () => {
  const [batches, setBatches] = useState([]);
  const { startLoading, stopLoading } = useLoading();
  const { userInfo } = useAuth();
  const { color } = useContext(ThemeContext);

  // If UserTypeID isn't available on userInfo, this check is skipped,
  // so confirm the field name in your AuthContext.
  const userType = Number(userInfo?.UserTypeID);
  const isAuthorized =
    userInfo?.UserTypeID === undefined || ALLOWED_USER_TYPES.includes(userType);

  useEffect(() => {
    if (userInfo?.UserLoginID && isAuthorized) fetchBatches();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userInfo?.UserLoginID, isAuthorized]);

  const fetchBatches = async () => {
    try {
      startLoading();

      const userLoginID = userInfo?.UserLoginID;
      if (!userLoginID) {
        throw new Error("User login ID not found");
      }

      // 1) Get Institute ID
      const instituteResponse = await agent.get(
        `${GetInstituteIDByInstituteCode}?InstituteCode=${encodeURIComponent(userLoginID)}`,
      );
      const instituteData = instituteResponse.data;

      if (instituteData?.Status !== "Success" || !instituteData?.Data) {
        throw new Error(
          instituteData?.Message || "Failed to retrieve Institute ID",
        );
      }
      const instituteId = instituteData.Data;

      // 2) Get batches for attendance
      const batchesResponse = await agent.get(
        `${batchesforattendance}?instituteId=${encodeURIComponent(instituteId)}`,
      );
      const batchesData = batchesResponse.data;

      if (
        batchesData?.Status === "Success" &&
        Array.isArray(batchesData.Data)
      ) {
        setBatches(
          batchesData.Data.map((b, i) => ({
            ...b,
            SrNo: i + 1,
            BatchID: stripHtml(b.BatchID),
            BatchStartDate: formatDate(b.BatchStartDate),
            BatchEndDate: formatDate(b.BatchEndDate),
          })),
        );
      } else {
        setBatches([]);
      }
    } catch (err) {
      SwalHelper.error("Error", err.response?.data?.Message || err.message);
      setBatches([]);
    } finally {
      stopLoading();
    }
  };

  const renderCell = (item, column) => {
    if (column.key === "BatchID") {
      // Old ASPX link was AttendanceReportDetails.aspx?P1=<BatchID>&P2=<SubjectType>.
      // These param names MUST match what AttendanceReportDetails.jsx reads.
      return (
        <Link
          to={`${BATCH_DETAILS_ROUTE}?BatchID=${encodeURIComponent(item.BatchID)}&SubjectType=${encodeURIComponent(item.SubjectTypeExamName ?? "")}`}
          className="inline-block bg-cyan-500 text-white px-3 py-1 rounded text-xs font-medium hover:bg-cyan-600"
        >
          {item.BatchID}
        </Link>
      );
    }
    return undefined;
  };

  if (!isAuthorized) {
    return (
      <div className="w-full p-4 text-center text-red-600 font-medium">
        You are not authorized to view this page.
      </div>
    );
  }

  return (
    <div className="w-full p-4">
      <fieldset className="rounded-lg border border-gray-300 bg-white shadow-lg">
        <legend
          className={`flex ${color} items-center gap-2 text-base font-semibold text-white border-2 border-gray-300 px-3 py-1.5 rounded-md ml-4`}
        >
          <span className="text-lg">☰</span>
          <span>Attendance Report / Seating Arrangement</span>
        </legend>

        <div className="px-4 pb-3 pt-3">
          <FilteredTableComponent
            data={batches}
            columns={columns}
            renderCell={renderCell}
            filterColumns={[
              "InstituteCode",
              "SubjectTypeExamName",
              "BatchID",
              "CourseName",
              "ExamType",
              "BatchStatusName",
            ]}
            exportFileName="attendance_report"
            emptyStateMessage="No Batches Available"
            emptyStateSubMessage="There are no batches available for attendance report and seating arrangement at this time."
          />
        </div>
      </fieldset>
    </div>
  );
};

export default AttendanceReport;
