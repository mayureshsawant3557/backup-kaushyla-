using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Portal.Entities.UnauthorizedInstitute
{
    public class SearchComplaintEntity
    {
        public string? ComplaintNo { get; set; }
        public DateTime? ComplaintDate { get; set; }
        public int RegionID { get; set; }
        public int DistrictID { get; set; }
        public int TalukaID { get; set; }
    }

    public class ComplaintListEntity
    {
        public long UnauthorizedID { get; set; }
        public string ComplaintNo { get; set; }
        public DateTime? ComplaintDate { get; set; }
        public string FirstName { get; set; }
        public string MiddleName { get; set; }
        public string LastName { get; set; }
        public string Detailsofthecomplaint { get; set; }
        public List<ComplaintDocumentEntity> Documents { get; set; } = new List<ComplaintDocumentEntity>();
    }

    public class ComplaintDocumentEntity
    {
        public long ID { get; set; }
        public long UnauthorizedID { get; set; }
        public string DocumentName { get; set; }
        public string DocumentUrl { get; set; }
    }

    public class UpdateComplaintStatusEntity
    {
        public string ComplaintNo { get; set; }
        public string ApproveRejectFlag { get; set; }   // 'A' = Approve, 'R' = Reject
        public string? RejectResponse { get; set; }
        public string UserLoginID { get; set; }
        public string? IPAddress { get; set; }
    }

    public class ComplaintStatusResultEntity
    {
        public int Status { get; set; }
        public string Message { get; set; }
    }
}
