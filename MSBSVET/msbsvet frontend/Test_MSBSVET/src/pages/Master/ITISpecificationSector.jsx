import React, { useState, useEffect, useCallback, useMemo, useContext } from "react";
import { FaEye, FaTrash } from "react-icons/fa";
import { MasterTableService } from "../../lib/services/MasterTableService";
import UploadPdf from "../../Component/formcomponent/UploadPdf";
import FilteredTableComponent from "../../Component/formcomponent/FilteredTableComponent";
import { ThemeContext } from "../../Component/Context/ThemeContext";
import Loader from "../../Component/formcomponent/Loader";

const EMPTY_FORM = {
  ID: "",
  SectorName: "",
  SpecificationDocument: "",
  IsActive: true,
};

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];
const MAX_SIZE = 5 * 1024 * 1024; // 5 MB

// ── helpers ──────────────────────────────────────────────────────────────────
const normalise = (raw) =>
  raw.map((item, i) => ({
    _rowKey: `row-${i}`,
    ID: item.ID != null ? Number(item.ID) : null,
    SectorName: item.SectorName ?? "",
    SpecificationDocument: item.SpecificationDocument ?? "",
    IsActive:
      item.IsActive === true ||
      item.IsActive === 1 ||
      item.isactive === true ||
      item.isactive === 1,
  }));

const buildPayload = (form) => ({
  ID: Number(form.ID) || 0,
  SectorName: (form.SectorName ?? "").trim(),
  SpecificationDocument: (form.SpecificationDocument ?? "").trim(),
  IsActive: form.IsActive === true || form.IsActive === 1,
});

// Generates a short, storage-safe random key. Used as the upload "userLoginID"
// so the Azure blob path never depends on the client-side previewed/derived
// database ID (which is not guaranteed to match what the backend assigns).
const generateUploadKey = () =>
  (typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

// ── small inline icons ─────────────────────────────────────────────────────
const EditIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="h-4 w-4"
  >
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);

const TrashIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="h-4 w-4"
  >
    <path d="M3 6h18" />
    <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
  </svg>
);

const BackIcon = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M19 12H5" />
    <path d="M12 19l-7-7 7-7" />
  </svg>
);

const CloseIcon = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M18 6L6 18" />
    <path d="M6 6l12 12" />
  </svg>
);

