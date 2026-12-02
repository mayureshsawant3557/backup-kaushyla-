using Microsoft.AspNetCore.Http;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Portal.Entities.Attendence
{
    public class SaveCollegeHolidayRequest
    {
        public int collegeId  { get; set; }
        public DateTime holidayDate { get; set; }
        public string holidayName { get; set; }
        public string? holidayType { get; set; }
        public string? description { get; set; }
        public int? collegeHolidayId { get; set; }
        public string modifiedBy { get; set; }
    }

    public class RemoveCollegeHolidayRequest
    {
        public int collegeId { get; set; }
        public bool isCommonHoliday { get; set; }
        public int? commonHolidayId { get; set; }
        public int? collegeHolidayId { get; set; }
        public string modifiedBy { get; set; }
    }

    public class SaveCollegeWeekOffExceptionRequest
    {
        public int collegeId { get; set; }
        public byte dayOfWeek { get; set; }
        public byte? weekOccurrence { get; set; }
        public bool isWeekOff { get; set; }
        public DateTime effectiveFrom { get; set; }
        public DateTime? effectiveTo { get; set; }
        public string? modifiedBy { get; set; }
        public int? exceptionId { get; set; }
    }
}
