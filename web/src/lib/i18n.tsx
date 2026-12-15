import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Language = "en" | "hi" | "mr";

const STORAGE_KEY = "smart_panchayat_language";

type Dictionary = Record<string, string>;

const en: Dictionary = {
  "app.name": "Smart Panchayat",
  "app.tagline": "Gram Panchayat Management & Decision Support Platform",
  "nav.overview": "Overview",
  "nav.household": "My household",
  "nav.members": "Family members",
  "nav.myIssues": "My grievances",
  "nav.newIssue": "Report an issue",
  "nav.schemes": "Government schemes",
  "nav.notifications": "Notifications",
  "nav.profile": "Profile",
  "nav.dashboard": "Dashboard",
  "nav.households": "Households",
  "nav.grievances": "Grievances",
  "nav.decisionSupport": "AI decision support",
  "nav.wards": "Wards & map",
  "nav.planning": "Development plan",
  "nav.gramSabha": "Gram Sabha",
  "nav.reports": "Reports",
  "nav.administration": "Administration",
  "nav.residentPortal": "Resident portal",
  "nav.adminPortal": "Administration portal",
  "nav.signOut": "Sign out",
  "nav.settings": "Settings",
  "common.search": "Search",
  "common.save": "Save",
  "common.cancel": "Cancel",
  "common.submit": "Submit",
  "common.close": "Close",
  "common.back": "Back",
  "common.all": "All",
  "common.status": "Status",
  "common.category": "Category",
  "common.ward": "Ward",
  "common.priority": "Priority",
  "common.date": "Date",
  "common.actions": "Actions",
  "common.loading": "Loading…",
  "common.viewAll": "View all",
  "common.details": "Details",
  "common.download": "Download",
  "common.print": "Print",
  "common.retry": "Try again",
  "common.required": "Required",
  "common.optional": "Optional",
  "common.name": "Name",
  "common.age": "Age",
  "common.gender": "Gender",
  "common.address": "Address",
  "common.contact": "Contact number",
  "common.language": "Language",
  "common.theme": "Theme",
  "common.light": "Light",
  "common.dark": "Dark",
  "common.system": "System",
  "status.submitted": "Submitted",
  "status.underReview": "Under review",
  "status.inProgress": "In progress",
  "status.resolved": "Resolved",
  "status.rejected": "Rejected",
  "empty.title": "Nothing here yet",
  "empty.hint": "Records will appear here when they are available.",
  "error.title": "Something went wrong",
  "error.hint": "The request could not be completed. Please try again.",
  "portal.resident": "Resident services",
  "portal.admin": "Panchayat administration",
  "landing.headline": "A single workspace for village governance",
  "landing.subhead":
    "Smart Panchayat connects residents with their Gram Panchayat. It gives officials household records, grievance tracking, ward analytics and explainable decision support in one secure platform.",
  "landing.demo": "Demonstration context: Alandi Gram Panchayat, Pune, Maharashtra",
  "landing.residentCta": "Open resident portal",
  "landing.adminCta": "Open administration portal",
  "landing.feature.records": "Household records",
  "landing.feature.recordsBody":
    "Ward-wise household and family records, with personal data restricted by role.",
  "landing.feature.grievances": "Grievance lifecycle",
  "landing.feature.grievancesBody":
    "Residents track every complaint. Officials assign, record actions and close with resolution notes.",
  "landing.feature.decision": "Decision support",
  "landing.feature.decisionBody":
    "Six rule-based domain agents score urgency and match government schemes with evidence.",
  "landing.feature.wards": "Ward intelligence",
  "landing.feature.wardsBody":
    "Compare wards on population, households and issue load before the Gram Sabha.",
  "landing.feature.multilingual": "Three languages",
  "landing.feature.multilingualBody":
    "Interface labels in English, हिंदी and मराठी for residents and officials.",
  "landing.feature.audit": "Audit trail",
  "landing.feature.auditBody":
    "Every administrative change is recorded, so decisions stay reviewable.",
};

