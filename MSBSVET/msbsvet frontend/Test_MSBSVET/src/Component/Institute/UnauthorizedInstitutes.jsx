import React, { useContext } from "react";
import { ThemeContext } from "../../Component/Context/ThemeContext";
import {
    Typography,
    List,
    ListItem,
    ListItemIcon,
    ThemeProvider,
    createTheme,
} from "@mui/material";
import { DescriptionOutlined } from "@mui/icons-material";
import { Link } from "react-router-dom";
import englishTranslations from "../../LangTranslation/en/Translation.en.json";
import marathiTranslations from "../../LangTranslation/mr/Translation.mr.json";

const theme = createTheme({
    typography: {
        fontFamily: "Poppins, sans-serif",
    },
});

const BASE =
    "https://msbsvet.blob.core.windows.net/msbsvet/msbsvetlive/unauthorizedinstitutions/";

const DOCS = {
    act2013Mr: BASE + "2013actforunauthorizedinstitutesmarathi.pdf",
    act2013En: BASE + "2013actforunauthorizedinstitutesenglish.pdf",
    rules2024Mr: BASE + "unauthorisedinstitutionandcoursesrule08102024.pdf",
    rules2024En: BASE + "unauthorisedinstitutionandcoursesrule08102024.pdf",
    act2021Mr: BASE + "msbsvetact20012022marathi.pdf",
    act2021En: BASE + "msbsvetact20012022english.pdf",
    competentMr: BASE + "competentandappellateauthorityfor2013act.pdf",
    competentEn: BASE + "competentandappellateauthorityfor2013act.pdf",
    factFinding:
        BASE +
        "%E0%A4%85%E0%A4%A8%E0%A4%A7%E0%A4%BF%E0%A4%95%E0%A5%83%E0%A4%A4%20%E0%A4%B8%E0%A4%82%E0%A4%B8%E0%A5%8D%E0%A4%A5%E0%A4%BE%20%E0%A4%AA%E0%A5%8D%E0%A4%B0%E0%A4%A4%E0%A4%BF%E0%A4%AC%E0%A4%82%E0%A4%A7%20%E0%A4%A8%E0%A4%BF%E0%A4%AF%E0%A4%AE%20%E0%A5%A8%E0%A5%A6%E0%A5%A8%E0%A5%AA%20%E0%A4%85%E0%A4%A8%E0%A5%8D%E0%A4%B5%E0%A4%AF%E0%A5%87%20%E0%A4%97%E0%A4%A0%E0%A4%BF%E0%A4%A4%20%E0%A4%B8%E0%A4%A4%E0%A5%8D%E0%A4%AF%20%E0%A4%B6%E0%A5%8B%E0%A4%A7%E0%A4%A8%20%E0%A4%B8%E0%A4%AE%E0%A4%BF%E0%A4%A4%E0%A5%80%20%E0%A4%86%E0%A4%A6%E0%A5%87%E0%A4%B6%20-%20%E0%A5%A8%E0%A5%AB.%E0%A5%A7%E0%A5%A7.%E0%A5%A8%E0%A5%A6%E0%A5%A8%E0%A5%AA.pdf",
};

// Opens a popup window (address bar shows about:blank) with the PDF in an iframe
const openPopupWithIframe = (url, title = "Document") => {
    const width = 900;
    const height = 650;
    const left = Math.max(0, (window.screen.width - width) / 2);
    const top = Math.max(0, (window.screen.height - height) / 2);

    const popup = window.open(
        "",
        "popupWindow",
        `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes`
    );

    if (popup) {
        popup.document.open();
        popup.document.write(`
            <html>
            <head>
                <title>${title}</title>
                <style>
                    body { margin: 0; overflow: hidden; }
                    iframe { width: 100%; height: 100vh; border: none; }
                </style>
            </head>
            <body>
                <iframe src="${url}" allowfullscreen></iframe>
            </body>
            </html>
        `);
        popup.document.close();
        popup.focus();
    } else {
        alert("Popup was blocked. Please allow popups for this site.");
    }
};

// Link-looking button (no href, so the URL is not shown on hover)
const DocLink = ({ url, title, children, className = "" }) => (
    <button
        type="button"
        onClick={() => openPopupWithIframe(url, title)}
        className={`text-blue-600 underline bg-transparent border-0 p-0 cursor-pointer ${className}`}
        style={{ font: "inherit" }}
    >
        {children}
    </button>
);

