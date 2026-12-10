import type { CSSProperties } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useSiteContent } from "@/contexts/SiteContentContext";

/** Desktop banner height in px (sm:h-52); used to reserve space when the photo hangs below it. */
const BANNER_HEIGHT_PX = 208;

export default function HeroSection() {
  const { t } = useLanguage();
  const { media } = useSiteContent();
  const profileBottomOverflow = (media.profileY / 100) * BANNER_HEIGHT_PX + media.profileSize / 2 - BANNER_HEIGHT_PX;
  const profileStyle = {
    left: `${media.profileX}%`,
    top: `${media.profileY}%`,
    "--profile-size": `${media.profileSize}px`,
  } as CSSProperties;
  
  const handleViewWork = () => {
    const element = document.getElementById('projects');
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleGetInTouch = () => {
    const element = document.getElementById('contact');
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <section id="home" className="pt-16 min-h-screen flex items-center bg-gradient-to-br from-primary-50 to-blue-50 dark:from-gray-900 dark:to-gray-800">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="relative" style={{ marginBottom: Math.max(40, profileBottomOverflow + 16) }}>
          <div className="overflow-hidden rounded-2xl shadow-xl">
            <img
              src={media.bannerUrl}
              alt="Banner"
              className="h-40 w-full object-cover sm:h-52"
              style={{ objectPosition: `50% ${media.bannerFocusY}%` }}
              data-testid="img-banner"
            />
          </div>
          <img
            src={media.profileUrl}
            alt="Profile photo"
            className="absolute h-[calc(var(--profile-size)*0.8)] w-[calc(var(--profile-size)*0.8)] -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white object-cover shadow-lg sm:h-[var(--profile-size)] sm:w-[var(--profile-size)]"
            style={profileStyle}
            data-testid="img-profile"
          />
        </div>

        <div className="grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <h1 className="text-4xl lg:text-6xl font-bold text-primary-900 dark:text-white mb-6 leading-tight">
              {t.hero.title}<span className="text-blue-600 dark:text-blue-400">{t.hero.titleHighlight}</span>
            </h1>
            <p className="text-xl text-gray-600 dark:text-gray-300 mb-8 leading-relaxed">
              {t.hero.subtitle}
            </p>
            <div className="flex flex-col sm:flex-row gap-4">
              <button
                onClick={handleViewWork}
                className="bg-blue-600 text-white px-8 py-3 rounded-lg font-semibold hover:bg-blue-700 transition-all duration-200 transform hover:scale-105 text-center"
                data-testid="button-view-work"
              >
                {t.hero.viewWorkButton}
              </button>
              <button
                onClick={handleGetInTouch}
                className="border-2 border-primary-800 dark:border-blue-400 text-primary-800 dark:text-blue-400 px-8 py-3 rounded-lg font-semibold hover:bg-primary-800 dark:hover:bg-blue-400 hover:text-white dark:hover:text-white transition-all duration-200 transform hover:scale-105 text-center"
                data-testid="button-get-in-touch"
              >
                {t.hero.getInTouchButton}
              </button>
            </div>
          </div>
          <div className="relative">
            <img
              src={media.sideImageUrl}
              alt={t.hero.imageAlt}
              className="rounded-2xl shadow-2xl w-full h-auto"
              data-testid="img-hero"
            />
            <div className="absolute -bottom-6 -right-6 bg-white dark:bg-gray-800 p-6 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700">
              <div className="flex items-center space-x-3">
                <div className="w-3 h-3 bg-green-500 rounded-full animate-pulse" data-testid="status-indicator"></div>
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{t.hero.availableStatus}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
