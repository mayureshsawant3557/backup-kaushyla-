using Portal.Entities;
using Portal.Entities.UnauthorizedInstitute;
using System;
using System.Collections.Generic;
using System.Data;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Xml.Serialization;
using Portal.Entities.UnauthorizedInstitute;

namespace Portal.Data
{
    public partial class Repository
    {
        public DataSet GetUnauthorizedInstituteDetails(string ComplaintNo)
        {
            var param = new Dictionary<string, object>();

            param.Add("@ComplaintNo", ComplaintNo); 

            return _dbAccess.GetDataSet("Institute_GetUnauthorizedRegisterComplaint", param);
        }

        public DataSet SearchUnauthorizedComplaint(SearchComplaintEntity entity)
        {
            var param = new Dictionary<string, object>();

            param.Add("@ComplaintNo", string.IsNullOrWhiteSpace(entity.ComplaintNo) ? (object)DBNull.Value : entity.ComplaintNo.Trim());
            param.Add("@ComplaintDate", entity.ComplaintDate.HasValue ? (object)entity.ComplaintDate.Value.Date : DBNull.Value);
            param.Add("@RegionID", entity.RegionID);
            param.Add("@DistrictID", entity.DistrictID);
            param.Add("@TalukaID", entity.TalukaID);

            return _dbAccess.GetDataSet("Institute_SearchUnauthorizedRegisterComplaint", param);
        }

        public DataSet UpdateUnauthorizedComplaintStatus(UpdateComplaintStatusEntity entity)
        {
            var param = new Dictionary<string, object>();

            param.Add("@ComplaintNo", entity.ComplaintNo);
            param.Add("@ApproveRejectFlag", entity.ApproveRejectFlag);
            param.Add("@RejectResponse", string.IsNullOrWhiteSpace(entity.RejectResponse)
                ? (object)DBNull.Value
                : entity.RejectResponse.Trim());
            param.Add("@UserLoginID", entity.UserLoginID.Trim());
            param.Add("@IPAddress", entity.IPAddress ?? string.Empty);

            return _dbAccess.GetDataSet("Institute_UpdateUnauthorizedComplaintStatus", param);
        }

        //public DataSet GetUnauthorizedComplaintCounts()
        //{
        //    var param = new Dictionary<string, object>();   // procedure takes no parameters

        //    return _dbAccess.GetDataSet("Institute_GetUnauthorizedComplaintCounts", param);
        //}

    }
}
