import crypto from "crypto";
import fs from "fs";
import path from "path";

/**
 * Lightweight, file-backed analytics.
 *
 * Storage: append-only JSON lines in `data/visit_details.log` plus a cached
 * unique visitor counter in `data/unique_visit_count.txt`.
 *
 * Privacy: raw IP addresses are never written. Each visitor is identified by a
 * salted SHA-256 hash (`visitorId`), sessions by a random client-generated ID,
 * location is reduced to country, and referrers are stripped of query strings.
 */

export type AnalyticsEventType = "visit" | "interaction" | "download" | "contact";

export type AnalyticsEvent = {
  type: AnalyticsEventType;
  visitorId: string;
  sessionId?: string;
  location: string;
  page: string;
  target?: string;
  href?: string;
  timestamp: string;
  referrer?: string;
  source?: string;
};

export type InteractionKind = "github" | "demo" | "other";

export const DASHBOARD_RANGES = [7, 30, 90] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

export type Dashboard = {
  range: { days: DashboardRange; start: string; end: string };
  totals: {
    visitors: number;
    sessions: number;
    pageViews: number;
    pagesPerSession: number;
    resumeDownloads: number;
    githubClicks: number;
    demoClicks: number;
    contactSubmissions: number;
    contactConversionRate: number;
  };
  /** One row per UTC day in the range, zero-filled. */
  daily: Array<{
    date: string;
    visitors: number;
    pageViews: number;
    clicks: number;
    downloads: number;
    contacts: number;
  }>;
  topPages: Array<{ page: string; views: number; visitors: number }>;
  topArticles: Array<{ slug: string; views: number; visitors: number }>;
  sources: Array<{ source: string; sessions: number; visitors: number; pageViews: number }>;
  outboundClicks: Array<{ kind: Exclude<InteractionKind, "other">; label: string; count: number }>;
  sessions: Array<{
    sessionId: string;
    startedAt: string;
    durationSeconds: number;
    source: string;
    pages: string[];
    converted: boolean;
  }>;
};

const KNOWN_SOURCES: Array<{ match: (host: string) => boolean; label: string }> = [
  { match: (host) => host.includes("google"), label: "google" },
  { match: (host) => host.includes("bing"), label: "bing" },
  { match: (host) => host.includes("duckduckgo"), label: "duckduckgo" },
  { match: (host) => host.includes("linkedin") || host === "lnkd.in", label: "linkedin" },
  { match: (host) => host.includes("github"), label: "github" },
  { match: (host) => host.includes("twitter") || host === "x.com" || host === "t.co", label: "twitter/x" },
  { match: (host) => host.includes("facebook"), label: "facebook" },
  { match: (host) => host.includes("reddit"), label: "reddit" },
  { match: (host) => host.includes("youtube"), label: "youtube" },
];

export function classifySource(referrer: string, utmSource: string | undefined, ownHost: string | undefined): string {
  if (utmSource && utmSource.trim()) {
    return utmSource.trim().toLowerCase();
  }

  if (!referrer) {
    return "direct";
  }

  try {
    const host = new URL(referrer).hostname.replace(/^www\./, "").toLowerCase();
    const normalizedOwnHost = ownHost?.split(":")[0].replace(/^www\./, "").toLowerCase();

    if (normalizedOwnHost && host === normalizedOwnHost) {
      return "direct";
    }

    for (const candidate of KNOWN_SOURCES) {
      if (candidate.match(host)) {
        return candidate.label;
      }
    }

    return host;
  } catch {
    return "direct";
  }
}

const BOT_PATTERN =
  /bot\b|bot\/|crawl|spider|slurp|scrap|facebookexternalhit|embedly|preview|headless|phantom|puppeteer|playwright|selenium|lighthouse|pagespeed|pingdom|uptime|monitor|statuscake|curl\/|wget|python|httpx|aiohttp|axios|node-fetch|undici|go-http|java\/|okhttp|libwww|httpclient|ahrefs|semrush|mj12|dotbot|petalbot|bytespider|gptbot|chatgpt|claude|anthropic|perplexity|ccbot|cohere|applebot|yandex|baidu|sogou|exabot|seznam|ia_archiver|archive\.org|whatsapp|telegram|discord|slack|skype|vkshare|w3c_validator/i;

/** Heuristic bot/crawler detection. Missing user agents are treated as bots. */
export function isBotUserAgent(userAgent: string | undefined): boolean {
  if (!userAgent || !userAgent.trim()) return true;
  return BOT_PATTERN.test(userAgent);
}

/** One-way, salted visitor identifier. The raw IP is never persisted. */
export function anonymizeIp(ip: string, salt: string): string {
  return crypto.createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 16);
}