export default function MasterITISpecificationSector() {
  const { color } = useContext(ThemeContext); // e.g. "bg-[#002060]"

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedFilter, setSelectedFilter] = useState("All");
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [currentRecord, setCurrentRecord] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});

  // ── Document upload state (same pattern as MasterSignatureAuthority) ──
  const [specificationFile, setSpecificationFile] = useState(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewType, setPreviewType] = useState(null);

  // Stable per-panel-session key for the upload path. Set once when the panel
  // opens (add or edit) and does NOT change while the panel is open, so the
  // blob path stays consistent even though the "auto" ID shown for new
  // records is only a preview and may not match what the DB finally assigns.
  const [uploadKey, setUploadKey] = useState(null);

  // ── AUTH CHECK ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const user = JSON.parse(sessionStorage.getItem("userInfoAll"));
    if (!user || Number(user.UserTypeID) !== 11) {
      window.location.href = `${window.location.origin}`;
    }
  }, []);

  const showSuccess = (msg) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3000);
  };
  const showError = (msg) => {
    setError(msg);
    setTimeout(() => setError(null), 4000);
  };

  // ── FETCH ─────────────────────────────────────────────────────────────────
  const fetchItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await MasterTableService.getAllITISpecificationSectors();
      const raw = data?.Data ?? data?.data ?? (Array.isArray(data) ? data : []);
      setItems(normalise(raw));
    } catch (err) {
      showError(err?.response?.data?.Message || err?.message || "Failed to load sector records");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchItems(); }, [fetchItems]);
  useEffect(() => { setCurrentPage(1); }, [searchTerm, selectedFilter]);

  // ── NEXT ID (client-side derived — PREVIEW ONLY, never used for uploads) ────
  const nextPreviewID = useMemo(() => {
    if (!items || items.length === 0) return 1;
    const maxID = Math.max(...items.map((c) => Number(c.ID) || 0));
    return maxID + 1;
  }, [items]);

  // ── UPLOAD ────────────────────────────────────────────────────────────────
  // Uses the shared <UploadPdf /> component — same pattern as
  // MasterSignatureAuthority.jsx. UploadPdf handles the file picker UI and
  // calls onFileChange with { file, filePath } once the file is ready —
  // filePath is the server-relative path to use as SpecificationDocument.
  const handleSpecificationFileUpload = async (fileData) => {
    setUploadingDoc(true);
    try {
      const path = fileData?.filePath;
      if (!path) {
        throw new Error("Upload succeeded but no file path was returned.");
      }
      setSpecificationFile(fileData?.file || null);
      setCurrentRecord((p) => ({ ...p, SpecificationDocument: path }));
      showSuccess("Specification document uploaded successfully.");
    } catch (err) {
      showError(err?.message || "Failed to upload specification document.");
    } finally {
      setUploadingDoc(false);
    }
  };

  const previewDocument = () => {
    if (specificationFile) {
      const url = URL.createObjectURL(specificationFile);
      setPreviewUrl(url);
      setPreviewType(specificationFile.type);
    } else if (currentRecord.SpecificationDocument) {
      setPreviewUrl(currentRecord.SpecificationDocument);
      setPreviewType(
        currentRecord.SpecificationDocument.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image"
      );
    }
  };

  const previewExistingFile = (path) => {
    if (!path) return;
    setPreviewUrl(path);
    setPreviewType(path.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image");
  };

  const closePreview = () => {
    if (previewUrl && specificationFile) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPreviewType(null);
  };

  const removeDocument = () => {
    setSpecificationFile(null);
    setCurrentRecord((p) => ({ ...p, SpecificationDocument: "" }));
  };

  // ── INSERT ────────────────────────────────────────────────────────────────
  const handleInsert = async (form) => {
    setActionLoading(true);
    try {
      const payload = buildPayload(form);
      const response = await MasterTableService.insertITISpecificationSector(payload);
      showSuccess(response?.Data?.Message || response?.message || "Sector added successfully");
      setIsPanelOpen(false);
      await fetchItems();
    } catch (err) {
      showError(err?.response?.data?.Message || err?.message || "Failed to add sector");
    } finally {
      setActionLoading(false);
    }
  };

  // ── UPDATE ────────────────────────────────────────────────────────────────
  const handleUpdate = async (form) => {
    setActionLoading(true);
    try {
      const data = await MasterTableService.updateITISpecificationSector(buildPayload(form));
      showSuccess(data?.Data?.Message || data?.message || "Sector updated successfully");
      setIsPanelOpen(false);
      await fetchItems();
    } catch (err) {
      showError(err?.response?.data?.Message || err?.message || "Failed to update sector");
    } finally {
      setActionLoading(false);
    }
  };

  // ── DELETE ────────────────────────────────────────────────────────────────
  const handleDelete = async (item) => {
    if (!window.confirm(`Delete Sector "${item.SectorName}" (ID ${item.ID})?`)) return;
    setActionLoading(true);
    try {
      const data = await MasterTableService.softDeleteITISpecificationSector(Number(item.ID));
      showSuccess(data?.message || data?.Data?.Message || "Sector deleted successfully");
      await fetchItems();
    } catch (err) {
      showError(err?.response?.data?.Message || err?.message || "Failed to delete sector");
    } finally {
      setActionLoading(false);
    }
  };

  // ── TOGGLE STATUS ─────────────────────────────────────────────────────────
  const toggleStatusInline = async (item) => {
    const updated = { ...item, IsActive: !item.IsActive };
    setItems((prev) => prev.map((f) => (f._rowKey === item._rowKey ? updated : f)));
    try {
      await MasterTableService.updateITISpecificationSector(buildPayload(updated));
      showSuccess(`Status set to ${updated.IsActive ? "Active" : "Inactive"}`);
    } catch (err) {
      setItems((prev) => prev.map((f) => (f._rowKey === item._rowKey ? item : f)));
      showError(err?.response?.data?.Message || err?.message || "Failed to update status");
    }
  };

  // ── FORM SUBMIT ───────────────────────────────────────────────────────────
  const handleFormSubmit = (e) => {
    e.preventDefault();
    const errs = {};
    if (!currentRecord.SectorName?.trim()) errs.SectorName = true;
    setFormErrors(errs);
    if (Object.keys(errs).length > 0) {
      showError("Sector Name is required");
      return;
    }
    isEditing ? handleUpdate(currentRecord) : handleInsert(currentRecord);
  };

  const handleOpenPanel = (record = EMPTY_FORM, editMode = false) => {
    setFormErrors({});
    setSpecificationFile(null);
    if (editMode) {
      setCurrentRecord({
        ...record,
        IsActive: record.IsActive ?? true,
      });
      // Edit mode: the record already has a real DB ID, safe to use directly.
      setUploadKey(String(record.ID));
    } else {
      setCurrentRecord({
        ...EMPTY_FORM,
        ID: nextPreviewID, // display/preview only — NOT used for the upload path
      });
      // Add mode: generate a fresh, independent key. Never derive this from
      // nextPreviewID, since that's only a guess at the ID the backend will
      // assign and can drift (concurrent inserts, gaps from deletes, etc.).
      setUploadKey(generateUploadKey());
    }
    setIsEditing(editMode);
    setIsPanelOpen(true);
  };

  const set = (field) => (e) => setCurrentRecord((p) => ({ ...p, [field]: e.target.value }));

  // ── FILTERING ─────────────────────────────────────────────────────────────
  const filteredItems = items.filter((f) => {
    const matchStatus =
      selectedFilter === "All" ? true :
      selectedFilter === "Active" ? f.IsActive : !f.IsActive;

    const term = searchTerm.trim().toLowerCase();
    const matchSearch = term
      ? [
          f.ID,
          f.SectorName,
          f.IsActive ? "active" : "inactive",
        ]
          .filter((v) => v !== null && v !== undefined)
          .some((v) => String(v).toLowerCase().includes(term))
      : true;

    return matchStatus && matchSearch;
  });

  const stats = {
    TotalCount: items.length,
    ActiveCount: items.filter((f) => f.IsActive).length,
    InactiveCount: items.filter((f) => !f.IsActive).length,
  };

  // ── TABLE COLUMNS FOR FilteredTableComponent ──────────────────────────────
  const columns = [
    {
      key: "ID",
      header: "ID",
      width: "90px",
      headerClassName: "text-center",
      className: "text-center font-mono",
    },
    { key: "SectorName", header: "Sector Name", className: "font-medium" },
    {
      key: "SpecificationDocument",
      header: "Specification Document",
      sortable: false,
    },
    { key: "IsActive", header: "Status", sortable: false },
    {
      key: "actions",
      header: "Actions",
      headerClassName: "text-right",
      className: "text-right",
      sortable: false,
      excludeFromExport: true,
      width: "90px",
    },
  ];

  const renderSectorCell = (item, column) => {
    switch (column.key) {
      case "SpecificationDocument":
        return item.SpecificationDocument ? (
          <button
            onClick={() => previewExistingFile(item.SpecificationDocument)}
            className="inline-flex items-center gap-1.5 text-indigo-600 hover:text-indigo-800 text-xs font-medium"
          >
            📄 View
          </button>
        ) : (
          <span className="text-xs text-slate-400">No file</span>
        );

      case "IsActive":
        return (
          <button
            onClick={() => toggleStatusInline(item)}
            disabled={actionLoading}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium border text-xs transition-all active:scale-95 disabled:opacity-50 ${
              item.IsActive
                ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                : "bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${item.IsActive ? "bg-emerald-500" : "bg-rose-500"}`} />
            {item.IsActive ? "Active" : "Inactive"}
          </button>
        );

      case "actions":
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <button
              type="button"
              onClick={() => handleOpenPanel(item, true)}
              title="Edit"
              aria-label={`Edit ${item.SectorName}`}
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-violet-600 bg-violet-50 hover:bg-violet-600 hover:text-white transition-all active:scale-95"
            >
              <EditIcon />
            </button>
            <button
              type="button"
              onClick={() => handleDelete(item)}
              disabled={actionLoading}
              title="Delete"
              aria-label={`Delete ${item.SectorName}`}
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-rose-600 bg-rose-50 hover:bg-rose-600 hover:text-white transition-all active:scale-95 disabled:opacity-50"
            >
              <TrashIcon />
            </button>
          </span>
        );

      default:
        return undefined;
    }
  };

  // ── RENDER ────────────────────────────────────────────────────────────────
  return (
    <>
      {/* Loader - shows when loading or actionLoading is true */}
      {(loading || actionLoading) && <Loader />}

      <div className="min-h-screen bg-slate-50 text-slate-800 font-sans antialiased flex flex-col">
        {/* Toast */}
        {successMsg && (
          <div className="fixed top-4 right-4 z-[9999] bg-emerald-600 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2">
            ✓ {successMsg}
          </div>
        )}
        {error && (
          <div className="fixed top-4 right-4 z-[9999] bg-rose-600 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2">
            ✕ {error}
          </div>
        )}

        {/* Header */}
        <header className="border-b border-slate-200 bg-white/80 backdrop-blur-md sticky top-0 z-70 px-6 py-4 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-3">
            <div
              className={`h-9 w-9 rounded-xl ${color} flex items-center justify-center font-bold shadow-md text-white`}
            >
              S
            </div>
            <h1 className="text-md font-bold tracking-tight text-slate-900">
              ITI Specification Sector
            </h1>
          </div>
        </header>

        <div className="flex flex-1 relative overflow-hidden">
          <main className="flex-1 p-6 space-y-6 overflow-y-auto max-w-7xl mx-auto w-full">
            {/* Stats */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white border border-slate-200 p-4 rounded-xl flex items-center justify-between shadow-xs hover:shadow-md transition-shadow">
                <div>
                  <p className="text-xs text-slate-500 font-medium">
                    Total Sectors
                  </p>
                  <h3 className="text-2xl font-bold text-slate-900 mt-1">
                    {stats.TotalCount.toLocaleString()}
                  </h3>
                </div>
                <span className="p-2 bg-slate-100 rounded-lg text-xl">📋</span>
              </div>
              <div className="bg-white border border-slate-200 p-4 rounded-xl flex items-center justify-between shadow-xs hover:shadow-md transition-shadow">
                <div>
                  <p className="text-xs text-emerald-600 font-medium">
                    Active Sectors
                  </p>
                  <h3 className="text-2xl font-bold text-emerald-600 mt-1">
                    {stats.ActiveCount.toLocaleString()}
                  </h3>
                </div>
                <span className="p-2 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-bold">
                  ● Live
                </span>
              </div>
              <div className="bg-white border border-slate-200 p-4 rounded-xl flex items-center justify-between shadow-xs hover:shadow-md transition-shadow">
                <div>
                  <p className="text-xs text-rose-600 font-medium">
                    Inactive Sectors
                  </p>
                  <h3 className="text-2xl font-bold text-rose-600 mt-1">
                    {stats.InactiveCount.toLocaleString()}
                  </h3>
                </div>
                <span className="p-2 bg-rose-50 text-rose-700 rounded-lg text-xs font-bold">
                  ○ Down
                </span>
              </div>
            </div>

            {/* Status tabs row — Back / Close live here */}
            <div className="bg-white border border-slate-200 p-3 rounded-xl shadow-xs flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.history.back()}
                  title="Back"
                  className="flex items-center gap-2 pl-2 pr-2 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-full transition-all active:scale-95 shadow-sm"
                >
                  <span className="h-4 w-4 flex items-center justify-center rounded-full bg-white/20 text-white">
                    <BackIcon className="h-3 w-3" />
                  </span>
                  Back
                </button>

                <button
                  type="button"
                  onClick={() => {
                    window.location.href = `${window.location.origin}`;
                  }}
                  title="Close"
                  className="flex items-center gap-2 pl-2 pr-2 py-2 bg-rose-600 hover:bg-rose-600 text-white text-xs font-semibold rounded-full transition-all active:scale-95 shadow-sm"
                >
                  <span className="h-4 w-4 flex items-center justify-center rounded-full bg-white/20 text-white">
                    <CloseIcon className="h-3 w-3" />
                  </span>
                  Close
                </button>
              </div>

              <div className="flex bg-slate-100 p-1 border border-slate-200 rounded-lg w-full md:w-fit">
                {["All", "Active", "Inactive"].map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setSelectedFilter(tab)}
                    className={`text-xs px-4 py-1.5 font-medium rounded-md transition-all w-full md:w-auto ${
                      selectedFilter === tab
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {/* Toolbar — Search and Add New Record */}
            <div className="flex items-center gap-3">
              <div className="flex-1 flex justify-center">
                {/* <div className="relative w-full max-w-sm">
                  <input
                    type="text"
                    placeholder="🔍 Search sectors..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 transition-all"
                  />
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.35-4.35" />
                  </svg>
                </div> */}
              </div>

              <button
                onClick={() => handleOpenPanel(EMPTY_FORM, false)}
                className={`shrink-0 ${color} text-white text-xs font-semibold px-4 py-2 rounded-xl active:scale-95 transition-all shadow-md whitespace-nowrap hover:opacity-90`}
              >
                + Add New Record
              </button>
            </div>

            {/* Table */}
            <FilteredTableComponent
              data={filteredItems}
              columns={columns}
              renderCell={renderSectorCell}
              loading={loading}
              tableId="iti-specification-sectors-table"
              emptyStateMessage="No sector records found"
              emptyStateSubMessage="Try adjusting your search or filters"
            />
          </main>

          {/* Fullscreen Square Modal */}
          {isPanelOpen && (
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[70] flex items-center justify-center p-4 sm:p-8"
              onClick={() => setIsPanelOpen(false)}
            >
              <div
                className="bg-white border border-slate-200 shadow-2xl rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className={`p-5 border-b border-slate-200 flex items-center justify-between shrink-0 text-white ${color}`}>
                  <div>
                    <h3 className="text-lg font-bold text-white">
                      {isEditing ? "✏️ Edit Sector" : "✨ Add New Sector"}
                    </h3>
                    <p className="text-xs text-violet-100 mt-0.5">
                      {isEditing
                        ? "Update the sector record below"
                        : "Fill in all fields to create a new sector"}
                    </p>
                  </div>
                  <button
                    onClick={() => setIsPanelOpen(false)}
                    className="opacity-80 hover:opacity-100 text-xl p-2 hover:bg-white/20 rounded-lg transition-all"
                  >
                    ✕
                  </button>
                </div>

                <form
                  onSubmit={handleFormSubmit}
                  className="p-6 flex-1 overflow-y-auto"
                >
                  <div className="grid grid-cols-2 gap-4">
                    {/* ID — always visible, read-only. Auto-fetched (next available) in add mode. */}
                    <div>
                      <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                        ID
                        <span className="text-slate-400 font-normal ml-1">
                          {isEditing ? "(RO)" : "(auto)"}
                        </span>
                      </label>
                      <input
                        type="text"
                        value={currentRecord.ID ?? ""}
                        disabled
                        className="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm font-mono bg-slate-50 text-slate-500 cursor-not-allowed"
                      />
                      {!isEditing && (
                        <p className="text-[11px] text-slate-400 mt-1">
                          Preview only — the database will assign the final ID on save.
                        </p>
                      )}
                    </div>

                    {/* Sector Name */}
                    <div className="col-span-2">
                      <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                        Sector Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={currentRecord.SectorName}
                        onChange={set("SectorName")}
                        placeholder="e.g., Electrical Trainer"
                        className={`w-full px-3 py-2.5 border rounded-lg text-sm text-slate-800 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100 transition-all placeholder:text-slate-300 ${
                          formErrors.SectorName ? "border-rose-400" : "border-slate-200"
                        }`}
                      />
                    </div>

                    {/* Specification Document — same UploadPdf pattern as MasterSignatureAuthority */}
                    <div className="col-span-2">
                      <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                        Specification Document
                      </label>

                      <div className="flex items-center gap-3">
                        <UploadPdf
                          file={
                            specificationFile
                              ? { file: specificationFile, filePath: currentRecord.SpecificationDocument }
                              : currentRecord.SpecificationDocument
                              ? { filePath: currentRecord.SpecificationDocument }
                              : null
                          }
                          onFileChange={handleSpecificationFileUpload}
                          buttonClassName="bg-indigo-600 hover:bg-indigo-700"
                          buttonText={uploadingDoc ? "Uploading..." : "Upload Document"}
                          id="specificationDocument"
                          allowedFileTypes="pdf, jpg, jpeg, png"
                          maxFileSize="5 MB"
                          required={false}
                          label="Specification Document"
                          showLabel={false}
                          uniquefilepath={currentRecord.SpecificationDocument}
                          userTypeId={0}
                          userLoginID={uploadKey ?? "sector"}
                          disabled={actionLoading}
                          tooltip="Upload Specification Document (PNG/JPG/PDF, Max 5MB)"
                          tooltipPosition="right"
                        />

                        {currentRecord.SpecificationDocument && (
                          <>
                            <button type="button" onClick={previewDocument} className="text-indigo-600 hover:text-purple-600" title="Preview">
                              <FaEye size={16} />
                            </button>
                            <button type="button" onClick={removeDocument} className="text-rose-500 hover:text-rose-700" title="Remove">
                              <FaTrash size={16} />
                            </button>
                          </>
                        )}
                      </div>

                      {specificationFile && (
                        <p className="text-xs text-slate-500 mt-1 truncate max-w-full">📄 {specificationFile.name}</p>
                      )}

                      <p className="text-[11px] text-slate-400 mt-1">Allowed: PNG, JPG, PDF · Max {(MAX_SIZE / (1024 * 1024)).toFixed(0)} MB</p>
                    </div>

                    {/* IsActive Toggle */}
                    <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl col-span-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <label className="text-sm font-semibold text-slate-800 block select-none">
                            Status
                          </label>
                          <span className="text-[11px] text-slate-500 block mt-0.5">
                            {currentRecord.IsActive ? "Active & visible" : "Disabled & hidden"}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCurrentRecord((p) => ({ ...p, IsActive: !p.IsActive }))}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-violet-500 focus:ring-offset-2 shrink-0 ${
                            currentRecord.IsActive ? "bg-violet-600" : "bg-slate-300"
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              currentRecord.IsActive ? "translate-x-6" : "translate-x-1"
                            }`}
                          />
                        </button>
                      </div>
                      <div className="mt-3">
                        <span
                          className={`text-xs font-semibold px-2.5 py-1 rounded-full inline-flex items-center gap-1.5 ${
                            currentRecord.IsActive ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${currentRecord.IsActive ? "bg-emerald-500" : "bg-rose-500"}`} />
                          {currentRecord.IsActive ? "Active" : "Inactive"}
                        </span>
                      </div>
                    </div>

                    {/* Record Preview */}
                    <div className="col-span-2 bg-gradient-to-br from-violet-50 to-purple-100/50 border border-violet-200 rounded-xl p-4">
                      <p className="text-[10px] font-bold text-violet-600 uppercase tracking-wider mb-2 flex items-center gap-1">
                        <span>👁️</span> Record Preview
                      </p>
                      <div className="grid grid-cols-2 gap-x-6 gap-y-1">
                        {[
                          ["ID", `#${currentRecord.ID}`],
                          ["Sector Name", currentRecord.SectorName || "—"],
                        ].map(([label, val]) => (
                          <div
                            key={label}
                            className="flex justify-between text-sm py-1 border-b border-violet-100"
                          >
                            <span className="text-slate-500">{label}</span>
                            <span className="font-mono font-semibold text-slate-800 text-right max-w-[60%] truncate">
                              {val}
                            </span>
                          </div>
                        ))}
                        <div className="flex justify-between text-sm py-1 border-b border-violet-100">
                          <span className="text-slate-500">Document</span>
                          <span className="font-mono font-semibold text-slate-800">
                            {currentRecord.SpecificationDocument ? "✅ Attached" : "—"}
                          </span>
                        </div>
                        <div className="flex justify-between text-sm py-1 col-span-2">
                          <span className="text-slate-500">Status</span>
                          <span
                            className={`font-semibold ${currentRecord.IsActive ? "text-emerald-600" : "text-rose-600"}`}
                          >
                            {currentRecord.IsActive ? "Active" : "Inactive"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Submit (kept inside form so Enter key still works) */}
                  <button type="submit" className="hidden" aria-hidden="true" />
                </form>

                {/* Bottom action bar: Back / Save — Save button themed via ThemeContext */}
                <div className="p-4 border-t border-slate-200 bg-slate-50 flex gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsPanelOpen(false)}
                    disabled={actionLoading}
                    className="flex-1 px-4 py-2.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-sm font-semibold rounded-xl transition-colors disabled:opacity-50"
                  >
                    ⬅ Back
                  </button>
                  <button
                    type="button"
                    onClick={handleFormSubmit}
                    disabled={actionLoading}
                    className={`flex-1 px-4 py-2.5 text-sm font-bold rounded-xl shadow-md transition-all disabled:opacity-70 flex items-center justify-center gap-2 hover:opacity-90 text-white ${color}`}
                  >
                    {actionLoading && (
                      <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                    )}
                    {isEditing ? "💾 Save Changes" : "➕ Add Sector"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Preview Modal */}
      {previewUrl && (
        <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 z-[9998]">
          <div className="relative h-[80vh] w-full max-w-4xl rounded-lg bg-white shadow-lg">
            <button
              className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-red-600 text-white hover:bg-red-800 z-10"
              onClick={closePreview}
            >
              &times;
            </button>
            {previewType === "application/pdf" ? (
              <iframe src={previewUrl} title="Document Preview" className="h-full w-full rounded-b-lg" allowFullScreen />
            ) : (
              <img src={previewUrl} alt="Preview" className="h-full w-full object-contain rounded-b-lg" />
            )}
          </div>
        </div>
      )}
    </>
  );
}