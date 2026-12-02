import React, { useState, useEffect, useCallback, useMemo, useContext } from "react";
import { MasterTableService } from "../../lib/services/MasterTableService";
import FilteredTableComponent from "../../Component/formcomponent/FilteredTableComponent";
import { ThemeContext } from "../../Component/Context/ThemeContext";
import Loader from "../../Component/formcomponent/Loader";

const EMPTY_FORM = {
  CasteID:      "",
  Caste:        "",
  CasteSrNo:    "",
  CategoryID:   "",
  CategoryName: "",
  IsSBC:        false,
  IsActive:     true,
};

// ── helpers ──────────────────────────────────────────────────────────────────
const toIntOrNull = (val) => {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return isNaN(n) ? null : n;
};

const buildPayload = (form) => ({
  CasteID:      Number(form.CasteID) || 0,
  Caste:        (form.Caste ?? "").trim(),
  CasteSrNo:    toIntOrNull(form.CasteSrNo),
  CategoryID:   Number(form.CategoryID) || 0,
  CategoryName: form.CategoryName ?? "",
  IsSBC:        form.IsSBC === true || form.IsSBC === "true",
  IsActive:     form.IsActive === true || form.IsActive === "true",
});

// ── small inline icons (kept dependency-free, consistent with Back/Close icons) ─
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

