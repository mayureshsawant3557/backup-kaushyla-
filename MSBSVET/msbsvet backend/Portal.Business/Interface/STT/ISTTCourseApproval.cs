using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Portal.Business
{
    public interface ISTTCourseApproval
    {
        DataTable GetShortTermCourseApprovalList(
    long instituteId,
    int courseId,
    int? isApproved,
    int pageNumber,
    int pageSize);

        DataTable? SaveApproveShortTermProposedCoursesBulk(
    string approvalJson,
    string approvedBy,
    string createdByIPAddress);

    }
}
