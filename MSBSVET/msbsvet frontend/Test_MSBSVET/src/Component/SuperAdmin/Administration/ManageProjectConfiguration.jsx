import React, { useState, useEffect } from 'react';
import { Edit, Menu, RefreshCw, AlertCircle, CheckCircle } from 'lucide-react';
import { ProjectConfiguration, SaveProjectConfigurationDetails } from "../../../Endpoints_All/Administration/admin"
import { getDeviceIP } from '../../../utils/CommonHelper';
import agent from '../../../lib/api/agent';
import { useAuth } from '../../../Hooks/AuthContext';
import FilteredTableComponent from '../../formcomponent/FilteredTableComponent';
import DropdownComponent from '../../formcomponent/DropdownComponent';

const ProjectConfigurationManager = () => {
    const { userInfo } = useAuth();
    const [configurations, setConfigurations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(null);
    const [editingConfig, setEditingConfig] = useState(null);
    const [isEditing, setIsEditing] = useState(false);
    const [isUpdating, setIsUpdating] = useState(false);
    const [ipAddress, setIpAddress] = useState("");
    const [controlRequired, setControlRequired] = useState("");
    const [controlMaxValue, setControlMaxValue] = useState(0);
    const [regionID, setRegionID] = useState(1);

    // Form state for editing
    const [formData, setFormData] = useState({
        RegionID: 1,
        AppKey: '',
        AppValue: '',
        ModifiedBy: userInfo?.UserLoginID || "",
        ModifiedByIPAddress: ipAddress
    });

    // Base API URL
    const API_BASE_URL = ProjectConfiguration;

    // Auto-clear messages after delay
    useEffect(() => {
        if (success) {
            const timer = setTimeout(() => setSuccess(null), 3000);
            return () => clearTimeout(timer);
        }
    }, [success]);

    useEffect(() => {
        if (error) {
            const timer = setTimeout(() => setError(null), 5000);
            return () => clearTimeout(timer);
        }
    }, [error]);

    const fetchIP = async () => {
        try {
            const ip = await getDeviceIP();
            setIpAddress(ip);
        } catch (err) {
            console.error("Failed to get IP:", err);
        }
    };

    // Fetch project configurations

    const fetchConfigurations = async () => {
        try {
            setLoading(true);
            setError(null);

            const response = await agent.get(
                `${ProjectConfiguration}/GetProjectConfigurationList?regionID=1`
            );
            const data = response.data;

            if (Array.isArray(data)) {
                setConfigurations(data);
            } else {
                console.error("Expected an array but received:", data);
                setConfigurations([]);
                setError("Invalid configuration data received from the server.");
            }
        } catch (err) {
            console.error("Error fetching configurations:", err);
            setError(
                err?.message || "Failed to fetch project configurations."
            );
            setConfigurations([]);
        } finally {
            setLoading(false);
        }
    };

    // Handle edit button click
    const handleEdit = async (config) => {
        try {
            setError(null);
            setSuccess(null);

            if (
                config.ControlRequired &&
                config.ControlMaxValue !== undefined
            ) {
                setEditingConfig(config);
                setControlRequired(config.ControlRequired);
                setControlMaxValue(Number(config.ControlMaxValue));

                setFormData(prev => ({
                    ...prev,
                    RegionID: config.RegionID ?? 1,
                    AppKey: config.AppKey ?? "",
                    AppValue: String(config.AppValue ?? "")
                }));

                setIsEditing(true);
                return;
            }

            console.error(
                "Configuration details are missing from the list response."
            );
            setError("Required configuration details are missing.");
        } catch (err) {
            console.error("Edit configuration error:", err);
            setError(err?.message || "Failed to open configuration.");
        }
    };

    // Handle form input changes
    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: value
        }));
    };

    // Handle update
    const handleUpdate = async () => {
        if (
            controlRequired === "DropDownList" &&
            (
                formData.AppValue === "-1" ||
                formData.AppValue === ""
            )
        ) {
            setError("Please Select Key Value.");
            return;
        }

        if (
            controlRequired === "TextBox" &&
            !formData.AppValue.trim()
        ) {
            setError("Please Enter Key Value.");
            return;
        }
        if (!formData.AppValue?.trim()) {
            setError('Key Value is required');
            return;
        }

        try {
            setIsUpdating(true);
            setError(null);

            const response = await agent.post(
                SaveProjectConfigurationDetails,
                formData
            );

            const result = response.data;
            setSuccess(`Configuration "${formData.AppKey}" updated successfully!`);

            await fetchConfigurations();
            handleCancel();

        } catch (err) {
            setError(`Failed to update configuration: ${err.message}`);
            console.error('Error updating configuration:', err);
        } finally {
            setIsUpdating(false);
        }
    };

    // Handle cancel
    const handleCancel = () => {
        setIsEditing(false);
        setEditingConfig(null);
        setFormData({
            RegionID: 1,
            AppKey: '',
            AppValue: '',
            ModifiedBy: userInfo?.UserLoginID || "",
            ModifiedByIPAddress: ipAddress
        });
        setError(null);
    };

    // Fetch data on component mount
    useEffect(() => {
        fetchConfigurations();
        fetchIP();
    }, []);


    return (
        <div className="mx-auto w-full rounded-lg bg-white p-2 shadow-md">
            {/* Main Fieldset */}
            <fieldset className="mt-6 w-full min-w-0 rounded-md border border-gray-300 bg-white px-4 pb-5 pt-3 shadow-sm md:px-5">
                <legend className="ml-4 rounded-md border-2 border-gray-300 bg-[#08265f] px-4 py-2 text-base font-semibold text-white">
                    Manage Project Configuration
                </legend>

                {/* Success Message */}
                {success && (
                    <div className="mb-4 rounded-md border border-green-300 bg-green-50 p-3 text-green-700">
                        {success}
                        <button
                            type="button"
                            onClick={() => setSuccess(null)}
                            className="float-right font-bold"
                        >
                            ×
                        </button>
                    </div>
                )}

                {/* Error Message */}
                {error && (
                    <div className="mb-4 rounded-md border border-red-300 bg-red-50 p-3 text-red-700">
                        {error}
                        <button
                            type="button"
                            onClick={() => setError(null)}
                            className="float-right font-bold"
                        >
                            ×
                        </button>
                    </div>
                )}

                {/* Edit Configuration */}
                {isEditing && (
                    <div className="mb-6 rounded-lg border border-gray-200 p-4">
                        <h2 className="mb-4 text-lg font-semibold text-gray-800">
                            Project Configuration Details
                        </h2>

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <div>
                                <label className="mb-2 block text-sm font-medium text-gray-700">
                                    Key Details
                                </label>

                                <input
                                    type="text"
                                    value={editingConfig?.AppKeyDetails || ""}
                                    readOnly
                                    className="w-full rounded-md border border-gray-300 bg-gray-100 px-3 py-2"
                                />
                            </div>

                            <div>

                                {controlRequired === "DropDownList" && (
                                    <DropdownComponent
                                        label="Key Value"
                                        required
                                        options={[
                                            { value: "-1", label: "Select" },
                                            ...Array.from(
                                                { length: Math.max(0, Number(controlMaxValue) + 1) },
                                                (_, index) => ({
                                                    value: String(index),
                                                    label: String(index)
                                                })
                                            )
                                        ]}
                                        value={formData.AppValue}
                                        onChange={(value) =>
                                            setFormData(prev => ({
                                                ...prev,
                                                AppValue: String(value)
                                            }))
                                        }
                                        disabled={isUpdating}
                                    />
                                )}

                                {controlRequired === "TextBox" && (
                                    <input
                                        type="text"
                                        name="AppValue"
                                        value={formData.AppValue}
                                        onChange={handleInputChange}
                                        disabled={isUpdating}
                                        className="w-full rounded-md border border-gray-300 px-3 py-2"
                                    />
                                )}
                            </div>
                        </div>

                        <div className="mt-5 flex justify-center gap-3">
                            <button
                                type="button"
                                onClick={handleUpdate}
                                disabled={isUpdating}
                                className="rounded-md bg-green-600 px-5 py-2 text-white hover:bg-green-700 disabled:opacity-50"
                            >
                                {isUpdating ? "Updating..." : "Update"}
                            </button>

                            <button
                                type="button"
                                onClick={handleCancel}
                                disabled={isUpdating}
                                className="rounded-md bg-red-600 px-5 py-2 text-white hover:bg-red-700 disabled:opacity-50"
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                )}

                {/* Configuration List Fieldset */}
                <fieldset className="mt-6 w-full min-w-0 rounded-md border border-gray-300 bg-white px-4 pb-5 pt-3 shadow-sm md:px-5">
                    <legend className="ml-4 rounded-md border-2 border-gray-300 bg-[#08265f] px-4 py-2 text-base font-semibold text-white">
                        Project Configuration List
                    </legend>

                    <div className="mt-3 w-full min-w-0">
                        <FilteredTableComponent
                            data={configurations}
                            loading={loading}
                            columns={[
                                {
                                    key: "SrNo",
                                    header: "Sr. No.",
                                    width: "80px",
                                    sortable: false,
                                    className: "text-center",
                                    headerClassName: "text-center"
                                },
                                {
                                    key: "AppKeyDetails",
                                    header: "Key Details",
                                    width: "60%",
                                    className: "text-center",
                                    headerClassName: "text-center"
                                },
                                {
                                    key: "AppValue",
                                    header: "Key Value",
                                    width: "25%",
                                    className: "text-center",
                                    headerClassName: "text-center"
                                },
                                {
                                    key: "Edit",
                                    header: "Edit",
                                    width: "100px",
                                    sortable: false,
                                    className: "text-center",
                                    headerClassName: "text-center"
                                }
                            ]}
                            searchable={true}
                            sortable={true}
                            exportable={true}
                            showSearch={true}
                            showExport={false}
                            showExcel={false}
                            showPDF={false}
                            paginate={true}
                            defaultRowsPerPage={10}
                            minTableWidth="100%"
                            exportFileName="Project_Configuration_List"
                            emptyStateMessage="No Configurations Found"
                            filterColumns={["AppKeyDetails", "AppValue"]}
                            renderCell={(config, column) => {
                                if (column.key === "SrNo") {
                                    return configurations.findIndex(
                                        item => item.AppKey === config.AppKey
                                    ) + 1;
                                }

                                if (column.key === "Edit") {
                                    return (
                                        <button
                                            type="button"
                                            title="Edit configuration"
                                            onClick={() => handleEdit(config)}
                                            disabled={isEditing || isUpdating}
                                            className="rounded p-1 text-blue-600 hover:bg-blue-50 disabled:opacity-50"
                                        >
                                            <Edit size={18} />
                                        </button>
                                    );
                                }

                                return config[column.key] ?? "-";
                            }}
                        />
                    </div>
                </fieldset>
            </fieldset>
        </div>
    );

};

export default ProjectConfigurationManager;