// Bullet list helpers (real bullets 
const BulletList = ({ children }) => (
    <ul style={{ listStyleType: "disc", paddingLeft: "20px", margin: "8px 0" }}>
        {children}
    </ul>
);

const BulletItem = ({ children }) => (
    <li style={{ textAlign: "justify", marginBottom: "4px" }}>
        <Typography variant="body1" component="span">
            {children}
        </Typography>
    </li>
);

const UnauthorizedInstitutes = () => {
    const { color, language } = useContext(ThemeContext);
    const translations = language === "en" ? englishTranslations : marathiTranslations;
    const t = translations.unauthorizedInstitutes || {};

    return (
        <ThemeProvider theme={theme}>
            <div className="col-md-12 p-4">
                <fieldset className="border border-gray-300 p-4 rounded-lg">
                    <legend className="text-lg font-bold px-2">
                        <Typography
                            variant="h6"
                            className={`rounded border border-gray-300 ${color} px-4 py-1 text-xl font-extrabold text-white`}
                        >
                            {t.title || "Unauthorized Institutes"}
                        </Typography>
                    </legend>

                    <div className="p-3">
                        <div className="row flex flex-wrap -mx-2">
                            {/* Sidebar Navigation */}
                            <div className="col-md-3 w-full md:w-1/4 px-2">
                                <nav className="nano-content overflow-y-auto">
                                    <List className="p-0">
                                        <ListItem
                                            button
                                            component={Link}
                                            to="/Public/register-complaint"
                                            className="p-0 text-blue-600"
                                        >
                                            <ListItemIcon>
                                                <DescriptionOutlined />
                                            </ListItemIcon>
                                            <Typography variant="body1">
                                                {t.sidebar?.registerComplaint || "Register Complaint"}
                                            </Typography>
                                        </ListItem>
                                        {/* Status of Complaint (/Public/complaint-status) and
                                            Institutes under Inquiry (/Public/institutes-under-inquiry)
                                            are disabled for now */}
                                    </List>
                                </nav>
                            </div>

                            {/* Main Content */}
                            <div className="col-md-9 w-full px-2 md:w-3/4">
                                {/* Section 1 - Act 2013 */}
                                <Typography variant="h6" className="font-bold">
                                    {t.act2013?.title || "The Maharashtra Unauthorized Institutions and Unauthorized Courses of Study in Agriculture, Animal and Fishery Sciences, Health Sciences, Higher, Technical and Vocational Education (Prohibition) Act, 2013 - Maharashtra Act No. XX OF 2013"}
                                </Typography>
                                <div className="my-2">
                                    <DocLink url={DOCS.act2013Mr} title="Act 2013 - Marathi">
                                        {t.act2013?.marathiVersion || "Marathi Version"}
                                    </DocLink>
                                    <span className="mx-2">|</span>
                                    <DocLink url={DOCS.act2013En} title="Act 2013 - English">
                                        {t.act2013?.englishVersion || "English Version"}
                                    </DocLink>
                                </div>
                                <Typography variant="body1" className="my-2">
                                    {t.act2013?.accordingToAct || "According to this act:"}
                                </Typography>
                                <BulletList>
                                    <BulletItem>
                                        {t.act2013?.point1 || "No person shall establish or cause to be established or conduct an Educational Institution, without prior approval of the appropriate authority."}
                                    </BulletItem>
                                    <BulletItem>
                                        {t.act2013?.point2 || "No person or an Educational Institution shall introduce or cause to be introduced or conduct a programme or course of study in Agriculture, Animal and Fishery Sciences, Health Sciences, Higher Education, Technical Education or Vocational Education without prior approval of the appropriate authority."}
                                    </BulletItem>
                                    <BulletItem>
                                        {t.act2013?.point3 || "No person or any Educational Institution shall publish or cause to be published, or arrange or take part in the publication or exhibition of any advertisement relating to such Educational Institution or programmes or courses of study conducted in such Educational Institution or centre which he knows or believes to be not true, intending thereby to cause or knowing it to be likely to make another person believe that the said Educational Institution or programme or course of study is approved by the appropriate authority."}
                                    </BulletItem>
                                </BulletList>
                                <Typography variant="body1" className="my-2">
                                    {t.act2013?.moreDetails || "For more details, refer copy of the Act."}
                                </Typography>

                                {/* Section 2 - Rules 2024 */}
                                <Typography variant="h6" className="mt-4 font-bold">
                                    {t.rules2024?.title || "Maharashtra Unauthorized Institutions and Unauthorized Courses of Study in Agriculture, Animal and Fishery Sciences, Health Sciences, Higher, Technical and Vocational Education (Complaints, Appeals and Remedial Measures) Rules, 2024"}
                                </Typography>
                                <div className="my-2">
                                    <DocLink url={DOCS.rules2024Mr} title="Rules 2024 - Marathi">
                                        {t.rules2024?.marathiVersion || "Marathi Version"}
                                    </DocLink>
                                    <span className="mx-2">|</span>
                                    <DocLink url={DOCS.rules2024En} title="Rules 2024 - English">
                                        {t.rules2024?.englishVersion || "English Version"}
                                    </DocLink>
                                </div>
                                <BulletList>
                                    <BulletItem>
                                        {t.rules2024?.point1 || "In exercise of the powers conferred by sub-sections (1) and (2) of section 18 read with sub-sections (5) and (6) of section 6, sub-section (2) of section 8 and clause (vii) of section 12 of the Maharashtra Unauthorized Institutions and Unauthorized Courses of Study in Agriculture, Animal and Fishery Sciences, Health Sciences, Higher, Technical and Vocational Education (Prohibition) Act, 2013 (Mah. XX of 2013) and of all other powers enabling it in that behalf, the Government of Maharashtra, hereby makes Maharashtra Unauthorized Institutions and Unauthorized Courses of Study in Agriculture, Animal and Fishery Sciences, Health Sciences, Higher, Technical and Vocational Education (Complaints, Appeals and Remedial Measures) Rules, 2024."}
                                    </BulletItem>
                                    <BulletItem>
                                        {t.rules2024?.point2 || "These rules came into force from the date of its publication in the Official Gazette i.e. 8th October, 2024."}
                                    </BulletItem>
                                </BulletList>
                                <Typography variant="body1" className="my-2">
                                    {t.rules2024?.moreDetails || "For more details, refer copy of the Rules."}
                                </Typography>

                                {/* Directorate of Vocational Education and Training */}
                                <Typography variant="h6" className="font-bold mt-4">
                                    {t.dvet?.title || "Directorate of Vocational Education and Training"}
                                </Typography>
                                <a
                                    href="https://dvet.gov.in"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-blue-600 underline"
                                >
                                    https://dvet.gov.in
                                </a>
                                <BulletList>
                                    <BulletItem>
                                        {t.dvet?.para1 || "Directorate of Vocational Education and Training (DVET) established in 1984 is entrusted with the administrative responsibilities in respect of Craftsman Training Scheme (Industrial Training Institutes - ITI), Apprentice Training Scheme, Pre SSC Vocational Education, +2 Level Vocational Education (HSC Vocational) and +2 Level Bifocal Vocational Education."}
                                    </BulletItem>
                                    <BulletItem>
                                        {t.dvet?.para2 || "Industrial Training Institute (ITI) are granted affiliation by Directorate General of Training, New Delhi based on Letter of Intent (LoI) issued by Government of Maharashtra. Application for Letter of Intent (LoI) are accepted and processed by DVET. Exams are conducted and certificates are issued to successful candidates by Directorate General of Training, New Delhi through DVET."}
                                    </BulletItem>
                                    <BulletItem>
                                        {t.dvet?.para3 || "Application for establishing institute for Pre SSC Vocational Education, +2 Level Vocational Education (HSC Vocational) and +2 Level Bifocal Vocational Education are also accepted and processed by Directorate of Vocational Education and Training. Exams are conducted and certificates are issued by Maharashtra State Board of Secondary and Higher Secondary Education."}
                                    </BulletItem>
                                </BulletList>

                                {/* MSBSVET Act 2021 */}
                                <Typography variant="h6" className="mt-4 font-bold">
                                    {t.act2021?.title || "Maharashtra State Board of Skill, Vocational Education and Training Act, 2021 - Maharashtra Act No. IX of 2022"}
                                </Typography>
                                <div className="my-2">
                                    <DocLink url={DOCS.act2021Mr} title="MSBSVET Act 2021 - Marathi">
                                        {t.act2021?.marathiVersion || "Marathi Version"}
                                    </DocLink>
                                    <span className="mx-2">|</span>
                                    <DocLink url={DOCS.act2021En} title="MSBSVET Act 2021 - English">
                                        {t.act2021?.englishVersion || "English Version"}
                                    </DocLink>
                                </div>
                                <BulletList>
                                    <BulletItem>
                                        {t.act2021?.para1 || "Maharashtra State Vocational Education Examination Board (MSBVEE) established in 1986 is now renamed and reconstituted as Maharashtra State Board of Skill, Vocational Education and Training (Board) to regulate matters pertaining to Skill, Vocational Education and Training and Entrepreneurship Education as per the National Skill Qualification Framework and other Skills Courses in the State of Maharashtra and for other matters vide Maharashtra State Board of Skill, Vocational Education and Training Act, 2021 (Mah. Act No. IX of 2022) dated 20.01.2022 which came into force on 26.01.2022."}
                                    </BulletItem>
                                    <BulletItem>
                                        {t.act2021?.para2 || "Maharashtra State Board of Skill, Vocational Education and Training has been entrusted with responsibility design and approve courses, affiliation of training institutes, assessment and certification of Certificate, Diploma and Advance Diploma level Vocational Education and Training, Skill Development and Entrepreneurship Education courses."}
                                    </BulletItem>
                                    <BulletItem>
                                        {t.act2021?.para3 || "Institutes imparting training in Certificate, Diploma and Advance Diploma level Vocational Education and Training, Skill Development and Entrepreneurship Education courses should seek affiliation from Maharashtra State Board of Skill, Vocational Education and Training."}
                                    </BulletItem>
                                </BulletList>

                                {/* Competent Authority and Appellate Authority */}
                                <Typography variant="h6" className="mt-4 font-bold">
                                    {t.competentAuthority?.title || "Competent Authority and Appellate Authority for Vocational Education"}
                                </Typography>
                                <div className="my-2">
                                    <DocLink
                                        url={DOCS.competentMr}
                                        title="Competent & Appellate Authority - Marathi"
                                    >
                                        {t.competentAuthority?.marathiVersion || "Marathi Version"}
                                    </DocLink>
                                    <span className="mx-2">|</span>
                                    <DocLink
                                        url={DOCS.competentEn}
                                        title="Competent & Appellate Authority - English"
                                    >
                                        {t.competentAuthority?.englishVersion || "English Version"}
                                    </DocLink>
                                </div>
                                <BulletList>
                                    <BulletItem>
                                        {t.competentAuthority?.para1 || "Director, Directorate of Vocational Education and Training is designated as Competent Authority for Vocational Education."}
                                    </BulletItem>
                                    <BulletItem>
                                        {t.competentAuthority?.para2 || "Joint/ Deputy Secretary-in-Charge of Vocational Education and Training, Government of Maharashtra, Mantralaya, Mumbai is designated as Appellate Authority for Vocational Education."}
                                    </BulletItem>
                                </BulletList>

                                {/* Fact Finding Committee */}
                                <Typography variant="h6" className="mt-4 font-bold">
                                    {t.factFinding?.title || "Fact Finding Committee constituted by Competent Authority"}
                                </Typography>
                                <div className="my-2">
                                    <DocLink
                                        url={DOCS.factFinding}
                                        title="Fact Finding Committee - Order Copy"
                                    >
                                        {t.factFinding?.orderCopy || "Order Copy"}
                                    </DocLink>
                                </div>
                                <BulletList>
                                    <BulletItem>
                                        {t.factFinding?.para1 || "Director, Directorate of Vocational Education and Training who is designated as Competent Authority has constituted Fact Finding Committee (FCC) as per provision at rule 5 of Maharashtra Unauthorized Institutions and Unauthorized Courses of Study in Agriculture, Animal and Fishery Sciences, Health Sciences, Higher, Technical and Vocational Education (Complaints, Appeals and Remedial Measures) Rules, 2024."}
                                    </BulletItem>
                                    <BulletItem>
                                        {t.factFinding?.para2 || "The Fact Finding Committee (FCC) shall make an inquiry as per provisions of the said rules whether the Institute is established or any programme or course of study is introduced or conducted in contravention of any of the provisions of the Act. After completing the inquiry, the Fact Finding Committee (FCC) shall submit its report to the Competent Authority within the given time limit."}
                                    </BulletItem>
                                </BulletList>
                            </div>
                        </div>
                    </div>
                </fieldset>
            </div>
        </ThemeProvider>
    );
};

export default UnauthorizedInstitutes;