import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import {
  anonymizeIp,
  buildDashboard,
  classifyInteraction,
  classifySource,
  coarseLocation,
  isBotUserAgent,
  normalizeEvent,
  parseDashboardRange,
  sanitizeReferrer,
  sanitizeSessionId,
  type AnalyticsEvent,
} from "../server/analytics";

const CHROME_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

describe("isBotUserAgent", () => {
  test("flags common crawlers, tools, and empty agents", () => {
    for (const ua of [
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 (compatible; bingbot/2.0)",
      "facebookexternalhit/1.1",
      "LinkedInBot/1.0",
      "curl/8.4.0",
      "python-requests/2.31",
      "Mozilla/5.0 HeadlessChrome/120.0",
      "GPTBot/1.0",
      "",
      undefined,
    ]) {
      assert.equal(isBotUserAgent(ua), true, `expected bot: ${ua}`);
    }
  });

  test("allows regular browsers", () => {
    assert.equal(isBotUserAgent(CHROME_UA), false);
    assert.equal(
      isBotUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"),
      false,
    );
  });
});

describe("privacy helpers", () => {
  test("anonymizeIp is stable per salt and never contains the IP", () => {
    const a = anonymizeIp("203.0.113.7", "salt-1");
    assert.equal(a, anonymizeIp("203.0.113.7", "salt-1"));
    assert.notEqual(a, anonymizeIp("203.0.113.7", "salt-2"));
    assert.equal(a.length, 16);
    assert.ok(!a.includes("203"));
  });

  test("sanitizeReferrer drops query strings and non-http schemes", () => {
    assert.equal(sanitizeReferrer("https://www.google.com/search?q=israel+soto"), "https://www.google.com/search");
    assert.equal(sanitizeReferrer("javascript:alert(1)"), undefined);
    assert.equal(sanitizeReferrer("not a url"), undefined);
    assert.equal(sanitizeReferrer(""), undefined);
  });

  test("coarseLocation keeps only the country", () => {
    assert.equal(coarseLocation("Jersey City, NJ, US"), "US");
    assert.equal(coarseLocation("MX"), "MX");
    assert.equal(coarseLocation(undefined), "unknown");
  });

  test("sanitizeSessionId accepts UUIDs only in a safe shape", () => {
    assert.equal(sanitizeSessionId("3f2b8c1e-9a0d-4b7e-8f61-2c4d5e6f7a8b"), "3f2b8c1e-9a0d-4b7e-8f61-2c4d5e6f7a8b");
    assert.equal(sanitizeSessionId("<script>"), undefined);
    assert.equal(sanitizeSessionId(42), undefined);
  });

  test("normalizeEvent hashes legacy raw IP lines", () => {
    const event = normalizeEvent(
      { ip: "198.51.100.1", page: "/", timestamp: "2026-01-01T00:00:00.000Z", location: "Austin, TX, US" },
      "salt",
    );
    assert.ok(event);
    assert.equal(event.visitorId, anonymizeIp("198.51.100.1", "salt"));
    assert.equal(event.location, "US");
    assert.ok(!("ip" in event));
  });
});

describe("classification", () => {
  test("classifySource", () => {
    assert.equal(classifySource("", undefined, "israelsoto.dev"), "direct");
    assert.equal(classifySource("https://www.linkedin.com/feed/", undefined, "israelsoto.dev"), "linkedin");
    assert.equal(classifySource("https://israelsoto.dev/blog", undefined, "israelsoto.dev:443"), "direct");
    assert.equal(classifySource("https://news.ycombinator.com/", undefined, "israelsoto.dev"), "news.ycombinator.com");
    assert.equal(classifySource("", "Newsletter", "israelsoto.dev"), "newsletter");
  });

  test("classifyInteraction", () => {
    assert.equal(classifyInteraction("project-github-0", "https://github.com/isoto-muuyal/repo"), "github");
    assert.equal(classifyInteraction("blog-entry-github", ""), "github");
    assert.equal(classifyInteraction("project-live-2", "https://demo.example.com"), "demo");
    assert.equal(classifyInteraction("blog-entry-live", "https://app.example.com"), "demo");
    assert.equal(classifyInteraction("nav-about", ""), "other");
    assert.equal(classifyInteraction("delivery-button", ""), "other");
  });

  test("parseDashboardRange only accepts 7, 30, 90", () => {
    assert.equal(parseDashboardRange("7"), 7);
    assert.equal(parseDashboardRange("90"), 90);
    assert.equal(parseDashboardRange("365"), 30);
    assert.equal(parseDashboardRange(undefined), 30);
  });
});

