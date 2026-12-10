import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_HERO_MEDIA,
  HOME_SECTION_IDS,
  isSafeImageUrl,
  normalizeHeroMedia,
  applyLocaleOverrides,
  diffLocale,
  flattenLocale,
  normalizeSections,
  sanitizeSiteContent,
  siteContentSchema,
  type LocaleValue,
} from "../shared/site-content";
import en from "../client/src/locales/en.json";
import es from "../client/src/locales/es.json";

const base: LocaleValue = {
  hero: { title: "Hello", subtitle: "World" },
  about: { goals: ["One", "Two"] },
};

describe("locale helpers", () => {
  test("flattenLocale produces dot paths including array indexes", () => {
    assert.deepEqual(flattenLocale(base), {
      "hero.title": "Hello",
      "hero.subtitle": "World",
      "about.goals.0": "One",
      "about.goals.1": "Two",
    });
  });

  test("applyLocaleOverrides only touches existing string leaves and does not mutate base", () => {
    const result = applyLocaleOverrides(base, {
      "hero.title": "Hi",
      "about.goals.1": "Deux",
      "hero.unknown": "ignored",
      "hero": "not a leaf",
      "missing.deep.path": "ignored",
    });
    assert.deepEqual(result, { hero: { title: "Hi", subtitle: "World" }, about: { goals: ["One", "Deux"] } });
    assert.equal((base as { hero: { title: string } }).hero.title, "Hello");
  });

  test("diffLocale keeps only changed known keys", () => {
    assert.deepEqual(diffLocale(base, { "hero.title": "Hello", "hero.subtitle": "Mundo", "nope": "x" }), {
      "hero.subtitle": "Mundo",
    });
  });
});

describe("sections", () => {
  test("normalizeSections dedupes, drops unknown, appends missing", () => {
    const result = normalizeSections([
      { id: "contact", visible: false },
      { id: "contact", visible: true },
      { id: "bogus" as never, visible: true },
      { id: "hero", visible: true },
    ]);
    assert.deepEqual(
      result.map((section) => section.id),
      ["contact", "hero", ...HOME_SECTION_IDS.filter((id) => id !== "contact" && id !== "hero")],
    );
    assert.equal(result[0].visible, false);
  });
});

describe("sanitizeSiteContent", () => {
  test("validates against real bundled locales", () => {
    const content = sanitizeSiteContent(
      {
        sections: [{ id: "about", visible: false }],
        locales: {
          en: { "hero.title": "Custom title", "made.up.key": "x" },
          es: { "hero.title": es.hero.title },
        },
      },
      { en, es },
    );
    assert.deepEqual(content.locales.en, { "hero.title": "Custom title" });
    assert.deepEqual(content.locales.es, {});
    assert.equal(content.sections.length, HOME_SECTION_IDS.length);
    assert.equal(content.sections[0].id, "about");
  });

  test("en and es locale files expose the same editable keys", () => {
    assert.deepEqual(Object.keys(flattenLocale(es)).sort(), Object.keys(flattenLocale(en)).sort());
  });

  test("schema rejects bad payloads", () => {
    assert.equal(siteContentSchema.safeParse({ sections: [], locales: { en: {}, es: {} } }).success, true);
    assert.equal(siteContentSchema.safeParse({ sections: [{ id: "evil", visible: true }], locales: { en: {}, es: {} } }).success, false);
    assert.equal(siteContentSchema.safeParse({ sections: [], locales: { en: { a: 1 }, es: {} } }).success, false);
  });
});

describe("hero media", () => {
  test("missing media falls back to defaults (backward compatible)", () => {
    assert.deepEqual(normalizeHeroMedia(undefined), DEFAULT_HERO_MEDIA);
    const content = sanitizeSiteContent({ sections: [], locales: { en: {}, es: {} } }, { en, es });
    assert.deepEqual(content.media, DEFAULT_HERO_MEDIA);
  });

  test("clamps positions and size", () => {
    const media = normalizeHeroMedia({ profileX: -20, profileY: 500, profileSize: 9999, bannerFocusY: 42.456 });
    assert.equal(media.profileX, 0);
    assert.equal(media.profileY, 130);
    assert.equal(media.profileSize, 160);
    assert.equal(media.bannerFocusY, 42.5);
  });

  test("only same-origin paths or https URLs are accepted", () => {
    assert.equal(isSafeImageUrl("/content/blog_entries/img/1-banner.png"), true);
    assert.equal(isSafeImageUrl("https://images.example.com/a.jpg"), true);
    assert.equal(isSafeImageUrl("//evil.example.com/a.jpg"), false);
    assert.equal(isSafeImageUrl("javascript:alert(1)"), false);
    assert.equal(isSafeImageUrl("http://insecure.example.com/a.jpg"), false);
    assert.equal(normalizeHeroMedia({ bannerUrl: "javascript:alert(1)" }).bannerUrl, DEFAULT_HERO_MEDIA.bannerUrl);
  });

  test("schema accepts partial media and rejects unsafe URLs", () => {
    const ok = { sections: [], locales: { en: {}, es: {} }, media: { profileX: 40 } };
    assert.equal(siteContentSchema.safeParse(ok).success, true);
    const bad = { sections: [], locales: { en: {}, es: {} }, media: { bannerUrl: "javascript:x" } };
    assert.equal(siteContentSchema.safeParse(bad).success, false);
  });
});
