import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, RotateCcw } from "lucide-react";
import {
  DEFAULT_SITE_CONTENT,
  SITE_LANGUAGES,
  flattenLocale,
  normalizeHeroMedia,
  normalizeSections,
  type HomeSectionId,
  type SiteContent,
  type SiteLanguage,
} from "@shared/site-content";
import { SiteContentProvider } from "@/contexts/SiteContentContext";
import { LanguageProvider, bundledTranslations } from "@/contexts/LanguageContext";
import HomeSections from "@/components/home-sections";
import Footer from "@/components/footer";
import HeroMediaEditor from "@/components/admin/hero-media-editor";
import { apiRequest, queryClient } from "@/lib/queryClient";

const SECTION_LABELS: Record<HomeSectionId, string> = {
  hero: "Hero",
  about: "About",
  projects: "Projects",
  blog: "Blog",
  contact: "Contact",
  comments: "Visitor comments",
};

const LANGUAGE_LABELS: Record<SiteLanguage, string> = { en: "English", es: "Español" };

const BUNDLED_FLAT: Record<SiteLanguage, Record<string, string>> = {
  en: flattenLocale(bundledTranslations.en),
  es: flattenLocale(bundledTranslations.es),
};

const TEXT_GROUPS = Array.from(
  new Set([...Object.keys(bundledTranslations.en), ...Object.keys(bundledTranslations.es)]),
);

function serialize(content: SiteContent) {
  return JSON.stringify({ sections: content.sections, locales: content.locales, media: content.media });
}

