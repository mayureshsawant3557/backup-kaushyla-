import { baseURL } from "../config/baseConfig";


export const GetUnauthorizedRegisterComplaint = `${baseURL}/api/UnauthorizedInstitute/SearchUnauthorizedComplaint`;

export const GetUnauthorizedInstituteDetails = `${baseURL}/api/UnauthorizedInstitute/GetUnauthorizedInstituteDetails`;

export const UpdateUnauthorizedComplaintStatus = `${baseURL}/api/UnauthorizedInstitute/UpdateUnauthorizedComplaintStatus`;

export const GetUnauthorizedComplaintCounts = `${baseURL}/api/UnauthorizedInstitute/GetUnauthorizedComplaintCounts`;