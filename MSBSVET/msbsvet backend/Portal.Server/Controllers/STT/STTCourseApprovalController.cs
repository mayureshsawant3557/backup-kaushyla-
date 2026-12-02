using Microsoft.AspNetCore.Mvc;
using Portal.Business;
using Portal.Business.Worker.Utility;
using Portal.Entities.ResponseBody;
using System.Data;

namespace Portal.Server.Controllers.STT
{
    [Route("api/[controller]")]
    [ApiController]
    public class STTCourseApprovalController : ControllerBase
    {
        private readonly ISTTCourseApproval _service;

        public STTCourseApprovalController(ISTTCourseApproval service)
        {
            _service = service;
        }
        [HttpGet("course-approval-list")]
        public IActionResult GetShortTermCourseApprovalList(
    [FromQuery] long? instituteId,
    [FromQuery] int? courseId,
    [FromQuery] int? isApproved,
    [FromQuery] int pageNumber = 1,
    [FromQuery] int pageSize = 10)
        {
            try
            {
                long effectiveInstituteId =
                    instituteId.HasValue && instituteId.Value > 0
                        ? instituteId.Value
                        : 0;

                int effectiveCourseId =
                    courseId.HasValue && courseId.Value > 0
                        ? courseId.Value
                        : 0;

                if (isApproved.HasValue &&
                    isApproved.Value != 0 &&
                    isApproved.Value != 1 && isApproved.Value != 2)
                {
                    return BadRequest(
                        ApiResponse<string>.ErrorResponse(
                            "IsApproved must be 0, 1, or 2.",
                            400));
                }

                if (pageNumber < 1 || pageSize < 1 || pageSize > 100)
                {
                    return BadRequest(
                        ApiResponse<string>.ErrorResponse(
                            "Invalid pagination parameters.",
                            400));
                }

                var result = _service.GetShortTermCourseApprovalList(
                    effectiveInstituteId,
                    effectiveCourseId,
                    isApproved,
                    pageNumber,
                    pageSize);

                return Ok(
                    ApiResponse<DataTable>.SuccessResponse(
                        result,
                        "Course approval list retrieved successfully.",
                        200));
            }
            catch (Exception ex)
            {
                return StatusCode(
                    500,
                    ApiResponse<string>.ErrorResponse(
                        $"Internal server error: {ex.Message}",
                        500));
            }
        }

        [HttpPost("save-approve-courses")]
        public IActionResult SaveApproveShortTermProposedCoursesBulk(
    [FromBody] SaveApproveShortTermProposedCoursesRequest request)
        {
            try
            {
                if (request == null ||
                    string.IsNullOrWhiteSpace(request.ApprovalJson))
                {
                    return BadRequest(
                        ApiResponse<string>.ErrorResponse(
                            "Approval data is required.",
                            400));
                }

                if (string.IsNullOrWhiteSpace(request.ApprovedBy))
                {
                    return BadRequest(
                        ApiResponse<string>.ErrorResponse(
                            "ApprovedBy is required.",
                            400));
                }

                if (string.IsNullOrWhiteSpace(request.CreatedByIPAddress))
                {
                    return BadRequest(
                        ApiResponse<string>.ErrorResponse(
                            "CreatedByIPAddress is required.",
                            400));
                }

                var result = _service.SaveApproveShortTermProposedCoursesBulk(
                    request.ApprovalJson,
                    request.ApprovedBy,
                    request.CreatedByIPAddress);

                if (result == null || result.Rows.Count == 0)
                {
                    return StatusCode(
                        500,
                        ApiResponse<string>.ErrorResponse(
                            "No result was returned while saving course approvals.",
                            500));
                }

                if (!result.Columns.Contains("Success"))
                {
                    return StatusCode(
                        500,
                        ApiResponse<string>.ErrorResponse(
                            "The stored procedure returned an unexpected result.",
                            500));
                }

                bool success = Convert.ToBoolean(result.Rows[0]["Success"]);

                string message = result.Columns.Contains("Message")
                    ? Convert.ToString(result.Rows[0]["Message"])
                        ?? "Course approval operation completed."
                    : "Course approval operation completed.";

                if (!success)
                {
                    return BadRequest(
                        ApiResponse<string>.ErrorResponse(message, 400));
                }

                return Ok(
                    ApiResponse<DataTable>.SuccessResponse(
                        result,
                        message,
                        200));
            }
            catch (Exception ex)
            {
                CommonHelper.SaveException(
                    ex.ToString(),
                    "STT_ApproveShortTermProposedCourses_Bulk_Controller");

                return StatusCode(
                    500,
                    ApiResponse<string>.ErrorResponse(
                        "An internal server error occurred while saving course approvals.",
                        500));
            }
        }

    }
}

public class SaveApproveShortTermProposedCoursesRequest
{
    public string ApprovalJson { get; set; } = string.Empty;

    public string ApprovedBy { get; set; } = string.Empty;

    public string CreatedByIPAddress { get; set; } = string.Empty;
}
