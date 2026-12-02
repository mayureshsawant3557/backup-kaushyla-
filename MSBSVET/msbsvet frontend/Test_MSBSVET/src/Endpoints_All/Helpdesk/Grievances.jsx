import { baseURL } from "../config/baseConfig";

// ---------- Grievance / Helpdesk APIs ----------
export const GetGrievanceDashboard = `${baseURL}/api/Grievance/GetGrievanceDashboard`; // params: UserTypeID, UserLoginID


export const GetPendingGrievanceList = `${baseURL}/api/Grievance/GetPendingGrievanceList`;
export const GetRepliedGrievanceList = `${baseURL}/api/Grievance/GetRepliedGrievanceList`;

export const CheckGrievanceStatus = `${baseURL}/api/Grievance/CheckGrievanceStatus`;
export const ReplyGrievance = `${baseURL}/api/Grievance/ReplyGrievance`;