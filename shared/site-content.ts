import { z } from "zod";

/**
 * Admin-editable front page content.
 *
 * Bundled locale JSON files stay the source of truth for defaults. Admin edits are
 * stored as sparse overrides (flat "dot.path" -> string) so new keys added in code
 * keep showing up and unchanged keys follow future code updates.
 */

export const HOME_SECTION_IDS = ["hero", "about", "projects", "blog", "contact", "comments"] as const;
export type HomeSectionId = (typeof HOME_SECTION_IDS)[number];

export const SITE_LANGUAGES = ["en", "es"] as const;
export type SiteLanguage = (typeof SITE_LANGUAGES)[number];

export type HomeSection = { id: HomeSectionId; visible: boolean };
export type LocaleOverrides = Record<string, string>;

/**
 * Hero header images. Profile position is the photo's center as a percentage of the
 * banner box (x: 0-100 left to right, y: 0-130 top to below the banner's bottom edge).
 */
export type HeroMedia = {
  bannerUrl: string;
  /** Vertical crop focus of the banner (CSS object-position Y, 0 = top, 100 = bottom). */
  bannerFocusY: number;
  profileUrl: string;
  profileX: number;
  profileY: number;
  /** Profile photo diameter in px on desktop (80% on mobile). */
  profileSize: number;
  sideImageUrl: string;
};

export type SiteContent = {
  sections: HomeSection[];
  locales: Record<SiteLanguage, LocaleOverrides>;
  media: HeroMedia;
  updatedAt?: string;
};

/** Stored or submitted content before normalization (media fields may be partial). */
export type SiteContentInput = Omit<Partial<SiteContent>, "media"> & { media?: Partial<HeroMedia> };

export type LocaleValue = string | number | boolean | null | LocaleValue[] | { [key: string]: LocaleValue };

const overridesSchema = z
  .record(z.string().max(200), z.string().max(5000))
  .refine((value) => Object.keys(value).length <= 2000, "Too many overrides");

export const MEDIA_LIMITS = {
  bannerFocusY: { min: 0, max: 100 },
  profileX: { min: 0, max: 100 },
  profileY: { min: 0, max: 130 },
  profileSize: { min: 48, max: 160 },
} as const;

/** Same-origin paths (e.g. uploaded "/content/...") or absolute https URLs only. */
export function isSafeImageUrl(value: string): boolean {
  return (value.startsWith("/") && !value.startsWith("//")) || /^https:\/\/[^\s"'<>]+$/.test(value);
}

const imageUrlSchema = z.string().max(500).refine(isSafeImageUrl, "Invalid image URL");

export const heroMediaSchema = z.object({
  bannerUrl: imageUrlSchema,
  bannerFocusY: z.number().finite(),
  profileUrl: imageUrlSchema,
  profileX: z.number().finite(),
  profileY: z.number().finite(),
  profileSize: z.number().finite(),
  sideImageUrl: imageUrlSchema,
});

export const siteContentSchema = z.object({
  sections: z
    .array(z.object({ id: z.enum(HOME_SECTION_IDS), visible: z.boolean() }))
    .max(HOME_SECTION_IDS.length),
  locales: z.object({ en: overridesSchema, es: overridesSchema }),
  media: heroMediaSchema.partial().optional(),
});

export const DEFAULT_HERO_MEDIA: HeroMedia = {
  bannerUrl: "/images/banner.png",
  bannerFocusY: 50,
  profileUrl: "/images/profile.jpeg",
  profileX: 3,
  profileY: 30,
  profileSize: 80,
  sideImageUrl:
    "https://images.unsplash.com/photo-1461749280684-dccba630e2f6?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=800&h=600",
};

export const DEFAULT_SITE_CONTENT: SiteContent = {
  sections: HOME_SECTION_IDS.map((id) => ({ id, visible: true })),
  locales: { en: {}, es: {} },
  media: DEFAULT_HERO_MEDIA,
};

function clamp(value: unknown, limits: { min: number; max: number }, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.round(Math.min(limits.max, Math.max(limits.min, value)) * 10) / 10;
}

function safeUrl(value: unknown, fallback: string): string {
  return typeof value === "string" && value.length <= 500 && isSafeImageUrl(value) ? value : fallback;
}

/** Fill missing fields with defaults, clamp numbers, and reject unsafe URLs. */
export function normalizeHeroMedia(input: Partial<HeroMedia> | undefined): HeroMedia {
  const d = DEFAULT_HERO_MEDIA;
  return {
    bannerUrl: safeUrl(input?.bannerUrl, d.bannerUrl),
    bannerFocusY: clamp(input?.bannerFocusY, MEDIA_LIMITS.bannerFocusY, d.bannerFocusY),
    profileUrl: safeUrl(input?.profileUrl, d.profileUrl),
    profileX: clamp(input?.profileX, MEDIA_LIMITS.profileX, d.profileX),
    profileY: clamp(input?.profileY, MEDIA_LIMITS.profileY, d.profileY),
    profileSize: clamp(input?.profileSize, MEDIA_LIMITS.profileSize, d.profileSize),
    sideImageUrl: safeUrl(input?.sideImageUrl, d.sideImageUrl),
  };
}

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
  input: SiteContentInput | undefined,
  baseLocales: Record<SiteLanguage, LocaleValue>,
): SiteContent {
  const locales = {} as Record<SiteLanguage, LocaleOverrides>;
  for (const language of SITE_LANGUAGES) {
    const raw = input?.locales?.[language];
    locales[language] = raw && typeof raw === "object" ? diffLocale(baseLocales[language], raw) : {};
  }

  const content: SiteContent = {
    sections: normalizeSections(input?.sections),
    locales,
    media: normalizeHeroMedia(input?.media),
  };
  if (input?.updatedAt) content.updatedAt = input.updatedAt;
  return content;
}