export default function MasterCaste() {
  const { color } = useContext(ThemeContext);

  const [castes, setCastes]                     = useState([]);
  const [loading, setLoading]                   = useState(false);
  const [actionLoading, setActionLoading]       = useState(false);
  const [searchTerm, setSearchTerm]             = useState("");
  const [selectedFilter, setSelectedFilter]     = useState("All");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [error, setError]                       = useState(null);
  const [successMsg, setSuccessMsg]             = useState(null);

  const [categoryOptions, setCategoryOptions] = useState([]);
  const [isPanelOpen, setIsPanelOpen]   = useState(false);
  const [isEditing, setIsEditing]       = useState(false);
  const [currentCaste, setCurrentCaste] = useState(EMPTY_FORM);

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
  const fetchCastes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await MasterTableService.getAllCastes();
      const raw = data?.Data ?? data?.data ?? (Array.isArray(data) ? data : []);
      setCastes(
        raw
          .filter((item) => Number(item.CasteID ?? -1) > 0)
          .map((item) => ({
            CasteID:      item.CasteID,
            Caste:        item.Caste ?? "",
            CategoryID:   String(item.CategoryID ?? ""),
            CategoryName: item.CategoryName ?? "",
            CasteSrNo:    toIntOrNull(item.CasteSrNo),
            IsSBC:        item.IsSBC ?? false,
            IsActive:     item.IsActive ?? true,
          }))
      );
    } catch (err) {
      showError(err?.response?.data?.Message || err?.response?.data?.message || "Failed to load castes");
      setCastes([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchCategories = useCallback(async () => {
    try {
      const response = await MasterTableService.getCategories();
      const raw = response?.Data ?? response?.data ?? [];
      const categories = raw
        .filter(x => Number(x.Value) > 0)
        .map(x => ({
          value: String(x.Value),
          label: x.Text,
        }));
      setCategoryOptions(categories);
    } catch (error) {
      console.error("Category Load Error", error);
    }
  }, []);

  useEffect(() => {
    fetchCastes();
    fetchCategories();
  }, [fetchCastes, fetchCategories]);

  // ── INSERT ────────────────────────────────────────────────────────────────
  const handleInsert = async (form) => {
    setActionLoading(true);
    try {
      const payload = buildPayload(form);
      delete payload.CasteID;
      const response = await MasterTableService.insertCaste(payload);
      showSuccess(
        response?.Data?.Message ||
        response?.message ||
        response?.data?.message ||
        "Caste added successfully"
      );
      setIsPanelOpen(false);
      await fetchCastes();
    } catch (err) {
      showError(
        err?.response?.data?.Message ||
        err?.response?.data?.message ||
        err.message ||
        "Failed to add caste"
      );
    } finally {
      setActionLoading(false);
    }
  };

  // ── UPDATE ────────────────────────────────────────────────────────────────
  const handleUpdate = async (form) => {
    setActionLoading(true);
    try {
      const payload = buildPayload(form);
      const data = await MasterTableService.updateCaste(payload);
      showSuccess(
        data?.Data?.Message ||
        data?.message ||
        data?.data?.message ||
        "Caste updated successfully"
      );
      setIsPanelOpen(false);
      await fetchCastes();
    } catch (err) {
      showError(
        err?.response?.data?.Message ||
        err?.response?.data?.message ||
        err.message ||
        "Failed to update caste"
      );
    } finally {
      setActionLoading(false);
    }
  };

  // ── DELETE ────────────────────────────────────────────────────────────────
  const handleDelete = async (casteID, casteName) => {
    if (!window.confirm(`Are you sure you want to delete "${casteName}"?`)) return;
    setActionLoading(true);
    try {
      const data = await MasterTableService.softDeleteCaste(casteID);
      showSuccess(data?.message || data?.Data?.Message || "Caste deleted successfully");
      await fetchCastes();
    } catch (err) {
      showError(err?.response?.data?.Message || err?.response?.data?.message || "Failed to delete caste");
    } finally {
      setActionLoading(false);
    }
  };

  // ── TOGGLE STATUS ─────────────────────────────────────────────────────────
  const toggleStatusInline = async (item) => {
    const updated = { ...item, IsActive: !item.IsActive };
    setCastes((prev) => prev.map((c) => (c.CasteID === item.CasteID ? updated : c)));
    try {
      const payload = buildPayload(updated);
      await MasterTableService.updateCaste(payload);
      showSuccess(`Status updated to ${updated.IsActive ? "Active" : "Inactive"}`);
    } catch (err) {
      setCastes((prev) => prev.map((c) => (c.CasteID === item.CasteID ? item : c)));
      showError(err?.response?.data?.Message || err?.response?.data?.message || "Failed to update status");
    }
  };

  // ── FORM SUBMIT ───────────────────────────────────────────────────────────
  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!currentCaste.Caste?.trim())          { showError("Caste name is required");      return; }
    if (!currentCaste.CategoryID)             { showError("Category is required");         return; }
    if (Number(currentCaste.CategoryID) <= 0) { showError("Valid Category is required");   return; }
    isEditing ? handleUpdate(currentCaste) : handleInsert(currentCaste);
  };

  const handleOpenPanel = (caste = EMPTY_FORM, editMode = false) => {
    setCurrentCaste({
      ...caste,
      CategoryID:   String(caste.CategoryID ?? ""),
      CategoryName: caste.CategoryName ?? "",
      CasteSrNo:    caste.CasteSrNo ?? "",
      IsSBC:        caste.IsSBC ?? false,
      IsActive:     caste.IsActive ?? true,
    });
    setIsEditing(editMode);
    setIsPanelOpen(true);
  };

  // ── FILTERING ─────────────────────────────────────────────────────────────
  const statusFilteredCastes = castes
    .filter((c) => {
      if (selectedFilter === "Active") return c.IsActive;
      if (selectedFilter === "Inactive") return !c.IsActive;
      return true;
    })
    .filter((c) => {
      if (selectedCategory !== "All") return c.CategoryID === selectedCategory;
      return true;
    })
    .filter((c) => {
      if (!searchTerm.trim()) return true;
      const q = searchTerm.trim().toLowerCase();
      return (
        String(c.CasteID).toLowerCase().includes(q) ||
        String(c.CasteSrNo || "").toLowerCase().includes(q) ||
        c.Caste.toLowerCase().includes(q) ||
        c.CategoryName.toLowerCase().includes(q) ||
        (c.IsSBC ? "sbc" : "").includes(q) ||
        (c.IsActive ? "active" : "inactive").includes(q)
      );
    });

  const stats = {
    TotalCount:    castes.length,
    ActiveCount:   castes.filter((c) => c.IsActive).length,
    InactiveCount: castes.filter((c) => !c.IsActive).length,
  };

  // ── TABLE COLUMNS FOR FilteredTableComponent ──────────────────────────────
  const columns = [
    {
      key: "CasteID",
      header: "ID",
      width: "90px",
      headerClassName: "text-center",
      className: "text-center font-mono",
    },
    { key: "CasteSrNo", header: "Sr No", className: "text-center font-mono" },
    { key: "Caste", header: "Caste Name", className: "font-medium" },
    { key: "CategoryName", header: "Category" },
    {
      key: "IsSBC",
      header: "SBC",
      headerClassName: "text-center",
      className: "text-center",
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

  const renderCasteCell = (item, column) => {
    switch (column.key) {
      case "IsSBC":
        return item.IsSBC ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 border border-amber-200 text-amber-700">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> SBC
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 border border-slate-200 text-slate-500">
            —
          </span>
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
            <span
              className={`h-1.5 w-1.5 rounded-full ${item.IsActive ? "bg-emerald-500" : "bg-rose-500"}`}
            />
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
              aria-label={`Edit ${item.Caste}`}
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-violet-600 bg-violet-50 hover:bg-violet-600 hover:text-white transition-all active:scale-95"
            >
              <EditIcon />
            </button>
            <button
              type="button"
              onClick={() => handleDelete(item.CasteID, item.Caste)}
              disabled={actionLoading}
              title="Delete"
              aria-label={`Delete ${item.Caste}`}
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

  const selectedCategoryLabel =
    categoryOptions.find(
      (o) => o.value === String(currentCaste.CategoryID)
    )?.label || "";

  // ── RENDER ────────────────────────────────────────────────────────────────
  return (
    <>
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
              C
            </div>
            <h1 className="text-md font-bold tracking-tight text-slate-900">
              Master Caste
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
                    Total Registered
                  </p>
                  <h3 className="text-2xl font-bold text-slate-900 mt-1">
                    {stats.TotalCount.toLocaleString()}
                  </h3>
                </div>
                <span className="p-2 bg-slate-100 rounded-lg text-xl">📊</span>
              </div>
              <div className="bg-white border border-slate-200 p-4 rounded-xl flex items-center justify-between shadow-xs hover:shadow-md transition-shadow">
                <div>
                  <p className="text-xs text-emerald-600 font-medium">
                    Active Castes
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
                    Disabled Elements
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

            {/* Toolbar — Category filter, search, and Add New Record */}
            <div className="flex items-center gap-3">
              <div className="relative w-48 shrink-0">
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full appearance-none bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-800 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100 transition-all cursor-pointer"
                >
                  <option value="All">All Categories</option>
                  {categoryOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <span className="absolute inset-y-0 right-3 flex items-center pointer-events-none text-slate-400 text-xs">▼</span>
              </div>

              <div className="flex-1 flex justify-center">
                {/* <div className="relative w-full max-w-sm">
                  <input
                    type="text"
                    placeholder="🔍 Search castes..."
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

            {/* Filter chips */}
            {(selectedCategory !== "All" || searchTerm || selectedFilter !== "All") && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-slate-400">Filters:</span>
                {selectedCategory !== "All" && (
                  <span className="inline-flex items-center gap-1 bg-violet-50 text-violet-700 text-xs font-medium px-2 py-0.5 rounded-full border border-violet-200">
                    Category: {categoryOptions.find((o) => o.value === selectedCategory)?.label}
                    <button onClick={() => setSelectedCategory("All")} className="hover:text-violet-900 font-bold">✕</button>
                  </span>
                )}
                {selectedFilter !== "All" && (
                  <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-600 text-xs font-medium px-2 py-0.5 rounded-full">
                    {selectedFilter}
                    <button onClick={() => setSelectedFilter("All")} className="hover:text-slate-900 font-bold">✕</button>
                  </span>
                )}
                {searchTerm && (
                  <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-600 text-xs font-medium px-2 py-0.5 rounded-full">
                    "{searchTerm}"
                    <button onClick={() => setSearchTerm("")} className="hover:text-slate-900 font-bold">✕</button>
                  </span>
                )}
                <div className="flex items-center gap-2 ml-auto">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block" />
                    {statusFilteredCastes.filter((c) => c.IsActive).length} Active
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500 inline-block" />
                    {statusFilteredCastes.filter((c) => !c.IsActive).length} Inactive
                  </span>
                  <span className="text-xs font-bold text-violet-700 bg-violet-100 px-3 py-1 rounded-full">
                    {statusFilteredCastes.length} of {castes.length} Total
                  </span>
                </div>
              </div>
            )}

            {/* Table */}
            <FilteredTableComponent
              data={statusFilteredCastes}
              columns={columns}
              renderCell={renderCasteCell}
              loading={loading}
              tableId="caste-table"
              emptyStateMessage="No castes found"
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
                      {isEditing
                        ? "✏️ Edit Caste"
                        : "✨ Add New Caste"}
                    </h3>
                    <p className="text-xs text-violet-100 mt-0.5">
                      {isEditing
                        ? "Update the caste record below"
                        : "Fill in all fields to create a new caste"}
                    </p>
                  </div>
                  <button
                    onClick={() => setIsPanelOpen(false)}
                    className="opacity-80 hover:opacity-100 text-xl p-2 hover:bg-white/20 rounded-lg transition-all"
                  >✕</button>
                </div>

                <form
                  onSubmit={handleFormSubmit}
                  className="p-6 flex-1 overflow-y-auto"
                >
                  <div className="grid grid-cols-2 gap-4">
                    {/* Caste ID — only in edit mode */}
                    {isEditing && (
                      <div>
                        <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                          Caste ID <span className="text-slate-400 font-normal ml-1">(RO)</span>
                        </label>
                        <input
                          type="text"
                          value={currentCaste.CasteID}
                          disabled
                          className="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm font-mono bg-slate-50 text-slate-500 cursor-not-allowed"
                        />
                      </div>
                    )}

                    {/* Caste Name */}
                    <div className={isEditing ? "" : "col-span-2"}>
                      <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                        Caste Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={currentCaste.Caste}
                        onChange={(e) => setCurrentCaste({ ...currentCaste, Caste: e.target.value })}
                        placeholder="e.g., Kunbi"
                        className="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm text-slate-800 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100 transition-all placeholder:text-slate-300"
                      />
                    </div>

                    {/* Sr No */}
                    <div>
                      <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                        Sr No
                      </label>
                      <input
                        type="number"
                        value={currentCaste.CasteSrNo ?? ""}
                        onChange={(e) => setCurrentCaste({ ...currentCaste, CasteSrNo: e.target.value })}
                        placeholder="e.g., 101"
                        className="w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm text-slate-800 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100 transition-all placeholder:text-slate-300"
                      />
                    </div>

                    {/* Category - using native select for consistency */}
                    <div>
                      <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                        Category <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={String(currentCaste.CategoryID || "")}
                        onChange={(e) => {
                          const val = e.target.value;
                          const selected = categoryOptions.find(x => x.value === val);
                          setCurrentCaste({
                            ...currentCaste,
                            CategoryID: val,
                            CategoryName: selected?.label || ""
                          });
                        }}
                        className="w-full appearance-none bg-white border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100 transition-all cursor-pointer"
                        required
                      >
                        <option value="">Select Category</option>
                        {categoryOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 text-xs">▼</span>
                    </div>

                    {/* IsSBC Toggle */}
                    <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl">
                      <div className="flex items-center justify-between">
                        <div>
                          <label className="text-sm font-semibold text-slate-800 block select-none">
                            SBC
                          </label>
                          <span className="text-[11px] text-slate-500 block mt-0.5">
                            {currentCaste.IsSBC ? "Special Backward Class" : "Not SBC"}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCurrentCaste({ ...currentCaste, IsSBC: !currentCaste.IsSBC })}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2 shrink-0 ${
                            currentCaste.IsSBC ? "bg-amber-500" : "bg-slate-300"
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              currentCaste.IsSBC ? "translate-x-6" : "translate-x-1"
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* IsActive Toggle */}
                    <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl">
                      <div className="flex items-center justify-between">
                        <div>
                          <label className="text-sm font-semibold text-slate-800 block select-none">
                            Status
                          </label>
                          <span className="text-[11px] text-slate-500 block mt-0.5">
                            {currentCaste.IsActive ? "Active & visible" : "Disabled & hidden"}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCurrentCaste({ ...currentCaste, IsActive: !currentCaste.IsActive })}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-violet-500 focus:ring-offset-2 shrink-0 ${
                            currentCaste.IsActive ? "bg-violet-600" : "bg-slate-300"
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              currentCaste.IsActive ? "translate-x-6" : "translate-x-1"
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Record Preview */}
                    <div className="col-span-2 bg-gradient-to-br from-violet-50 to-purple-100/50 border border-violet-200 rounded-xl p-4">
                      <p className="text-[10px] font-bold text-violet-600 uppercase tracking-wider mb-2 flex items-center gap-1">
                        <span>👁️</span> Record Preview
                      </p>
                      <div className="grid grid-cols-2 gap-x-6 gap-y-1">
                        {[
                          ["ID", isEditing ? `#${currentCaste.CasteID}` : "Auto-generated"],
                          ["Caste Name", currentCaste.Caste || "—"],
                          ["Sr No", currentCaste.CasteSrNo || "—"],
                          ["Category", selectedCategoryLabel || "—"],
                          ["SBC", currentCaste.IsSBC ? "Yes" : "No"],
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
                        <div className="flex justify-between text-sm py-1 col-span-2">
                          <span className="text-slate-500">Status</span>
                          <span
                            className={`font-semibold ${currentCaste.IsActive ? "text-emerald-600" : "text-rose-600"}`}
                          >
                            {currentCaste.IsActive ? "Active" : "Inactive"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Submit (kept inside form so Enter key still works) */}
                  <button type="submit" className="hidden" aria-hidden="true" />
                </form>

                {/* Bottom action bar: Back / Save */}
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
                    {isEditing ? "💾 Save Changes" : "➕ Add Caste"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}