/** Keep only origin + path so tracking params or tokens in referrers are dropped. */
export function sanitizeReferrer(referrer: string | undefined): string | undefined {
  if (!referrer) return undefined;
  try {
    const url = new URL(referrer);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    return `${url.origin}${url.pathname}`.slice(0, 300);
  } catch {
    return undefined;
  }
}

/** Reduce "City, Region, Country" style locations to the country only. */
export function coarseLocation(location: string | undefined): string {
  if (!location) return "unknown";
  const parts = location.split(",").map((part) => part.trim()).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : "unknown";
}

const SESSION_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

export function sanitizeSessionId(value: unknown): string | undefined {
  return typeof value === "string" && SESSION_ID_PATTERN.test(value) ? value : undefined;
}

export function classifyInteraction(target: string | undefined, href: string | undefined): InteractionKind {
  const normalizedTarget = (target || "").toLowerCase();
  let host = "";
  if (href) {
    try {
      host = new URL(href).hostname.toLowerCase();
    } catch {
      host = "";
    }
  }

  if (host === "github.com" || host.endsWith(".github.com") || /(^|-)github(-|$)/.test(normalizedTarget)) {
    return "github";
  }

  if (/(^|-)(live|demo|deployed)(-|$)/.test(normalizedTarget)) {
    return "demo";
  }

  return "other";
}

export function parseDashboardRange(value: unknown): DashboardRange {
  const parsed = Number(value);
  return (DASHBOARD_RANGES as readonly number[]).includes(parsed) ? (parsed as DashboardRange) : 30;
}

function sessionKey(event: AnalyticsEvent): string {
  // Events recorded before session tracking existed fall back to visitor + day.
  return event.sessionId || `${event.visitorId}:${event.timestamp.slice(0, 10)}`;
}

function topN<T>(items: T[], score: (item: T) => number, limit: number): T[] {
  return [...items].sort((a, b) => score(b) - score(a)).slice(0, limit);
}

