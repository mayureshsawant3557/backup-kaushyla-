import { useEffect, useState, useContext, useRef } from "react";
import FilteredTableComponent from "../formcomponent/FilteredTableComponent";
import agent from "../../lib/api/agent";
import { SwalHelper } from "../../utils/swalHelper";
import { ThemeContext } from "../Context/ThemeContext";
import {
  GetShortTermApprovedCourseUnitDetails,
  GetShortTermProposedCourseUnitDetails,
  GetSTTCourseUnitDetailsForApprovalByCoureseID,
  SaveShortTermProposedCourseUnitDetails,
  DeleteShortTermProposedCourseUnitDetails,
  GetMasterSectorByITISTT,
  GetCourseType,
  GetMasterCourseByITISTT,
} from "../../Endpoints_All/Institute/shortTermCourse";

import { GetInstituteIDByInstituteCode } from "../../Endpoints_All/Base/Institute";
import { getDeviceIP } from "../../utils/CommonHelper";
import { FiEye, FiEdit, FiPlus, FiX, FiRotateCcw, FiSave } from "react-icons/fi";
import { FaTrash } from "react-icons/fa";

import DropdownComponent from "../formcomponent/DropdownComponent";
import FormComponent from "../formcomponent/FormComponent";
import { useAuth } from "../../Hooks/AuthContext";

const isNotFound = (error) =>
  (error?.status ?? error?.response?.status) === 404;

/* ---------- Small UI pieces ---------- */

const UNIT_TONES = {
  green: "bg-green-50 text-green-700 ring-green-600/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/20",
  blue: "bg-blue-50 text-blue-700 ring-blue-600/20",
};

const UnitBadge = ({ value, tone }) => (
  <span
    className={`inline-flex min-w-[2.25rem] justify-center rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ring-1 ring-inset ${UNIT_TONES[tone]}`}
  >
    {value ?? 0}
  </span>
);

const IconButton = ({ label, onClick, tone, children }) => {
  const tones = {
    blue: "text-blue-600 hover:bg-blue-50 focus-visible:ring-blue-500",
    green: "text-green-600 hover:bg-green-50 focus-visible:ring-green-500",
    red: "text-red-600 hover:bg-red-50 focus-visible:ring-red-500",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`rounded-md p-2 transition focus:outline-none focus-visible:ring-2 ${tones[tone]}`}
    >
      {children}
    </button>
  );
};

const DetailItem = ({ label, children }) => (
  <div>
    <dt className="text-sm text-gray-500">{label}</dt>
    <dd className="mt-0.5 font-medium text-gray-900">{children || "—"}</dd>
  </div>
);

