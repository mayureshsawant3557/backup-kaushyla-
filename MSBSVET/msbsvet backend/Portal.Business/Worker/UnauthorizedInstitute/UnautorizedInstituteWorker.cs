using Portal.Business.Interface.UnauthorizedInstitute;
using Portal.Business.Worker.Utility;
using Portal.Data;
using Portal.Entities.Registration;
using Portal.Entities.UnauthorizedInstitute;
using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;

namespace Portal.Business.Worker.UnauthorizedInstitute
{
    public class UnauthorizedInstituteWorker : IUnauthorizedInstitute
    {
        private readonly Repository objData;

        // Constructor Injection for Dependency Injection
        public UnauthorizedInstituteWorker(Repository repository)
        {
            objData = repository ?? throw new ArgumentNullException(nameof(repository));
        }

        

        public List<ComplaintListEntity> SearchUnauthorizedComplaint(SearchComplaintEntity entity)
        {
            var list = new List<ComplaintListEntity>();
            try
            {
                DataSet ds = objData.SearchUnauthorizedComplaint(entity);
                if (ds == null || ds.Tables.Count == 0) return list;

                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    list.Add(new ComplaintListEntity
                    {
                        UnauthorizedID = Convert.ToInt64(r["UnauthorizedID"]),
                        ComplaintNo = r["ComplaintNo"]?.ToString(),
                        ComplaintDate = r["ComplaintDate"] == DBNull.Value ? (DateTime?)null : Convert.ToDateTime(r["ComplaintDate"]),
                        FirstName = r["FirstName"]?.ToString(),
                        MiddleName = r["MiddleName"]?.ToString(),
                        LastName = r["LastName"]?.ToString(),
                        Detailsofthecomplaint = r["Detailsofthecomplaint"]?.ToString()
                    });
                }

                if (ds.Tables.Count > 1)
                {
                    var byId = list.ToDictionary(c => c.UnauthorizedID);
                    foreach (DataRow r in ds.Tables[1].Rows)
                    {
                        long id = Convert.ToInt64(r["UnauthorizedID"]);
                        if (byId.TryGetValue(id, out var complaint))
                        {
                            complaint.Documents.Add(new ComplaintDocumentEntity
                            {
                                ID = Convert.ToInt64(r["ID"]),
                                UnauthorizedID = id,
                                DocumentName = r["DocumentName"]?.ToString(),
                                DocumentUrl = r["DocumentUrl"]?.ToString()
                            });
                        }
                    }
                }

                return list;
            }
            catch (Exception ex)
            {
                CommonHelper.SaveException(ex.Message, "SearchUnauthorizedComplaint", entity?.ComplaintNo);
                throw;
            }
        }

        public DataSet GetUnauthorizedInstituteDetails(string ComplaintNo)
        {
            DataSet ds = new DataSet();
            try
            {
                ds = objData.GetUnauthorizedInstituteDetails(ComplaintNo);
            }
            catch (Exception ex)
            {
                CommonHelper.SaveException(ex.Message, "GetUnauthorizedInstituteDetails " + ComplaintNo);
                throw ex;
            }
            return ds;
        }

        public ComplaintStatusResultEntity UpdateUnauthorizedComplaintStatus(UpdateComplaintStatusEntity entity)
        {
            try
            {
                DataSet ds = objData.UpdateUnauthorizedComplaintStatus(entity);

                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
                {
                    return new ComplaintStatusResultEntity
                    {
                        Status = 0,
                        Message = "No response from the database. Please try again."
                    };
                }

                DataRow r = ds.Tables[0].Rows[0];

                return new ComplaintStatusResultEntity
                {
                    Status = Convert.ToInt32(r["Status"]),
                    Message = r["Message"]?.ToString() ?? string.Empty
                };
            }
            catch (Exception ex)
            {
                CommonHelper.SaveException(ex.Message, "UpdateUnauthorizedComplaintStatus " + entity?.ComplaintNo);
                throw;
            }
        }

        //public DataSet GetUnauthorizedComplaintCounts()
        //{
        //    DataSet ds = new DataSet();
        //    try
        //    {
        //        ds = objData.GetUnauthorizedComplaintCounts();
        //    }
        //    catch (Exception ex)
        //    {
        //        CommonHelper.SaveException(ex.Message, "GetUnauthorizedComplaintCounts");
        //        throw;
        //    }
        //    return ds;
        //}
    }
}