export function buildDashboard(events: AnalyticsEvent[], days: DashboardRange, now = new Date()): Dashboard {
  const end = now;
  const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

  const inRange = events
    .filter((event) => {
      const time = new Date(event.timestamp).getTime();
      return (
        !Number.isNaN(time) &&
        time >= start.getTime() &&
        time <= end.getTime() &&
        !event.page.startsWith("/admin")
      );
    })
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  const visits = inRange.filter((event) => event.type === "visit");

  const pages = new Map<string, { views: number; visitors: Set<string> }>();
  for (const visit of visits) {
    const row = pages.get(visit.page) || { views: 0, visitors: new Set<string>() };
    row.views += 1;
    row.visitors.add(visit.visitorId);
    pages.set(visit.page, row);
  }
  const pageRows = Array.from(pages.entries()).map(([page, row]) => ({
    page,
    views: row.views,
    visitors: row.visitors.size,
  }));

  type SessionRow = {
    sessionId: string;
    startedAt: string;
    lastAt: string;
    source: string;
    visitorId: string;
    pages: string[];
    pageViews: number;
    converted: boolean;
  };
  const sessions = new Map<string, SessionRow>();
  for (const event of inRange) {
    const key = sessionKey(event);
    let session = sessions.get(key);
    if (!session) {
      session = {
        sessionId: key,
        startedAt: event.timestamp,
        lastAt: event.timestamp,
        source: event.source || "direct",
        visitorId: event.visitorId,
        pages: [],
        pageViews: 0,
        converted: false,
      };
      sessions.set(key, session);
    }
    session.lastAt = event.timestamp;
    if (event.type === "visit") {
      session.pageViews += 1;
      if (session.pages[session.pages.length - 1] !== event.page) {
        session.pages.push(event.page);
      }
    }
    if (event.type === "contact") {
      session.converted = true;
    }
  }
  const humanSessions = Array.from(sessions.values()).filter((session) => session.pageViews > 0);

  const sources = new Map<string, { sessions: number; visitors: Set<string>; pageViews: number }>();
  for (const session of humanSessions) {
    const row = sources.get(session.source) || { sessions: 0, visitors: new Set<string>(), pageViews: 0 };
    row.sessions += 1;
    row.visitors.add(session.visitorId);
    row.pageViews += session.pageViews;
    sources.set(session.source, row);
  }

  const outbound = new Map<string, { kind: Exclude<InteractionKind, "other">; label: string; count: number }>();
  let githubClicks = 0;
  let demoClicks = 0;
  for (const event of inRange) {
    if (event.type !== "interaction") continue;
    const kind = classifyInteraction(event.target, event.href);
    if (kind === "other") continue;
    if (kind === "github") githubClicks += 1;
    else demoClicks += 1;
    const label = event.href || event.target || "unknown";
    const key = `${kind}:${label}`;
    const row = outbound.get(key) || { kind, label, count: 0 };
    row.count += 1;
    outbound.set(key, row);
  }

  const dailyBuckets = new Map<
    string,
    { visitors: Set<string>; pageViews: number; clicks: number; downloads: number; contacts: number }
  >();
  for (let day = new Date(start.toISOString().slice(0, 10)); day <= end; day.setUTCDate(day.getUTCDate() + 1)) {
    dailyBuckets.set(day.toISOString().slice(0, 10), {
      visitors: new Set<string>(),
      pageViews: 0,
      clicks: 0,
      downloads: 0,
      contacts: 0,
    });
  }
  for (const event of inRange) {
    const bucket = dailyBuckets.get(event.timestamp.slice(0, 10));
    if (!bucket) continue;
    if (event.type === "visit") {
      bucket.visitors.add(event.visitorId);
      bucket.pageViews += 1;
    } else if (event.type === "interaction") {
      bucket.clicks += 1;
    } else if (event.type === "download") {
      bucket.downloads += 1;
    } else if (event.type === "contact") {
      bucket.contacts += 1;
    }
  }

  const contactSubmissions = inRange.filter((event) => event.type === "contact").length;
  const convertedSessions = humanSessions.filter((session) => session.converted).length;

  return {
    range: { days, start: start.toISOString(), end: end.toISOString() },
    totals: {
      visitors: new Set(visits.map((visit) => visit.visitorId)).size,
      sessions: humanSessions.length,
      pageViews: visits.length,
      pagesPerSession: humanSessions.length > 0 ? Number((visits.length / humanSessions.length).toFixed(2)) : 0,
      resumeDownloads: inRange.filter((event) => event.type === "download" && event.target === "resume-download")
        .length,
      githubClicks,
      demoClicks,
      contactSubmissions,
      contactConversionRate:
        humanSessions.length > 0 ? Number(((convertedSessions / humanSessions.length) * 100).toFixed(2)) : 0,
    },
    daily: Array.from(dailyBuckets.entries()).map(([date, bucket]) => ({
      date,
      visitors: bucket.visitors.size,
      pageViews: bucket.pageViews,
      clicks: bucket.clicks,
      downloads: bucket.downloads,
      contacts: bucket.contacts,
    })),
    topPages: topN(pageRows, (row) => row.views, 10),
    topArticles: topN(
      pageRows
        .filter((row) => /^\/blog\/[^/]+$/.test(row.page))
        .map((row) => ({ slug: row.page.slice("/blog/".length), views: row.views, visitors: row.visitors })),
      (row) => row.views,
      10,
    ),
    sources: topN(
      Array.from(sources.entries()).map(([source, row]) => ({
        source,
        sessions: row.sessions,
        visitors: row.visitors.size,
        pageViews: row.pageViews,
      })),
      (row) => row.sessions,
      15,
    ),
    outboundClicks: topN(Array.from(outbound.values()), (row) => row.count, 10),
    sessions: humanSessions
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, 20)
      .map((session) => ({
        sessionId: session.sessionId.slice(0, 8),
        startedAt: session.startedAt,
        durationSeconds: Math.max(
          0,
          Math.round((new Date(session.lastAt).getTime() - new Date(session.startedAt).getTime()) / 1000),
        ),
        source: session.source,
        pages: session.pages,
        converted: session.converted,
      })),
  };
}

type StoredLine = Partial<AnalyticsEvent> & { ip?: string };

export function normalizeEvent(input: StoredLine, salt: string): AnalyticsEvent | null {
  const visitorId = input.visitorId || (input.ip ? anonymizeIp(input.ip, salt) : "");
  if (!visitorId || !input.page || !input.timestamp) {
    return null;
  }

  const type: AnalyticsEventType =
    input.type === "interaction" || input.type === "download" || input.type === "contact" ? input.type : "visit";

  const event: AnalyticsEvent = {
    type,
    visitorId,
    location: coarseLocation(input.location),
    page: input.page,
    timestamp: input.timestamp,
  };
  if (input.sessionId) event.sessionId = input.sessionId;
  if (input.target) event.target = input.target;
  if (input.href) event.href = input.href;
  const referrer = sanitizeReferrer(input.referrer);
  if (referrer) event.referrer = referrer;
  if (input.source) event.source = input.source;
  return event;
}

const DATA_DIR = process.env.ANALYTICS_DATA_DIR || path.join(process.cwd(), "data");
const UNIQUE_COUNT_FILE = path.join(DATA_DIR, "unique_visit_count.txt");
const VISIT_LOG_FILE = path.join(DATA_DIR, "visit_details.log");
const SALT_FILE = path.join(DATA_DIR, "analytics_salt.txt");

let initialized = false;
let salt = "";
let uniqueVisitors = new Set<string>();

