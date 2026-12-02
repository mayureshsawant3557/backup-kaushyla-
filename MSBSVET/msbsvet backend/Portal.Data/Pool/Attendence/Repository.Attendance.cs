using FirebaseAdmin.Messaging;
using Microsoft.Exchange.WebServices.Data;
using Newtonsoft.Json;
using Portal.Entities.Attendance;
using Portal.Entities.AttendanceDbResponse;
using Portal.Entities.Attendence;
using Portal.Entities.FirebaseNotification;
using System.Data;

namespace Portal.Data
{
    public partial class Repository
    {

        public DataTable GetAttendanceCalendar(Dictionary<string, object> parameters)
        {
            return _dbAccess.GetDataTable("Attendance_GetCalendar", parameters);
        }

        public DataTable GetWeeklyStatistics(Dictionary<string, object> parameters)
        {
            return _dbAccess.GetDataTable("Attendance_GetWeeklyStatistics", parameters);
        }

        public DbResponse<object> GetMonthlyStatistics(long userId, long collegeId, long? courseId, int? year, int? month)
        {
            try
            {
                var param = new Dictionary<string, object>
                {
                    {"@UserId", userId},
                    {"@CollegeID" , collegeId },
                    {"@CourseID" , courseId.HasValue ? courseId.Value : DBNull.Value },
                    {"@Year", year ?? DateTime.Now.Year},
                    {"@Month", month ?? DateTime.Now.Month}
                };

                DataTable dt = _dbAccess.GetDataTable("Attendance_GetMonthlyStatistics", param);

                if (dt == null || dt.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No attendance found."
                    };
                }

                return new DbResponse<object>
                {
                    Result = "Y",
                    Message = "Today's attendance fetched successfully.",
                    Data = DataTableToList(dt) // or map to an object if it's a single row
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"An error occurred while fetching today's attendance. {ex.Message}"
                };
            }
            
        }

        public DbResponse<FaceEncodingDto> getUserFaceEncoding(long userId)
        {
            try
            {
                var param = new Dictionary<string, object>
                {
                    ["@UserId"] = userId
                };

                DataTable dt = _dbAccess.GetDataTable("Attendance_GetUserFaceEncoding", param );

                if (dt == null || dt.Rows.Count == 0)
                {
                    return new DbResponse<FaceEncodingDto>
                    {
                        Result = "N",
                        Message = "No face enrollment found."
                    };
                }

                var row = dt.Rows[0];

                bool faceEnrolled = row["FaceEnrolled"] != DBNull.Value && Convert.ToBoolean(row["FaceEnrolled"]);
                string faceEncoding = row["FaceEncodingData"] == DBNull.Value
                        ? null
                        : row["FaceEncodingData"]?.ToString();
                string faceImageUrl = row["FaceImageUrl"] == DBNull.Value
                        ? null
                        : row["FaceImageUrl"]?.ToString();
                DateTime? enrollmentDate = row["EnrollmentDate"] == DBNull.Value
                        ? (DateTime?)null
                        : Convert.ToDateTime(row["EnrollmentDate"]);

                // Face is not properly enrolled
                if (!faceEnrolled || string.IsNullOrEmpty(faceEncoding))
                {
                    return new DbResponse<FaceEncodingDto>
                    {
                        Result = "N",
                        Message = !faceEnrolled
                            ? "Face is not enrolled."
                            : "Face encoding not found."
                    };
                }

                var data = new FaceEncodingDto
                {
                    FaceEnrolled = faceEnrolled,
                    FaceEncodingData = faceEncoding,
                    FaceImageUrl = faceImageUrl,
                    EnrollmentDate = enrollmentDate
                };

                return new DbResponse<FaceEncodingDto>
                {
                    Result = "Y",
                    Message = "Face encoding fetched successfully.",
                    Data = data
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<FaceEncodingDto>
                {
                    Result = "N",
                    Message = $"An error occurred while fetching face encoding. {ex.Message}"
                };
            }
        }

        public DbResponse<object> PunchIn(long userId, PunchInRequest request, string ipAddress, string filePath)
        {
            try
            {
                var param = new Dictionary<string, object>
                {
                    ["@UserId"] = userId,
                    ["@CollegeId"] = request.CollegeId,
                    ["@CourseId"] = request.CourseId ?? null,
                    ["@Latitude"] = request.Latitude,
                    ["@Longitude"] = request.Longitude,
                    ["@DailyPlan"] = request.DailyPlan ?? "",
                    ["@Remark"] = request.Remark ?? "",
                    ["@SelfieUrl"] = filePath ?? "", // Not storing selfie file
                    ["@IPAddress"] = ipAddress ?? "",
                    ["@FaceVerified"] = 1
                };

                DataTable dt = _dbAccess.GetDataTable("Attendance_PunchIn", param);
                if (dt == null || dt.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response received from punch-in."
                    };
                }

                var row = dt.Rows[0];

                // -----------------------------------------
                // Handle stored procedure failure
                // -----------------------------------------

                if (row.Table.Columns.Contains("Success") && row["Success"] != DBNull.Value && !Convert.ToBoolean(row["Success"]))
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = row.Table.Columns.Contains("Message") && row["Message"] != DBNull.Value
                                    ? row["Message"].ToString()
                                    : "Punch-in failed."
                    };
                }