describe("buildDashboard", () => {
  const now = new Date("2026-03-31T12:00:00.000Z");
  const at = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000).toISOString();
  const base = { location: "US", visitorId: "v1", sessionId: "aaaaaaaa-0001", source: "linkedin" };

  const events: AnalyticsEvent[] = [
    { ...base, type: "visit", page: "/", timestamp: at(30) },
    { ...base, type: "visit", page: "/blog", timestamp: at(29) },
    { ...base, type: "visit", page: "/blog/ollama-api-wrapper", timestamp: at(28) },
    { ...base, type: "visit", page: "/blog/ollama-api-wrapper", timestamp: at(27) },
    {
      ...base,
      type: "interaction",
      page: "/blog/ollama-api-wrapper :: blog-entry-github",
      target: "blog-entry-github",
      href: "https://github.com/isoto-muuyal/ollama",
      timestamp: at(26),
    },
    { ...base, type: "contact", page: "/ :: contact-submit", target: "contact-submit", timestamp: at(25) },
    {
      location: "MX",
      visitorId: "v2",
      sessionId: "bbbbbbbb-0001",
      source: "google",
      type: "visit",
      page: "/",
      timestamp: at(60),
    },
    {
      location: "MX",
      visitorId: "v2",
      sessionId: "bbbbbbbb-0001",
      source: "google",
      type: "interaction",
      page: "/ :: project-live-0",
      target: "project-live-0",
      href: "https://demo.example.com/",
      timestamp: at(59),
    },
    {
      location: "MX",
      visitorId: "v2",
      sessionId: "bbbbbbbb-0001",
      source: "google",
      type: "download",
      page: "/contact :: resume-download",
      target: "resume-download",
      timestamp: at(58),
    },
    // Outside the 7-day window.
    { ...base, visitorId: "v3", sessionId: "cccccccc-0001", type: "visit", page: "/", timestamp: "2026-03-01T00:00:00.000Z" },
    // Admin views are never counted.
    { ...base, type: "visit", page: "/admin", timestamp: at(5) },
    // Legacy event without session ID falls back to visitor + day.
    { location: "US", visitorId: "v4", type: "visit", page: "/blog", timestamp: at(120) },
  ];

  const dashboard = buildDashboard(events, 7, now);

  test("totals", () => {
    assert.deepEqual(dashboard.totals, {
      visitors: 3,
      sessions: 3,
      pageViews: 6,
      pagesPerSession: 2,
      resumeDownloads: 1,
      githubClicks: 1,
      demoClicks: 1,
      contactSubmissions: 1,
      contactConversionRate: 33.33,
    });
  });

  test("top pages and articles", () => {
    assert.deepEqual(
      dashboard.topPages.find((row) => row.page === "/"),
      { page: "/", views: 2, visitors: 2 },
    );
    assert.equal(dashboard.topPages.some((row) => row.page === "/admin"), false);
    assert.deepEqual(dashboard.topArticles, [{ slug: "ollama-api-wrapper", views: 2, visitors: 1 }]);
  });

  test("sources are counted per session", () => {
    const linkedin = dashboard.sources.find((row) => row.source === "linkedin");
    assert.deepEqual(linkedin, { source: "linkedin", sessions: 1, visitors: 1, pageViews: 4 });
    assert.deepEqual(
      dashboard.sources.map((row) => row.source).sort(),
      ["direct", "google", "linkedin"],
    );
  });

  test("session paths collapse repeated pages and flag conversions", () => {
    const session = dashboard.sessions.find((row) => row.sessionId === "aaaaaaaa");
    assert.ok(session);
    assert.deepEqual(session.pages, ["/", "/blog", "/blog/ollama-api-wrapper"]);
    assert.equal(session.converted, true);
    assert.equal(session.durationSeconds, 5 * 60);
  });

  test("daily series is zero-filled and counts per UTC day", () => {
    assert.equal(dashboard.daily.length, 8);
    assert.equal(dashboard.daily[0].date, "2026-03-24");
    assert.equal(dashboard.daily[dashboard.daily.length - 1].date, "2026-03-31");
    assert.deepEqual(dashboard.daily[dashboard.daily.length - 1], {
      date: "2026-03-31",
      visitors: 3,
      pageViews: 6,
      clicks: 2,
      downloads: 1,
      contacts: 1,
    });
    assert.equal(dashboard.daily.slice(0, -1).every((row) => row.pageViews === 0), true);
  });

  test("range filtering", () => {
    const wide = buildDashboard(events, 90, now);
    assert.equal(wide.totals.visitors, 4);
  });
});

describe("file-backed recording", () => {
  let dir = "";
  let analytics: typeof import("../server/analytics");

  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "analytics-test-"));
    fs.writeFileSync(
      path.join(dir, "visit_details.log"),
      `${JSON.stringify({ ip: "192.0.2.10", location: "Paris, FR", page: "/", timestamp: new Date().toISOString() })}\nnot-json\n`,
    );
    process.env.ANALYTICS_DATA_DIR = dir;
    process.env.ANALYTICS_SALT = "test-salt";
    analytics = await import(`../server/analytics.ts?isolated=${Date.now()}`);
  });

  after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.ANALYTICS_DATA_DIR;
    delete process.env.ANALYTICS_SALT;
  });

  test("migrates legacy raw IPs and never writes IPs for new events", () => {
    const result = analytics.recordEvent({
      type: "visit",
      ip: "192.0.2.99",
      sessionId: "dddddddd-0001",
      location: "Lyon, FR",
      page: "/blog",
      timestamp: new Date().toISOString(),
      referrer: "https://www.google.com/search?q=secret",
      source: "google",
    });

    assert.equal(result.isUnique, true);
    assert.equal(analytics.getUniqueVisitCount(), 2);

    const log = fs.readFileSync(path.join(dir, "visit_details.log"), "utf8");
    assert.ok(!log.includes("192.0.2."), "raw IPs must not be stored");
    assert.ok(!log.includes("secret"), "referrer query strings must not be stored");
    assert.ok(!log.includes("Lyon") && !log.includes("Paris"), "city must not be stored");

    const dashboard = analytics.getDashboard(7);
    assert.equal(dashboard.totals.pageViews, 2);
  });
});
