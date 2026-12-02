using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Portal.Business.Interface.UnauthorizedInstitute;
using Portal.Business.Worker.Utility;
using Portal.Entities.ResponseBody;
using Portal.Entities.UnauthorizedInstitute;
using System.Data;

namespace Portal.Server.Controllers.UnauthorizedInstitute
{
    [Route("api/[controller]")]
    [ApiController]
    public class UnauthorizedInstituteController : ControllerBase
    {
        private readonly IUnauthorizedInstitute _unauthorizedWorker;

        public UnauthorizedInstituteController(IUnauthorizedInstitute unauthorizedWorker)
        {
            _unauthorizedWorker = unauthorizedWorker;
        }

        [HttpGet]
        [Route("SearchUnauthorizedComplaint")]
        public IActionResult SearchUnauthorizedComplaint([FromQuery] SearchComplaintEntity entity)
        {
            if (entity == null)
                return BadRequest(ApiResponse<string>.ErrorResponse("Invalid input"));

            try
            {
                var result = _unauthorizedWorker.SearchUnauthorizedComplaint(entity);

                return Ok(ApiResponse<List<ComplaintListEntity>>.SuccessResponse(
                    result,
                    result.Count > 0 ? "Complaints fetched successfully." : "No complaints found."));
            }
            catch (Exception ex)
            {
                return StatusCode(500, ApiResponse<object>.ErrorResponse($"An error occurred: {ex.Message}", 500));
            }
        }

        [HttpGet]
        [Route("GetUnauthorizedInstituteDetails")]
        
        public IActionResult GetUnauthorizedInstituteDetails([FromQuery] string? complaintNo)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(complaintNo))
                    return BadRequest(ApiResponse<object>.ErrorResponse("Complaint number is missing.", 400));

                var result = _unauthorizedWorker.GetUnauthorizedInstituteDetails(complaintNo.Trim());

                if (result == null || result.Tables.Count == 0 || result.Tables[0].Rows.Count == 0)
                    return NotFound(ApiResponse<object>.ErrorResponse("Complaint not found.", 404));

                return Ok(ApiResponse<DataSet>.SuccessResponse(result, "Complaint details retrieved successfully."));
            }
            catch (Exception ex)
            {
                CommonHelper.SaveException(ex.Message, "GetUnauthorizedInstituteDetails");
                return StatusCode(500, ApiResponse<object>.ErrorResponse($"An error occurred: {ex.Message}", 500));
            }
        }

        [HttpPost("UpdateUnauthorizedComplaintStatus")]
        public IActionResult UpdateUnauthorizedComplaintStatus([FromBody] UpdateComplaintStatusEntity entity)
        {
            if (entity == null)
                return BadRequest(ApiResponse<object>.ErrorResponse("Input data is missing.", 400));

            try
            {
                if (string.IsNullOrWhiteSpace(entity.ComplaintNo) || entity.ComplaintNo.Trim().Length > 20)
                    return BadRequest(ApiResponse<object>.ErrorResponse("A valid complaint number is required.", 400));

                entity.ComplaintNo = entity.ComplaintNo.Trim();
                entity.ApproveRejectFlag = (entity.ApproveRejectFlag ?? "").Trim().ToUpperInvariant();

                if (entity.ApproveRejectFlag != "A" && entity.ApproveRejectFlag != "R")
                    return BadRequest(ApiResponse<object>.ErrorResponse("Use A for Approve or R for Reject.", 400));

                if (entity.ApproveRejectFlag == "R" && string.IsNullOrWhiteSpace(entity.RejectResponse))
                    return BadRequest(ApiResponse<object>.ErrorResponse("Reject response is required when rejecting a complaint.", 400));

                if (string.IsNullOrWhiteSpace(entity.UserLoginID) || entity.UserLoginID.Trim().Length > 50)
                    return BadRequest(ApiResponse<object>.ErrorResponse("A valid user is required.", 400));

                entity.UserLoginID = entity.UserLoginID.Trim();

                // Use the server-side IP when the client did not send one
                if (string.IsNullOrWhiteSpace(entity.IPAddress))
                    entity.IPAddress = HttpContext.Connection.RemoteIpAddress?.ToString() ?? string.Empty;

                // Keep within the SP parameter size (VARCHAR(100))
                if (entity.IPAddress.Length > 100)
                    entity.IPAddress = entity.IPAddress.Substring(0, 100);

                var result = _unauthorizedWorker.UpdateUnauthorizedComplaintStatus(entity);

                if (result.Status != 1)
                    return BadRequest(ApiResponse<object>.ErrorResponse(result.Message, 400));

                return Ok(ApiResponse<ComplaintStatusResultEntity>.SuccessResponse(result, result.Message));
            }
            catch (Exception ex)
            {
                CommonHelper.SaveException(ex.Message, "UpdateUnauthorizedComplaintStatus");
                return StatusCode(500, ApiResponse<object>.ErrorResponse($"An error occurred: {ex.Message}", 500));
            }
        }


        //[HttpGet]
        //[Route("GetUnauthorizedComplaintCounts")]
        //public IActionResult GetUnauthorizedComplaintCounts()
        //{
        //    try
        //    {
        //        var result = _unauthorizedWorker.GetUnauthorizedComplaintCounts();

        //        if (result == null || result.Tables.Count == 0)
        //            return NotFound(ApiResponse<object>.ErrorResponse("Counts not found.", 404));

        //        return Ok(ApiResponse<DataSet>.SuccessResponse(result, "Complaint counts retrieved successfully."));
        //    }
        //    catch (Exception ex)
        //    {
        //        CommonHelper.SaveException(ex.Message, "GetUnauthorizedComplaintCounts");
        //        return StatusCode(500, ApiResponse<object>.ErrorResponse($"An error occurred: {ex.Message}", 500));
        //    }
        //}


    }
}