                return new DbResponse<object>
                {
                    Result = "Y",
                    Message = "Punch-in successful.",
                    Data = DataTableToList(dt)
                }; 
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"An error occurred during punch-in. {ex.Message}"
                };
            }
        }

        public DbResponse<object> PunchOut(long userId, PunchOutRequest request, string ipAddress, string filePath)
        {
            try
            {
                var param = new Dictionary<string, object>
                {
                    ["@UserId"] = userId,
                    ["@CollegeId"] = request.CollegeId,
                    ["@CourseId"] = request.CourseId ?? null,
                    ["@Latitude"] = request.Latitude,
                    ["@Longitude"] = request.Longitude,
                    ["@WorkSummary"] = request.WorkSummary ?? "",
                    ["@Remark"] = request.Remark ?? "",
                    ["@SelfieUrl"] = filePath ?? "", // Not storing selfie file
                    ["@IPAddress"] = ipAddress ?? "",
                    ["@FaceVerified"] = 1
                };

                DataTable dt = _dbAccess.GetDataTable("Attendance_PunchOut", param);
                if (dt == null || dt.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response received from punch-out."
                    };
                }

                var row = dt.Rows[0];

                // -----------------------------------------
                // Handle stored procedure failure
                // -----------------------------------------

                if (row.Table.Columns.Contains("Success") && row["Success"] != DBNull.Value && !Convert.ToBoolean(row["Success"]))
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = row.Table.Columns.Contains("Message") && row["Message"] != DBNull.Value
                                    ? row["Message"].ToString()
                                    : "Punch-Out failed."
                    };
                }

                return new DbResponse<object>
                {
                    Result = "Y",
                    Message = "Punch-Out successful.",
                    Data = DataTableToList(dt)
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"An error occurred during punch-Out. {ex.Message}"
                };
            }
        }

        public DbResponse<object> GetTodayAttendance(long userId, long collegeId, long? courseId = null)
        {
            try
            {
                var param = new Dictionary<string, object> 
                {
                    ["@UserId"] = userId,
                    ["@CollegeID"] = collegeId,
                    ["@CourseID"] = courseId.HasValue ? courseId.Value : DBNull.Value
                };
                var dt = _dbAccess.GetDataTable("Attendance_GetTodayAttendance", param);

                if (dt == null || dt.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No attendance found."
                    };
                }

                return new DbResponse<object>
                {
                    Result = "Y",
                    Message = "Today's attendance fetched successfully.",
                    Data = DataTableToList(dt) // or map to an object if it's a single row
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"An error occurred while fetching today's attendance. {ex.Message}"
                };
            }
        }

        public DataTable GetAttendanceHistory(Dictionary<string, object> parameters)
        {
            return _dbAccess.GetDataTable("Attendance_GetAttendanceHistory", parameters);
        }

        public DbResponse<object> GetUserInstituteLocation(long userId, long collegeId)
        {
            try
            {
                var param = new Dictionary<string, object>
                {
                    ["@UserId"] = userId,
                    ["@CollegeId"] = collegeId
                };

                var ds = _dbAccess.GetDataSet("Attendance_GetUserInstituteLocation",param);
                if (ds == null || ds.Tables.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response received from institute location request."
                    };
                }

                // Result Set 1 - Common Response
                var statusTable = ds.Tables[0];
                if (statusTable.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response from database."
                    };
                }

                var statusRow = statusTable.Rows[0];

                var result = statusRow["Success"] != DBNull.Value && Convert.ToBoolean(statusRow["Success"])
                            ? "Y"
                            : "N";

                var message = statusRow["Message"]?.ToString() ?? "Unable to fetch institute location.";


                // Result Set 2 - Institute Location
                object data = null;
                if (result == "Y" && ds.Tables.Count > 1 && ds.Tables[1].Rows.Count > 0)
                {
                    data = DataTableToList(ds.Tables[1]);
                }

                return new DbResponse<object>
                {
                    Result = result,
                    Message = message,
                    Data = data
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"An error occurred while fetching institute location. {ex.Message}"
                };
            }
        }

        public DataTable ValidateLocation(Dictionary<string, object> parameters)
        {
            return _dbAccess.GetDataTable("Attendance_ValidateLocation", parameters);
        }
        public DbResponse<object> EnrollFace(long userId, string faceImageUrl, string faceEncoding, string note = "")
        {
            try
            {
                var parameters = new Dictionary<string, object>
                {
                    ["@UserId"] = userId,
                    ["@FaceImageUrl"] = faceImageUrl ?? "",
                    ["@FaceEncoding"] = faceEncoding ?? "",
                    ["@Note"] = note ?? ""
                };

                var dt = _dbAccess.GetDataTable("Attendance_EnrollFaceWithEncoding", parameters);

                if (dt == null || dt.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response received from face enrollment."
                    };
                }

                var row = dt.Rows[0];

                bool success = row["Success"] != DBNull.Value && Convert.ToBoolean(row["Success"]);
                string message = row["Message"]?.ToString() ?? "Unknown response from face enrollment.";

                // Stored procedure returned failure
                if (!success)
                {
                    string? errorCode = row.Table.Columns.Contains("ErrorCode") && row["ErrorCode"] != DBNull.Value
                                            ? row["ErrorCode"].ToString()
                                            : "ENROLLMENT_FAILED";
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = message,
                        //Data = new
                        //{

                        //}
                    };
                }

                // Stored procedure returned success
                var enrollment = new
                {
                    EnrollmentId = row.Table.Columns.Contains("EnrollmentId") && row["EnrollmentId"] != DBNull.Value
                        ? Convert.ToInt64(row["EnrollmentId"])
                        : 0,
                    EnrollmentDate = row.Table.Columns.Contains("EnrollmentDate")
                        ? row["EnrollmentDate"]?.ToString() ?? ""
                        : "",
                    FaceImageUrl = row.Table.Columns.Contains("FaceImageUrl")
                        ? row["FaceImageUrl"]?.ToString() ?? ""
                        : ""
                };

                return new DbResponse<object>
                {
                    Result = "Y",
                    Message = message,
                    Data = enrollment
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"An error occurred during face enrollment. {ex.Message}"
                };
            }
        }
        public DbResponse<object> ReEnrollFace(long userId, string faceImageUrl, string faceEncoding, string note = "")
        {
            try
            {
                var parameters = new Dictionary<string, object>
                {
                    ["@UserId"] = userId,
                    ["@FaceImageUrl"] = faceImageUrl,
                    ["@FaceEncoding"] = faceEncoding,
                    ["@Note"] = note ?? ""
                };

                DataTable dt = _dbAccess.GetDataTable("Attendance_ReEnrollFaceWithEncoding", parameters);
                if (dt == null || dt.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response received from face re-enrollment."
                    };
                }

                var row = dt.Rows[0];

                bool success = row["Success"] != DBNull.Value && Convert.ToBoolean(row["Success"]);
                string message = row["Message"]?.ToString() ?? "Unknown response from face re-enrollment.";

                // Re-enrollment failed
                if (!success)
                {
                    string? errorCode = row.Table.Columns.Contains("ErrorCode") && row["ErrorCode"] != DBNull.Value
                            ? row["ErrorCode"].ToString()
                            : "REENROLLMENT_FAILED";

                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = message
                    };
                }

                // Re-enrollment successful
                var data = new 
                {
                    EnrollmentId = row.Table.Columns.Contains("EnrollmentId") && row["EnrollmentId"] != DBNull.Value
                            ? Convert.ToInt64(row["EnrollmentId"])
                            : 0,
                    EnrollmentDate = row.Table.Columns.Contains("EnrollmentDate") && row["EnrollmentDate"] != DBNull.Value
                            ? row["EnrollmentDate"].ToString()
                            : "",
                    FaceImageUrl = row.Table.Columns.Contains("FaceImageUrl") && row["FaceImageUrl"] != DBNull.Value
                            ? row["FaceImageUrl"].ToString()
                            : ""
                };

                return new DbResponse<object>
                {
                    Result = "Y",
                    Message = message,
                    Data = data
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"An error occurred during face re-enrollment. {ex.Message}"
                };
            }
        }

        public DataTable GetFaceEnrollmentStatus(long userId)
        {
            var param = new Dictionary<string, object> { { "@UserId", userId } };
            return _dbAccess.GetDataTable("Attendance_GetFaceEnrollmentStatus", param);
        }

        public void DeleteFaceEnrollment(long userId)
        {
            var param = new Dictionary<string, object> { { "@UserId", userId } };
            _dbAccess.ExecuteNonQuery("Attendance_DeleteFaceEnrollment", param);
        }

        public DataTable GetUserProfile(long userId, int userTypeId)
        {
            var param = new Dictionary<string, object> {
                { "@UserId", userId },
                {"@UserTypeId", userTypeId}
            };
            return _dbAccess.GetDataTable("Attendance_GetUserProfile_Old", param);
        }

        public DbResponse<object> NewGetUserProfile(long userId, int userTypeId)
        {
            var parameters = new Dictionary<string, object>
            {
                ["@UserId"] = userId,
                ["@UserTypeId"] = userTypeId
            };

            var dt = _dbAccess.GetDataTable("Attendance_GetUserProfile", parameters);

            if (dt == null || dt.Rows.Count == 0)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = "No user profile found."
                };
            }

            var row = dt.Rows[0];

            var profile = new
            {
                id = Convert.ToInt64(row["UserID"]),
                UserTypeId = Convert.ToInt64(row["UserTypeID"]),
                profileId = row["ProfileId"]?.ToString() ?? "",
                firstName = row["FirstName"]?.ToString() ?? "",
                middleName = row["MiddleName"]?.ToString() ?? "",
                lastName = row["LastName"]?.ToString() ?? "",
                fullName = row["FullName"]?.ToString() ?? "",
                MobileNo = row["UserMobileNo"]?.ToString() ?? "",
                Email=row["UserEmailID"]?.ToString() ?? "",
                instituteCode = row["InstituteCode"]?.ToString() ?? "N/A",
                instituteName = row["InstituteName"]?.ToString() ?? "",
                hasValidInstitute = Convert.ToBoolean(row["HasValidInstitute"] ?? false),
                courseCode = row["CourseCode"]?.ToString() ?? "N/A",
                CollegeId = row["CollegeId"]?.ToString() ?? "",
                isActive = Convert.ToBoolean(row["IsActive"] ?? true),
                profilePhotoUrl = row["ProfilePhotoUrl"]?.ToString() ?? "",
                faceEnrolled = Convert.ToBoolean(row["FaceEnrolled"] ?? false),
                enrolledPhotoUrl = row["EnrolledPhotoUrl"]?.ToString() ?? ""
            };

            return new DbResponse<object>
            {
                Result = "Y",                                     // Later Form DB
                Message = "User profile fetched successfully.",
                Data = profile
            };
        }

        public DbResponse<List<UserInstituteDto>> GetUserInstitutes(long userId)
        {
            try
            {
                var param = new Dictionary<string, object>
                {
                    ["@UserId"] = userId
                };

                DataSet ds = _dbAccess.GetDataSet("Attendance_GetUserInstitutes",param);

                if (ds == null || ds.Tables.Count == 0)
                {
                    return new DbResponse<List<UserInstituteDto>>
                    {
                        Result = "N",
                        Message = "Unable to fetch data."
                    };
                }

                // ---------------------------------------------------------
                // Result Set 1 : Success / Message
                // ---------------------------------------------------------

                DataRow responseRow = ds.Tables[0].Rows[0];
                bool success = Convert.ToBoolean(responseRow["Success"]);
                string message = responseRow["Message"]?.ToString();

                if (!success)
                {
                    return new DbResponse<List<UserInstituteDto>>
                    {
                        Result = "N",
                        Message = message
                    };
                }

                // ---------------------------------------------------------
                // Result Set 2 : Institute + Course rows
                // ---------------------------------------------------------

                DataTable dt = ds.Tables[1];

                var institutes = dt.AsEnumerable()
                    .GroupBy(row => Convert.ToInt64(row["InstituteId"]))
                    .Select(group =>
                    {
                        DataRow first = group.First();
                        bool isCourseBased = first["IsCourseBasedAttendance"] != DBNull.Value && Convert.ToBoolean(first["IsCourseBasedAttendance"]);
                        var institute = new UserInstituteDto
                        {

                            CollegeId = Convert.ToInt64(first["InstituteId"]),
                            CollegeName = first["InstituteName"]?.ToString(),
                            InstituteLatitude = first["InstituteLatitude"] == DBNull.Value ? null : Convert.ToDecimal(first["InstituteLatitude"]),
                            InstituteLongitude = first["InstituteLongitude"] == DBNull.Value ? null : Convert.ToDecimal(first["InstituteLongitude"]),
                            AllowedRange = first["AllowedRange"] == DBNull.Value ? null : Convert.ToDecimal(first["AllowedRange"]),
                            IsCourseBasedAttendance = isCourseBased,
                            IsSelected = false
                        };

                        // Courses belonging to THIS institute
                        institute.Courses = group
                            .Where(row => row["CourseId"] != DBNull.Value)
                            .Select(row =>
                            {
                                bool courseSelected = false;
                                return new UserCourseDto
                                {
                                    CourseId = Convert.ToInt64(row["CourseId"]),
                                    CourseName = row["CourseName"]?.ToString(),
                                    CourseCode = row["CourseCode"]?.ToString(),
                                    IsCourseSelected = isCourseBased && courseSelected
                                };
                            })
                            .GroupBy(course => course.CourseId)
                            .Select(course => course.First())
                            .ToList();
                        return institute;
                    })
                    .ToList();

                return new DbResponse<List<UserInstituteDto>>
                {
                    Result = "Y",
                    Message = message,
                    Data = institutes
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<List<UserInstituteDto>>
                {
                    Result = "N",
                    Message = $"Failed to fetch user institutes. {ex.Message}"
                };
            }
        }

        public void UpdateProfilePhoto(Dictionary<string, object> parameters)
        {
            _dbAccess.ExecuteNonQuery("Attendance_UpdateProfilePhoto", parameters);
        }

        public DbResponse<DashboardDto> GetDashboard(long userId, long? collegeId = null,long? courseId = null)
        {
            try
            {
                var param = new Dictionary<string, object>
                {
                    ["@UserId"] = userId,
                    ["@CollegeId"] = collegeId.HasValue ? collegeId.Value : DBNull.Value,
                    ["@CourseId"] = courseId.HasValue ? courseId.Value : DBNull.Value
                };

                DataSet ds = _dbAccess.GetDataSet( "Attendance_GetDashboard", param);
                if (ds == null || ds.Tables.Count == 0)
                {
                    return new DbResponse<DashboardDto>
                    {
                        Result = "N",
                        Message = "Unable to fetch dashboard data."
                    };
                }

                // ---------------------------------------------------------
                // Result Set 1 : Success / Message
                // ---------------------------------------------------------

                if (ds.Tables[0].Rows.Count == 0)
                {
                    return new DbResponse<DashboardDto>
                    {
                        Result = "N",
                        Message = "Invalid response from database."
                    };
                }

                DataRow responseRow = ds.Tables[0].Rows[0];

                bool success = responseRow["Success"] != DBNull.Value && Convert.ToBoolean(responseRow["Success"]);
                string message = responseRow["Message"] != DBNull.Value ? responseRow["Message"].ToString() : string.Empty;

                if (!success)
                {
                    return new DbResponse<DashboardDto>
                    {
                        Result = "N",
                        Message = message
                    };
                }

                var dashboard = new DashboardDto();

                // ---------------------------------------------------------
                // Result Set 2 : User Information
                // ---------------------------------------------------------

                if (ds.Tables.Count > 1 && ds.Tables[1].Rows.Count > 0)
                {
                    DataRow row = ds.Tables[1].Rows[0];
                    dashboard.UserId =  row["UserId"] != DBNull.Value
                            ? Convert.ToInt64(row["UserId"])
                            : 0;
                    dashboard.UserTypeId = row["UserTypeId"] != DBNull.Value
                            ? Convert.ToInt32(row["UserTypeId"])
                            : 0;
                    dashboard.UserLoginId = row["UserLoginId"] != DBNull.Value
                            ? row["UserLoginId"].ToString()
                            : string.Empty;
                    dashboard.UserName = row["UserName"] != DBNull.Value
                            ? row["UserName"].ToString()
                            : string.Empty;
                    dashboard.MobileNo = row["UserMobileNo"] != DBNull.Value
                            ? row["UserMobileNo"].ToString()
                            : string.Empty;
                    dashboard.EmailId = row["UserEmailId"] != DBNull.Value
                            ? row["UserEmailId"].ToString()
                            : string.Empty;
                    dashboard.HasValidInstitute = row["HasValidInstitute"] != DBNull.Value && Convert.ToBoolean(row["HasValidInstitute"]);
                    dashboard.ProfilePhotoUrl = row["ProfilePhotoUrl"] != DBNull.Value
                            ? row["ProfilePhotoUrl"].ToString()
                            : string.Empty;
                    dashboard.EnrolledPhotoUrl = row["EnrolledPhotoUrl"] != DBNull.Value
                            ? row["EnrolledPhotoUrl"].ToString()
                            : string.Empty;
                    dashboard.FaceEnrolled = row["FaceEnrolled"] != DBNull.Value && Convert.ToBoolean(row["FaceEnrolled"]);                }

                //// ---------------------------------------------------------
                //// Result Set 3 : Institute + Course rows
                //// ---------------------------------------------------------

                //if (ds.Tables.Count > 2 && ds.Tables[2].Rows.Count > 0)
                //{
                //    DataTable dt = ds.Tables[2];

                //    dashboard.Institutes = dt.AsEnumerable()
                //        .GroupBy(row => Convert.ToInt64(row["CollegeId"]))
                //        .Select(group =>
                //        {
                //            DataRow first = group.First();
                //            bool isCourseBased = first["IsCourseBasedAttendance"] != DBNull.Value && Convert.ToBoolean(first["IsCourseBasedAttendance"]);
                //            var institute = new UserInstituteDto
                //            {
                //                CollegeId = Convert.ToInt64(first["CollegeId"]),
                //                CollegeName = first["CollegeName"]?.ToString(),
                //                InstituteLatitude = first["InstituteLatitude"] == DBNull.Value
                //                        ? null
                //                        : Convert.ToDecimal(first["InstituteLatitude"]),
                //                InstituteLongitude = first["InstituteLongitude"] == DBNull.Value
                //                        ? null
                //                        : Convert.ToDecimal(first["InstituteLongitude"]),
                //                AllowedRange = first["AllowedRange"] == DBNull.Value
                //                        ? null
                //                        : Convert.ToDecimal(first["AllowedRange"]),
                //                IsCourseBasedAttendance = isCourseBased,
                //                IsSelected = first["IsSelected"] != DBNull.Value && Convert.ToBoolean(first["IsSelected"])
                //            };

                //            // -------------------------------------------------
                //            // Courses belonging to THIS institute
                //            // -------------------------------------------------

                //            institute.Courses = group
                //                .Where(row => row["CourseId"] != DBNull.Value)
                //                .Select(row => { 
                //                bool courseSelected = row["IsSelected"] != DBNull.Value && Convert.ToBoolean(row["IsSelected"]);
                //                    return new UserCourseDto
                //                    {
                //                        CourseId = Convert.ToInt64(row["CourseId"]),
                //                        CourseName = row["CourseName"]?.ToString(),
                //                        CourseCode = row["CourseCode"]?.ToString(),
                //                        IsCourseSelected = isCourseBased && courseSelected
                //                    };
                //                })
                //                .GroupBy(course => course.CourseId)
                //                .Select(course => course.First())
                //                .ToList();

                //            return institute;
                //        })
                //        .ToList();
                //}

                // ---------------------------------------------------------
                // Result Set 4 : Today's Attendance
                // ---------------------------------------------------------

                //if (ds.Tables.Count > 2 && ds.Tables[2].Rows.Count > 0)
                //{
                //    DataRow row = ds.Tables[2].Rows[0];
                //    dashboard.PunchInTime = row["PunchInTime"] == DBNull.Value
                //            ? null
                //            : Convert.ToDateTime(row["PunchInTime"]);
                //    dashboard.PunchOutTime = row["PunchOutTime"] == DBNull.Value
                //            ? null
                //            : Convert.ToDateTime(row["PunchOutTime"]);
                //    dashboard.Status = row["Status"] != DBNull.Value
                //            ? row["Status"].ToString()
                //            : "Absent";
                //}
                //else
                //{
                //    dashboard.Status = "Absent";
                //}

                // ---------------------------------------------------------
                // Result Set 5 : Attendance Summary
                // ---------------------------------------------------------

                //if (ds.Tables.Count > 3 && ds.Tables[3].Rows.Count > 0)
                //{
                //    DataRow row = ds.Tables[3].Rows[0];
                //    dashboard.Present = row["Present"] != DBNull.Value
                //            ? Convert.ToInt32(row["Present"])
                //            : 0;

                //    dashboard.Absent = row["Absent"] != DBNull.Value
                //            ? Convert.ToInt32(row["Absent"])
                //            : 0;
                //    dashboard.Incomplete = row["Incomplete"] != DBNull.Value
                //            ? Convert.ToInt32(row["Incomplete"])
                //            : 0;
                //    dashboard.TotalWorkingDays = row["TotalWorkingDays"] != DBNull.Value
                //            ? Convert.ToInt32(row["TotalWorkingDays"])
                //            : 0;
                //}

                return new DbResponse<DashboardDto>
                {
                    Result = "Y",
                    Message = message,
                    Data = dashboard
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<DashboardDto>
                {
                    Result = "N",
                    Message = $"Failed to fetch dashboard data. {ex.Message}"
                };
            }
        }

        public DbResponse<object> CreateRegularization(long userId, RegularizationCreateRequest request)
        {
            try
            {
                var param = new Dictionary<string, object>
                {
                    ["@UserId"] = userId,
                    ["@CollegeID"] = request.collegeId,
                    ["@CourseID"] = request.courseId.HasValue ? request.courseId.Value : DBNull.Value ,
                    ["@RequestType"] = request.RequestType.ToUpper() ?? "",
                    ["@RequestedPunchDateTime"] = request.RequestedPunchDateTime,
                    ["@PunchRemark"] = request.PunchRemark ?? "",
                    ["@SelfieUrl"] = "",
                    ["@Latitude"] = request.Latitude ?? (object)DBNull.Value,
                    ["@Longitude"] = request.Longitude ?? (object)DBNull.Value
                };

                var ds = _dbAccess.GetDataSet("Attendance_RegularizationCreate",param);

                if (ds == null || ds.Tables.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response received from regularization request."
                    };
                }

                // Result Set 1 - Common Response
                var statusTable = ds.Tables[0];

                if (statusTable.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response from database."
                    };
                }

                var result = statusTable.Rows[0]["Success"] != DBNull.Value &&
                             Convert.ToBoolean(statusTable.Rows[0]["Success"])
                             ? "Y"
                             : "N";
                var message = statusTable.Rows[0]["Message"]?.ToString() ?? "Unable to process your request";

                // Result Set 2 - Data
                object data = null;

                if (result == "Y" &&  ds.Tables.Count > 1 &&  ds.Tables[1].Rows.Count > 0)
                {
                    data = DataTableToList(ds.Tables[1]);
                }

                return new DbResponse<object>
                {
                    Result = result,
                    Message = message,
                    Data = data
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"An error occurred while creating regularization request. {ex.Message}"
                };
            }
        }
        public DbResponse<object> ProcessRegularization(List<long> requestIds, int action, string approveBy, string approvalRemark = "")
        {
            try
            {
                if (requestIds == null || requestIds.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "At least one regularization request ID is required."
                    };
                }

                // Convert IDs to JSON
                var requestIdsJson = JsonConvert.SerializeObject(requestIds);
                var param = new Dictionary<string, object>
                {
                    ["@RequestIds"] = requestIdsJson,
                    ["@Action"] = action,
                    ["@ApproveBy"] = approveBy ?? "",
                    ["@ApprovalRemark"] = approvalRemark ?? ""
                };

                var ds = _dbAccess.GetDataSet("Attendance_RegularizationProcess",param);

                if (ds == null || ds.Tables.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response from database."
                    };
                }

                // Result Set 1 - Summary
                var statusTable = ds.Tables[0];

                if (statusTable.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response from database."
                    };
                }

                var result = statusTable.Rows[0]["Success"] != DBNull.Value &&
                    Convert.ToBoolean(statusTable.Rows[0]["Success"])
                        ? "Y"
                        : "N";
                var message = statusTable.Rows[0]["Message"]?.ToString() ?? "";

                // Result Set 2 - Individual Results
                object data = null;
                if (ds.Tables.Count > 1 && ds.Tables[1].Rows.Count > 0)
                {
                    data = DataTableToList(ds.Tables[1]);
                }
                return new DbResponse<object>
                {
                    Result = result,
                    Message = message,
                    Data = data
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"An error occurred while processing regularization. {ex.Message}"
                };
            }
        }
        public DbResponse<object> GetUserRegularization(long userId, int? approvalStatus)
        {
            try
            {
                var param = new Dictionary<string, object>()
                {
                    ["@UserId"] = userId,
                    ["@ApprovalStatus"] = approvalStatus.HasValue ? approvalStatus.Value : DBNull.Value
                };

                DataTable dt = _dbAccess.GetDataTable("Attendance_RegularizationGetUserRequests", param);
                if (dt == null || dt.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No pending regularization requests found."
                    };
                }

                return new DbResponse<object>
                {
                    Result = "Y",
                    Message = "Pending regularization requests fetched successfully.",
                    Data = DataTableToList(dt)
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"An error occurred while fetching pending regularization requests. {ex.Message}"
                };
            }
        }
        public DbResponse<object> GetInstituteRegularization(long collegeId, long userTypeId, int? approvalStatus)
        {
            try
            {
                var param = new Dictionary<string, object>()
                {
                    ["@CollegeId"] = collegeId,
                    ["@UserTypeID"] = userTypeId,
                    ["@ApprovalStatus"] = approvalStatus.HasValue ? approvalStatus.Value : DBNull.Value
                };

                var ds = _dbAccess.GetDataSet("Attendance_RegularizationGetInstituteRequests", param);
                if (ds == null || ds.Tables.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response from database."
                    };
                }

                // Result Set 1 - Common Response
                var statusTable = ds.Tables[0];

                if (statusTable.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response from database."
                    };
                }

                var result = statusTable.Rows[0]["Success"] != DBNull.Value && Convert.ToBoolean(statusTable.Rows[0]["Success"])
                             ? "Y"
                             : "N";
                var message = statusTable.Rows[0]["Message"]?.ToString() ?? "";
                // Result Set 2 - Data
                object data = null;
                if (result == "Y" && ds.Tables.Count > 1 && ds.Tables[1].Rows.Count > 0)
                {
                    data = DataTableToList(ds.Tables[1]);
                }
                return new DbResponse<object>
                {
                    Result = result,
                    Message = message,
                    Data = data
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"An error occurred while fetching pending regularization requests. {ex.Message}"
                };
            }
        }



        public DbResponse<object> GetHolidaysForInstitute(long collegeId, int? year = null)
        {
            try
            {
                var parameters = new Dictionary<string, object>
                {
                    ["@CollegeId"] = collegeId,
                    ["@Year"] = (object?)year ?? DBNull.Value
                };

                DataSet? ds = _dbAccess.GetDataSet("Attendance_GetHolidaysForInstitute",parameters);

                if (ds == null || ds.Tables.Count < 3)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "Unable to retrieve holidays and weekly-off settings."
                    };
                }

                // Result set 1: Default weekly-off days
                var defaultWeeklyOffDays = DataTableToList(ds.Tables[0]);

                // Result set 2: College-specific weekly-off exceptions
                var weeklyOffExceptions = DataTableToList(ds.Tables[1]);

                // Result set 3: Effective holidays
                var holidays = DataTableToList(ds.Tables[2]);

                var response = new
                {
                    CollegeId = collegeId,
                    Year = year ?? DateTime.Today.Year,
                    DefaultWeeklyOffDays = defaultWeeklyOffDays,
                    WeeklyOffExceptions = weeklyOffExceptions,
                    Holidays = holidays
                };

                return new DbResponse<object>
                {
                    Result = "Y",
                    Message = "Holidays and weekly-off settings fetched successfully.",
                    Data = response
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"An error occurred while fetching holidays. {ex.Message}"
                };
            }
        }


        public DbResponse<object> SaveCollegeHoliday(long collegeId, SaveCollegeHolidayRequest request )
        {
            try
            {
                var parameters = new Dictionary<string, object>
                {
                    ["@CollegeId"] = collegeId,
                    ["@HolidayDate"] = request.holidayDate.Date,
                    ["@HolidayName"] = request.holidayName ?? "",
                    ["@HolidayType"] = (object?)request.holidayType ?? DBNull.Value,
                    ["@Description"] = (object?)request.description ?? DBNull.Value,
                    ["@CollegeHolidayId"] = (object?)request.collegeHolidayId ?? DBNull.Value,
                    ["@ModifiedBy"] = request.modifiedBy ?? null
                };

                var dt = _dbAccess.GetDataTable("Attendance_CollegeHolidaySave", parameters);

                if (dt == null || dt.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response received while saving the holiday."
                    };
                }

                var row = dt.Rows[0];
                bool success = row["Success"] != DBNull.Value && Convert.ToBoolean(row["Success"]);

                return new DbResponse<object>
                {
                    Result = success ? "Y" : "N",
                    Message = row["Message"]?.ToString() ?? "Unknown response from holiday save.",
                    Data = success
                        ? new
                        {
                            CollegeHolidayId =
                                row.Table.Columns.Contains("CollegeHolidayId") &&
                                row["CollegeHolidayId"] != DBNull.Value
                                    ? Convert.ToInt32(row["CollegeHolidayId"])
                                    : (int?)null
                        }
                        : null
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"Error saving college holiday. {ex.Message}"
                };
            }
        }

        public DbResponse<object> RemoveCollegeHoliday(long? collegeId, RemoveCollegeHolidayRequest request)        {
            try
            {
                var parameters = new Dictionary<string, object>
                {
                    ["@CollegeId"] = collegeId,
                    ["@IsCommonHoliday"] = request.isCommonHoliday,
                    ["@CommonHolidayId"] = (object?)request.commonHolidayId ?? DBNull.Value,
                    ["@CollegeHolidayId"] = (object?)request.collegeHolidayId ?? DBNull.Value,
                    ["@ModifiedBy"] = request.modifiedBy ?? null
                };

                var dt = _dbAccess.GetDataTable("Attendance_CollegeHolidayRemove", parameters);

                if (dt == null || dt.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response received while removing the holiday."
                    };
                }

                var row = dt.Rows[0];
                bool success = row["Success"] != DBNull.Value &&
                               Convert.ToBoolean(row["Success"]);

                return new DbResponse<object>
                {
                    Result = success ? "Y" : "N",
                    Message = row["Message"]?.ToString() ?? "Unknown response from holiday removal.",
                    Data = success
                        ? new
                        {
                            CollegeHolidayId =
                                row.Table.Columns.Contains("CollegeHolidayId") &&
                                row["CollegeHolidayId"] != DBNull.Value
                                    ? Convert.ToInt32(row["CollegeHolidayId"])
                                    : (int?)null
                        }
                        : null
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"Error removing college holiday. {ex.Message}"
                };
            }
        }

        public DbResponse<object> SaveCollegeWeekOffException( long collegeId, SaveCollegeWeekOffExceptionRequest request)
        {
            try
            {
                var parameters = new Dictionary<string, object>
                {
                    ["@CollegeId"] = collegeId,
                    ["@DayOfWeek"] = request.dayOfWeek,
                    ["@WeekOccurrence"] = (object?)request.weekOccurrence ?? DBNull.Value,
                    ["@IsWeekOff"] = request.isWeekOff,
                    ["@EffectiveFrom"] = request.effectiveFrom,
                    ["@EffectiveTo"] =(object?)request.effectiveTo ?? DBNull.Value,
                    ["@ModifiedBy"] = (object?)request.modifiedBy ?? DBNull.Value,
                    ["@ExceptionId"] = (object?)request.exceptionId ?? DBNull.Value
                };

                var dt = _dbAccess.GetDataTable("Attendance_CollegeWeekOffExceptionSave", parameters);

                if (dt == null || dt.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response received while saving the weekly-off exception."
                    };
                }

                var row = dt.Rows[0];
                bool success = row["Success"] != DBNull.Value && Convert.ToBoolean(row["Success"]);

                return new DbResponse<object>
                {
                    Result = success ? "Y" : "N",
                    Message = row["Message"]?.ToString() ?? "Unknown response from weekly-off save.",
                    Data = success
                        ? new
                        {
                            ExceptionId =
                                row.Table.Columns.Contains("ExceptionId") &&
                                row["ExceptionId"] != DBNull.Value
                                    ? Convert.ToInt32(row["ExceptionId"])
                                    : (int?)null
                        }
                        : null
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"Error saving weekly-off exception. {ex.Message}"
                };
            }
        }

        public DbResponse<object> DeleteCollegeWeekOffException(
            int collegeId,
            int exceptionId,
            string modifiedBy)
        {
            try
            {
                var parameters = new Dictionary<string, object>
                {
                    ["@CollegeId"] = collegeId,
                    ["@ExceptionId"] = exceptionId,
                    ["@ModifiedBy"] = modifiedBy ?? null
                };

                var dt = _dbAccess.GetDataTable("Attendance_CollegeWeekOffExceptionDelete", parameters);

                if (dt == null || dt.Rows.Count == 0)
                {
                    return new DbResponse<object>
                    {
                        Result = "N",
                        Message = "No response received while deleting the weekly-off exception."
                    };
                }

                var row = dt.Rows[0];
                bool success = row["Success"] != DBNull.Value && Convert.ToBoolean(row["Success"]);

                return new DbResponse<object>
                {
                    Result = success ? "Y" : "N",
                    Message = row["Message"]?.ToString(),
                    Data = success
                        ? new { ExceptionId = exceptionId }
                        : null
                };
            }
            catch (Exception ex)
            {
                return new DbResponse<object>
                {
                    Result = "N",
                    Message = $"Error deleting weekly-off exception. {ex.Message}"
                };
            }
        }




        public DbResponse<InstituteTodaySummaryResponse> GetInstituteSummaryByDate( long collegeId, long userTypeId, long courseId, long batchId,DateTime? attendanceDate)
        {
            //var parameters = new Dictionary<string, object>
            //    {
            //        { "@CollegeID", collegeId },
            //        { "@UserTypeID", userTypeId },
            //        { "@AttendanceDate", attendanceDate ?? (object)DBNull.Value }
            //    };
            var parameters = new Dictionary<string, object>
{
                     { "@CollegeID", collegeId },
                     { "@UserTypeID", userTypeId },
                     { "@CourseID", courseId > 0 ? (object)courseId : DBNull.Value },
                     { "@BatchID",  batchId  > 0 ? (object)batchId  : DBNull.Value },
                     { "@AttendanceDate", attendanceDate ?? (object)DBNull.Value }
};

            var ds = _dbAccess.GetDataSet("Attendance_GetInstituteSummary_ByDate",parameters);

            if (ds == null || ds.Tables.Count == 0)
            {
                return new DbResponse<InstituteTodaySummaryResponse>
                {
                    Result = "N",
                    Message = "No response from database"
                };
            }

            var result = ds.Tables[0].Rows[0]["Result"]?.ToString() ?? "N";

            var message = ds.Tables[0].Rows[0]["Message"]?.ToString() ?? "";

            InstituteTodaySummaryResponse summary = null;

            if (result == "Y")
            {
                summary = new InstituteTodaySummaryResponse();
                // Summary
                if (ds.Tables.Count > 1 && ds.Tables[1].Rows.Count > 0)
                {
                    var row = ds.Tables[1].Rows[0];
                    summary.TotalCount =  Convert.ToInt64(row["TotalCount"]);
                    summary.PunchOut =  Convert.ToInt64(row["PunchOut"]);
                    summary.PunchIn =  Convert.ToInt64(row["PunchIn"]);
                    summary.Remaining = Convert.ToInt64(row["Remaning"]);
                   
                    

                }

                // Details
                summary.Details = new List<AttendanceUserResponse>();

                if (ds.Tables.Count > 2)
                {
                    foreach (DataRow row in ds.Tables[2].Rows)
                    {
                        summary.Details.Add(
                            new AttendanceUserResponse
                            {
                                UserID =  Convert.ToInt64(row["UserID"]),
                                UserLoginID = row["UserLoginID"]?.ToString(),
                                UserName = row["UserName"]?.ToString(),
                                PunchIn = row["PunchIn"] == DBNull.Value
                                    ? null
                                    : Convert.ToDateTime(row["PunchIn"]),
                                PunchOut = row["PunchOut"] == DBNull.Value
                                    ? null
                                    : Convert.ToDateTime(row["PunchOut"]),
                                PunchInLatitude = row["PunchInLatitude"] == DBNull.Value
                        ? null
                        : Convert.ToDecimal(row["PunchInLatitude"]),
                                PunchInLongitude = row["PunchInLongitude"] == DBNull.Value
                        ? null
                        : Convert.ToDecimal(row["PunchInLongitude"]),
                                PunchOutLatitude = row["PunchOutLatitude"] == DBNull.Value
                        ? null
                        : Convert.ToDecimal(row["PunchOutLatitude"]),
                                PunchOutLongitude = row["PunchOutLongitude"] == DBNull.Value
                        ? null
                        : Convert.ToDecimal(row["PunchOutLongitude"]),

                                AttendanceStatus = row["AttendanceStatus"]?.ToString()
                            }
                        );
                    }
                }
            }

            return new DbResponse<InstituteTodaySummaryResponse>
            {
                Result = result,
                Message = message,
                Data = summary
            };
        }
        
        
        protected object DataTableToList(DataTable dt, bool returnAsObject = false)
        {
            if (dt == null || dt.Rows.Count == 0)
                return new List<object>();

            var result = new List<Dictionary<string, object>>();

            foreach (DataRow row in dt.Rows)
            {
                var dict = new Dictionary<string, object>();
                foreach (DataColumn col in dt.Columns)
                {
                    var value = row[col];
                    dict[col.ColumnName] = value == DBNull.Value ? null : value;
                }
                result.Add(dict);
            }

            // Return single object if only one row, otherwise return array
            return result.Count == 1 ? (object)result[0] : result;
        }
    }
}