function ensureFiles() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(UNIQUE_COUNT_FILE)) {
    fs.writeFileSync(UNIQUE_COUNT_FILE, "0\n", "utf8");
  }

  if (!fs.existsSync(VISIT_LOG_FILE)) {
    fs.writeFileSync(VISIT_LOG_FILE, "", "utf8");
  }
}

function loadSalt(): string {
  if (process.env.ANALYTICS_SALT) {
    return process.env.ANALYTICS_SALT;
  }

  if (fs.existsSync(SALT_FILE)) {
    const stored = fs.readFileSync(SALT_FILE, "utf8").trim();
    if (stored) return stored;
  }

  const generated = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(SALT_FILE, `${generated}\n`, { encoding: "utf8", mode: 0o600 });
  return generated;
}

function readLog(): { events: AnalyticsEvent[]; hasLegacyLines: boolean } {
  const raw = fs.readFileSync(VISIT_LOG_FILE, "utf8");
  const events: AnalyticsEvent[] = [];
  let hasLegacyLines = false;

  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line) as StoredLine;
      if (parsed.ip) hasLegacyLines = true;
      const event = normalizeEvent(parsed, salt);
      if (event) {
        events.push(event);
      }
    } catch {
      // Ignore malformed log lines.
    }
  }

  return { events, hasLegacyLines };
}

function readAllEvents(): AnalyticsEvent[] {
  return readLog().events;
}

/** Rewrites log lines recorded with raw IPs into the anonymized format (atomic rename). */
function migrateLegacyLog(events: AnalyticsEvent[]) {
  const tempFile = `${VISIT_LOG_FILE}.tmp`;
  const content = events.map((event) => JSON.stringify(event)).join("\n");
  fs.writeFileSync(tempFile, content ? `${content}\n` : "", "utf8");
  fs.renameSync(tempFile, VISIT_LOG_FILE);
}

function initialize() {
  if (initialized) return;
  ensureFiles();
  salt = loadSalt();

  const { events, hasLegacyLines } = readLog();
  if (hasLegacyLines) {
    try {
      migrateLegacyLog(events);
    } catch (error) {
      console.error("Failed to anonymize legacy analytics log:", error);
    }
  }

  uniqueVisitors = new Set(events.filter((event) => event.type === "visit").map((event) => event.visitorId));
  fs.writeFileSync(UNIQUE_COUNT_FILE, `${uniqueVisitors.size}\n`, "utf8");
  initialized = true;
}

export type RecordEventInput = Omit<AnalyticsEvent, "visitorId"> & { ip: string };

export function recordEvent(input: RecordEventInput) {
  initialize();

  const { ip, ...rest } = input;
  const event = normalizeEvent({ ...rest, visitorId: anonymizeIp(ip, salt) }, salt);
  if (!event) {
    return { isUnique: false, uniqueVisits: uniqueVisitors.size };
  }

  let isUnique = false;
  if (event.type === "visit" && !uniqueVisitors.has(event.visitorId)) {
    uniqueVisitors.add(event.visitorId);
    isUnique = true;
    fs.writeFileSync(UNIQUE_COUNT_FILE, `${uniqueVisitors.size}\n`, "utf8");
  }

  fs.appendFileSync(VISIT_LOG_FILE, `${JSON.stringify(event)}\n`, "utf8");

  return {
    isUnique,
    uniqueVisits: uniqueVisitors.size,
  };
}

export function getUniqueVisitCount() {
  initialize();
  return uniqueVisitors.size;
}

function countTargets(events: AnalyticsEvent[]) {
  const counts = new Map<string, number>();
  for (const event of events) {
    if (!event.target) continue;
    counts.set(event.target, (counts.get(event.target) || 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([target, count]) => ({ target, count }))
    .sort((a, b) => b.count - a.count);
}

export function getAnalyticsReport(limit = 5000) {
  initialize();
  const events = readAllEvents();
  const visitEvents = events.filter((event) => event.type === "visit");
  const interactionEvents = events.filter((event) => event.type === "interaction");
  const downloadEvents = events.filter((event) => event.type === "download");

  return {
    uniqueVisits: uniqueVisitors.size,
    totalVisits: visitEvents.length,
    totalInteractions: interactionEvents.length,
    resumeDownloads: downloadEvents.filter((event) => event.target === "resume-download").length,
    topTargets: countTargets([...interactionEvents, ...downloadEvents]).slice(0, 20),
    events: events.slice(-limit).reverse(),
    files: {
      uniqueCountFile: UNIQUE_COUNT_FILE,
      visitLogFile: VISIT_LOG_FILE,
    },
  };
}

export function getDashboard(days: DashboardRange, now = new Date()): Dashboard {
  initialize();
  return buildDashboard(readAllEvents(), days, now);
}
