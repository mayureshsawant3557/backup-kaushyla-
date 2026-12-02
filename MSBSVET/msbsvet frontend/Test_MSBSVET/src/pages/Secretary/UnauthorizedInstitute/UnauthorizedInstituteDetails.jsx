import { useState, useEffect, useContext } from "react";
import { useNavigate, useLocation } from 'react-router-dom';
import Swal from 'sweetalert2';
import { Search } from "lucide-react";
import agent from '../../../lib/api/agent';
import DropdownComponent from "../../../Component/formcomponent/DropdownComponent";
import FilteredTableComponent from "../../../Component/formcomponent/FilteredTableComponent";
import { ThemeContext } from "../../../Component/Context/ThemeContext";
import { API_BASE } from '../../../Endpoints_All/Base/masterData';
import { GetUnauthorizedRegisterComplaint } from '../../../Endpoints_All/Secretary/UnautorizedInstitute';
// import ComplaintStatusDashboard from "../../../Component/UnauthorizedInstitute/ComplaintStatusDashboard";

const initialForm = {
    regionID: '0',
    districtID: '0',
    talukaID: '0',
    complaintDate: '',
    complaintNo: ''
};

const allOnly = [{ value: '0', label: 'All' }];

// Joins First + Middle + Last name, skipping empty parts
const getFullName = (row) =>
    [row.FirstName, row.MiddleName, row.LastName]
        .filter(part => part && String(part).trim() !== '')
        .join(' ') || '-';

// Table columns ({ key, header } as in PromotingOrganizationSearch, plus width and align)
const columns = [
    { key: "ComplaintNo", header: "Complaint No.", width: "80px", align: "center" },
    { key: "FullName", header: "Name", width: "220px", align: "center" },
    { key: "Detailsofthecomplaint", header: "Details of the Complaint", width: "400px", align: "justify" },
    { key: "Documents", header: "Documents", width: "150px", align: "center" },
    { key: "Action", header: "Action", width: "100px", align: "center" }
];

// ---------- Keep the search when coming back (Back button) ----------
const SEARCH_STORAGE_KEY = 'unauthorizedInstituteSearch';

// Only restores the search saved for this same history entry, so opening the page
// fresh from the menu always starts with an empty search.
const loadSavedSearch = (locationKey) => {
    try {
        const raw = sessionStorage.getItem(SEARCH_STORAGE_KEY);
        if (!raw) return null;
        const saved = JSON.parse(raw);
        return saved?.locationKey === locationKey ? saved : null;
    } catch {
        return null;
    }
};

const alignClass = (align) =>
    align === "center" ? "text-center" : align === "justify" ? "text-justify" : "text-left";

