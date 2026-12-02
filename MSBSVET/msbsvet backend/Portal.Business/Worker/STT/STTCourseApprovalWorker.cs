using Portal.Business.Worker.Utility;
using Portal.Data;
using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Portal.Business;

public  class STTCourseApprovalWorker :ISTTCourseApproval
{

    private readonly Repository objData;
    //Inject Repository via Constructor 
    public STTCourseApprovalWorker(Repository repository)
    {
        objData = repository ?? throw new ArgumentNullException(nameof(repository));
    }
    public DataTable GetShortTermCourseApprovalList(
    long instituteId,
    int courseId,
    int? isApproved,
    int pageNumber,
    int pageSize)
    {
        DataTable dt = null;

        try
        {
            dt = objData.GetShortTermCourseApprovalList(
                instituteId,
                courseId,
                isApproved,
                pageNumber,
                pageSize);
        }
        catch (Exception ex)
        {
            CommonHelper.SaveException(
                ex.Message,
                "STT_GetShortTermCourseApprovalList");
        }

        return dt;
    }

    public DataTable? SaveApproveShortTermProposedCoursesBulk(
    string approvalJson,
    string approvedBy,
    string createdByIPAddress)
    {
        DataTable? dt = null;

        try
        {
            dt = objData.SaveApproveShortTermProposedCoursesBulk(
                approvalJson,
                approvedBy,
                createdByIPAddress);
        }
        catch (Exception ex)
        {
            CommonHelper.SaveException(
                ex.ToString(),
                "STT_ApproveShortTermProposedCourses_Bulk");
        }

        return dt;
    }
}
