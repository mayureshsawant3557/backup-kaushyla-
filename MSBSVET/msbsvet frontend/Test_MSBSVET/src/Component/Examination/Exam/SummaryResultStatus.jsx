import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { FaFileAlt, FaExternalLinkAlt, FaSearch, FaRedo } from "react-icons/fa";
import { useLocation, useNavigate } from "react-router-dom";

import { ThemeContext } from "../../Context/ThemeContext";
import { useAuth } from "../../../Hooks/AuthContext";
import agent from "../../../lib/api/agent";
import { SwalHelper } from "../../../utils/swalHelper";
import FilteredTableComponent from "../../formcomponent/FilteredTableComponent";
import DropdownComponent from "../../formcomponent/DropdownComponent";
import {
  GetMasterInstituteForExamCerterAPI,
  GetTimeTableSubjectAPI,
  GetExaminationListAPI,
  GetDistrictListAPI,
  GetAdmissionYearByExaminationID,
  GetExaminationDuration,
  GetExaminationByInstitute,
  GetPublishedExamination,
  GetPublishExaminationByInstituteID,
  GetCourseByCollegeIDExamID,
} from "../../../Endpoints_All/Examination/Exam";
import {
  GetInstituteCourseBatches,
  GetCollegeById,
} from "../../../Endpoints_All/Administration/admin";

const SUMMARY_API = "/api/Exam/GetInstituteCourseResultSummary";
const GetMasterInstituteFilterAPI = "/Base/GetMasterInstituteFilter";
const GetInstituteIDByInstituteCodeAPI = "/Base/GetInstituteIDByInstituteCode";
const GetProposedInstituteDetailsAPI =
  "/api/ExistingInstitute/GetProposedInstituteDetails";
const GetDistrictIDByDistrictUserAPI = "/Base/GetDistrictIDByDistrictUser";

const ADMIN_USER_TYPES = [10, 11];
const DISTRICT_USER_TYPE = 14;
const INSTITUTE_USER_TYPE = 61;

const DEFAULT_FORM = {
  examTypeId: "",
  examDuration: "",
  examination: "",
  district: "",
  institute: "ALL",
  batch: "ALL",
  marksSubmissionStatus: "ALL",
  evaluationCenter: "ALL",
  course: "All",
  subject: "All",
  subjectType: "0",
};

const SUBJECT_TYPE_OPTIONS = [
  { value: "0", label: "ALL" },
  { value: "1", label: "FORMATIVE" },
  { value: "3", label: "THEORY" },
  { value: "2", label: "PRACTICAL" },
];
const MARKS_STATUS_OPTIONS = [
  { value: "ALL", label: "ALL" },
  { value: "1", label: "Submitted" },
  { value: "2", label: "Pending" },
];

const extractList = (data) => {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.Table)) return data.Table;
  if (Array.isArray(data.Table1)) return data.Table1;
  if (Array.isArray(data.Data?.Table)) return data.Data.Table;
  if (Array.isArray(data.Data)) return data.Data;
  return [];
};
const normalizeText = (v) =>
  String(v ?? "")
    .trim()
    .toUpperCase();
const isTwoYearDuration = (v) => normalizeText(v) === "2 YEAR";
const getUserScope = (auth) => ({
  userTypeId: Number(auth?.userInfo?.UserTypeID || 0),
  userLoginId: auth?.userInfo?.UserLoginID || auth?.userLoginId || "",
});
const notifyNoData = (label) =>
  SwalHelper.warning("No Data", `No ${label} found.`);

