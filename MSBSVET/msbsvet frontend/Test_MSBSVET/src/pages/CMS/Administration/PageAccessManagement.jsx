import React, { useCallback, useEffect, useMemo, useState, useContext } from "react";
import agent from "../../../lib/api/agent";
import Swal from "sweetalert2";
import { Search, RotateCcw, Pencil, Save, X } from "lucide-react";
import DropdownComponent from "../../../Component/formcomponent/DropdownComponent";
import { useAuth } from "../../../Hooks/AuthContext";


import { ThemeContext } from "../../../Component/Context/ThemeContext";


const MASTER_ACTIVITY_URL = "/Base/GetMasterTableList";
const ELIGIBLE_USERS_URL = "/api/Administration/GetEligibleUser";
const CHECK_ACCESS_URL = "/Base/CheckAccessAsync";
const UPDATE_DATES_URL = "/api/Administration/UpdatePageActivityDates";

const getResponseData = (response) => response?.data?.Data ?? response?.data?.data ?? response?.data ?? [];

const toDateInput = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";

    // Use local calendar date for an HTML date input.
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
};

const toApiDate = (value) => (value ? `${value}T00:00:00` : null);

const getErrorMessage = (error) =>
    error?.response?.data?.Message ||
    error?.response?.data?.message ||
    error?.message ||
    "Something went wrong. Please try again.";

