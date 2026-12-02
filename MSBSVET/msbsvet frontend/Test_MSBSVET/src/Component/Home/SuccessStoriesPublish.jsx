import { useState, useEffect, useMemo } from "react";
import { Search, User } from "lucide-react";
import Swal from "sweetalert2";
import { useTranslation } from "react-i18next";
import DropdownComponent from "../formcomponent/DropdownComponent";
import FilteredTableComponent from "../../Component/formcomponent/FilteredTableComponent";
import { GetMasterTableList } from '../../Endpoints_All/Base/Courses';
import { SearchSuccessStories, SuccessStorie } from "../../Endpoints_All/SuccessStories/SuccessStories";
import { GetMasterInstitute } from "../../Endpoints_All/Base/Institute";
import { GetMasterCourse } from "../../Endpoints_All/Base/Courses";
import agent from "../../lib/api/agent";
import publicAgent from "../../lib/api/publicAgent";

const SuccessStoriesPublish = () => {
    const { t } = useTranslation();
    const [successStories, setSuccessStories] = useState([]);

    // Dropdown options
    const [districts, setDistricts] = useState([]);
    const [sectors, setSectors] = useState([]);
    const [institutes, setInstitutes] = useState([]);
    const [courses, setCourses] = useState([]);
    const [categories, setCategories] = useState([]);

    // Selected filter values
    const [selectedDistrict, setSelectedDistrict] = useState("");
    const [selectedSector, setSelectedSector] = useState("");
    const [selectedInstitute, setSelectedInstitute] = useState("");
    const [selectedCourse, setSelectedCourse] = useState("");
    const [selectedCategory, setSelectedCategory] = useState("");

    // Loading states
    const [loading, setLoading] = useState(true);
    const [loadingSearch, setLoadingSearch] = useState(false);
    const [loadingDistricts, setLoadingDistricts] = useState(false);
    const [loadingSectors, setLoadingSectors] = useState(false);
    const [loadingInstitutes, setLoadingInstitutes] = useState(false);
    const [loadingCourses, setLoadingCourses] = useState(false);
    const [loadingCategories, setLoadingCategories] = useState(false);

    // Fetch initial data
    useEffect(() => {
        fetchPublishedSuccessStories();
        fetchDropdownOptions();
    }, []);

    // Cascading dropdown effects
    useEffect(() => {
        if (selectedSector) {
            fetchInstitutes();
            fetchCourses();
            setSelectedInstitute("");
            setSelectedCourse("");
        } else {
            setInstitutes([]);
            setCourses([]);
        }
    }, [selectedSector]);

    // ---------- Category lookup (CategoriesID -> CategoryName) ----------
    const categoryMap = useMemo(() => {
        const map = {};
        categories.forEach(c => {
            map[String(c.value)] = c.label;
        });
        return map;
    }, [categories]);

    const getCategoryName = (story) => {
        const id = story.CategoriesID ?? story.CategoryID;
        if (id === null || id === undefined || id === "") return "NA";
        return categoryMap[String(id)] || story.CategoryName || "";
    };

    // ---------- Data for FilteredTableComponent ----------
    const tableData = useMemo(() => {
        return successStories.map((story, index) => ({
            ...story,
            id: story.ID || index,
            serialNumber: index + 1,
            categoryName: getCategoryName(story),
        }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [successStories, categoryMap]);

    // ---------- API calls ----------
    const fetchPublishedSuccessStories = async () => {
        try {
            setLoading(true);
            const response = await agent.get(SuccessStorie);

            if (response.data.Status === "Success") {
                setSuccessStories(response.data.Data || []);
            }
        } catch (error) {
            setSuccessStories([]);
        } finally {
            setLoading(false);
        }
    };

    const fetchDropdownOptions = async () => {
        await Promise.all([
            fetchDistricts(),
            fetchSectors(),
            fetchCategories()
        ]);
    };

    const fetchDistricts = async () => {
        try {
            setLoadingDistricts(true);
            const response = await agent.get(`${GetMasterTableList}?TableName=Master_District&DataValueField=District&DataTextField=DistrictID&HasSelect=true`);

            if (response.data.Status === "Success") {
                const formattedData = response.data.Data
                    .filter(district => district.Text !== "Select" && district.Value !== "-1")
                    .map(district => ({
                        value: district.Text,
                        label: district.Value
                    }))
                    .sort((a, b) => a.label.localeCompare(b.label));

                setDistricts(formattedData);
            }
        } catch (error) {
            setDistricts([]);
        } finally {
            setLoadingDistricts(false);
        }
    };

    const fetchSectors = async () => {
        try {
            setLoadingSectors(true);
            const response = await agent.get(`${GetMasterTableList}?TableName=Master_Sector&DataValueField=Sector&DataTextField=SectorID&HasSelect=true`);

            if (response.data.Status === "Success") {
                const formattedData = response.data.Data
                    .filter(sector => sector.Text !== "Select" && sector.Value !== "-1")
                    .map(sector => ({
                        value: sector.Text,
                        label: sector.Value
                    }))
                    .sort((a, b) => a.label.localeCompare(b.label));

                setSectors(formattedData);
            }
        } catch (error) {
            setSectors([]);
        } finally {
            setLoadingSectors(false);
        }
    };

    // NEW: Categories (Text = ID, Value = CategoryName)
    const fetchCategories = async () => {
        try {
            setLoadingCategories(true);
            const response = await agent.get(`${GetMasterTableList}?TableName=master_successtory_categories&DataValueField=CategoryName&DataTextField=ID&HasSelect=true`);

            if (response.data.Status === "Success") {
                const formattedData = response.data.Data
                    .filter(cat => cat.Text !== "Select" && cat.Value !== "-1" && cat.Text !== "-1")
                    .map(cat => ({
                        value: cat.Text,   // ID
                        label: cat.Value   // CategoryName
                    }))
                    .sort((a, b) => a.label.localeCompare(b.label));

                setCategories(formattedData);
            }
        } catch (error) {
            setCategories([]);
        } finally {
            setLoadingCategories(false);
        }
    };

    const fetchInstitutes = async () => {
        try {
            setLoadingInstitutes(true);
            const response = await agent.get(GetMasterInstitute);

            if (response.data.Status === "Success") {
                const formattedData = response.data.Data
                    .filter(institute => institute.Value !== "Select" && institute.Value !== "-1")
                    .map(institute => {
                        const fullText = institute.Text;
                        const nameMatch = fullText.match(/^(.+?)\s+\[.*\]$/);
                        const instituteName = nameMatch ? nameMatch[1].trim() : fullText;
                        return {
                            value: institute.Value,
                            label: instituteName
                        };
                    })
                    .sort((a, b) => a.label.localeCompare(b.label));

                setInstitutes(formattedData);
            }
        } catch (error) {
            setInstitutes([]);
        } finally {
            setLoadingInstitutes(false);
        }
    };

    const fetchCourses = async () => {
        try {
            setLoadingCourses(true);
            const response = await agent.get(GetMasterCourse, {
                params: {
                    SectorID: selectedSector || 0,
                    CourseTypeID: 0
                }
            });

            if (response.data.Status === "Success") {
                const formattedData = response.data.Data
                    .filter(course => course.Value !== "Select" && course.Value !== "-1")
                    .map(course => ({
                        value: course.Value,
                        label: course.Text
                    }))
                    .sort((a, b) => a.label.localeCompare(b.label));

                setCourses(formattedData);
            }
        } catch (error) {
            setCourses([]);
        } finally {
            setLoadingCourses(false);
        }
    };

    const handleSearch = async () => {
        try {
            setLoadingSearch(true);

            const params = {
                DistrictID: selectedDistrict || -1,
                SectorID: selectedSector || -1,
                InstituteID: selectedInstitute || -1,
                CourseID: selectedCourse || -1,
                CategoriesID: selectedCategory || -1, // NEW (rename if your API param differs)
                PublishStatus: 1
            };

            const response = await publicAgent.get(SearchSuccessStories, { params });

            if (response.data.Status === "Success") {
                setSuccessStories(response.data.Data || []);
            }
        } catch (error) {
            Swal.fire({
                icon: 'error',
                title: t("Search_Error"),
                text: t("Failed_To_Search"),
                confirmButtonColor: '#3B82F6'
            });
        } finally {
            setLoadingSearch(false);
        }
    };

    const handleReset = () => {
        setSelectedDistrict("");
        setSelectedSector("");
        setSelectedInstitute("");
        setSelectedCourse("");
        setSelectedCategory("");
        setInstitutes([]);
        setCourses([]);
        fetchPublishedSuccessStories();
    };

    const handleSectorChange = (value) => {
        setSelectedSector(value);
        setSelectedInstitute("");
        setSelectedCourse("");
        setInstitutes([]);
        setCourses([]);
    };

    const handleInstituteChange = (value) => {
        setSelectedInstitute(value);
        setSelectedCourse("");
    };

    // const handleRowClick = (story) => {
    //     showStoryDetails(story);
    // };

    // const showStoryDetails = (story) => {
    //     const categoryName = story.categoryName || getCategoryName(story);

    //     const modalContent = `
    //         <div style="text-align: left; padding: 0; font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;">
    //             <!-- Profile Image -->
    //             <div style="text-align: center; margin-bottom: 12px;">
    //                 ${story.PhotoPath ?
    //             `<img src="${story.PhotoPath}" alt="${story.CandidateFullName}" 
    //                          style="width: 80px; height: 80px; border-radius: 50%; object-fit: cover; 
    //                                 border: 3px solid #3B82F6; box-shadow: 0 4px 15px rgba(59, 130, 246, 0.15); display: inline-block;">`
    //             :
    //             `<div style="width: 80px; height: 80px; border-radius: 50%; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); 
    //                                display: flex; align-items: center; justify-content: center; margin: 0 auto; 
    //                                border: 3px solid #3B82F6; box-shadow: 0 4px 15px rgba(59, 130, 246, 0.15);">
    //                          <svg width="40" height="40" fill="white" viewBox="0 0 24 24">
    //                              <path d="M12 2C13.1 2 14 2.9 14 4C14 5.1 13.1 6 12 6C10.9 6 10 5.1 10 4C10 2.9 10.9 2 12 2ZM21 9V7L15 5.5C14.7 5.4 14.4 5.5 14.2 5.7L10.4 9.5C10.1 9.8 10.1 10.3 10.4 10.6L12 12.2V22H14V12L11.6 9.6L14.8 6.4L20.1 7.9C20.6 8 21 8.4 21 9Z"/>
    //                          </svg>
    //                      </div>`
    //         }
    //             </div>

    //             <!-- Candidate Info & Course Box -->
    //             <div style="background: #F8FAFC; border-radius: 10px; padding: 12px 14px; margin-bottom: 10px; border-left: 4px solid #3B82F6;">
    //                 <h3 style="color: #1E293B; margin: 0 0 8px 0; text-align: center; font-size: 1.05em; font-weight: 600; line-height: 1.2;">
    //                     ${story.CandidateFullName || "N/A"}
    //                 </h3>
                    
    //                 <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px;">
    //                     <div style="background: white; border-radius: 6px; padding: 6px 8px; box-shadow: 0 1px 2px rgba(0,0,0,0.03);">
    //                         <div style="color: #64748B; font-size: 0.7em; font-weight: 400; margin-bottom: 2px;">${t("PASSING_YEAR")}</div>
    //                         <div style="color: #1E293B; font-weight: 500; font-size: 0.82em;">${story.PassingYear || t("N/A")}</div>
    //                     </div>
                        
    //                     <div style="background: white; border-radius: 6px; padding: 6px 8px; box-shadow: 0 1px 2px rgba(0,0,0,0.03);">
    //                         <div style="color: #64748B; font-size: 0.7em; font-weight: 400; margin-bottom: 2px;">${t("SELECTION_YEAR")}</div>
    //                         <div style="color: #1E293B; font-weight: 500; font-size: 0.82em;">${story.SelectionYear || t("N/A")}</div>
    //                     </div>
    //                 </div>

    //                 <div style="background: white; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; box-shadow: 0 1px 2px rgba(0,0,0,0.03);">
    //                     <div style="color: #64748B; font-size: 0.7em; font-weight: 400; margin-bottom: 3px;">${t("Category")}</div>
    //                     <div style="color: #1E293B; font-weight: 500; font-size: 0.82em;">${categoryName || t("N/A")}</div>
    //                 </div>
                    
    //                 <div style="background: white; border-radius: 6px; padding: 8px 10px; box-shadow: 0 1px 2px rgba(0,0,0,0.03);">
    //                     <div style="color: #64748B; font-size: 0.7em; font-weight: 400; margin-bottom: 3px;">${t("COURSE")}</div>
    //                     <div style="color: #1E293B; font-weight: 500; font-size: 0.82em; line-height: 1.3; word-break: break-word;">${story.CourseNameCode || story.CourseName || t("N/A")}</div>
    //                 </div>
    //             </div>

    //             <!-- Institute Box -->
    //             <div style="background: #F1F5F9; border-radius: 10px; padding: 10px 12px; margin-bottom: 10px; border-left: 4px solid #64748B;">
    //                 <div style="color: #475569; font-size: 0.7em; font-weight: 500; margin-bottom: 3px;">${t("INSTITUTE")}</div>
    //                 <div style="color: #1E293B; font-weight: 500; font-size: 0.82em; line-height: 1.35; word-break: break-word;">
    //                     ${story.InstituteNameCode || story.InstituteName || t("N/A")}
    //                 </div>
    //             </div>

    //             <!-- Career Achievement Green Gradient Box -->
    //             <div style="background: linear-gradient(135deg, #10B981 0%, #059669 100%); border-radius: 10px; padding: 12px 14px; color: white;">
    //                 <h4 style="margin: 0 0 8px 0; font-size: 0.9em; font-weight: 600;">${t("Career_Achievement")}</h4>
                    
    //                 <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
    //                     <div style="background: rgba(255,255,255,0.15); border-radius: 6px; padding: 8px 10px;">
    //                         <div style="opacity: 0.9; font-size: 0.7em; font-weight: 400; margin-bottom: 2px;">${t("DESIGNATION")}</div>
    //                         <div style="font-weight: 500; font-size: 0.82em; line-height: 1.2; word-break: break-word;">${story.PresentDesignation || t("N/A")}</div>
    //                     </div>
                        
    //                     <div style="background: rgba(255,255,255,0.15); border-radius: 6px; padding: 8px 10px;">
    //                         <div style="opacity: 0.9; font-size: 0.7em; font-weight: 400; margin-bottom: 2px;">${t("ORGANIZATION")}</div>
    //                         <div style="font-weight: 500; font-size: 0.82em; line-height: 1.2; word-break: break-word;">${story.PresentOrganization || t("N/A")}</div>
    //                     </div>
    //                 </div>
    //             </div>
    //         </div>
    //     `;

    //     Swal.fire({
    //         html: modalContent,
    //         width: '500px',
    //         padding: '16px 18px',
    //         showCloseButton: true,
    //         showConfirmButton: false,
    //         background: '#ffffff',
    //         didOpen: () => {
    //             const popup = Swal.getPopup();
    //             const htmlContainer = Swal.getHtmlContainer();
    //             const closeBtn = Swal.getCloseButton();

    //             if (popup) {
    //                 popup.style.padding = "18px 20px 14px 20px";
    //             }
    //             if (htmlContainer) {
    //                 htmlContainer.style.margin = "0";
    //                 htmlContainer.style.padding = "0";
    //                 htmlContainer.style.width = "100%";
    //             }
    //             if (closeBtn) {
    //                 closeBtn.style.position = "absolute";
    //                 closeBtn.style.top = "12px";
    //                 closeBtn.style.right = "12px";
    //                 closeBtn.style.border = "none";
    //                 closeBtn.style.outline = "none";
    //                 closeBtn.style.boxShadow = "none";
    //                 closeBtn.style.background = "transparent";
    //                 closeBtn.style.color = "#9CA3AF";
    //                 closeBtn.style.fontSize = "22px";
    //                 closeBtn.style.fontWeight = "400";
    //                 closeBtn.style.cursor = "pointer";
    //             }
    //         }
    //     });
    // };

    // ---------- Table columns ----------
    const tableColumns = [
        {
            key: "serialNumber",
            header: t("Sr_No"),
            headerClassName: "text-center",
            className: "text-center",
            sortable: false,
            width: "60px",
        },
        {
            key: "PhotoPath",
            header: t("Photo"),
            type: "custom",
            headerClassName: "text-center",
            className: "text-center",
            sortable: false,
            width: "80px",
        },
        {
            key: "CandidateFullName",
            header: t("Name"),
            headerClassName: "text-left",
            className: "text-left font-medium",
            width: "180px",
        },
        {
            key: "categoryName",
            header: t("Category"),
            headerClassName: "text-center",
            className: "text-center",
            width: "140px",
        },
        {
            key: "CourseName",
            header: t("Course"),
            type: "custom",
            headerClassName: "text-left",
            className: "text-left",
            width: "200px",
        },
        {
            key: "InstituteName",
            header: t("Institute"),
            type: "custom",
            headerClassName: "text-left",
            className: "text-left",
            width: "220px",
        },
        {
            key: "PassingYear",
            header: t("Passing_Year"),
            headerClassName: "text-center",
            className: "text-center",
            width: "100px",
        },
        {
            key: "PresentDesignation",
            header: t("Present_Designation"),
            headerClassName: "text-left",
            className: "text-left font-medium text-blue-600",
            width: "170px",
        },
        {
            key: "PresentOrganization",
            header: t("Present_Organization"),
            headerClassName: "text-left",
            className: "text-left font-medium",
            width: "170px",
        },
        {
            key: "SelectionYear",
            header: t("Selection_Year"),
            headerClassName: "text-center",
            className: "text-center",
            width: "100px",
        },
    ];

    // ---------- Custom cell renderer ----------
    const renderCell = (row, column) => {
        switch (column.key) {
            case "PhotoPath":
                return (
                    <div className="flex justify-center">
                        {row.PhotoPath ? (
                            <img
                                src={row.PhotoPath}
                                alt={row.CandidateFullName}
                                className="w-12 h-12 object-cover rounded-full border border-gray-300"
                                onError={(e) => {
                                    e.target.style.display = "none";
                                    if (e.target.nextSibling) e.target.nextSibling.style.display = "flex";
                                }}
                            />
                        ) : null}
                        <div
                            className="w-12 h-12 bg-gray-200 rounded-full flex items-center justify-center border border-gray-300"
                            style={{ display: row.PhotoPath ? "none" : "flex" }}
                        >
                            <User className="w-6 h-6 text-gray-500" />
                        </div>
                    </div>
                );

            case "CourseName":
                return (
                    <div>
                        {row.CourseName}
                        {row.CourseCode && (
                            <div className="text-xs text-gray-500">({row.CourseCode})</div>
                        )}
                    </div>
                );

            case "InstituteName":
                return (
                    <div className="text-xs">
                        {row.InstituteName}
                        {row.InstituteCode && (
                            <div className="text-xs text-gray-500">({row.InstituteCode})</div>
                        )}
                    </div>
                );

            default:
                return row[column.key];
        }
    };

    if (loading) {
        return (
            <div className="flex justify-center items-center min-h-screen">
                <div className="flex items-center space-x-4">
                    <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-500 border-t-transparent"></div>
                    <span className="text-gray-600 font-medium">{t("Loading_Success_Stories")}</span>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6 p-4">
            {/* Search Filters */}
            <fieldset className="rounded border border-gray-300 p-4">
                <legend className="rounded border border-gray-300 bg-gray-500 px-4 py-1 text-xl font-bold text-white">
                    <div className="flex items-center gap-2">
                        <Search className="w-5 h-5" />
                        {t("Success_Stories_of_Board")}
                    </div>
                </legend>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                    <div>
                        <DropdownComponent
                            label={t("District")}
                            options={districts}
                            value={selectedDistrict}
                            onChange={setSelectedDistrict}
                            loading={loadingDistricts}
                            required={false}
                        />
                    </div>
                    <div>
                        <DropdownComponent
                            label={t("Sector")}
                            options={sectors}
                            value={selectedSector}
                            onChange={handleSectorChange}
                            loading={loadingSectors}
                            required={false}
                        />
                    </div>
                    <div>
                        <DropdownComponent
                            label={t("Institute")}
                            options={institutes}
                            value={selectedInstitute}
                            onChange={handleInstituteChange}
                            loading={loadingInstitutes}
                            disabled={!selectedSector}
                            required={false}
                        />
                    </div>
                    <div>
                        <DropdownComponent
                            label={t("Course")}
                            options={courses}
                            value={selectedCourse}
                            onChange={setSelectedCourse}
                            loading={loadingCourses}
                            disabled={!selectedSector}
                            required={false}
                        />
                    </div>
                    <div>
                        <DropdownComponent
                            label={t("Category")}
                            options={categories}
                            value={selectedCategory}
                            onChange={setSelectedCategory}
                            loading={loadingCategories}
                            required={false}
                        />
                    </div>
                </div>

                <div className="mt-4 flex flex-col justify-center gap-4 sm:flex-row">
                    <button
                        className="bg-green-600 text-white px-6 py-2 font-bold rounded-md hover:bg-green-700 transition-colors flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
                        onClick={handleSearch}
                        disabled={loadingSearch}
                    >
                        <Search className="w-4 h-4 mr-2" />
                        {loadingSearch ? t("Searching") : t("Search")}
                    </button>
                    <button
                        className="bg-red-600 text-white px-6 py-2 rounded-md font-bold hover:bg-red-700 transition-colors"
                        onClick={handleReset}
                    >
                        {t("Reset")}
                    </button>
                </div>
            </fieldset>

            {/* Success Stories Table */}
            <FilteredTableComponent
                data={tableData}
                columns={tableColumns}
                filterColumns={[
                    "CandidateFullName",
                    "categoryName",
                    "CourseName",
                    "InstituteName",
                    "PresentDesignation",
                    "PresentOrganization",
                    "PassingYear",
                    "SelectionYear",
                ]}
                //onRowClick={handleRowClick}
                customButtons={[]}
                title={`${t("Success_Stories_List")} (${tableData.length} ${t("Published_Stories")})`}
                exportFileName="Success_Stories"
                tableId="success-stories-table"
                searchable={true}
                sortable={true}
                exportable={true}
                showSearch={true}
                showExport={true}
                className="mt-4"
                renderCell={renderCell}
                maxHeight="500px"
                stickyHeader={true}
                readOnly={true}
            />
        </div>
    );
};

export default SuccessStoriesPublish;