const SummaryResultStatus = () => {
  const { color } = useContext(ThemeContext);
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const scope = useMemo(() => getUserScope(auth), [auth]);
  const isAdmin = ADMIN_USER_TYPES.includes(scope.userTypeId);
  const isDistrictUser = scope.userTypeId === DISTRICT_USER_TYPE;
  const isInstituteUser = scope.userTypeId === INSTITUTE_USER_TYPE;

  const [formData, setFormData] = useState(() => ({
    ...DEFAULT_FORM,
    ...(location.state?.filters || {}),
  }));
  const [examTypeList, setExamTypeList] = useState([]);
  const [durationList, setDurationList] = useState([]);
  const [examList, setExamList] = useState([]);
  const [districtList, setDistrictList] = useState([]);
  const [instituteList, setInstituteList] = useState([]);
  const [courseList, setCourseList] = useState([]);
  const [batchList, setBatchList] = useState([]);
  const [evaluationCenterList, setEvaluationCenterList] = useState([]);
  const [subjectList, setSubjectList] = useState([]);
  const [rows, setRows] = useState([]);
  const [userDistrictId, setUserDistrictId] = useState("");
  const [userInstituteDetails, setUserInstituteDetails] = useState(null);
  const [admissionYearId, setAdmissionYearId] = useState("");
  const [loading, setLoading] = useState(false);
  const [, setLoadingLookups] = useState(true);
  const [searched, setSearched] = useState(false);
  const [examLoading, setExamLoading] = useState(false);
  const [durationLoading, setDurationLoading] = useState(false);
  const [districtLoading, setDistrictLoading] = useState(false);
  const [instituteLoading, setInstituteLoading] = useState(false);
  const [courseLoading, setCourseLoading] = useState(false);
  const [batchLoading, setBatchLoading] = useState(false);
  const [subjectLoading, setSubjectLoading] = useState(false);

  const set = (key) => (value) => setFormData((p) => ({ ...p, [key]: value }));

  const loadExamType = useCallback(async () => {
    const res = await agent.get("/Base/GetExamType");
    setExamTypeList(extractList(res?.data?.Data ?? res?.data));
  }, []);

  const loadDurations = useCallback(async () => {
    setDurationLoading(true);
    try {
      const res = await agent.get(GetExaminationDuration);
      setDurationList(extractList(res?.data?.Data ?? res?.data));
    } finally {
      setDurationLoading(false);
    }
  }, []);

  const loadDistricts = useCallback(async () => {
    // Load district names for every user type. District/Institute users are
    // restricted to one district, but should still see its name rather than ID.
    setDistrictLoading(true);
    try {
      const res = await agent.get(GetDistrictListAPI);
      setDistrictList(extractList(res?.data?.Data ?? res?.data));
    } catch (error) {
      console.error("District list failed:", error);
      setDistrictList([]);
    } finally {
      setDistrictLoading(false);
    }
  }, []);

  const loadInstitutes = useCallback(
    async (districtId = "ALL") => {
      if (isInstituteUser) return [];
      setInstituteLoading(true);
      try {
        const res = await agent.get(GetMasterInstituteFilterAPI, {
          params: {
            RegionID: -1,
            DistrictID: !districtId || districtId === "ALL" ? -1 : districtId,
            TalukaID: -1,
            ExaminationID: -1,
          },
        });
        const list = extractList(res?.data?.Data ?? res?.data);
        setInstituteList(list);
        return list;
      } finally {
        setInstituteLoading(false);
      }
    },
    [isInstituteUser],
  );

  const loadEvaluationCenters = useCallback(async () => {
    const res = await agent.get(GetMasterInstituteForExamCerterAPI);
    setEvaluationCenterList(
      extractList(res?.data?.Data ?? res?.data).filter(
        (x) => String(x.Value) !== "-1",
      ),
    );
  }, []);

  const loadExaminations = useCallback(
    async (examTypeId) => {
      if (!examTypeId) {
        setExamList([]);
        return;
      }
      setExamLoading(true);
      try {
        let res;
        if (isInstituteUser && userInstituteDetails?.InstituteID) {
          res = await agent.get(
            `${GetPublishExaminationByInstituteID}?InstituteID=${userInstituteDetails.InstituteID}`,
          );
        } else if (isDistrictUser) {
          res = await agent.get(GetPublishedExamination);
        } else {
          res = await agent.get(GetExaminationListAPI);
        }
        setExamList(extractList(res?.data?.Data ?? res?.data));
      } finally {
        setExamLoading(false);
      }
    },
    [isInstituteUser, isDistrictUser, userInstituteDetails],
  );

  useEffect(() => {
    let active = true;

    const loadRoleScopedLookups = async () => {
      setLoadingLookups(true);
      try {
        // These lookup APIs intentionally match ResultStatus.jsx.
        await Promise.all([
          loadExamType(),
          loadDurations(),
          loadDistricts(),
          loadEvaluationCenters(),
        ]);

        if (isDistrictUser && scope.userLoginId) {
          // District users must only see institutes belonging to their own district.
          const districtResponse = await agent.get(
            GetDistrictIDByDistrictUserAPI,
            {
              params: { UserLoginID: scope.userLoginId },
            },
          );
          const districtPayload = districtResponse?.data?.Data;
          const districtId =
            districtPayload?.DistrictID ??
            districtPayload?.Value ??
            districtPayload?.ID ??
            districtPayload;
          if (
            active &&
            districtResponse?.data?.Status === "Success" &&
            districtId != null
          ) {
            const id = String(districtId);
            setUserDistrictId(id);
            setFormData((previous) => ({ ...previous, district: id }));
            await loadInstitutes(id);
          } else if (active) {
            setUserDistrictId("");
            setInstituteList([]);
          }
          return;
        }

        if (isInstituteUser && scope.userLoginId) {
          // Institute users resolve their own institute through the same two APIs as ResultStatus.
          const idResponse = await agent.get(GetInstituteIDByInstituteCodeAPI, {
            params: { InstituteCode: scope.userLoginId },
          });
          const instituteId =
            idResponse?.data?.Data?.InstituteID ??
            idResponse?.data?.Data?.CollegeID ??
            idResponse?.data?.Data;

          if (
            instituteId == null ||
            instituteId === "" ||
            Number(instituteId) <= 0
          ) {
            throw new Error(
              "Institute ID could not be resolved for this login.",
            );
          }

          const detailResponse = await agent.get(
            `${GetProposedInstituteDetailsAPI}/${instituteId}/${scope.userLoginId}`,
          );
          const details =
            detailResponse?.data?.Data ?? detailResponse?.data?.data;
          if (detailResponse?.data?.Status !== "Success" || !details) {
            throw new Error("Proposed institute details could not be loaded.");
          }

          if (active) {
            const resolvedDetails = {
              ...details,
              InstituteID: details.InstituteID ?? instituteId,
            };
            setUserInstituteDetails(resolvedDetails);
            const instituteDistrictId =
              details.DistrictID ??
              details.CollegeDistrictID ??
              details.DistrictId ??
              "";
            setUserDistrictId(String(instituteDistrictId));
            setInstituteList([
              {
                Value: String(resolvedDetails.InstituteID),
                Text: String(
                  details.InstituteName ??
                    details.InstituteCode ??
                    scope.userLoginId,
                ),
                Group: String(instituteDistrictId),
              },
            ]);
            setFormData((previous) => ({
              ...previous,
              district: String(instituteDistrictId),
              institute: String(resolvedDetails.InstituteID),
            }));
          }
          return;
        }

        // Admin users (10, 11) can select any district/institute.
        if (isAdmin) {
          await loadInstitutes("ALL");
        }
        // Do not call AddressService for admin logins; ResultStatus does not use it for them.
      } catch (error) {
        console.error(
          "Role-specific ResultStatus dropdown loading failed:",
          error,
        );
        if (active) {
          SwalHelper.error(
            "Error",
            error?.message || "Unable to load one or more filter lists.",
          );
        }
      } finally {
        if (active) setLoadingLookups(false);
      }
    };

    loadRoleScopedLookups();
    return () => {
      active = false;
    };
  }, [
    loadExamType,
    loadDurations,
    loadDistricts,
    loadEvaluationCenters,
    loadInstitutes,
    isAdmin,
    isDistrictUser,
    isInstituteUser,
    scope.userLoginId,
  ]);

  useEffect(() => {
    if (formData.examTypeId) loadExaminations(formData.examTypeId);
    else setExamList([]);
  }, [formData.examTypeId, loadExaminations]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!formData.examination) {
        setAdmissionYearId("");
        setSubjectList([]);
        return;
      }
      try {
        const [yearRes, subjectRes] = await Promise.all([
          agent.get(GetAdmissionYearByExaminationID, {
            params: { examinationId: formData.examination },
          }),
          agent.get(GetTimeTableSubjectAPI, {
            params: { ExaminationID: formData.examination },
          }),
        ]);
        const yearList = extractList(yearRes?.data?.Data ?? yearRes?.data);

        if (active) {
          setAdmissionYearId(
            String(
              yearList[0]?.AdmissionYearID ??
                yearRes?.data?.Data?.AdmissionYearID ??
                "",
            ),
          );
          setSubjectList(
            extractList(subjectRes?.data?.Data ?? subjectRes?.data),
          );
        }
      } catch (e) {
        console.error("Examination-dependent filters failed", e);
      }
    })();
    return () => {
      active = false;
    };
  }, [formData.examination]);

  // useEffect(() => {
  //   let active = true;
  //   (async () => {
  //     if (formData.institute === "ALL" || !admissionYearId) {
  //       setCourseList([]);
  //       return;
  //     }
  //     setCourseLoading(true);
  //     try {
  //       const res = await agent.get(
  //         `${GetCollegeById}/${formData.institute}/${admissionYearId}`,
  //         { params: { flag: "A" } },
  //       );
  //       if (active)
  //         setCourseList(
  //           extractList(res?.data?.Data ?? res?.data).filter(
  //             (x) => String(x.CourseID ?? x.Value ?? x.ID) !== "-1",
  //           ),
  //         );
  //     } catch (e) {
  //       if (active) setCourseList([]);
  //       console.error("Course list failed", e);
  //     } finally {
  //       if (active) setCourseLoading(false);
  //     }
  //   })();
  //   return () => {
  //     active = false;
  //   };
  // }, [formData.institute, admissionYearId]);
  useEffect(() => {
    let active = true;
    (async () => {
      // courses depend only on the institute and the examination
      if (formData.institute === "ALL" || !formData.examination) {
        setCourseList([]);
        return;
      }
      setCourseLoading(true);
      try {
        const res = await agent.get(GetCourseByCollegeIDExamID, {
          params: {
            examinationId: formData.examination,
            instituteId: formData.institute,
          },
        });
        const list = extractList(res?.data?.Data ?? res?.data).filter(
          (x) => String(x.CourseID ?? x.Value ?? x.ID) !== "-1",
        );
        if (active) {
          setCourseList(list);
          if (list.length === 0) {
            notifyNoData("courses for the selected institute and examination");
          }
        }
      } catch (e) {
        if (active) {
          setCourseList([]);
          if (e?.response?.status === 404) {
            notifyNoData("courses for the selected institute and examination");
          } else {
            console.error("Course list failed", e);
          }
        }
      } finally {
        if (active) setCourseLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [formData.institute, formData.examination]);
  useEffect(() => {
    let active = true;
    (async () => {
      if (
        formData.institute === "ALL" ||
        formData.course === "All" ||
        !admissionYearId
      ) {
        setBatchList([]);
        return;
      }
      setBatchLoading(true);
      try {
        const res = await agent.get(GetInstituteCourseBatches, {
          params: {
            instituteID: formData.institute,
            courseID: formData.course,
            admissionYearID: admissionYearId,
            isAttendanceDashboard: false,
          },
        });
        if (active) setBatchList(extractList(res?.data?.Data ?? res?.data));
      } catch (e) {
        if (active) setBatchList([]);
        console.error("Batch list failed", e);
      } finally {
        if (active) setBatchLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [formData.institute, formData.course, admissionYearId]);

  const handleExamType = (value) => {
    setFormData((p) => ({
      ...p,
      examTypeId: value,
      examDuration: "",
      examination: "",
      subject: "All",
      course: "All",
      batch: "ALL",
    }));
    setExamList([]);
    setSubjectList([]);
    setCourseList([]);
    setBatchList([]);
  };
  const handleDurationChange = (value) => {
    setFormData((p) => ({
      ...p,
      examDuration: value,
      examination: "",
      subject: "All",
      course: "All",
      batch: "ALL",
    }));
    setSubjectList([]);
    setCourseList([]);
    setBatchList([]);
  };
  const handleExaminationChange = (value) => {
    setFormData((p) => ({
      ...p,
      examination: value,
      subject: "All",
      course: "All",
      batch: "ALL",
    }));
    setCourseList([]);
    setBatchList([]);
  };
  const handleDistrictChange = (value) => {
    if (isDistrictUser || isInstituteUser) return;
    setFormData((p) => ({
      ...p,
      district: value,
      institute: "ALL",
      course: "All",
      batch: "ALL",
      evaluationCenter: "ALL",
    }));
    setCourseList([]);
    setBatchList([]);
    loadInstitutes(value);
  };
  const handleInstituteChange = (value) =>
    setFormData((p) => ({
      ...p,
      institute: value,
      course: "All",
      batch: "ALL",
    }));
  const handleCourseChange = (value) =>
    setFormData((p) => ({ ...p, course: value, batch: "ALL" }));

  const handleSearch = async () => {
    if (!scope.userLoginId) {
      SwalHelper.error(
        "Validation Error",
        "Unable to determine the logged-in user's login ID.",
      );
      return;
    }
    if (!formData.examTypeId || !formData.examination) {
      SwalHelper.warning(
        "Required",
        "Please select Exam Type and Examination.",
      );
      return;
    }
    setLoading(true);
    setSearched(true);
    try {
      const response = await agent.get(SUMMARY_API, {
        params: {
          userTypeId: scope.userTypeId,
          examTypeId: Number(formData.examTypeId),
          examinationId: Number(formData.examination),
          instituteId:
            formData.institute === "ALL" ? 0 : Number(formData.institute),
          courseId: formData.course === "All" ? 0 : Number(formData.course),
          userLoginId: scope.userLoginId,
          districtId:
            !formData.district || formData.district === "ALL"
              ? 0
              : Number(formData.district),
          marksSubmissionStatus:
            formData.marksSubmissionStatus === "ALL"
              ? 0
              : Number(formData.marksSubmissionStatus),
        },
      });
      const payload = response?.data;
      if (payload?.Status && payload.Status !== "Success")
        throw new Error(payload.Message || "Summary API failed.");
      let data = extractList(payload?.Data ?? payload);
      // These are client-side row filters because the summary endpoint groups at institute/course level.
      if (formData.batch !== "ALL") {
        // A course-level summary cannot be reliably filtered by batch unless the API returns BatchID.
        data = data.filter(
          (x) =>
            x.BatchID != null && String(x.BatchID) === String(formData.batch),
        );
      }
      setRows(data);
      if (!data.length)
        SwalHelper.warning(
          "No Data",
          "No institute/course summary found for the selected criteria.",
        );
    } catch (e) {
      console.error("Summary search failed", e);
      setRows([]);
      SwalHelper.error(
        "Error",
        e?.response?.data?.Message || e?.message || "Failed to load summary.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setFormData({
      ...DEFAULT_FORM,
      district:
        isDistrictUser || isInstituteUser ? userDistrictId || "ALL" : "",
      institute: isInstituteUser
        ? String(userInstituteDetails?.InstituteID ?? "ALL")
        : "ALL",
    });
    setRows([]);
    setSearched(false);
  };

  const openDetailedResult = (row) => {
    navigate("/Exam/ResultStatus", {
      state: {
        source: "institute-course-summary",
        filters: { ...formData },
        examTypeId: formData.examTypeId,
        examDuration: formData.examDuration,
        examinationId: formData.examination,
        districtId: formData.district,
        instituteId: String(row.CollegeID),
        courseId: String(row.CourseID),
        batchId: formData.batch,
        marksSubmissionStatus: formData.marksSubmissionStatus,
        evaluationCenterId: formData.evaluationCenter,
        subjectCode: formData.subject,
        subjectTypeId: formData.subjectType,
        instituteName: row.Institute,
        courseName: row.Course,
      },
    });
  };

  const examTypeOptions = [
    { value: "", label: "Select" },
    ...examTypeList.map((x) => ({
      value: String(x.ExamTypeID),
      label: x.ExamType,
    })),
  ];
  const durationOptions = [
    { value: "", label: "Select" },
    ...durationList.map((x) => ({
      value: String(x.Duration),
      label: String(x.Duration),
    })),
  ];
  // const filteredExamList = examList.filter(
  //   (x) =>
  //     normalizeText(x.ExamCourseDuration) ===
  //     normalizeText(formData.examDuration),
  // );
  const filteredExamList = examList.filter(
    (x) =>
      String(x.ExamTypeID ?? "") === String(formData.examTypeId) &&
      normalizeText(x.ExamCourseDuration) ===
        normalizeText(formData.examDuration),
  );
  const examOptions = [
    { value: "", label: "Select" },
    ...filteredExamList
      .map((x) => ({
        value: String(x.ExaminationID ?? x.ID ?? x.ExamID ?? ""),
        label: x.ExaminationName
          ? `${x.ExaminationName}${x.YearDisplayName ? ` (${x.YearDisplayName})` : ""}`
          : (x.ExamName ?? ""),
      }))
      .filter((x) => x.value),
  ];
  const userDistrict = districtList.find(
    (x) =>
      String(x.DistrictID ?? x.Value ?? x.ID ?? "") === String(userDistrictId),
  );
  const userDistrictName =
    userDistrict?.DistrictName ??
    userDistrict?.Text ??
    userDistrict?.District ??
    (userDistrictId ? `District ${userDistrictId}` : "District");

  const districtOptions =
    isDistrictUser || isInstituteUser
      ? [{ value: userDistrictId || "ALL", label: userDistrictName }]
      : [
          { value: "", label: "Select District" },
          { value: "ALL", label: "ALL" },
          ...districtList.map((x) => ({
            value: String(x.DistrictID ?? x.Value ?? x.ID),
            label: String(x.DistrictName ?? x.Text ?? x.District ?? ""),
          })),
        ];
  const instituteOptions = isInstituteUser
    ? instituteList.map((x) => ({
        value: String(x.Value ?? x.CollegeID),
        label: String(x.Text ?? x.CollegeName),
      }))
    : [
        { value: "ALL", label: "ALL" },
        ...instituteList
          .filter((x) => String(x.Value ?? x.CollegeID) !== "-1")
          .filter(
            (x) =>
              formData.district === "ALL" ||
              !formData.district ||
              String(x.Group ?? x.DistrictID) === String(formData.district),
          )
          .map((x) => ({
            value: String(x.Value ?? x.CollegeID),
            label: String(x.Text ?? x.CollegeName),
          })),
      ];
  const courseOptions = [
    { value: "All", label: "All" },
    ...courseList.map((x) => ({
      value: String(x.CourseID ?? x.Value),
      label: String(x.CourseName ?? x.Text),
    })),
  ];
  const batchOptions = [
    { value: "ALL", label: "ALL" },
    ...batchList.map((x) => ({
      value: String(x.BatchID ?? x.Value),
      label: String(x.BatchName ?? x.Text ?? x.BatchID ?? x.Value),
    })),
  ];
  const evaluationCenterOptions = [
    { value: "ALL", label: "ALL" },
    ...evaluationCenterList.map((x) => ({
      value: String(x.Value),
      label: String(x.Text ?? ""),
    })),
  ];
  const subjectOptions = [
    { value: "All", label: "All" },
    ...subjectList.map((x) => ({
      value: String(x.SubjectCode),
      label: String(x.SubjectCodeName),
    })),
  ];

  const columns = useMemo(
    () => [
      { key: "sn", header: "Sr. No." },
      { key: "Institute", header: "Institute" },
      { key: "Course", header: "Course" },
      { key: "TotalExaminee", header: "Total Examinee" },
      { key: "TotalPass", header: "Total Pass" },
      { key: "TotalFail", header: "Total Fail" },
      { key: "TotalResultHold", header: "Total Result Hold" },
      { key: "TotalAbsent", header: "Total Absent" },
      { key: "TotalPending", header: "Total Pending" },
      { key: "actions", header: "Action" },
    ],
    [],
  );

  const renderCell = (item, column) => {
    if (column.key === "sn") return rows.indexOf(item) + 1;
    if (column.key === "actions")
      return (
        <button
          type="button"
          onClick={() => openDetailedResult(item)}
          className="inline-flex items-center gap-2 rounded bg-sky-600 px-5 py-1 text-sm font-normal text-white hover:bg-sky-700"
        >
          {/* <FaExternalLinkAlt />  */}
          View Details
        </button>
      );
    return item[column.key] ?? 0;
  };

  return (
    <div className="w-full p-4">
      <fieldset className="mb-6 rounded-lg border border-gray-300 bg-white shadow-lg">
        <legend
          className={`ml-4 flex items-center rounded-md px-3 py-1.5 text-base font-semibold text-white ${color}`}
        >
          <FaFileAlt className="mr-2" /> Course Wise Result status
        </legend>
        <div className="px-5 pb-6 pt-4">
          <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <DropdownComponent
              label="Exam Type"
              required
              options={examTypeOptions}
              value={formData.examTypeId}
              onChange={handleExamType}
            />
            <DropdownComponent
              label="Exam Duration"
              required
              options={durationOptions}
              value={formData.examDuration}
              onChange={handleDurationChange}
              loading={durationLoading}
              disabled={!formData.examTypeId}
            />
            <DropdownComponent
              label="Examination"
              required
              options={examOptions}
              value={formData.examination}
              onChange={handleExaminationChange}
              loading={examLoading}
              disabled={!formData.examDuration}
            />
          </div>
          <hr className="mb-4" />
          <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <DropdownComponent
              label="District"
              options={districtOptions}
              value={formData.district}
              onChange={handleDistrictChange}
              loading={districtLoading}
              disabled={isDistrictUser || isInstituteUser}
            />
            <DropdownComponent
              label="Institute"
              options={instituteOptions}
              value={formData.institute}
              onChange={handleInstituteChange}
              loading={instituteLoading}
              disabled={isInstituteUser || !formData.district}
            />
            <DropdownComponent
              label="Course"
              options={courseOptions}
              value={formData.course}
              onChange={handleCourseChange}
              loading={courseLoading}
              disabled={!formData.district || formData.institute === "ALL"}
            />
          </div>
          <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <DropdownComponent
              label="Batch"
              options={batchOptions}
              value={formData.batch}
              onChange={set("batch")}
              loading={batchLoading}
              disabled={
                formData.institute === "ALL" || formData.course === "All"
              }
            />
            <DropdownComponent
              label="Marks Submission Status"
              options={MARKS_STATUS_OPTIONS}
              value={formData.marksSubmissionStatus}
              onChange={set("marksSubmissionStatus")}
            />
            <DropdownComponent
              label="Evaluation Center"
              options={evaluationCenterOptions}
              value={formData.evaluationCenter}
              onChange={set("evaluationCenter")}
              disabled={!formData.district}
            />
          </div>
          <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
            <DropdownComponent
              label="Subject"
              options={subjectOptions}
              value={formData.subject}
              onChange={set("subject")}
              loading={subjectLoading}
            />
            <DropdownComponent
              label="Subject Type"
              options={SUBJECT_TYPE_OPTIONS}
              value={formData.subjectType}
              onChange={set("subjectType")}
            />
          </div>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={handleSearch}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded bg-green-600 px-8 py-2 font-medium text-white hover:bg-green-700 disabled:opacity-60"
            >
              <FaSearch /> {loading ? "Loading..." : "Search"}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-2 rounded bg-red-600 px-8 py-2 font-medium text-white hover:bg-red-700"
            >
              <FaRedo /> Reset
            </button>
          </div>
        </div>
      </fieldset>

      {searched && (
        <FilteredTableComponent
          data={rows}
          columns={columns}
          filterColumns={[
            "Institute",
            "Course",
            "TotalExaminee",
            "TotalPass",
            "TotalFail",
            "TotalResultHold",
            "TotalAbsent",
          ]}
          loading={loading}
          searchable
          sortable
          exportable
          showSearch
          showExport
          showPDF
          showExcel
          renderCell={renderCell}
          exportFileName="InstituteCourseResultSummary"
          tableTitle="Institute Course Result Summary"
          maxHeight="550px"
          stickyHeader
          emptyStateMessage="No Summary Data Found"
          emptyStateSubMessage="Change the selected filters and search again."
        />
      )}
    </div>
  );
};

export default SummaryResultStatus;
