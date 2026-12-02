using Portal.Entities;
using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Xml.Linq;

namespace Portal.Data 
{
    public partial class Repository
    {


        public DataTable? GetShortTermCourseApprovalList(
     long instituteId,
     int courseId,
     int? isApproved,
     int pageNumber,
     int pageSize)
        {
            var parms = new Dictionary<string, object>
{
    { "@InstituteId", instituteId },
    { "@CourseId", courseId },
    { "@IsApproved", (object?)isApproved ?? DBNull.Value },
    { "@PageNumber", pageNumber },
    { "@PageSize", pageSize },
    { "@IsEditAllowed", 0 },
    { "@IsDeleteAllowed", 0 }
};
            return _dbAccess.GetDataTable(
         "STT_GetShortTermCourseApprovalList",
         parms);


        }

        public DataTable? SaveApproveShortTermProposedCoursesBulk(
    string approvalJson,
    string approvedBy,
    string createdByIPAddress)
        {
            var parms = new Dictionary<string, object>
    {
        { "@ApprovalJSON", approvalJson },
        { "@ApprovedBy", approvedBy },
        { "@CreatedByIPAddress", createdByIPAddress }
    };

            return _dbAccess.GetDataTable(
                "STT_ApproveShortTermProposedCourses_Bulk",
                parms);
        }


    }
}
