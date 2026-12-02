using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Portal.Entities.Base
{
    public class ActivityAccessResult
    {
        public long UserID { get; set; }
        public string PageCode { get; set; } = string.Empty;
        public int IsAllowed { get; set; }
        public string ActivityStatus { get; set; } = string.Empty;
        public DateTime? StartDate { get; set; }
        public DateTime? EndDate { get; set; }
    }
}
