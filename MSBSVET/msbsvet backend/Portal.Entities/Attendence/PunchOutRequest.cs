using Microsoft.AspNetCore.Http;
using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Portal.Entities.Attendance
{
    public class PunchOutRequest
    {
        [Required(ErrorMessage = "Latitude is required")]
        [Range(-90, 90, ErrorMessage = "Latitude must be between -90 and 90")]
        public double Latitude { get; set; }

        [Required(ErrorMessage = "Longitude is required")]
        [Range(-180, 180, ErrorMessage = "Longitude must be between -180 and 180")]
        public double Longitude { get; set; }

        [StringLength(1000, ErrorMessage = "Work summary cannot exceed 1000 characters")]
        public string WorkSummary { get; set; }

        [StringLength(500, ErrorMessage = "Remark cannot exceed 500 characters")]
        public string Remark { get; set; }

        public IFormFile? Selfie { get; set; }

        public Int64 CollegeId { get; set; }

        public Int64? CourseId { get; set; }
    }
}
