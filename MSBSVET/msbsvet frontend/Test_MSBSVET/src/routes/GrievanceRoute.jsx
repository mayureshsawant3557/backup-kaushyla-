import { Routes, Route } from "react-router-dom";
import PaddedLayout from "../Component/Context/ReactComponent";
import GrievanceHome from "../pages/Grievance/GrievanceHome";
import PendingGrievanceList from "../pages/Grievance/PendingGrievanceList";
import RepliedGrievanceList from "../pages/Grievance/RepliedGrievanceList";

import GrievanceReply from "../pages/Grievance/ReplyGrievance";

function GrievanceRoutes() {
  return (
    <Routes>
      <Route
        path="GrievanceHome"
        element={<PaddedLayout><GrievanceHome /></PaddedLayout>}
      />
      <Route
        path="PendingGrievanceList"
        element={<PaddedLayout><PendingGrievanceList /></PaddedLayout>}
      />
      <Route
        path="RepliedGrievanceList"
        element={<PaddedLayout><RepliedGrievanceList /></PaddedLayout>}
      />
      <Route
        path="ReplyGrievance"
        element={<PaddedLayout><GrievanceReply /></PaddedLayout>}
      />
    </Routes>
  );
}

export default GrievanceRoutes;