import { z } from "zod";

/**
 * Admin-editable front page content.
 *
 * Bundled locale JSON files stay the source of truth for defaults. Admin edits are
 * stored as sparse overrides (flat "dot.path" -> string) so new keys added in code
 * keep showing up and unchanged keys follow future code updates.
 */

export const HOME_SECTION_IDS = ["hero", "about", "projects", "blog", "contact"] as const;
export type HomeSectionId = (typeof HOME_SECTION_IDS)[number];

export const SITE_LANGUAGES = ["en", "es"] as const;
export type SiteLanguage = (typeof SITE_LANGUAGES)[number];

export type HomeSection = { id: HomeSectionId; visible: boolean };
export type LocaleOverrides = Record<string, string>;

export type SiteContent = {
  sections: HomeSection[];
  locales: Record<SiteLanguage, LocaleOverrides>;
  updatedAt?: string;
};

export type LocaleValue = string | number | boolean | null | LocaleValue[] | { [key: string]: LocaleValue };

const overridesSchema = z
  .record(z.string().max(200), z.string().max(5000))
  .refine((value) => Object.keys(value).length <= 2000, "Too many overrides");

export const siteContentSchema = z.object({
  sections: z
    .array(z.object({ id: z.enum(HOME_SECTION_IDS), visible: z.boolean() }))
    .max(HOME_SECTION_IDS.length),
  locales: z.object({ en: overridesSchema, es: overridesSchema }),
});

export const DEFAULT_SITE_CONTENT: SiteContent = {
  sections: HOME_SECTION_IDS.map((id) => ({ id, visible: true })),
  locales: { en: {}, es: {} },
};

/** Dedupe, drop unknown ids, and append any section missing from the saved order. */
export function normalizeSections(sections: ReadonlyArray<Partial<HomeSection>> | undefined): HomeSection[] {
  const result: HomeSection[] = [];
  const seen = new Set<HomeSectionId>();

  for (const section of sections || []) {
    const id = section.id;
    if (!id || !(HOME_SECTION_IDS as readonly string[]).includes(id) || seen.has(id)) continue;
    seen.add(id);
    result.push({ id, visible: section.visible !== false });
  }

  for (const id of HOME_SECTION_IDS) {
    if (!seen.has(id)) result.push({ id, visible: true });
  }

  return result;
}

/** Flatten every string leaf into "a.b.0.c" -> value. */
export function flattenLocale(tree: LocaleValue, prefix = ""): Record<string, string> {
  const result: Record<string, string> = {};

  if (typeof tree === "string") {
    if (prefix) result[prefix] = tree;
    return result;
  }

  if (Array.isArray(tree)) {
    tree.forEach((item, index) => Object.assign(result, flattenLocale(item, prefix ? `${prefix}.${index}` : `${index}`)));
    return result;
  }

  if (tree && typeof tree === "object") {
    for (const [key, value] of Object.entries(tree)) {
      Object.assign(result, flattenLocale(value, prefix ? `${prefix}.${key}` : key));
    }
  }

  return result;
}

/** Returns a deep copy of `base` with overrides applied to existing string leaves only. */
export function applyLocaleOverrides<T extends LocaleValue>(base: T, overrides: LocaleOverrides | undefined): T {
  const copy = structuredClone(base);
  if (!overrides) return copy;

  for (const [path, value] of Object.entries(overrides)) {
    const keys = path.split(".");
    let node: LocaleValue = copy;
    for (let i = 0; i < keys.length - 1; i += 1) {
      if (node === null || typeof node !== "object") break;
      node = (node as Record<string, LocaleValue>)[keys[i]];
    }
    const last = keys[keys.length - 1];
    if (node !== null && typeof node === "object" && typeof (node as Record<string, LocaleValue>)[last] === "string") {
      (node as Record<string, LocaleValue>)[last] = value;
    }
  }

  return copy;
}

/** Keep only values that exist in `base` and differ from it. */
export function diffLocale(base: LocaleValue, edited: Record<string, string>): LocaleOverrides {
  const flatBase = flattenLocale(base);
  const overrides: LocaleOverrides = {};
  for (const [path, value] of Object.entries(edited)) {
    if (typeof value === "string" && path in flatBase && flatBase[path] !== value) {
      overrides[path] = value;
    }
  }
  return overrides;
}

/** Normalize untrusted/stored content against the bundled locales. */
export function sanitizeSiteContent(
  input: Partial<SiteContent> | undefined,
  baseLocales: Record<SiteLanguage, LocaleValue>,
): SiteContent {
  const locales = {} as Record<SiteLanguage, LocaleOverrides>;
  for (const language of SITE_LANGUAGES) {
    const raw = input?.locales?.[language];
    locales[language] = raw && typeof raw === "object" ? diffLocale(baseLocales[language], raw) : {};
  }

  const content: SiteContent = { sections: normalizeSections(input?.sections), locales };
  if (input?.updatedAt) content.updatedAt = input.updatedAt;
  return content;
}
