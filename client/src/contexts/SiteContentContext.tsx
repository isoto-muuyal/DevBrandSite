import { createContext, useContext, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  DEFAULT_SITE_CONTENT,
  normalizeHeroMedia,
  normalizeSections,
  type SiteContent,
} from "@shared/site-content";

const SiteContentContext = createContext<SiteContent>(DEFAULT_SITE_CONTENT);

/**
 * Supplies admin-edited front page content. Falls back to bundled defaults while
 * loading or if the API is unavailable, so the site never blocks on it.
 * Pass `override` to render a draft (admin live preview).
 */
export function SiteContentProvider({ children, override }: { children: ReactNode; override?: SiteContent }) {
  const { data } = useQuery<SiteContent>({
    queryKey: ["/api/site-content"],
    enabled: !override,
  });

  const source = override || data || DEFAULT_SITE_CONTENT;
  const value: SiteContent = {
    ...source,
    sections: normalizeSections(source.sections),
    media: normalizeHeroMedia(source.media),
  };

  return <SiteContentContext.Provider value={value}>{children}</SiteContentContext.Provider>;
}

export function useSiteContent() {
  return useContext(SiteContentContext);
}