export default function AccessManagement() {
    const { userInfo } = useAuth();

    const modifiedBy = Number(
        userInfo?.UserID || localStorage.getItem("UserID") || 0
    );

    const { color } = useContext(ThemeContext);


    const [activities, setActivities] = useState([]);
    const [pageID, setPageID] = useState("");
    const [users, setUsers] = useState([]);
    const [searchText, setSearchText] = useState("");
    const [loadingActivities, setLoadingActivities] = useState(false);
    const [loadingUsers, setLoadingUsers] = useState(false);
    const [loadingAccess, setLoadingAccess] = useState(false);
    const [saving, setSaving] = useState(false);

    const [selectedUser, setSelectedUser] = useState(null);
    const [accessDetails, setAccessDetails] = useState(null);
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");

    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);

    const selectedActivity = useMemo(
        () => activities.find((activity) => String(activity.value) === String(pageID)),
        [activities, pageID]
    );

    // Load activity dropdown.
    const loadActivities = useCallback(async () => {
        setLoadingActivities(true);

        try {
            const response = await agent.get(MASTER_ACTIVITY_URL, {
                params: {
                    TableName: "Master_PageActivity",
                    DataValueField: "PageID",
                    DataTextField: "PageCode",
                    HasSelect: true,
                    ParentField: "SeqNo",
                    orderByText: "SeqNo",
                },
            });

            const result = getResponseData(response);
            const list = Array.isArray(result) ? result : [];

            setActivities(
                list.map((item) => ({
                    value: String(item.Value ?? item.value ?? "-1"),
                    label: item.Text ?? item.text ?? "",
                }))
            );
        } catch (error) {
            console.error("Load activities error:", error);
            Swal.fire("Error", getErrorMessage(error), "error");
        } finally {
            setLoadingActivities(false);
        }
    }, []);

    useEffect(() => {
        loadActivities();
    }, [loadActivities]);

    // Load eligible users when activity changes.
    const loadEligibleUsers = useCallback(async (selectedPageID) => {
        if (!selectedPageID || selectedPageID === "-1") {
            setUsers([]);
            setSearchText("");
            setCurrentPage(1);
            setSelectedUser(null);
            setAccessDetails(null);
            setStartDate("");
            setEndDate("");
            return;
        }

        setLoadingUsers(true);
        setUsers([]);
        setSelectedUser(null);
        setAccessDetails(null);
        setStartDate("");
        setEndDate("");
        setSearchText("");
        setCurrentPage(1);

        try {
            const response = await agent.get(ELIGIBLE_USERS_URL, {
                params: { PageID: Number(selectedPageID) },
            });

            const result = getResponseData(response);
            const list = Array.isArray(result) ? result : [];

            setUsers(
                list.map((user, index) => ({
                    ...user,
                    UserID: user.UserID ?? user.UserId ?? user.userID ?? user.userId,
                    UserLoginID:
                        user.UserLoginID ??
                        user.UserLoginId ??
                        user.userLoginID ??
                        user.userLoginId ??
                        "",
                    UserName: user.UserName ?? user.UserFullName ?? user.userName ?? "",
                    _rowKey:
                        user.UserID ??
                        user.UserId ??
                        user.userID ??
                        user.userId ??
                        `${user.UserLoginID ?? user.UserLoginId ?? "user"}-${index}`,
                }))
            );
        } catch (error) {
            console.error("Load eligible users error:", error);
            Swal.fire("Error", getErrorMessage(error), "error");
        } finally {
            setLoadingUsers(false);
        }
    }, []);

    const handleActivityChange = (value) => {
        const nextPageID = String(value ?? "-1");
        setPageID(nextPageID);
        loadEligibleUsers(nextPageID);
    };

    // Edit user access dates.
    const handleEdit = async (user) => {
        if (!user?.UserID) {
            Swal.fire("Error", "UserID is missing for this record.", "error");
            return;
        }

        if (!selectedActivity?.label) {
            Swal.fire("Error", "Please select an activity first.", "error");
            return;
        }

        setSelectedUser(user);
        setAccessDetails(null);
        setStartDate("");
        setEndDate("");
        setLoadingAccess(true);

        try {
            const response = await agent.get(CHECK_ACCESS_URL, {
                params: {
                    userId: user.UserID,
                    pageCode: selectedActivity.label,
                },
            });

            const result = response?.data?.data ?? response?.data?.Data ?? response?.data;

            if (!result || result.success === false) {
                throw new Error(result?.message || "Unable to retrieve access details.");
            }

            // Supports either { success: true, data: {...} } or a direct data object.
            const details = result.data ?? result;
            setAccessDetails(details);
            setStartDate(toDateInput(details.StartDate ?? details.startDate));
            setEndDate(toDateInput(details.EndDate ?? details.endDate));
        } catch (error) {
            console.error("Check access error:", error);
            Swal.fire("Error", getErrorMessage(error), "error");
        } finally {
            setLoadingAccess(false);
        }
    };

    const handleSave = async () => {
        if (!selectedUser?.UserID) {
            Swal.fire("Validation", "Please select a user to edit.", "warning");
            return;
        }

        if (!startDate || !endDate) {
            Swal.fire("Validation", "Please provide both start and end dates.", "warning");
            return;
        }

        if (startDate > endDate) {
            Swal.fire(
                "Validation",
                "Start date cannot be later than end date.",
                "warning"
            );
            return;
        }

        const confirmed = await Swal.fire({
            title: "Save access dates?",
            text: `Update access dates for ${selectedUser.UserLoginID}?`,
            icon: "question",
            showCancelButton: true,
            confirmButtonText: "Yes, save",
            cancelButtonText: "Cancel",
        });

        if (!confirmed.isConfirmed) return;

        setSaving(true);

        try {
            const payload = {
                userID: Number(selectedUser.UserID),
                startDate: toApiDate(startDate),
                endDate: toApiDate(endDate),
                PageCode: selectedActivity?.label ?? "",   
                PageName: selectedActivity?.label ?? "",
            };

            const response = await agent.post(UPDATE_DATES_URL, payload);
            const result = response?.data;

            if (
                result?.Success === false ||
                result?.success === false ||
                result?.Status === "Error"
            ) {
                throw new Error(result?.Message || result?.message || "Update failed.");
            }

            await Swal.fire(
                "Success",
                result?.Message ||
                result?.message ||
                "Access dates updated successfully.",
                "success"
            );

            // Refresh the access details after saving.
            await handleEdit(selectedUser);
        } catch (error) {
            console.error("Update access dates error:", error);
            Swal.fire("Error", getErrorMessage(error), "error");
        } finally {
            setSaving(false);
        }
    };

    const handleReset = () => {
        setPageID("");
        setUsers([]);
        setSearchText("");
        setSelectedUser(null);
        setAccessDetails(null);
        setStartDate("");
        setEndDate("");
        setCurrentPage(1);
    };

    // Filter users by ID, login ID, or name.
    const filteredUsers = useMemo(() => {
        const query = searchText.trim().toLowerCase();

        if (!query) return users;

        return users.filter((user) =>
            [
                user.UserID,
                user.UserLoginID,
                user.UserName,
            ].some((value) => String(value ?? "").toLowerCase().includes(query))
        );
    }, [users, searchText]);

    const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));

    const paginatedUsers = useMemo(() => {
        const safePage = Math.min(currentPage, totalPages);
        const startIndex = (safePage - 1) * pageSize;
        return filteredUsers.slice(startIndex, startIndex + pageSize);
    }, [filteredUsers, currentPage, pageSize, totalPages]);

    useEffect(() => {
        setCurrentPage(1);
    }, [searchText, pageSize]);

    return (
        <div className="space-y-5 bg-white p-4 text-gray-800">
            {/* Filter Section */}
            <fieldset className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm">
                <legend
                    //className="rounded-md border border-gray-300  bg-white px-3 py-1 text-lg font-bold text-gray-800"
                    className={`rounded border border-gray-300 ${color} px-4 py-1 text-xl font-bold text-white`}
                >
                    <div className="flex items-center gap-2">

                        Access Management
                    </div>
                </legend>

                {/* Activity selection */}
                <div className="mb-5 grid grid-cols-1 items-end gap-4 md:grid-cols-3">
                    <div className="md:col-span-2">
                        <DropdownComponent
                            label="Select Activity"
                            name="PageID"
                            options={activities}
                            value={pageID}
                            onChange={handleActivityChange}
                            required={true}
                        />

                        {loadingActivities && (
                            <p className="mt-1 text-sm text-gray-500">
                                Loading activities...
                            </p>
                        )}
                    </div>

                    <div className="flex gap-2 md:justify-end">
                        <button
                            type="button"
                            onClick={() => loadEligibleUsers(pageID)}
                            disabled={!pageID || pageID === "-1" || loadingUsers}
                            className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <RotateCcw size={16} />
                            Refresh
                        </button>

                        <button
                            type="button"
                            onClick={handleReset}
                            className="inline-flex items-center justify-center gap-2 rounded-md border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100"
                        >
                            <X size={16} />
                            Reset
                        </button>
                    </div>
                </div>

                {/* Selected user access panel */}
                {selectedUser && (
                    <fieldset className="mb-6 rounded-lg border border-gray-300 bg-white p-4">
                        <legend 
                        className="rounded-md border border-gray-300 bg-white px-3 py-1 font-semibold text-gray-800">
                            Edit Access Dates
                        </legend>

                        {loadingAccess ? (
                            <p className="py-4 text-sm text-gray-600">
                                Loading user access details...
                            </p>
                        ) : (
                            <>
                                    <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">

                                        {/* User Name - Full Row */}
                                        <div className="sm:col-span-2 lg:col-span-3">
                                            <label className="mb-1 block text-sm font-medium text-gray-600">
                                                User Name ({selectedUser.UserID})
                                            </label>
                                            <input
                                                value={selectedUser.UserName ?? ""}
                                                readOnly
                                                className="w-full rounded-md border border-gray-300 bg-gray-100 px-3 py-2 text-sm"
                                            />
                                        </div>

                                        {/* User Login ID */}
                                        <div>
                                            <label className="mb-1 block text-sm font-medium text-gray-600">
                                                User Login ID
                                            </label>
                                            <input
                                                value={selectedUser.UserLoginID ?? ""}
                                                readOnly
                                                className="w-full rounded-md border border-gray-300 bg-gray-100 px-3 py-2 text-sm"
                                            />
                                        </div>

                                        {/* Activity */}
                                        <div>
                                            <label className="mb-1 block text-sm font-medium text-gray-600">
                                                Activity
                                            </label>
                                            <input
                                                value={selectedActivity?.label ?? ""}
                                                readOnly
                                                className="w-full rounded-md border border-gray-300 bg-gray-100 px-3 py-2 text-sm"
                                            />
                                        </div>

                                        {/* Access Status */}
                                        <div>
                                            <label className="mb-1 block text-sm font-medium text-gray-600">
                                                Access Status
                                            </label>
                                            <div className="flex min-h-10 items-center">
                                                <span
                                                    className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${Number(accessDetails?.IsAllowed ?? accessDetails?.isAllowed) === 1
                                                            ? "bg-green-100 text-green-800"
                                                            : "bg-amber-100 text-amber-800"
                                                        }`}
                                                >
                                                    {accessDetails?.ActivityStatus ??
                                                        accessDetails?.activityStatus ??
                                                        "Access Not Configured"}
                                                </span>
                                            </div>
                                        </div>

                                    </div>

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div>
                                        <label
                                            htmlFor="accessStartDate"
                                            className="mb-1 block text-sm font-semibold text-gray-700"
                                        >
                                            Start Date <span className="text-red-600">*</span>
                                        </label>
                                        <input
                                            id="accessStartDate"
                                            type="date"
                                            value={startDate}
                                            onChange={(event) => setStartDate(event.target.value)}
                                            required
                                            className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
                                        />
                                    </div>

                                    <div>
                                        <label
                                            htmlFor="accessEndDate"
                                            className="mb-1 block text-sm font-semibold text-gray-700"
                                        >
                                            End Date <span className="text-red-600">*</span>
                                        </label>
                                        <input
                                            id="accessEndDate"
                                            type="date"
                                            value={endDate}
                                            min={startDate || undefined}
                                            onChange={(event) => setEndDate(event.target.value)}
                                            required
                                            className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
                                        />
                                    </div>
                                </div>

                                <div className="mt-4 flex flex-wrap justify-end gap-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSelectedUser(null);
                                            setAccessDetails(null);
                                            setStartDate("");
                                            setEndDate("");
                                        }}
                                        disabled={saving}
                                        className="inline-flex items-center gap-2 rounded-md border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-white disabled:opacity-50"
                                    >
                                        <X size={16} />
                                        Cancel
                                    </button>

                                    <button
                                        type="button"
                                        onClick={handleSave}
                                        disabled={saving || loadingAccess}
                                        className="inline-flex items-center gap-2 rounded-md bg-green-700 px-5 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        <Save size={16} />
                                        {saving ? "Saving..." : "Save Dates"}
                                    </button>
                                </div>
                            </>
                        )}
                    </fieldset>
                )}

                {/* Eligible users table */}
                {pageID && pageID !== "-1" && (
                    <fieldset className="mt-5 rounded-lg border border-gray-300 bg-white p-4">
                        <legend className="rounded-md border border-gray-300 bg-white px-3 py-1 font-semibold text-gray-800">
                            Eligible Users
                        </legend>
                        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <p className="text-sm text-gray-500">
                                    Activity: {selectedActivity?.label ?? ""}
                                    {" · "}
                                    Total users: {filteredUsers.length}
                                </p>
                            </div>

                            <div className="relative w-full sm:max-w-xs">
                                <Search
                                    size={17}
                                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                                />
                                <input
                                    type="text"
                                    value={searchText}
                                    onChange={(event) => setSearchText(event.target.value)}
                                    placeholder="Filter by ID, login, or name..."
                                    className="w-full rounded-md border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
                                />
                            </div>
                        </div>

                        <div className="overflow-x-auto rounded-lg border border-gray-200">
                            <table className="min-w-full divide-y divide-gray-200 text-sm">
                                <thead className="sticky top-0 bg-blue-200">
                                    <tr>
                                        <th className="whitespace-nowrap px-4 py-3 text-left font-semibold text-gray-700">
                                            Sr. No.
                                        </th>
                                        <th className="whitespace-nowrap px-4 py-3 text-left font-semibold text-gray-700">
                                            User ID
                                        </th>
                                        <th className="whitespace-nowrap px-4 py-3 text-left font-semibold text-gray-700">
                                            User Login ID
                                        </th>
                                        <th className="whitespace-nowrap px-4 py-3 text-left font-semibold text-gray-700">
                                            User Name
                                        </th>
                                        <th className="whitespace-nowrap px-4 py-3 text-center font-semibold text-gray-700">
                                            Action
                                        </th>
                                    </tr>
                                </thead>

                                <tbody className="divide-y divide-gray-100 bg-white">
                                    {loadingUsers ? (
                                        <tr>
                                            <td
                                                colSpan={5}
                                                className="px-4 py-8 text-center text-gray-500"
                                            >
                                                Loading eligible users...
                                            </td>
                                        </tr>
                                    ) : paginatedUsers.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={5}
                                                className="px-4 py-8 text-center text-gray-500"
                                            >
                                                No eligible users found.
                                            </td>
                                        </tr>
                                    ) : (
                                        paginatedUsers.map((user, index) => (
                                            <tr
                                                key={user._rowKey}
                                                className={`hover:bg-blue-50/60 ${String(selectedUser?.UserID) === String(user.UserID)
                                                    ? "bg-blue-50"
                                                    : ""
                                                    }`}
                                            >
                                                <td className="px-4 py-3 text-gray-600">
                                                    {(Math.min(currentPage, totalPages) - 1) * pageSize +
                                                        index +
                                                        1}
                                                </td>
                                                <td className="px-4 py-3 text-gray-700">
                                                    {user.UserID}
                                                </td>
                                                <td className="px-4 py-3 font-medium text-gray-800">
                                                    {user.UserLoginID || "-"}
                                                </td>
                                                <td className="px-4 py-3 text-gray-700">
                                                    {user.UserName || "-"}
                                                </td>
                                                <td className="px-4 py-3 text-center">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleEdit(user)}
                                                        disabled={loadingAccess || saving}
                                                        className="inline-flex items-center justify-center gap-1 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                                                    >
                                                        <Pencil size={14} />
                                                        Edit
                                                    </button>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {/* Pagination */}
                        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-center gap-2 text-sm text-gray-600">
                                <span>Rows per page:</span>
                                <select
                                    value={pageSize}
                                    onChange={(event) => setPageSize(Number(event.target.value))}
                                    className="rounded border border-gray-300 bg-white px-2 py-1"
                                >
                                    <option value={10}>10</option>
                                    <option value={25}>25</option>
                                    <option value={50}>50</option>
                                    <option value={100}>100</option>
                                </select>
                                <span>
                                    Showing{" "}
                                    {filteredUsers.length === 0
                                        ? 0
                                        : (Math.min(currentPage, totalPages) - 1) * pageSize + 1}
                                    {" - "}
                                    {Math.min(Math.min(currentPage, totalPages) * pageSize, filteredUsers.length)}
                                    {" of "}
                                    {filteredUsers.length}
                                </span>
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                                    disabled={currentPage <= 1 || loadingUsers}
                                    className="rounded-md border border-gray-300 px-3 py-1.5 text-sm disabled:opacity-40"
                                >
                                    Previous
                                </button>
                                <span className="text-sm text-gray-600">
                                    Page {Math.min(currentPage, totalPages)} of {totalPages}
                                </span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setCurrentPage((page) => Math.min(totalPages, page + 1))
                                    }
                                    disabled={currentPage >= totalPages || loadingUsers}
                                    className="rounded-md border border-gray-300 px-3 py-1.5 text-sm disabled:opacity-40"
                                >
                                    Next
                                </button>
                            </div>
                        </div>
                    </fieldset>
                )}

                {!pageID && (
                    <div className="rounded-md border border-dashed border-gray-300 bg-white px-4 py-10 text-center text-sm text-gray-500">
                        Select an activity to view and manage eligible users.
                    </div>
                )}
            </fieldset>
        </div>
    );
}