function PreviewFrame({
  id,
  label,
  selected,
  onSelect,
  children,
}: {
  id: string;
  label: string;
  selected: boolean;
  onSelect: (id: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="group relative">
      {/* Preview content is non-interactive: no form submits or navigation from the editor. */}
      <div className="pointer-events-none select-none">{children}</div>
      <div
        className={`pointer-events-none absolute inset-0 ring-inset transition ${
          selected ? "ring-4 ring-blue-500" : "ring-0 group-hover:ring-2 group-hover:ring-blue-300"
        }`}
      />
      <button
        className="absolute right-3 top-3 z-10 rounded bg-blue-600 px-2 py-1 text-xs font-medium text-white shadow opacity-80 hover:opacity-100"
        onClick={() => onSelect(id)}
        type="button"
      >
        Edit {label} text
      </button>
    </div>
  );
}

export default function ContentEditor() {
  const [saved, setSaved] = useState<SiteContent>(DEFAULT_SITE_CONTENT);
  const [draft, setDraft] = useState<SiteContent>(DEFAULT_SITE_CONTENT);
  const [group, setGroup] = useState<string>("hero");
  const [search, setSearch] = useState("");
  const [previewLanguage, setPreviewLanguage] = useState<SiteLanguage>("en");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch("/api/site-content", { credentials: "include", cache: "no-store" });
        if (!res.ok) throw new Error((await res.text()) || "Failed to load site content");
        const content = (await res.json()) as SiteContent;
        const normalized = {
          ...content,
          sections: normalizeSections(content.sections),
          media: normalizeHeroMedia(content.media),
        };
        if (!cancelled) {
          setSaved(normalized);
          setDraft(normalized);
        }
      } catch (err) {
        if (!cancelled) {
          setMessage({ kind: "error", text: err instanceof Error ? err.message : "Failed to load site content" });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const isDirty = serialize(draft) !== serialize(saved);

  const fieldPaths = useMemo(() => {
    const prefix = `${group}.`;
    const query = search.trim().toLowerCase();
    const paths = new Set([...Object.keys(BUNDLED_FLAT.en), ...Object.keys(BUNDLED_FLAT.es)]);
    return Array.from(paths).filter((path) => {
      if (!query) return path.startsWith(prefix);
      // Search spans every group so text can be found without knowing where it lives.
      return (
        path.toLowerCase().includes(query) ||
        SITE_LANGUAGES.some((language) =>
          (draft.locales[language][path] ?? BUNDLED_FLAT[language][path] ?? "").toLowerCase().includes(query),
        )
      );
    });
  }, [group, search, draft.locales]);

  const getValue = (language: SiteLanguage, path: string) =>
    draft.locales[language][path] ?? BUNDLED_FLAT[language][path] ?? "";

  const setValue = (language: SiteLanguage, path: string, value: string) => {
    setDraft((current) => {
      const overrides = { ...current.locales[language] };
      if (value === BUNDLED_FLAT[language][path]) {
        delete overrides[path];
      } else {
        overrides[path] = value;
      }
      return { ...current, locales: { ...current.locales, [language]: overrides } };
    });
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    setDraft((current) => {
      const sections = [...current.sections];
      const target = index + delta;
      if (target < 0 || target >= sections.length) return current;
      [sections[index], sections[target]] = [sections[target], sections[index]];
      return { ...current, sections };
    });
  };

  const toggleSection = (id: HomeSectionId) => {
    setDraft((current) => ({
      ...current,
      sections: current.sections.map((section) =>
        section.id === id ? { ...section, visible: !section.visible } : section,
      ),
    }));
  };

  const onSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const res = await apiRequest("PUT", "/api/admin/site-content", {
        sections: draft.sections,
        locales: draft.locales,
        media: draft.media,
      });
      const content = (await res.json()) as SiteContent;
      setSaved(content);
      setDraft(content);
      queryClient.setQueryData(["/api/site-content"], content);
      setMessage({ kind: "ok", text: "Published. Changes are live on the site." });
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof Error ? err.message : "Failed to save" });
    } finally {
      setSaving(false);
    }
  };

  const selectFromPreview = (id: string) => {
    setSearch("");
    setGroup(id);
  };

  if (loading) {
    return <p className="text-sm text-gray-500">Loading content...</p>;
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr),minmax(0,1.25fr)]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => void onSave()}
            disabled={!isDirty || saving}
            type="button"
          >
            {saving ? "Publishing..." : "Publish changes"}
          </button>
          <button
            className="rounded border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => setDraft(saved)}
            disabled={!isDirty || saving}
            type="button"
          >
            Discard
          </button>
          {isDirty && <span className="text-xs text-amber-600">Unpublished changes</span>}
          {saved.updatedAt && !isDirty && (
            <span className="text-xs text-gray-500">Last published {new Date(saved.updatedAt).toLocaleString()}</span>
          )}
        </div>
        {message && (
          <p className={`text-sm ${message.kind === "ok" ? "text-green-600" : "text-red-600"}`}>{message.text}</p>
        )}

        <HeroMediaEditor
          value={draft.media}
          onChange={(media) => setDraft((current) => ({ ...current, media }))}
          onError={(text) => setMessage({ kind: "error", text })}
        />

        <div className="rounded-lg border border-gray-300 p-4">
          <h2 className="mb-1 font-semibold">Front page sections</h2>
          <p className="mb-3 text-xs text-gray-500">Reorder or hide sections. Hidden sections are removed from the menu too.</p>
          <ul className="space-y-2">
            {draft.sections.map((section, index) => (
              <li
                key={section.id}
                className={`flex items-center justify-between gap-2 rounded border px-3 py-2 text-sm ${
                  section.visible ? "border-gray-200 bg-white" : "border-dashed border-gray-300 bg-gray-50 text-gray-400"
                }`}
              >
                <button className="font-medium hover:underline" onClick={() => selectFromPreview(section.id)} type="button">
                  {SECTION_LABELS[section.id]}
                </button>
                <div className="flex items-center gap-1">
                  <button
                    className="rounded p-1.5 hover:bg-gray-100 disabled:opacity-30"
                    onClick={() => moveSection(index, -1)}
                    disabled={index === 0}
                    type="button"
                    aria-label={`Move ${SECTION_LABELS[section.id]} up`}
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    className="rounded p-1.5 hover:bg-gray-100 disabled:opacity-30"
                    onClick={() => moveSection(index, 1)}
                    disabled={index === draft.sections.length - 1}
                    type="button"
                    aria-label={`Move ${SECTION_LABELS[section.id]} down`}
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    className="rounded p-1.5 hover:bg-gray-100"
                    onClick={() => toggleSection(section.id)}
                    type="button"
                    aria-label={`${section.visible ? "Hide" : "Show"} ${SECTION_LABELS[section.id]}`}
                  >
                    {section.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-gray-300 p-4">
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-semibold">Text &amp; translations</h2>
            <input
              className="rounded border border-gray-300 px-2 py-1 text-sm sm:w-56"
              type="search"
              placeholder="Search all text..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="mb-3 flex flex-wrap gap-1">
            {TEXT_GROUPS.map((name) => (
              <button
                key={name}
                className={`rounded px-2.5 py-1 text-xs capitalize ${
                  !search && group === name ? "bg-blue-600 text-white" : "border border-gray-300 hover:bg-gray-100"
                }`}
                onClick={() => selectFromPreview(name)}
                type="button"
              >
                {name}
              </button>
            ))}
          </div>

          <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
            {fieldPaths.length === 0 && <p className="text-sm text-gray-500">No matching text.</p>}
            {fieldPaths.map((path) => (
              <div key={path} className="space-y-1.5 border-b border-gray-100 pb-3 last:border-0">
                <p className="font-mono text-xs text-gray-500">{path}</p>
                <div className="grid gap-2 md:grid-cols-2">
                  {SITE_LANGUAGES.map((language) => {
                    const value = getValue(language, path);
                    const isOverridden = path in draft.locales[language];
                    const isLong = value.length > 70 || value.includes("\n");
                    const inputClass = `w-full rounded border px-2 py-1.5 text-sm ${
                      isOverridden ? "border-blue-400 bg-blue-50" : "border-gray-300"
                    }`;
                    return (
                      <label key={language} className="block">
                        <span className="mb-0.5 flex items-center justify-between text-xs text-gray-500">
                          {LANGUAGE_LABELS[language]}
                          {isOverridden && (
                            <button
                              className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                              onClick={(e) => {
                                e.preventDefault();
                                setValue(language, path, BUNDLED_FLAT[language][path] ?? "");
                              }}
                              type="button"
                            >
                              <RotateCcw className="h-3 w-3" /> default
                            </button>
                          )}
                        </span>
                        {isLong ? (
                          <textarea
                            className={inputClass}
                            rows={Math.min(8, Math.max(3, Math.ceil(value.length / 60)))}
                            value={value}
                            onChange={(e) => setValue(language, path, e.target.value)}
                            onFocus={() => setPreviewLanguage(language)}
                          />
                        ) : (
                          <input
                            className={inputClass}
                            type="text"
                            value={value}
                            onChange={(e) => setValue(language, path, e.target.value)}
                            onFocus={() => setPreviewLanguage(language)}
                          />
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-2 xl:sticky xl:top-4 xl:self-start">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Live preview</h2>
          <div className="flex gap-1 rounded border border-gray-300 p-0.5 text-sm">
            {SITE_LANGUAGES.map((language) => (
              <button
                key={language}
                className={`rounded px-3 py-1 uppercase ${
                  previewLanguage === language ? "bg-blue-600 text-white" : "hover:bg-gray-100"
                }`}
                onClick={() => setPreviewLanguage(language)}
                type="button"
              >
                {language}
              </button>
            ))}
          </div>
        </div>
        <div className="max-h-[80vh] overflow-y-auto rounded-lg border border-gray-300 bg-white">
          <SiteContentProvider override={draft}>
            <LanguageProvider fixedLanguage={previewLanguage}>
              <HomeSections
                wrap={(id, node) => (
                  <PreviewFrame
                    id={id}
                    label={SECTION_LABELS[id]}
                    selected={!search && group === id}
                    onSelect={selectFromPreview}
                  >
                    {node}
                  </PreviewFrame>
                )}
              />
              <PreviewFrame id="footer" label="Footer" selected={!search && group === "footer"} onSelect={selectFromPreview}>
                <Footer />
              </PreviewFrame>
            </LanguageProvider>
          </SiteContentProvider>
        </div>
      </div>
    </div>
  );
}
