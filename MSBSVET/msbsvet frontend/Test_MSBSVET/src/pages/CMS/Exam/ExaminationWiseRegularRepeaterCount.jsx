
import React, { useContext, useEffect, useMemo, useState } from "react";
import { FileText, RotateCcw, Search } from "lucide-react";
import Swal from "sweetalert2";
import Select, { components } from "react-select";
import { ThemeContext } from "../../../Component/Context/ThemeContext";
import agent from "../../../lib/api/agent";
import DropdownComponent from "../../../Component/formcomponent/DropdownComponent";
import FilteredTableComponent from "../../../Component/formcomponent/FilteredTableComponent";
import Button from "../../../Component/base/Button";


const CheckboxOption = (props) => {
    return (
        <components.Option {...props}>
            <div className="flex items-center gap-2">
                <input
                    type="checkbox"
                    checked={props.isSelected}
                    readOnly
                    className="h-4 w-4 cursor-pointer accent-blue-700"
                />
                <span>{props.label}</span>
            </div>
        </components.Option>
    );
};
const ExaminationWiseRegularRepeaterCount = () => {
    const { color } = useContext(ThemeContext);

    const [examTypes, setExamTypes] = useState([]);
    const [allExaminations, setAllExaminations] = useState([]);

    const [examTypeID, setExamTypeID] = useState("");
    const [examinationIDs, setExaminationIDs] = useState([]);

    const [reportData, setReportData] = useState([]);
    const [loadingDropdowns, setLoadingDropdowns] = useState(false);
    const [loadingReport, setLoadingReport] = useState(false);
    const [hasSearched, setHasSearched] = useState(false);

    const getResponseData = (response) => {
        const data =
            response?.data?.Data?.Data ??
            response?.data?.Data ??
            response?.data?.data?.Data ??
            response?.data?.data ??
            response?.data;

        if (Array.isArray(data)) return data;

        // Handles a single returned object as well as an array.
        if (data && typeof data === "object") return [data];

        return [];
    };

    useEffect(() => {
        const fetchDropdownData = async () => {
            try {
                setLoadingDropdowns(true);

                const [examTypeResponse, examinationResponse] =
                    await Promise.all([
                        agent.get("/Base/GetExamType"),
                        agent.get("/Base/GetExamination"),
                    ]);

                const examTypeData = getResponseData(examTypeResponse);
                const examinationData = getResponseData(examinationResponse);

                setExamTypes(
                    examTypeData.map((item) => ({
                        value: item.ExamTypeID,
                        label: item.ExamType,
                    }))
                );

                setAllExaminations(examinationData);
            } catch (error) {
                console.error("Error loading dropdowns:", error);

                Swal.fire({
                    icon: "error",
                    title: "Error",
                    text: "Unable to load exam types or examinations.",
                });
            } finally {
                setLoadingDropdowns(false);
            }
        };

        fetchDropdownData();
    }, []);

    const examinationOptions = useMemo(() => {
        if (!examTypeID) return [];

        return allExaminations
            .filter(
                (item) =>
                    Number(item.ExamTypeID) === Number(examTypeID)
            )
            .sort((a, b) =>
                String(b.ExaminationName || "").localeCompare(
                    String(a.ExaminationName || "")
                )
            )
            .map((item) => ({
                value: item.ID,
                label: item.ExaminationName,
            }));
    }, [allExaminations, examTypeID]);

    const handleExamTypeChange = (value) => {
        setExamTypeID(value);
        setExaminationIDs([]);
        setReportData([]);
        setHasSearched(false);
    };

    const handleExaminationChange = (selectedOptions) => {
        setExaminationIDs(
            (selectedOptions || []).map((item) => Number(item.value))
        );

        setReportData([]);
        setHasSearched(false);
    };
    const handleSearch = async () => {
        if (!examTypeID || examinationIDs.length === 0) {
            Swal.fire(
                "Required",
                "Please select an Exam Type and at least one Examination Name.",
                "warning"
            );
            return;
        }

        try {
            setLoadingReport(true);
            setHasSearched(false);
            setReportData([]);

            const responses = await Promise.all(
                examinationIDs.map((id) =>
                    agent.get(
                        "/api/Exam/GetExaminationWiseRegularRepeaterCount",
                        {
                            params: { examinationID1: id },
                        }
                    )
                )
            );

            const combinedData = responses.flatMap((response) =>
                getResponseData(response)
            );

            setReportData(
                combinedData.map((item, index) => ({
                    ...item,
                    SNo: index + 1,
                }))
            );

            setHasSearched(true);
        } catch (error) {
            console.error("Error fetching examination report:", error);

            Swal.fire(
                "Error",
                "Unable to fetch the examination report.",
                "error"
            );
        } finally {
            setLoadingReport(false);
        }
    };

    const handleReset = () => {
        setExamTypeID("");
        setExaminationIDs([]);
        setReportData([]);
        setHasSearched(false);
    };

    // These keys match the API response property names exactly.
    const columns = [
        {
            key: "SNo",
            header: "S.N.",
            width: "70px",
            sortable: false,
            className: "text-center",
        },
        {
            key: "Exam Name",
            header: "Examination Name",
            width: "280px",
            className: "text-left",
        },
        {
            key: "Appeared - Regular",
            header: "Appeared - Regular",
            width: "160px",
            className: "text-center",
        },
        {
            key: "Appeared - Repeater",
            header: "Appeared - Repeater",
            width: "170px",
            className: "text-center",
        },
        {
            key: "Pass Count - Regular",
            header: "Pass Count - Regular",
            width: "170px",
            className: "text-center",
        },
        {
            key: "Pass Count - Repeater",
            header: "Pass Count - Repeater",
            width: "180px",
            className: "text-center",
        },
        {
            key: "No. of Courses - Regular",
            header: "No. of Courses - Regular",
            width: "190px",
            className: "text-center",
        },
        {
            key: "No. of Courses - Repeater",
            header: "No. of Courses - Repeater",
            width: "200px",
            className: "text-center",
        },
        {
            key: "No. of Exam Centers (Only Regular)",
            header: "Exam Centers (Regular)",
            width: "200px",
            className: "text-center",
        },
    ];

    return (
        <div className="container mx-auto min-h-screen max-w-full bg-gray-50 p-4 md:p-6">
            {/* Search Filters */}
            <fieldset className="mb-6 rounded-lg border border-gray-300 bg-white px-5 pb-5 pt-3 shadow-sm">
                <legend
                    className={`ml-4 flex items-center rounded-md border-2 border-gray-300 px-3 py-1.5 text-base font-semibold text-white ${color}`}
                >
                    <FileText className="mr-2 h-4 w-4" />
                    Examination-Wise Regular / Repeater Count
                </legend>
                {hasSearched && reportData.length === 0 && !loadingReport && (
                    <div className="mt-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
                        No Data Found
                    </div>
                )}
                <div className="mt-3 grid grid-cols-1 gap-5 md:grid-cols-2">
                    <div>
                        <label className="mb-1.5 block text-sm font-medium text-gray-700">
                            Exam Type
                            <span className="ml-1 text-red-500">*</span>
                        </label>

                        <Select
                            isSearchable
                            isClearable
                            options={examTypes}
                            value={examTypes.find(
                                (item) => Number(item.value) === Number(examTypeID)
                            ) || null}
                            onChange={(selectedOption) =>
                                handleExamTypeChange(selectedOption?.value || "")
                            }
                            isLoading={loadingDropdowns}
                            isDisabled={loadingDropdowns || loadingReport}
                            placeholder="Select Exam Type"
                            className="text-sm"

                            
                            classNamePrefix="exam-select"
                        />
                    </div>

                    <div>
                        <label className="mb-1.5 block text-sm font-medium text-gray-700">
                            Examination Name
                            <span className="ml-1 text-red-500">*</span>
                        </label>

                        <Select
                            isMulti
                            isSearchable
                            closeMenuOnSelect={false}
                            hideSelectedOptions={false}
                            options={examinationOptions}
                            value={examinationOptions.filter((item) =>
                                examinationIDs.includes(Number(item.value))
                            )}
                            onChange={handleExaminationChange}
                            components={{ Option: CheckboxOption }}
                            isLoading={loadingDropdowns}
                            isDisabled={loadingDropdowns || loadingReport}
                            placeholder="Select Examination Name"
                            className="text-sm"
                            classNamePrefix="exam-select"
                        />
                    </div>
                </div>

                <div className="mt-6 flex flex-wrap justify-center gap-3 border-t border-gray-200 pt-5">
                    <Button
                        variant="success"
                        onClick={handleSearch}
                        disabled={loadingDropdowns || loadingReport}
                    >
                        <Search className="mr-2 h-4 w-4" />
                        {loadingReport ? "Searching..." : "Search"}
                    </Button>

                    <Button
                        variant="secondary"
                        onClick={handleReset}
                        disabled={loadingReport}
                    >
                        <RotateCcw className="mr-2 h-4 w-4" />
                        Reset
                    </Button>
                </div>
            </fieldset>

            {/* Report Table: displayed after Search */}
            {hasSearched && reportData.length > 0 && (
                <fieldset className="rounded-lg border border-gray-300 bg-white p-4 shadow-sm md:p-6">
                    <legend
                        className={`ml-4 flex items-center rounded-md border-2 border-gray-300 px-3 py-1.5 text-base font-semibold text-white ${color}`}
                    >
                        <FileText className="mr-2 h-4 w-4" />
                        Regular / Repeater Examination Report
                    </legend>


                    <div className="mt-3">
                        <FilteredTableComponent
                            data={reportData}
                            loading={loadingReport}
                            searchable={true}
                            sortable={true}
                            exportable={true}
                            showSearch={true}
                            showExport={true}
                            showExcel={true}
                            showPDF={true}
                            paginate={true}
                            defaultRowsPerPage={10}
                            emptyStateMessage="No Examination Data Found"
                            emptyStateSubMessage="No regular or repeater examination counts are available."
                            exportFileName="Examination_Wise_Regular_Repeater_Count"
                            minTableWidth="1500px"
                            maxHeight="500px"
                            filterColumns={[
                                "Exam Name",
                                "Appeared - Regular",
                                "Appeared - Repeater",
                                "Pass Count - Regular",
                                "Pass Count - Repeater",
                            ]}
                            columns={columns}
                            renderCell={(row, column) => {
                                const value = row[column.key];

                                return value === null ||
                                    value === undefined ||
                                    value === ""
                                    ? "-"
                                    : value;
                            }}
                        />
                    </div>
                </fieldset>
            )}
        </div>
    );
};

export default ExaminationWiseRegularRepeaterCount;
