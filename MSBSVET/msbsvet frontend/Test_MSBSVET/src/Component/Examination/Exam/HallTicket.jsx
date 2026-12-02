import React, { useState, useEffect, useContext } from "react";
import { Link } from "react-router-dom";
import {
  GetInstituteIDByInstituteCode,
  batchesforhallticket,
} from "../../../Endpoints_All/Examination/Exam";
import { useAuth } from "../../../Hooks/AuthContext";
import agent from "../../../lib/api/agent";
import FilteredTableComponent from "../../../Component/formcomponent/FilteredTableComponent";
import { ThemeContext } from "../../../Component/Context/ThemeContext";
// TODO: adjust this path to wherever SwalHelper lives in your project
import { SwalHelper } from "../../../utils/swalHelper";

// TODO: set this to your React route for the hall-ticket batch details page
const BATCH_DETAILS_ROUTE = "/Exam/HallTicketBatchDetails";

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
    className: "text-center",
  },
];

// BatchID may arrive as an HTML anchor string (<a ...>1159947411001</a>).
// Keep a plain number for the link, search, filter and export.
const stripHtml = (html) =>
  String(html ?? "")
    .replace(/<[^>]*>/g, "")
    .trim();

const HallTicket = () => {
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

      // 2) Get batches for hall ticket
      const batchesResponse = await agent.get(
        `${batchesforhallticket}?instituteId=${instituteId}`,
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
          to={`${BATCH_DETAILS_ROUTE}?P1=${item.BatchID}`}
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
          <span>Hall Ticket</span>
        </legend>

        <div className="px-4 pb-3 pt-3">
          {/* Pass `batches` directly (a stable state reference). */}
          <FilteredTableComponent
            data={batches}
            columns={columns}
            loading={loading}
            renderCell={renderCell}
            filterColumns={["CourseName", "ExamType", "BatchStatusName"]}
            exportFileName="hall_ticket"
            emptyStateMessage="No Batches Available"
            emptyStateSubMessage="There are no batches available for hall ticket generation at this time."
          />
        </div>
      </fieldset>
    </div>
  );
};

export default HallTicket;

// import React, { useEffect, useState } from 'react';
// import agent from '../../../lib/api/agent';
// import { AccountPassword, generateToken } from '../../../Endpoints_All/Account/authentication';
// import { ASPXbaseURL } from '../../../Endpoints_All/Config/baseConfig';
// import { getAccessToken } from '../../../lib/api/authService';

// const ExamFees = () => {
//     const [status, setStatus] = useState('Initializing...');
//     const [error, setError] = useState(null);

//     useEffect(() => {
//         const handleRedirect = async () => {
//             try {
//                 //// Step 1: Get user info from sessionStorage
//                 //setStatus('Retrieving user information...');
//                 //const userInfoAll = JSON.parse(sessionStorage.getItem("userInfoAll")) || {};
//                 //const userID = userInfoAll.UserID;
//                 //const userLoginID = userInfoAll.UserLoginID;

//                 //if (!userID || !userLoginID) {
//                 //    throw new Error('User information not found in session storage');
//                 //}

//                 //// Step 2: Get password from API
//                 //setStatus('Fetching user credentials...');
//                 //const passwordResponse = await agent.get(
//                 //    `${AccountPassword}/${userID}`
//                 //);
//                 //const password = passwordResponse.data?.Password;

//                 //if (!password) {
//                 //    throw new Error('Failed to retrieve password');
//                 //}

//                 //// Step 3: Generate token
//                 //setStatus('Generating authentication token...');
//                 //const tokenResponse = await agent.get(
//                 //    generateToken,
//                 //    {
//                 //        params: {
//                 //            userLoginId: userLoginID,
//                 //            password: password
//                 //        }
//                 //    }
//                 //);

//                 //const token = tokenResponse.data.token || tokenResponse.data;
//                 const token = getAccessToken();

//                 if (!token) {
//                     throw new Error('Failed to generate token');
//                 }

//                 // Step 4: Redirect to the target URL with token
//                 setStatus('Redirecting to application...');
//                 const targetUrl = `${ASPXbaseURL}/Exam/HallTicket.aspx?token=${token}`;

//                 // Redirect to the URL with token as query parameter
//                 window.location.href = targetUrl;

//             } catch (err) {
//                 console.error('Redirect error:', err);
//                 setError(err.message || 'An error occurred during redirect');
//                 setStatus('Error occurred');
//             }
//         };

//         handleRedirect();
//     }, []); // Empty dependency array ensures this runs once on mount

//     return (
//         <div style={styles.container}>
//             <div style={styles.card}>
//                 <div style={styles.spinner}></div>
//                 <h2 style={styles.title}>Redirecting...</h2>
//                 <p style={styles.status}>{status}</p>
//                 {error && (
//                     <div style={styles.errorContainer}>
//                         <p style={styles.errorText}>Error: {error}</p>
//                         <button
//                             style={styles.retryButton}
//                             onClick={() => window.location.reload()}
//                         >
//                             Retry
//                         </button>
//                     </div>
//                 )}
//             </div>
//         </div>
//     );
// };

// // Inline styles for the redirect page
// const styles = {
//     container: {
//         display: 'flex',
//         justifyContent: 'center',
//         alignItems: 'center',
//         minHeight: '100vh',
//         backgroundColor: '#f5f5f5',
//         fontFamily: 'Arial, sans-serif'
//     },
//     card: {
//         backgroundColor: 'white',
//         padding: '40px',
//         borderRadius: '8px',
//         boxShadow: '0 2px 10px rgba(0,0,0,0.1)',
//         textAlign: 'center',
//         maxWidth: '400px',
//         width: '100%'
//     },
//     spinner: {
//         border: '4px solid #f3f3f3',
//         borderTop: '4px solid #3498db',
//         borderRadius: '50%',
//         width: '50px',
//         height: '50px',
//         animation: 'spin 1s linear infinite',
//         margin: '0 auto 20px'
//     },
//     title: {
//         color: '#333',
//         marginBottom: '10px',
//         fontSize: '24px'
//     },
//     status: {
//         color: '#666',
//         fontSize: '16px',
//         marginTop: '10px'
//     },
//     errorContainer: {
//         marginTop: '20px',
//         padding: '15px',
//         backgroundColor: '#fee',
//         borderRadius: '4px'
//     },
//     errorText: {
//         color: '#c33',
//         margin: '0 0 10px 0'
//     },
//     retryButton: {
//         backgroundColor: '#3498db',
//         color: 'white',
//         border: 'none',
//         padding: '10px 20px',
//         borderRadius: '4px',
//         cursor: 'pointer',
//         fontSize: '14px',
//         transition: 'background-color 0.3s'
//     }
// };

// // Add CSS for spinner animation
// const styleSheet = document.createElement("style");
// styleSheet.textContent = `
//     @keyframes spin {
//         0% { transform: rotate(0deg); }
//         100% { transform: rotate(360deg); }
//     }
// `;
// document.head.appendChild(styleSheet);

// export default ExamFees;

// import RedirectToOld from "../../formcomponent/RedirectToOld";
// const ExamFees = () =>{
//     return <RedirectToOld targetPath="/Exam/HallTicket.aspx" />;
// }

// export default ExamFees;
