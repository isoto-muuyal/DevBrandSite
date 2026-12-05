import { createContext, useContext, useState, useEffect, useMemo, ReactNode } from "react";
import enTranslations from "@/locales/en.json";
import esTranslations from "@/locales/es.json";
import { applyLocaleOverrides } from "@shared/site-content";
import { useSiteContent } from "@/contexts/SiteContentContext";

export type Language = "en" | "es";

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: typeof enTranslations;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const bundledTranslations = {
  en: enTranslations,
  es: esTranslations,
};

/**
 * `fixedLanguage` pins the language without touching localStorage or <html lang>
 * (used by the admin live preview).
 */
export function LanguageProvider({ children, fixedLanguage }: { children: ReactNode; fixedLanguage?: Language }) {
  const [storedLanguage, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem("portfolio-language");
    return (saved === "es" ? "es" : "en") as Language;
  });
  const language = fixedLanguage || storedLanguage;
  const { locales } = useSiteContent();

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem("portfolio-language", lang);
  };

  useEffect(() => {
    if (fixedLanguage) return;
    document.documentElement.lang = language;
  }, [fixedLanguage, language]);

  const t = useMemo(
    () => applyLocaleOverrides(bundledTranslations[language], locales[language]),
    [language, locales],
  );

  const value: LanguageContextType = {
    language,
    setLanguage,
    t,
  };

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
}
