import { useState, useEffect } from "react";
import agent from '../../../lib/api/agent';
import DropdownComponent from "../../formcomponent/DropdownComponent";
import FormComponent from "../../formcomponent/FormComponent";
import { Edit, Trash2, X, FileSpreadsheet, } from "lucide-react";
import Editor from "@monaco-editor/react";
import { format } from "sql-formatter";
import { AlignLeft } from "lucide-react";
import Swal from 'sweetalert2';
import { GetTableViewList, GetColumnList, GetReportList, GetReport, SaveReport, DeleteReport } from '../../../Endpoints_All/Administration/admin.jsx';
import { getDeviceIP } from "../../../utils/CommonHelper.jsx";
import FilteredTableComponent from "../../formcomponent/FilteredTableComponent.jsx";
const ReportsManagement = () => {

    const [ipAddress, setIpAddress] = useState("");
    const [formData, setFormData] = useState({
        ReportID: 0,
        ReportName: "",
        ReportQuery: "",
        RegionID: 1,
        UserLoginID: "SUPERADMIN",
        IPAddress: ipAddress
    });

    const [tableViewOptions, setTableViewOptions] = useState([]);
    const [columnsList, setColumnsList] = useState([]);
    const [reportsList, setReportsList] = useState([]);
    const [selectedTableView, setSelectedTableView] = useState("");
    const [isEditing, setIsEditing] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [errors, setErrors] = useState({});


    // Fetch table/view list on component mount
    useEffect(() => {
        fetchTableViewList();
        fetchReportsList();
        fetchIP();
    }, []);

    // Fetch columns when table/view is selected
    useEffect(() => {
        if (selectedTableView) {
            fetchColumnsList(selectedTableView);
        }
    }, [selectedTableView]);

    const fetchIP = async () => {
        try {
            const ip = await getDeviceIP();
            setIpAddress(ip);
        } catch (err) {
            console.error("Failed to get IP:", err);
        }
    };

    const fetchTableViewList = async () => {
        try {
            const response = await agent.get(GetTableViewList);
            setTableViewOptions(response.data);
        } catch (error) {
            console.error('Error fetching table/view list:', error);
            Swal.fire('Error', 'Failed to fetch table/view list', 'error');
        }
    };

    const fetchColumnsList = async (tableViewName) => {
        try {
            const response = await agent.get(`${GetColumnList}?tableViewName=${tableViewName}`);
            setColumnsList(response.data);
        } catch (error) {
            console.error('Error fetching columns list:', error);
            Swal.fire('Error', 'Failed to fetch columns list', 'error');
        }
    };

    const fetchReportsList = async () => {
        try {
            const response = await agent.get(`${GetReportList}?regionID=${formData.RegionID}`);
            setReportsList(response.data);
        } catch (error) {
            console.error('Error fetching reports list:', error);
            Swal.fire('Error', 'Failed to fetch reports list', 'error');
        }
    };

    const fetchReportById = async (reportID) => {
        try {
            setIsLoading(true);
            const response = await agent.get(`${GetReport}/${reportID}`);
            if (response.data && response.data.length > 0) {
                const report = response.data[0];
                setFormData({
                    ...formData,
                    ReportID: report.ReportID,
                    ReportName: report.ReportName,
                    ReportQuery: report.ReportQuery
                });
                setIsEditing(true);
            }
        } catch (error) {
            console.error('Error fetching report:', error);
            Swal.fire('Error', 'Failed to fetch report details', 'error');
        } finally {
            setIsLoading(false);
        }
    };

    const handleChange = (field, value) => {
        setFormData(prev => ({
            ...prev,
            [field]: value
        }));

        // Clear error when user starts typing
        if (errors[field]) {
            setErrors(prev => ({
                ...prev,
                [field]: ""
            }));
        }
    };

    const handleTableViewChange = (value) => {
        setSelectedTableView(value);
        setColumnsList([]);
    };

    const handleColumnClick = (columnName) => {
        // Add column name to the current cursor position in the query
        const currentQuery = formData.ReportQuery;
        setFormData(prev => ({
            ...prev,
            ReportQuery: currentQuery + (currentQuery ? ', ' : '') + columnName
        }));
    };

    const validateForm = () => {
        const newErrors = {};

        if (!formData.ReportName?.trim()) {
            newErrors.ReportName = "Report name is required";
        }

        if (!formData.ReportQuery?.trim()) {
            newErrors.ReportQuery = "Report query is required";
        }

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleSave = async () => {
        if (!validateForm()) {
            return;
        }

        try {
            setIsLoading(true);
            const response = await agent.post(SaveReport, formData);

            if (response.data.message === "Y") {
                Swal.fire('Success', isEditing ? 'Report updated successfully' : 'Report saved successfully', 'success');
                handleReset();
                fetchReportsList();
            } else {
                Swal.fire('Error', 'Failed to save report', 'error');
            }
        } catch (error) {
            console.error('Error saving report:', error);
            Swal.fire('Error', 'Failed to save report', 'error');
        } finally {
            setIsLoading(false);
        }
    };

    const handleEdit = (reportID) => {
        fetchReportById(reportID);
    };

    const handleDelete = async (reportID) => {
        const result = await Swal.fire({
            title: 'Are you sure?',
            text: 'You will not be able to recover this report!',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Yes, delete it!',
            cancelButtonText: 'Cancel'
        });

        if (result.isConfirmed) {
            try {
                setIsLoading(true);
                const deleteData = {
                    ReportID: reportID,
                    UserLoginID: formData.UserLoginID,
                    IPAddress: formData.IPAddress
                };

                const response = await agent.delete(DeleteReport, {
                    data: deleteData
                });

                if (response.data.message === "Y") {
                    Swal.fire('Deleted!', 'Report has been deleted successfully', 'success');
                    fetchReportsList();
                } else {
                    Swal.fire('Error', 'Failed to delete report', 'error');
                }
            } catch (error) {
                console.error('Error deleting report:', error);
                Swal.fire('Error', 'Failed to delete report', 'error');
            } finally {
                setIsLoading(false);
            }
        }
    };

    const handleReset = () => {
        setFormData({
            ReportID: 0,
            ReportName: "",
            ReportQuery: "",
            RegionID: 1,
            UserLoginID: "SUPERADMIN",
            IPAddress: ipAddress
        });
        setSelectedTableView("");
        setColumnsList([]);
        setIsEditing(false);
        setErrors({});
    };

    const formatOptions = (options) => {
        return options?.map(option => ({
            value: option.name,
            label: option.name
        })) || [];
    };

    return (
        <div className="mx-auto w-full rounded-lg bg-white p-2 shadow-md">
            {/* Header */}
            <fieldset className="mt-6 w-full min-w-0 rounded-md border border-gray-300 bg-white px-4 pb-5 pt-3 shadow-sm md:px-5">
                    <legend className="ml-4 rounded-md border-2 border-gray-300 bg-[#08265f] px-4 py-2 text-base font-semibold text-white">
                        Manage Reports
                </legend>

                {/* Add/Edit Report Form */}
                <div className="mb-6 rounded-lg border p-4">
                    <h2 className="mb-4 text-lg font-semibold">Add / Edit Report</h2>

                    <div className="grid grid-cols-1 gap-4">
                        <div className="w-full md:max-w-2xl">
                            <FormComponent
                                label="Report Name"
                                value={formData.ReportName}
                                onChange={(value) => handleChange("ReportName", value)}
                                error={errors.ReportName}
                                required
                            />
                        </div>
                    </div>
                    <div className="mt-4 w-full">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                            <label className="block text-sm font-medium text-gray-700">
                                Report Query <span className="text-red-500">*</span>
                            </label>

                            <button
                                type="button"
                                onClick={() => {
                                    try {
                                        if (!formData.ReportQuery.trim()) {
                                            Swal.fire("Info", "Enter a SQL query first.", "info");
                                            return;
                                        }

                                        const formattedQuery = format(formData.ReportQuery, {
                                            language: "transactsql",
                                            tabWidth: 4,
                                            keywordCase: "upper",
                                        });

                                        setFormData((prev) => ({
                                            ...prev,
                                            ReportQuery: formattedQuery,
                                        }));
                                    } catch {
                                        Swal.fire("Error", "Unable to format SQL query.", "error");
                                    }
                                }}
                                className="inline-flex items-center gap-2 rounded-md border border-blue-600 px-3 py-1.5 text-sm text-blue-600 hover:bg-blue-600 hover:text-white"
                            >
                                <AlignLeft size={16} />
                                Format SQL
                            </button>
                        </div>

                        <div className="grid w-full grid-cols-1 gap-4 lg:grid-cols-[7fr_3fr]">
                            {/* SQL editor: 70% */}
                            <div className="min-w-0 overflow-hidden rounded-md border border-gray-300">
                                <Editor
                                    height="300px"
                                    language="sql"
                                    theme="vs"
                                    value={formData.ReportQuery}
                                    onChange={(value) =>
                                        handleChange("ReportQuery", value ?? "")
                                    }
                                    options={{
                                        minimap: { enabled: false },
                                        lineNumbers: "on",
                                        scrollBeyondLastLine: false,
                                        automaticLayout: true,
                                        wordWrap: "on",
                                        fontSize: 13,
                                        tabSize: 4,
                                        padding: { top: 10, bottom: 10 },
                                    }}
                                />
                            </div>

                            {/* Empty panel: 30% */}
                            <div className="h-[300px] min-w-0 rounded-md border border-gray-300 bg-white" />
                        </div>

                        {errors.ReportQuery && (
                            <p className="mt-1 text-sm text-red-600">
                                {errors.ReportQuery}
                            </p>
                        )}
                    </div>

                    <div className="mt-4 flex justify-center space-x-4">
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={isLoading}
                            className="rounded-md bg-green-500 px-4 py-2 text-white hover:bg-green-600 disabled:opacity-50"
                        >
                            {isLoading ? 'Saving...' : 'Save'}
                        </button>

                        {isEditing && (
                            <button
                                type="button"
                                onClick={handleReset}
                                className="rounded-md bg-red-500 px-4 py-2 text-white hover:bg-red-600 flex items-center gap-2"
                            >
                                <X size={16} />
                                Cancel
                            </button>
                        )}
                    </div>
                </div>

                {/* Report List */}
                <fieldset className="mt-6 w-full min-w-0 rounded-md border border-gray-300 bg-white px-4 pb-5 pt-3 shadow-sm md:px-5">
                    <legend className="ml-4 rounded-md border-2 border-gray-300 bg-[#08265f] px-4 py-2 text-base font-semibold text-white">
                        Report List
                    </legend>

                    <div className="mt-3 w-full min-w-0">
                        {/* <div className="mb-4 flex justify-end">
                        <span className="text-sm text-gray-500">
                            {reportsList.length} report(s)
                        </span>
                    </div> */}

                        <div className="w-full min-w-0">
                            <FilteredTableComponent
                                data={reportsList}
                                loading={isLoading}
                                columns={[
                                    {
                                        key: "SrNo",
                                        header: "Sr. No.",
                                        width: "80px",
                                        sortable: false,
                                        className: "text-center",
                                        headerClassName: "text-center",
                                    },
                                    {
                                        key: "ReportName",
                                        header: "Report Name",
                                        width: "65%",
                                        className: "text-left",
                                        headerClassName: "text-left",
                                    },
                                    {
                                        key: "Excel",
                                        header: "Excel",
                                        width: "100px",
                                        sortable: false,
                                          className: "text-center",
                                        headerClassName: "text-center",
                                    },
                                    {
                                        key: "Edit",
                                        header: "Edit",
                                        width: "100px",
                                        sortable: false,
                                         className: "text-center",
                                        headerClassName: "text-center",
                                    },
                                    {
                                        key: "Delete",
                                        header: "Delete",
                                        width: "100px",
                                        sortable: false,
                                         className: "text-center",
                                        headerClassName: "text-center",
                                    },
                                ]}
                                searchable={true}
                                sortable={true}
                                exportable={true}
                                showSearch={true}
                                showExport={true}
                                showExcel={true}
                                showPDF={true}
                                paginate={true}
                                defaultRowsPerPage={10}
                                minTableWidth="100%"
                                exportFileName="Report_List"
                                emptyStateMessage="No Reports Found"
                                filterColumns={["ReportName"]}
                                renderCell={(report, column) => {
                                    if (column.key === "SrNo") {
                                        return (
                                            reportsList.findIndex(
                                                (item) => item.ReportID === report.ReportID
                                            ) + 1
                                        );
                                    }

                                    if (column.key === "Excel") {
                                        if (!report.HasData) {
                                            return null;
                                        }

                                        return (
                                            <button
                                                type="button"
                                                title="Export to Excel"
                                                className="rounded p-1 text-green-600 hover:bg-green-50"
                                                onClick={() => handleExcel(report)}
                                            >
                                                <FileSpreadsheet size={18} />
                                            </button>
                                        );
                                    }

                                    if (column.key === "Edit") {
                                        return (
                                            <button
                                                type="button"
                                                title="Edit report"
                                                className="rounded p-1 text-blue-600 hover:bg-blue-50"
                                                onClick={() => handleEdit(report.ReportID)}
                                                disabled={isLoading}
                                            >
                                                <Edit size={18} />
                                            </button>
                                        );
                                    }

                                    if (column.key === "Delete") {
                                        return (
                                            <button
                                                type="button"
                                                title="Delete report"
                                                className="rounded p-1 text-red-600 hover:bg-red-50"
                                                onClick={() => handleDelete(report.ReportID)}
                                                disabled={isLoading}
                                            >
                                                <Trash2 size={18} />
                                            </button>
                                        );
                                    }

                                    return report[column.key] ?? "-";
                                }}
                            />
                        </div>
                    </div>
                </fieldset>


      
           </fieldset>  
           </div>
    );
};


export default ReportsManagement;