const UnauthorizedInstituteDetails = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { color } = useContext(ThemeContext);

    // Search saved before the user opened a complaint (null on a fresh visit)
    const [saved] = useState(() => loadSavedSearch(location.key));

    const [formData, setFormData] = useState(saved?.formData ?? initialForm);

    const [dropdownOptions, setDropdownOptions] = useState({
        region: allOnly,
        district: allOnly,
        taluka: allOnly
    });

    const [loading, setLoading] = useState({
        region: false,
        district: false,
        taluka: false
    });

    // Raw cascading lists (Group = parent id)
    const [masterData, setMasterData] = useState({ district: [], taluka: [] });

    const [tableData, setTableData] = useState(saved?.tableData ?? []);
    const [searching, setSearching] = useState(false);
    const [hasSearched, setHasSearched] = useState(saved?.hasSearched ?? false);

    // ---------- Dropdown loading ----------
    const fetchDropdownData = async (endpoint, key, isCascading = false) => {
        try {
            setLoading(prev => ({ ...prev, [key]: true }));

            const response = await fetch(`${API_BASE}/${endpoint}`);
            const json = await response.json();

            const items = Array.isArray(json?.Data) ? json.Data : [];
            const filteredItems = items.filter(item => item.Group !== '-1');

            if (isCascading) {
                setMasterData(prev => ({ ...prev, [key]: filteredItems }));

                // Show only the districts of the chosen region / talukas of the chosen district
                const parentValue = key === 'district'
                    ? saved?.formData?.regionID
                    : saved?.formData?.districtID;
                const restored = parentValue && parentValue !== '0'
                    ? [
                        ...allOnly,
                        ...filteredItems
                            .filter(item => item.Group === parentValue)
                            .map(item => ({ value: item.Value, label: item.Text }))
                    ]
                    : allOnly;

                setDropdownOptions(prev => ({ ...prev, [key]: restored }));
            } else {
                setDropdownOptions(prev => ({
                    ...prev,
                    [key]: [
                        ...allOnly,
                        ...filteredItems.map(item => ({ value: item.Value, label: item.Text }))
                    ]
                }));
            }
        } catch (error) {
            console.error(`Error fetching ${key}:`, error);
        } finally {
            setLoading(prev => ({ ...prev, [key]: false }));
        }
    };

    useEffect(() => {
        fetchDropdownData('GetMasterRegion', 'region');
        fetchDropdownData('GetMasterRegionDistrict', 'district', true); // Group = regionId
        fetchDropdownData('GetMasterTaluka', 'taluka', true);           // Group = districtId
    }, []);

    // Save the search so it is still there after opening a complaint and coming back
    useEffect(() => {
        try {
            sessionStorage.setItem(
                SEARCH_STORAGE_KEY,
                JSON.stringify({ locationKey: location.key, formData, tableData, hasSearched })
            );
        } catch (error) {
            console.warn('Could not save the search:', error);
        }
    }, [location.key, formData, tableData, hasSearched]);

    // ---------- Cascading filters ----------
    const filterDistrictsByRegion = (regionID) => {
        if (!regionID || regionID === '0') {
            setDropdownOptions(prev => ({ ...prev, district: allOnly }));
            return;
        }
        const filtered = masterData.district
            .filter(item => item.Group === regionID)
            .map(item => ({ value: item.Value, label: item.Text }));

        setDropdownOptions(prev => ({ ...prev, district: [...allOnly, ...filtered] }));
    };

    const filterTalukasByDistrict = (districtID) => {
        if (!districtID || districtID === '0') {
            setDropdownOptions(prev => ({ ...prev, taluka: allOnly }));
            return;
        }
        const filtered = masterData.taluka
            .filter(item => item.Group === districtID)
            .map(item => ({ value: item.Value, label: item.Text }));

        setDropdownOptions(prev => ({ ...prev, taluka: [...allOnly, ...filtered] }));
    };

    // ---------- Form handlers ----------
    const handleChange = (field, value) => {
        setFormData(prev => {
            const updated = { ...prev, [field]: value };
            if (field === 'regionID') {
                updated.districtID = '0';
                updated.talukaID = '0';
            }
            if (field === 'districtID') {
                updated.talukaID = '0';
            }
            return updated;
        });

        if (field === 'regionID') {
            filterDistrictsByRegion(value);
            setDropdownOptions(prev => ({ ...prev, taluka: allOnly }));
        }
        if (field === 'districtID') {
            filterTalukasByDistrict(value);
        }
    };

    const handleReset = () => {
        setFormData(initialForm);
        setDropdownOptions(prev => ({ ...prev, district: allOnly, taluka: allOnly }));
        setTableData([]);
        setHasSearched(false);
    };

    // ---------- Search ----------
    const handleSearch = async () => {
        try {
            setSearching(true);

            const searchParams = {
                complaintNo: formData.complaintNo.trim() || undefined,
                complaintDate: formData.complaintDate || undefined,
                regionID: parseInt(formData.regionID) || 0,
                districtID: parseInt(formData.districtID) || 0,
                talukaID: parseInt(formData.talukaID) || 0
            };

            const response = await agent.get(GetUnauthorizedRegisterComplaint, { params: searchParams });

            const raw = response?.data?.Status === "Success" && Array.isArray(response?.data?.Data)
                ? response.data.Data
                : [];

            // Add a ready-made FullName so the table can show it as a plain column
            setTableData(raw.map(item => ({ ...item, FullName: getFullName(item) })));
            setHasSearched(true);
        } catch (error) {
            console.error('Search error:', error);
            setTableData([]);
            Swal.fire({
                icon: 'error',
                title: 'Search failed',
                text: 'We could not load complaints. Please try again.',
                confirmButtonText: 'OK'
            });
        } finally {
            setSearching(false);
        }
    };

    // ---------- Row actions ----------
    const goToComplaint = (row, mode) => {
        // TODO: change this route to your edit/view page
        navigate('/UnauthorizedInstitute/UnauthorizedInstituteStatus', {
            state: {
                mode, // 'view' | 'edit'
                unauthorizedID: row.UnauthorizedID,
                complaintNo: row.ComplaintNo
            }
        });
    };

    // ---------- Open a document in a popup window (real URL not shown in the address bar) ----------
    const openDocumentPopup = async (doc) => {
        if (!doc?.DocumentUrl) return;

        const width = 900;
        const height = 700;
        const left = Math.max(0, Math.round((window.screen.width - width) / 2));
        const top = Math.max(0, Math.round((window.screen.height - height) / 2));

        // Open synchronously on click so the browser does not block the popup
        const popup = window.open(
            "",
            "DocumentWindow",
            `width=${width},height=${height},top=${top},left=${left},scrollbars=yes,resizable=yes`
        );

        if (!popup) {
            Swal.fire({
                icon: 'warning',
                title: 'Popup blocked',
                text: 'Please allow popups for this site to view the document.',
                confirmButtonText: 'OK'
            });
            return;
        }

        popup.document.write(
            '<!DOCTYPE html><html><head><meta charset="utf-8">' +
            '<style>html,body{margin:0;height:100%;font-family:sans-serif}' +
            'iframe{border:0;width:100%;height:100%}p{padding:16px}</style>' +
            '</head><body><p>Loading document...</p></body></html>'
        );
        popup.document.close();
        popup.document.title = doc.DocumentName || 'Document';

        // Prefer a blob so the original URL is not exposed; fall back to the direct URL
        let src = doc.DocumentUrl;
        try {
            const res = await fetch(doc.DocumentUrl);
            if (res.ok) {
                src = URL.createObjectURL(await res.blob());
            }
        } catch (error) {
            console.warn('Could not load document as blob, using direct URL:', error);
        }

        if (popup.closed) return;
        const frame = popup.document.createElement('iframe');
        frame.src = src;
        popup.document.body.innerHTML = '';
        popup.document.body.appendChild(frame);
    };

    // ---------- Custom cell rendering for FilteredTableComponent ----------
    const renderCell = (row, column) => {
        const align = alignClass(column.align);

        if (column.key === "Documents") {
            const docs = Array.isArray(row.Documents) ? row.Documents : [];
            if (docs.length === 0) {
                return <div className={`${align} text-gray-500`}>No documents</div>;
            }
            return (
                <ul className={`space-y-1 ${align}`}>
                    {docs.map((doc, i) => (
                        <li key={doc.ID ?? i}>
                            <button
                                type="button"
                                onClick={() => openDocumentPopup(doc)}
                                className="text-blue-600 hover:text-blue-800 underline cursor-pointer"
                                title={doc.DocumentName}
                            >
                                {doc.DocumentName || `Document ${i + 1}`}
                            </button>
                        </li>
                    ))}
                </ul>
            );
        }

        if (column.key === "Action") {
            return (
                <div className="flex justify-center gap-2">
                    <button
                        onClick={() => goToComplaint(row, 'view')}
                        className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-xs font-medium transition-colors"
                        title="View complaint"
                    >
                        View
                    </button>
                    <button
                        onClick={() => goToComplaint(row, 'edit')}
                        className="bg-amber-500 hover:bg-amber-600 text-white px-3 py-1 rounded text-xs font-medium transition-colors"
                        title="Edit complaint"
                    >
                        Edit
                    </button>
                </div>
            );
        }

        if (column.key === "Detailsofthecomplaint") {
            return (
                <div className={`line-clamp-3 ${align}`} title={row.Detailsofthecomplaint}>
                    {row.Detailsofthecomplaint || "-"}
                </div>
            );
        }

        return <div className={align}>{row[column.key] || "-"}</div>;
    };

    const inputClass =
        "w-full px-3 py-2 border border-gray-300 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600";

    return (
        <div className="max-w-full mx-auto p-6 bg-gray-50 min-h-screen">
            {/* Search section */}
            <fieldset className="rounded border p-4 bg-white shadow-sm mb-6">
                <legend className={`rounded ${color} px-4 py-1 text-white`}>
                    <Search className="inline mr-2" />
                    Unauthorized Institute Complaint
                </legend>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
                    <DropdownComponent
                        label="Region"
                        value={formData.regionID}
                        onChange={(value) => handleChange('regionID', value)}
                        options={dropdownOptions.region}
                        loading={loading.region}
                    />

                    <DropdownComponent
                        label="District"
                        value={formData.districtID}
                        onChange={(value) => handleChange('districtID', value)}
                        options={dropdownOptions.district}
                        loading={loading.district}
                    />

                    <DropdownComponent
                        label="Taluka"
                        value={formData.talukaID}
                        onChange={(value) => handleChange('talukaID', value)}
                        options={dropdownOptions.taluka}
                        loading={loading.taluka}
                    />

                    <div>
                        <label htmlFor="complaintDate" className="block text-sm font-medium text-gray-700 mb-1">
                            Complaint Date
                        </label>
                        <input
                            id="complaintDate"
                            type="date"
                            value={formData.complaintDate}
                            onChange={(e) => handleChange('complaintDate', e.target.value)}
                            className={inputClass}
                        />
                    </div>

                    <div>
                        <label htmlFor="complaintNo" className="block text-sm font-medium text-gray-700 mb-1">
                            Complaint No.
                        </label>
                        <input
                            id="complaintNo"
                            type="text"
                            maxLength={20}
                            placeholder="Enter complaint number"
                            value={formData.complaintNo}
                            onChange={(e) => handleChange('complaintNo', e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
                            className={inputClass}
                        />
                    </div>
                </div>

                <div className="flex justify-center gap-4 mt-6">
                    <button
                        onClick={handleSearch}
                        disabled={searching}
                        className="px-6 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                    >
                        {searching ? (
                            <>
                                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                                Searching...
                            </>
                        ) : (
                            'Search'
                        )}
                    </button>
                    <button
                        onClick={handleReset}
                        className="px-6 py-2 bg-red-600 text-white rounded-md hover:bg-red-700"
                    >
                        Reset
                    </button>
                </div>
            </fieldset>

            {/* Status dashboard (overall counts, fetches its own data) */}
            {/* <ComplaintStatusDashboard /> */}

            {/* Results section */}
            {hasSearched && (
                <FilteredTableComponent
                    data={tableData}
                    columns={columns}
                    renderCell={renderCell}
                />
            )}
        </div>
    );
};

export default UnauthorizedInstituteDetails;