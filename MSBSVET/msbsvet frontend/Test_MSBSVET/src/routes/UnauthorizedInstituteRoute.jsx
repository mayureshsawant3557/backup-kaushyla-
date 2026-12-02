// UnauthorizedInstituteRoute.jsx - Routes for Unauthorized Institute (complainant) users
import { Routes, Route, Navigate } from "react-router-dom";
import PaddedLayout from "../Component/Context/ReactComponent";
import ComplaintDetails from "../Component/UnauthorizedInstitute/ComplaintDetails";

function UnauthorizedInstituteRoutes({ userLoginId }) {
  return (
    <Routes>
      {/* /UnauthorizedInstitute -> /UnauthorizedInstitute/ComplaintDetails */}
      <Route index element={<Navigate to="ComplaintDetails" replace />} />

      <Route
        path="ComplaintDetails"
        element={
          <PaddedLayout>
            <ComplaintDetails complaintNo={userLoginId} />
          </PaddedLayout>
        }
      />
    </Routes>
  );
}

export default UnauthorizedInstituteRoutes;