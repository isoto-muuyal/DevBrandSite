import type { ComponentType, ReactNode } from "react";
import type { HomeSectionId } from "@shared/site-content";
import { useSiteContent } from "@/contexts/SiteContentContext";
import HeroSection from "@/components/hero-section";
import AboutSection from "@/components/about-section";
import ProjectsSection from "@/components/projects-section";
import BlogSection from "@/components/blog-section";
import ContactSection from "@/components/contact-section";
import VisitorCommentsSection from "@/components/visitor-comments-section";

export const HOME_SECTION_COMPONENTS: Record<HomeSectionId, ComponentType> = {
  hero: HeroSection,
  about: AboutSection,
  projects: ProjectsSection,
  blog: BlogSection,
  contact: ContactSection,
  comments: VisitorCommentsSection,
};

type HomeSectionsProps = {
  /** Optional wrapper per section (admin preview uses it for click-to-edit overlays). */
  wrap?: (id: HomeSectionId, node: ReactNode) => ReactNode;
};

/** Renders front page sections in the admin-configured order, skipping hidden ones. */
export default function HomeSections({ wrap }: HomeSectionsProps) {
  const { sections } = useSiteContent();

  return (
    <>
      {sections
        .filter((section) => section.visible)
        .map((section) => {
          const Section = HOME_SECTION_COMPONENTS[section.id];
          const node = <Section />;
          return <div key={section.id}>{wrap ? wrap(section.id, node) : node}</div>;
        })}
    </>
  );
}