const ProposedCourse = () => {
  const [tableData, setTableData] = useState([]);
  const [proposedCourses, setProposedCourses] = useState([]);

  const [sectorOptions, setSectorOptions] = useState([]);
  const [courseTypeOptions, setCourseTypeOptions] = useState([]);
  const [courseOptions, setCourseOptions] = useState([]);

  const [sector, setSector] = useState("");
  const [courseType, setCourseType] = useState("");
  const [course, setCourse] = useState("");
  const [editingCourseId, setEditingCourseId] = useState(null);
  const [approvedUnits, setApprovedUnits] = useState(0);
  const [proposedUnits, setProposedUnits] = useState(0);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);

  const [selectedCourse, setSelectedCourse] = useState(null);
  const [instituteID, setInstituteID] = useState(0);
  const { color } = useContext(ThemeContext);
  const [ipAddress, setIpAddress] = useState("");
  const { userInfo } = useAuth();

  const formRef = useRef(null);

  useEffect(() => {
    initializePage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close the view modal with Escape
  useEffect(() => {
    if (!showViewModal) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") closeViewModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showViewModal]);

  // Bring the form into view when it opens
  useEffect(() => {
    if (showForm) {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [showForm]);

  const fetchIP = async () => {
    try {
      const ip = await getDeviceIP();
      setIpAddress(ip);
      return ip;
    } catch (err) {
      console.error("Failed to get IP:", err);
      return "";
    }
  };
  const getIP = async () => ipAddress || (await fetchIP());

  const initializePage = async () => {
    try {
      setLoading(true);
      const ip = await fetchIP();
      const loginID = userInfo?.UserLoginID;

      const instituteResponse = await agent.get(
        `${GetInstituteIDByInstituteCode}?InstituteCode=${loginID}`,
      );
      const instId = instituteResponse?.data?.Data;
      setInstituteID(instId);

      // Dropdown masters are independent of the lists - load them first
      await Promise.all([loadSectors(), loadCourseTypes()]);

      // One list failing must not block the other
      await Promise.allSettled([
        fetchApprovedCourses(instId, ip),
        loadProposedCourses(instId, ip),
      ]);
    } catch (error) {
      SwalHelper.error("Initialization Failed", error?.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchApprovedCourses = async (instId, ip) => {
    try {
      const payload = {
        InstituteId: instId,
        ExitInstituteID: 0,
        UserLoginID: userInfo?.UserLoginID,
        PageCode: "COURSE_LIST",
        ItemId: 0,
        IPAddress: ip,
      };

      const response = await agent.post(
        GetShortTermApprovedCourseUnitDetails,
        payload,
      );

      const apiData = response?.data?.Data?.Table || [];

      setTableData(
        apiData.map((item, index) => ({
          srNo: index + 1,
          sector: item.Sector,
          courseType: item.CourseType,
          course: item.CourseWithCourseCode,
          duration: item.Duration,
          approvedUnits: item.ApprovedUnits,
        })),
      );
    } catch (error) {
      if (isNotFound(error)) {
        setTableData([]);
        return;
      }
      throw error;
    }
  };

  const loadProposedCourses = async (instId, ip) => {
    try {
      const payload = {
        InstituteId: instId,
        ExitInstituteID: 0,
        UserLoginID: userInfo?.UserLoginID,
        PageCode: "COURSE_LIST",
        ItemId: 0,
        IPAddress: ip ?? ipAddress,
      };

      const response = await agent.post(
        GetShortTermProposedCourseUnitDetails,
        payload,
      );

      const data = response?.data?.Data?.Table || [];

      setProposedCourses(
        data.map((item, index) => ({
          srNo: index + 1,
          sectorId: item.SectorID,
          sector: item.Sector,
          courseTypeId: item.CourseTypeID,
          courseType: item.CourseType,
          courseId: item.CourseID,
          course: item.CourseWithCourseCode || item.CourseName || item.Course,
          duration: item.Duration,
          approvedUnits: item.ApprovedUnits,
          proposedUnits: item.ProposedUnits,
          totalUnits: item.TotalUnits,
        })),
      );
    } catch (error) {
      // 404 = "No short term proposed course unit details found." -> empty list
      if (isNotFound(error)) {
        setProposedCourses([]);
        return;
      }
      throw error;
    }
  };

  // Refresh both tables so the DB values are always what the user sees
  const refreshLists = async (instId, ip) => {
    await Promise.allSettled([
      fetchApprovedCourses(instId, ip),
      loadProposedCourses(instId, ip),
    ]);
  };

  const loadSectors = async () => {
    try {
      const response = await agent.get(`${GetMasterSectorByITISTT}?ITISTT=2`);

      const options = (response?.data?.Data || []).map((item) => ({
        value: item.Value,
        label: item.Text,
      }));

      setSectorOptions(options);
      return options;
    } catch (error) {
      return [];
    }
  };

  const loadCourseTypes = async () => {
    try {
      const response = await agent.get(GetCourseType);

      const options = (response?.data?.Data || []).map((item) => ({
        value: item.CourseTypeID,
        label: item.CourseType,
      }));

      setCourseTypeOptions(options);
      return options;
    } catch (error) {
      return [];
    }
  };

  const loadCourses = async (sectorId, courseTypeId) => {
    if (!sectorId || !courseTypeId) {
      setCourseOptions([]);
      return [];
    }

    try {
      const response = await agent.get(
        `${GetMasterCourseByITISTT}?SectorID=${sectorId}&CourseTypeID=${courseTypeId}&ITISTT=2`,
      );

      const options = (response?.data?.Data || []).map((item) => ({
        value: Number(item.Value),
        label: item.Text,
      }));

      setCourseOptions(options);
      return options;
    } catch (error) {
      if (isNotFound(error)) {
        setCourseOptions([]);
        return [];
      }
      return [];
    }
  };

  const loadCourseUnits = async (courseId) => {
    try {
      const ip = await getIP();

      const payload = {
        instituteId: instituteID,
        exitInstituteID: 0,
        userLoginID: userInfo?.UserLoginID,
        pageCode: "COURSE_LIST",
        itemId: courseId,
        ipAddress: ip,
      };

      const response = await agent.post(
        GetSTTCourseUnitDetailsForApprovalByCoureseID,
        payload,
      );

      // API returns a DataSet: the row is in Data.Table[0]
      const row = response?.data?.Data?.Table?.[0] || {};

      setApprovedUnits(Number(row.ApprovedUnits || 0));
      setProposedUnits(Number(row.ProposedUnits || 0));
    } catch (error) {
      if (isNotFound(error)) {
        setApprovedUnits(0);
        setProposedUnits(0);
      }
    }
  };

  const totalUnits = Number(approvedUnits) + Number(proposedUnits);

  const resetForm = () => {
    setSector("");
    setCourseType("");
    setCourse("");
    setCourseOptions([]);
    setApprovedUnits(0);
    setProposedUnits(0);
    setEditingCourseId(null);
  };

  const handleOpenForm = () => {
    resetForm();
    setShowForm(true);

    // Safety net: retry if the masters failed to load earlier
    if (!sectorOptions.length) loadSectors();
    if (!courseTypeOptions.length) loadCourseTypes();
  };

  const handleSectorChange = (val) => {
    setSector(val);
    setCourse("");
    setApprovedUnits(0);
    setProposedUnits(0);
    loadCourses(val, courseType);
  };

  const handleCourseTypeChange = (val) => {
    setCourseType(val);
    setCourse("");
    setApprovedUnits(0);
    setProposedUnits(0);
    loadCourses(sector, val);
  };

  const handleCourseChange = (val) => {
    const courseId = Number(val);
    setCourse(courseId);
    loadCourseUnits(courseId);
  };

  const handleEditCourse = async (row) => {
    try {
      setShowForm(true);
      setEditingCourseId(row.courseId);

      const sectors = sectorOptions.length ? sectorOptions : await loadSectors();
      const types = courseTypeOptions.length
        ? courseTypeOptions
        : await loadCourseTypes();

      // Prefer IDs from the row; fall back to label lookup
      const sectorId =
        row.sectorId ?? sectors.find((s) => s.label === row.sector)?.value;
      const courseTypeId =
        row.courseTypeId ?? types.find((c) => c.label === row.courseType)?.value;
      setSector(sectorId);
      setCourseType(courseTypeId);
      await loadCourses(sectorId, courseTypeId);
      setCourse(Number(row.courseId));
      // Show the row's values immediately, then confirm them from the API
      setApprovedUnits(Number(row.approvedUnits || 0));
      setProposedUnits(Number(row.proposedUnits || 0));
      loadCourseUnits(Number(row.courseId));
      SwalHelper.toast("info", "Editing course");
    } catch (error) {
      // Edit failed silently; the form stays open for the user to retry
    }
  };

  const handleAddCourse = async () => {
    try {
      if (!sector || !courseType || !course || Number(proposedUnits) <= 0) {
        return SwalHelper.warning(
          "Validation",
          "Please fill all required fields",
        );
      }
      setSaving(true);
      SwalHelper.loading("Saving Course...", "Please wait");
      const ip = await getIP();
      const selected = courseOptions.find((c) => c.value === course);
      const payload = {
        instituteId: instituteID,
        courseId: course,
        courseCode: selected?.label || "",
        course: selected?.label || "",
        proposedUnits: Number(proposedUnits),
        approvedUnits: Number(approvedUnits),
        totalUnits: Number(totalUnits),
        isEditAllowed: true,
        isDeleteAllowed: true,
        lastModifiedOn: new Date().toISOString(),
        userLoginID: userInfo?.UserLoginID,
        ipAddress: ip,
        pageCode: "COURSE_LIST",
        requiredItems: "",
        perUnitNorms: "",
        requiredForProposedUnits: "",
        requiredForApprovedUnits: "",
        requiredForTotalUnits: "",
      };

      await agent.post(SaveShortTermProposedCourseUnitDetails, payload);
      SwalHelper.close();
      await SwalHelper.success("Success", "Course saved successfully");
      // Reload from the database so the tables show the saved values
      await refreshLists(instituteID, ip);
      resetForm();
    } catch (error) {
      SwalHelper.close();
      SwalHelper.error(
        "Save Failed",
        error?.response?.data?.message ||
          error?.message ||
          "Error saving course",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCourse = async (row) => {
    try {
      const confirm = await SwalHelper.confirm({
        title: "Delete Course?",
        text: "This action cannot be undone",
        confirmText: "Yes, Delete",
        cancelText: "Cancel",
      });

      if (!confirm.isConfirmed) return;

      SwalHelper.loading("Deleting Course...");

      const ip = await getIP();
      const courseName =
        row.course ||
        proposedCourses.find((c) => c.courseId === row.courseId)?.course ||
        "";

      const payload = {
        instituteId: instituteID,
        courseId: row.courseId,
        courseCode: courseName,
        course: courseName,
        proposedUnits: row.proposedUnits,
        approvedUnits: row.approvedUnits,
        totalUnits: row.totalUnits,
        isEditAllowed: true,
        isDeleteAllowed: true,
        lastModifiedOn: new Date().toISOString(),
        userLoginID: userInfo?.UserLoginID,
        ipAddress: ip,
        pageCode: "COURSE_LIST",
        requiredItems: "",
        perUnitNorms: "",
        requiredForProposedUnits: "",
        requiredForApprovedUnits: "",
        requiredForTotalUnits: "",
      };

    await agent.post(DeleteShortTermProposedCourseUnitDetails, payload);

      SwalHelper.close();
      SwalHelper.success("Deleted", "Course deleted successfully");

      // If this was the last course, backend returns 404 -> handled as empty list
      await refreshLists(instituteID, ip);
    } catch (error) {
      SwalHelper.close();
      SwalHelper.error(
        "Delete Failed",
        error?.response?.data?.message ||
          error?.message ||
          "Error deleting course",
      );
    }
  };

  const handleViewCourse = (row) => {
    setSelectedCourse(row);
    setShowViewModal(true);
  };

  const closeViewModal = () => {
    setShowViewModal(false);
    setSelectedCourse(null);
  };

  const approvedTotalUnits = tableData.reduce(
    (sum, c) => sum + Number(c.approvedUnits || 0),
    0,
  );

  const proposedTotals = {
    approvedUnits: proposedCourses.reduce(
      (sum, c) => sum + Number(c.approvedUnits || 0),
      0,
    ),
    proposedUnits: proposedCourses.reduce(
      (sum, c) => sum + Number(c.proposedUnits || 0),
      0,
    ),
    totalUnits: proposedCourses.reduce(
      (sum, c) => sum + Number(c.totalUnits || 0),
      0,
    ),
  };

  /* ---------- Table config ---------- */

  const columns = [
    { header: "Sr.No.", key: "srNo", className: "text-center" },
    { header: "Sector", key: "sector", className: "text-center" },
    { header: "Course Type", key: "courseType", className: "text-center" },
    { header: "Course", key: "course", className: "text-left" },
    { header: "Duration", key: "duration", className: "text-center" },
    { header: "Approved Units", key: "approvedUnits", className: "text-center" },
  ];

  const proposedColumns = [
    { header: "Sr.No.", key: "srNo", className: "text-center" },
    { header: "Sector", key: "sector", className: "text-center" },
    { header: "Course Type", key: "courseType", className: "text-center" },
    { header: "Course", key: "course", className: "text-left" },
    { header: "Duration", key: "duration", className: "text-center" },
    { header: "Approved Units", key: "approvedUnits", className: "text-center" },
    { header: "Proposed Units", key: "proposedUnits", className: "text-center" },
    { header: "Total Units", key: "totalUnits", className: "text-center" },
    { header: "Action", key: "actions", className: "text-center" },
  ];

  const renderApprovedCell = (row, column) => {
    if (column.key === "course") {
      return <span className="font-medium text-gray-900">{row.course}</span>;
    }
    if (column.key === "approvedUnits") {
      return <UnitBadge value={row.approvedUnits} tone="green" />;
    }
    return row[column.key];
  };

  const renderProposedCell = (row, column) => {
    switch (column.key) {
      case "course":
        return <span className="font-medium text-gray-900">{row.course}</span>;

      case "approvedUnits":
        return <UnitBadge value={row.approvedUnits} tone="green" />;

      case "proposedUnits":
        return <UnitBadge value={row.proposedUnits} tone="amber" />;

      case "totalUnits":
        return <UnitBadge value={row.totalUnits} tone="blue" />;

      case "actions":
        return (
          <div className="flex justify-center gap-1">
            <IconButton
              label="View course"
              tone="blue"
              onClick={() => handleViewCourse(row)}
            >
              <FiEye size={18} />
            </IconButton>
            <IconButton
              label="Edit course"
              tone="green"
              onClick={() => handleEditCourse(row)}
            >
              <FiEdit size={18} />
            </IconButton>
            <IconButton
              label="Delete course"
              tone="red"
              onClick={() => handleDeleteCourse(row)}
            >
              <FaTrash size={16} />
            </IconButton>
          </div>
        );

      default:
        return row[column.key];
    }
  };

  const renderProposedFooter = () => (
    <tr className="bg-green-100 font-bold h-6">
      <td colSpan="5" className="text-right pr-2 py-2">
        Total
      </td>
      <td className="text-center py-2">{proposedTotals.approvedUnits}</td>
      <td className="text-center py-2">{proposedTotals.proposedUnits}</td>
      <td className="text-center py-2">{proposedTotals.totalUnits}</td>
      <td className="py-2"></td>
    </tr>
  );

  const editingCourseLabel =
    editingCourseId !== null
      ? courseOptions.find((c) => c.value === course)?.label
      : null;

  return (
    <div className="min-h-screen bg-gray-100 p-3 sm:p-4">
      {/* Approved courses */}
      <fieldset className="rounded border border-gray-300 bg-gray-50 p-4 sm:p-6">
        <legend className={`${color} rounded px-4 py-1 text-white`}>
          Approved Course List
        </legend>

        <FilteredTableComponent
          data={tableData}
          columns={columns}
          renderCell={renderApprovedCell}
          loading={loading}
          customFooter={
            <tr className="bg-blue-100 font-bold h-6">
              <td colSpan="5" className="text-right pr-2 py-2">
                Total
              </td>
              <td className="text-center text-blue-700 py-2">
                {approvedTotalUnits}
              </td>
            </tr>
          }
        />

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={handleOpenForm}
            className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            <FiPlus size={16} aria-hidden="true" />
            Add New Course
          </button>
        </div>
      </fieldset>

      {/* Add / edit form */}
      {showForm && (
        <fieldset
          ref={formRef}
          className="mt-6 scroll-mt-4 rounded bg-white p-4 shadow sm:p-6"
        >
          <legend className={`${color} rounded px-4 py-1 text-white`}>
            {editingCourseId ? "Edit Proposed Course" : "Add Proposed Course"}
          </legend>

          {editingCourseId !== null && (
            <div className="mt-2 flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <FiEdit size={14} aria-hidden="true" />
              <span>
                Editing
                {editingCourseLabel ? `: ${editingCourseLabel}` : " course"}.
                Only the proposed units can be changed.
              </span>
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <DropdownComponent
              label="Sector *"
              options={sectorOptions}
              value={sector}
              disabled={editingCourseId !== null}
              onChange={handleSectorChange}
            />

            <DropdownComponent
              label="Course Type *"
              options={courseTypeOptions}
              value={courseType}
              disabled={editingCourseId !== null}
              onChange={handleCourseTypeChange}
            />

            <DropdownComponent
              label="Course *"
              options={courseOptions}
              value={course}
              disabled={editingCourseId !== null}
              onChange={handleCourseChange}
            />

            <FormComponent
              label="Approved Units"
              value={approvedUnits}
              disabled
            />

            <FormComponent
              label="Proposed Units *"
              value={proposedUnits}
              onChange={setProposedUnits}
            />

            <FormComponent label="Total Units" value={totalUnits} disabled />
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-gray-200 pt-4">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="inline-flex items-center gap-2 rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 focus-visible:ring-offset-2"
            >
              <FiX size={16} aria-hidden="true" />
              Close
            </button>

            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-2 rounded-md border border-yellow-400 bg-yellow-50 px-4 py-2 text-sm font-medium text-yellow-800 transition hover:bg-yellow-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-500 focus-visible:ring-offset-2"
            >
              <FiRotateCcw size={16} aria-hidden="true" />
              Reset
            </button>

            <button
              type="button"
              onClick={handleAddCourse}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-md bg-green-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-green-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <FiSave size={16} aria-hidden="true" />
              {saving
                ? "Saving…"
                : editingCourseId
                  ? "Update Units"
                  : "Add Course"}
            </button>
          </div>
        </fieldset>
      )}

      {/* Proposed courses */}
      <fieldset className="mt-6 rounded bg-white p-4 shadow sm:p-6">
        <legend className={`${color} rounded px-4 py-1 text-white`}>
          Proposed Courses
        </legend>

        <FilteredTableComponent
          data={proposedCourses}
          columns={proposedColumns}
          renderCell={renderProposedCell}
          loading={loading}
          customFooter={renderProposedFooter()}
        />
      </fieldset>

      {/* View course modal */}
      {showViewModal && selectedCourse && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={closeViewModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="view-course-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`${color} sticky top-0 z-10 flex items-center justify-between px-5 py-3 text-white`}
            >
              <h2 id="view-course-title" className="text-lg font-semibold">
                Course details
              </h2>
              <button
                type="button"
                onClick={closeViewModal}
                aria-label="Close"
                className="rounded-full p-1.5 transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <FiX size={18} />
              </button>
            </div>

            <div className="space-y-6 p-5 sm:p-6">
              <div>
                <p className="text-sm text-gray-500">Course</p>
                <p className="text-lg font-semibold text-gray-900">
                  {selectedCourse.course}
                </p>
              </div>

              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <DetailItem label="Sector">{selectedCourse.sector}</DetailItem>
                <DetailItem label="Course type">
                  {selectedCourse.courseType}
                </DetailItem>
                <DetailItem label="Duration">
                  {selectedCourse.duration}
                </DetailItem>
              </dl>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg bg-green-50 p-3 text-center">
                  <p className="text-xs text-green-800">Approved units</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums text-green-700">
                    {selectedCourse.approvedUnits ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-amber-50 p-3 text-center">
                  <p className="text-xs text-amber-800">Proposed units</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums text-amber-700">
                    {selectedCourse.proposedUnits ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-blue-50 p-3 text-center">
                  <p className="text-xs text-blue-800">Total units</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums text-blue-700">
                    {selectedCourse.totalUnits ?? 0}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-gray-200 px-5 py-3">
              <button
                type="button"
                onClick={closeViewModal}
                className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProposedCourse;