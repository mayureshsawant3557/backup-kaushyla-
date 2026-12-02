using Portal.Entities;
using Portal.Entities.Registration;
using Portal.Entities.UnauthorizedInstitute;
using System.Data;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Portal.Business.Interface.UnauthorizedInstitute
{
    public interface IUnauthorizedInstitute
    {
        //RegisterComplaintEntity GetUnauthorizedInstituteDetails(string ComplaintNo);

        DataSet GetUnauthorizedInstituteDetails(string ComplaintNo);

        ComplaintStatusResultEntity UpdateUnauthorizedComplaintStatus(UpdateComplaintStatusEntity entity);
        List<ComplaintListEntity> SearchUnauthorizedComplaint(SearchComplaintEntity entity);

        //DataSet GetUnauthorizedComplaintCounts();
    }
}
