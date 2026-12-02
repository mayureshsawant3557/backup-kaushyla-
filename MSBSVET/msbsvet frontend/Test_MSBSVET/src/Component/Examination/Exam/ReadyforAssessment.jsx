import React, { useState, useEffect, useContext } from "react";
import { Link } from "react-router-dom";
import {
  GetInstituteIDByInstituteCode,
  batchesforassessment,
} from "../../../Endpoints_All/Examination/Exam";
import { useAuth } from "../../../Hooks/AuthContext";
import agent from "../../../lib/api/agent";
import FilteredTableComponent from "../../../Component/formcomponent/FilteredTableComponent";
import { ThemeContext } from "../../../Component/Context/ThemeContext";
// TODO: adjust this path to wherever SwalHelper lives in your project
import { SwalHelper } from "../../../utils/swalHelper";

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
    width: "140px",
    className: "text-center",
  },
  {
    key: "BatchStartDate",
    header: "Batch Start Date",
    width: "150px",
    className: "text-center",
  },
  {
    key: "BatchEndDate",
    header: "Batch End Date",
    width: "150px",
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
    className: "text-center font-semibold",
  },
];

// The API returns BatchID as an HTML string (<a ...>1159947411001</a>).
// Keep a plain number for the link, search, filter and export.
const stripHtml = (html) =>
  String(html ?? "")
    .replace(/<[^>]*>/g, "")
    .trim();

const ReadyforAssessment = () => {
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const { userInfo } = useAuth();
  const { color } = useContext(ThemeContext);

  useEffect(() => {
    if (userInfo?.UserLoginID) fetchBatches();
  }, [userInfo?.UserLoginID]);

  const fetchBatches = async () => {
    try {
      setLoading(true);

      const userLoginID = userInfo?.UserLoginID;
      if (!userLoginID) {
        throw new Error("User login ID not found in session storage");
      }

      // 1) Get Institute ID
      const instituteResponse = await agent.get(
        `${GetInstituteIDByInstituteCode}?InstituteCode=${userLoginID}`,
      );
      const instituteData = instituteResponse.data;

      if (instituteData?.Status !== "Success" || !instituteData?.Data) {
        throw new Error(
          instituteData?.Message || "Failed to retrieve Institute ID",
        );
      }
      const instituteId = instituteData.Data;

      // 2) Get batches
      const batchesResponse = await agent.get(
        `${batchesforassessment}?instituteId=${instituteId}`,
      );
      const batchesData = batchesResponse.data;

      if (
        batchesData?.Status === "Success" &&
        Array.isArray(batchesData.Data)
      ) {
        setBatches(
          batchesData.Data.map((b) => ({
            ...b,
            BatchID: stripHtml(b.BatchID),
          })),
        );
      } else {
        setBatches([]);
      }
    } catch (err) {
      SwalHelper.error("Error", err.response?.data?.Message || err.message);
      setBatches([]);
    } finally {
      setLoading(false);
    }
  };

  // Custom cell rendering (return undefined to fall back to the default)
  const renderCell = (item, column) => {
    if (column.key === "BatchID") {
      return (
        <Link
          to={`/Exam/ReadyforAssessmentBatchDetails?P1=${item.BatchID}`}
          className="inline-block bg-cyan-500 text-white px-3 py-1 rounded text-xs font-medium hover:bg-cyan-600"
        >
          {item.BatchID}
        </Link>
      );
    }
    return undefined;
  };

  return (
    <div className="w-full p-4">
      <fieldset className="rounded-lg border border-gray-300 bg-white shadow-lg">
        <legend
          className={`flex ${color} items-center gap-2 text-base font-semibold text-white border-2 border-gray-300 px-3 py-1.5 rounded-md ml-4`}
        >
          <span className="text-lg">☰</span>
          <span>Ready for Assessment</span>
        </legend>

        <div className="px-4 pb-3 pt-3">
          {/* Pass `batches` directly (a stable state reference). */}
          <FilteredTableComponent
            data={batches}
            columns={columns}
            loading={loading}
            renderCell={renderCell}
            filterColumns={["CourseName", "ExamType", "BatchStatus"]}
            exportFileName="ready_for_assessment"
            emptyStateMessage="No Batches Available"
            emptyStateSubMessage="There are no batches ready for assessment at this time."
          />
        </div>
      </fieldset>
    </div>
  );
};

export default ReadyforAssessment;
