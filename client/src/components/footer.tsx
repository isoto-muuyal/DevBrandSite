import { Github, Linkedin, Mail } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useQuery } from "@tanstack/react-query";

type VisitSummary = {
  uniqueVisits: number;
};

type LastUpdated = {
  lastUpdated: string | null;
};

export default function Footer() {
  const { t, language } = useLanguage();
  const { data: visitSummary } = useQuery<VisitSummary>({
    queryKey: ["/api/visit/summary"],
  });
  const { data: lastUpdatedData } = useQuery<LastUpdated>({
    queryKey: ["/api/last-updated"],
  });
  const lastUpdated = lastUpdatedData?.lastUpdated
    ? new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }).format(
        new Date(lastUpdatedData.lastUpdated),
      )
    : null;
  
  return (
    <footer className="bg-primary-900 dark:bg-gray-950 text-white py-12">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row justify-between items-center">
          <div className="mb-6 md:mb-0">
            <div className="text-2xl font-bold mb-2" data-testid="footer-name">
              {t.footer.name}
            </div>
            <p className="text-gray-300 dark:text-gray-400">{t.footer.title}</p>
          </div>
          <div className="flex space-x-6">
            <a
              href="https://github.com/isoto-muuyal"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gray-300 dark:text-gray-400 hover:text-white dark:hover:text-blue-400 transition-colors duration-200"
              data-testid="footer-github"
            >
              <Github className="w-6 h-6" />
            </a>
            <a
              href="https://www.linkedin.com/in/israel-soto-923649b8/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gray-300 dark:text-gray-400 hover:text-white dark:hover:text-blue-400 transition-colors duration-200"
              data-testid="footer-linkedin"
            >
              <Linkedin className="w-6 h-6" />
            </a>
            <a
              href="mailto:israel.soto@muuyal.tech"
              className="text-gray-300 dark:text-gray-400 hover:text-white dark:hover:text-blue-400 transition-colors duration-200"
              data-testid="footer-email"
            >
              <Mail className="w-6 h-6" />
            </a>
          </div>
        </div>
        <div className="text-center mt-6 text-gray-400">
          <p className="text-sm">
            <strong>{t.footer.location}</strong> {t.footer.locationValue}
          </p>
        </div>
        <div className="border-t border-gray-700 dark:border-gray-800 mt-8 pt-8 text-center">
          <p className="text-gray-400" data-testid="footer-copyright">
            {t.footer.copyright}
          </p>
          <p className="mt-2 text-sm text-gray-400" data-testid="footer-unique-visits">
            Unique visits: {visitSummary?.uniqueVisits ?? 0}
          </p>
          {lastUpdated && (
            <p className="mt-1 text-xs text-gray-500" data-testid="footer-last-updated">
              {t.footer.lastUpdated}{" "}
              <time dateTime={lastUpdatedData?.lastUpdated ?? undefined}>{lastUpdated}</time>
            </p>
          )}
        </div>
      </div>
    </footer>
  );
}
