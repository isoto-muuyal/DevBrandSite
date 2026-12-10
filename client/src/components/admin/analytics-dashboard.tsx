import { useEffect, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type DashboardRange = 7 | 30 | 90;

type Dashboard = {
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
  outboundClicks: Array<{ kind: "github" | "demo"; label: string; count: number }>;
  sessions: Array<{
    sessionId: string;
    startedAt: string;
    durationSeconds: number;
    source: string;
    pages: string[];
    converted: boolean;
  }>;
};

type Props = {
  /** Maps blog slugs to titles for nicer labels. */
  articleTitles: Record<string, string>;
  /** Bumped by the parent "Refresh" button to reload. */
  refreshKey: number;
};

const RANGES: DashboardRange[] = [7, 30, 90];

const SERIES = [
  { key: "visitors", name: "Visitors", color: "#2563eb" },
  { key: "pageViews", name: "Page views", color: "#16a34a" },
  { key: "clicks", name: "Clicks", color: "#d97706" },
  { key: "downloads", name: "Resume downloads", color: "#dc2626" },
  { key: "contacts", name: "Contacts", color: "#7c3aed" },
] as const;

function ActivityChart({ daily }: { daily: Dashboard["daily"] }) {
  const hasData = daily.some((row) => row.pageViews > 0 || row.clicks > 0 || row.downloads > 0 || row.contacts > 0);

  return (
    <div className="rounded-lg border border-gray-300 p-4">
      <h3 className="mb-3 font-semibold">Activity over time</h3>
      {!hasData ? (
        <p className="text-sm text-gray-500">No activity in this range.</p>
      ) : (
        <div className="h-64 sm:h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={daily} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(date: string) => date.slice(5)} minTickGap={16} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {SERIES.map((series) => (
                <Line
                  key={series.key}
                  type="monotone"
                  dataKey={series.key}
                  name={series.name}
                  stroke={series.color}
                  strokeWidth={2}
                  dot={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <p className="mt-2 text-xs text-gray-500">Days in UTC. Visitors are unique per day.</p>
    </div>
  );
}

function formatDuration(seconds: number) {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${seconds % 60}s`;
}

function StatCard({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-lg border border-gray-300 p-3 sm:p-4">
      <p className="text-xs text-gray-500 sm:text-sm">{label}</p>
      <p className="text-xl font-semibold sm:text-2xl">{value}</p>
      {hint && <p className="text-xs text-gray-400">{hint}</p>}
    </div>
  );
}

function RankedList({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: Array<{ key: string; label: string; value: number; detail?: string }>;
  empty: string;
}) {
  return (
    <div className="rounded-lg border border-gray-300 p-4">
      <h3 className="mb-3 font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-500">{empty}</p>
      ) : (
        <ul className="space-y-1.5 text-sm">
          {rows.map((row) => (
            <li key={row.key} className="flex items-center justify-between gap-3 rounded bg-gray-50 px-3 py-2">
              <span className="min-w-0 truncate" title={row.label}>
                {row.label}
              </span>
              <span className="shrink-0 text-right">
                <span className="font-medium">{row.value}</span>
                {row.detail && <span className="ml-1 text-xs text-gray-500">{row.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AnalyticsDashboard({ articleTitles, refreshKey }: Props) {
  const [days, setDays] = useState<DashboardRange>(30);
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`/api/admin/analytics?days=${days}`, { credentials: "include" });
        if (!res.ok) {
          throw new Error((await res.text()) || "Failed to load analytics");
        }
        const dashboard = (await res.json()) as Dashboard;
        if (!cancelled) setData(dashboard);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load analytics");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [days, refreshKey]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Overview</h2>
          <p className="text-xs text-gray-500">Human traffic only. Bots and crawlers are excluded at collection time.</p>
        </div>
        <div className="flex gap-1 rounded border border-gray-300 p-0.5 text-sm" role="group" aria-label="Date range">
          {RANGES.map((range) => (
            <button
              key={range}
              className={`rounded px-3 py-1 ${days === range ? "bg-blue-600 text-white" : "hover:bg-gray-100"}`}
              onClick={() => setDays(range)}
              type="button"
              aria-pressed={days === range}
            >
              {range}d
            </button>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {!data && loading && <p className="text-sm text-gray-500">Loading analytics...</p>}

      {data && (
        <div className={`space-y-4 ${loading ? "opacity-60" : ""}`}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Visitors" value={data.totals.visitors} />
            <StatCard label="Sessions" value={data.totals.sessions} hint={`${data.totals.pagesPerSession} pages / session`} />
            <StatCard label="Page views" value={data.totals.pageViews} />
            <StatCard label="Resume downloads" value={data.totals.resumeDownloads} />
            <StatCard label="GitHub clicks" value={data.totals.githubClicks} />
            <StatCard label="Demo clicks" value={data.totals.demoClicks} />
            <StatCard label="Contact submissions" value={data.totals.contactSubmissions} />
            <StatCard label="Contact conversion" value={`${data.totals.contactConversionRate}%`} hint="of sessions" />
          </div>

          <ActivityChart daily={data.daily} />

          <div className="grid gap-4 md:grid-cols-2">
            <RankedList
              title="Top pages"
              empty="No page views in this range."
              rows={data.topPages.map((row) => ({
                key: row.page,
                label: row.page,
                value: row.views,
                detail: `(${row.visitors} visitors)`,
              }))}
            />
            <RankedList
              title="Top blog articles"
              empty="No article views in this range."
              rows={data.topArticles.map((row) => ({
                key: row.slug,
                label: articleTitles[row.slug] || row.slug,
                value: row.views,
                detail: `(${row.visitors} visitors)`,
              }))}
            />
            <RankedList
              title="Traffic sources"
              empty="No sessions in this range."
              rows={data.sources.map((row) => ({
                key: row.source,
                label: row.source,
                value: row.sessions,
                detail: `sessions · ${row.pageViews} views`,
              }))}
            />
            <RankedList
              title="GitHub & demo clicks"
              empty="No outbound project clicks in this range."
              rows={data.outboundClicks.map((row) => ({
                key: `${row.kind}:${row.label}`,
                label: `${row.kind === "github" ? "GitHub" : "Demo"} · ${row.label.replace(/^https?:\/\//, "")}`,
                value: row.count,
              }))}
            />
          </div>

          <div className="rounded-lg border border-gray-300 p-4">
            <h3 className="mb-1 font-semibold">Recent visit paths</h3>
            <p className="mb-3 text-xs text-gray-500">Pages explored per session, most recent first.</p>
            {data.sessions.length === 0 ? (
              <p className="text-sm text-gray-500">No sessions in this range.</p>
            ) : (
              <ul className="divide-y divide-gray-200 text-sm">
                {data.sessions.map((session) => (
                  <li key={`${session.sessionId}-${session.startedAt}`} className="py-2">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                      <span>{new Date(session.startedAt).toLocaleString()}</span>
                      <span className="capitalize">{session.source}</span>
                      <span>{formatDuration(session.durationSeconds)}</span>
                      {session.converted && (
                        <span className="rounded bg-green-100 px-1.5 py-0.5 text-green-700">contacted</span>
                      )}
                    </div>
                    <p className="mt-1 break-words">{session.pages.join(" → ")}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