const hi: Dictionary = {
  ...en,
  "nav.overview": "अवलोकन",
  "nav.household": "मेरा परिवार",
  "nav.members": "परिवार के सदस्य",
  "nav.myIssues": "मेरी शिकायतें",
  "nav.newIssue": "समस्या दर्ज करें",
  "nav.schemes": "सरकारी योजनाएं",
  "nav.notifications": "सूचनाएं",
  "nav.profile": "प्रोफ़ाइल",
  "nav.dashboard": "डैशबोर्ड",
  "nav.households": "परिवार रिकॉर्ड",
  "nav.grievances": "शिकायतें",
  "nav.decisionSupport": "एआई निर्णय सहायता",
  "nav.wards": "वार्ड और मानचित्र",
  "nav.planning": "विकास योजना",
  "nav.gramSabha": "ग्राम सभा",
  "nav.reports": "रिपोर्ट",
  "nav.administration": "प्रशासन",
  "nav.residentPortal": "नागरिक पोर्टल",
  "nav.adminPortal": "प्रशासन पोर्टल",
  "nav.signOut": "साइन आउट",
  "common.search": "खोजें",
  "common.save": "सहेजें",
  "common.cancel": "रद्द करें",
  "common.submit": "जमा करें",
  "common.status": "स्थिति",
  "common.category": "श्रेणी",
  "common.ward": "वार्ड",
  "common.priority": "प्राथमिकता",
  "common.loading": "लोड हो रहा है…",
  "common.language": "भाषा",
  "common.theme": "थीम",
  "status.submitted": "दर्ज",
  "status.underReview": "समीक्षा में",
  "status.inProgress": "प्रगति में",
  "status.resolved": "हल किया गया",
  "status.rejected": "अस्वीकृत",
  "portal.resident": "नागरिक सेवाएं",
  "portal.admin": "पंचायत प्रशासन",
  "landing.headline": "ग्राम शासन के लिए एक ही मंच",
  "landing.subhead":
    "स्मार्ट पंचायत नागरिकों को ग्राम पंचायत से जोड़ती है। अधिकारियों को परिवार रिकॉर्ड, शिकायत ट्रैकिंग, वार्ड विश्लेषण और स्पष्ट निर्णय सहायता एक सुरक्षित मंच पर मिलती है।",
  "landing.residentCta": "नागरिक पोर्टल खोलें",
  "landing.adminCta": "प्रशासन पोर्टल खोलें",
};

const mr: Dictionary = {
  ...en,
  "nav.overview": "आढावा",
  "nav.household": "माझे कुटुंब",
  "nav.members": "कुटुंब सदस्य",
  "nav.myIssues": "माझ्या तक्रारी",
  "nav.newIssue": "समस्या नोंदवा",
  "nav.schemes": "शासकीय योजना",
  "nav.notifications": "सूचना",
  "nav.profile": "प्रोफाइल",
  "nav.dashboard": "डॅशबोर्ड",
  "nav.households": "कुटुंब नोंदी",
  "nav.grievances": "तक्रारी",
  "nav.decisionSupport": "एआय निर्णय सहाय्य",
  "nav.wards": "वार्ड आणि नकाशा",
  "nav.planning": "विकास आराखडा",
  "nav.gramSabha": "ग्रामसभा",
  "nav.reports": "अहवाल",
  "nav.administration": "प्रशासन",
  "nav.residentPortal": "नागरिक पोर्टल",
  "nav.adminPortal": "प्रशासन पोर्टल",
  "nav.signOut": "साइन आउट",
  "common.search": "शोधा",
  "common.save": "जतन करा",
  "common.cancel": "रद्द करा",
  "common.submit": "सादर करा",
  "common.status": "स्थिती",
  "common.category": "श्रेणी",
  "common.ward": "वार्ड",
  "common.priority": "प्राधान्य",
  "common.loading": "लोड होत आहे…",
  "common.language": "भाषा",
  "common.theme": "थीम",
  "status.submitted": "नोंदवले",
  "status.underReview": "आढाव्यात",
  "status.inProgress": "प्रगतीत",
  "status.resolved": "निराकरण",
  "status.rejected": "नामंजूर",
  "portal.resident": "नागरिक सेवा",
  "portal.admin": "पंचायत प्रशासन",
  "landing.headline": "ग्राम शासनासाठी एकच मंच",
  "landing.subhead":
    "स्मार्ट पंचायत नागरिकांना ग्राम पंचायतीशी जोडते. अधिकाऱ्यांना कुटुंब नोंदी, तक्रार मागोवा, वार्ड विश्लेषण आणि स्पष्ट निर्णय सहाय्य एका सुरक्षित मंचावर मिळते.",
  "landing.residentCta": "नागरिक पोर्टल उघडा",
  "landing.adminCta": "प्रशासन पोर्टल उघडा",
};

const dictionaries: Record<Language, Dictionary> = { en, hi, mr };

export const LANGUAGES: { code: Language; label: string }[] = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिंदी" },
  { code: "mr", label: "मराठी" },
];

interface I18nValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => {
    const stored = localStorage.getItem(STORAGE_KEY) as Language | null;
    return stored && ["en", "hi", "mr"].includes(stored) ? stored : "en";
  });

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    localStorage.setItem(STORAGE_KEY, next);
    document.documentElement.lang = next;
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo<I18nValue>(
    () => ({
      lang,
      setLang,
      t: (key: string) => dictionaries[lang][key] ?? dictionaries.en[key] ?? key,
    }),
    [lang, setLang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside I18nProvider");
  return context;
}
