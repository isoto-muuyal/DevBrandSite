import { type ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { type Article } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import AnalyticsDashboard from "@/components/admin/analytics-dashboard";
import ContentEditor from "@/components/admin/content-editor";

type AnalyticsEvent = {
  type: "visit" | "interaction" | "download" | "contact";
  visitorId: string;
  sessionId?: string;
  location: string;
  page: string;
  target?: string;
  timestamp: string;
  referrer?: string;
  source?: string;
};

type TargetCount = {
  target: string;
  count: number;
};

type SourceStat = {
  source: string;
  visits: number;
  interactions: number;
  downloads: number;
  conversionRate: number;
};

type FilterMode = "day" | "week" | "month" | "range";

type Report = {
  uniqueVisits: number;
  totalVisits: number;
  totalInteractions: number;
  resumeDownloads: number;
  topTargets: TargetCount[];
  events: AnalyticsEvent[];
  files: {
    uniqueCountFile: string;
    visitLogFile: string;
  };
};

type ResumeInfo = {
  filename: string;
  updatedAt: string;
  size: number;
};

type EditableEntry = Pick<
  Article,
  "id" | "projectId" | "title" | "slug" | "status" | "excerpt" | "content" | "publishedDate" | "imageUrl" | "deployedUrl" | "githubUrl"
>;

function getDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getWeekKey(date: Date): string {
  const day = (date.getUTCDay() + 6) % 7; // Monday = 0
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - day);
  return getDayKey(monday);
}

function getMonthKey(date: Date): string {
  return date.toISOString().slice(0, 7);
}

function getFilterRange(
  mode: FilterMode,
  day: string,
  week: string,
  month: string,
  rangeStart: string,
  rangeEnd: string,
): { start: Date; end: Date } {
  if (mode === "day") {
    const start = new Date(`${day}T00:00:00.000Z`);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    return { start, end };
  }

  if (mode === "week") {
    const start = new Date(`${week}T00:00:00.000Z`);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 7);
    return { start, end };
  }

  if (mode === "month") {
    const start = new Date(`${month}-01T00:00:00.000Z`);
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);
    return { start, end };
  }

  const start = new Date(`${rangeStart}T00:00:00.000Z`);
  const end = new Date(`${rangeEnd}T00:00:00.000Z`);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
}

function toEditableEntry(article: Article): EditableEntry {
  return {
    id: article.id,
    projectId: article.projectId,
    title: article.title,
    slug: article.slug,
    status: article.status,
    excerpt: article.excerpt,
    content: article.content,
    publishedDate: article.publishedDate,
    imageUrl: article.imageUrl || "",
    deployedUrl: article.deployedUrl || "",
    githubUrl: article.githubUrl || "",
  };
}

export default function AdminPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [entries, setEntries] = useState<Article[]>([]);
  const [resume, setResume] = useState<ResumeInfo | null>(null);
  const [selectedEntryId, setSelectedEntryId] = useState<string>("");
  const [draft, setDraft] = useState<EditableEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingCoverImage, setUploadingCoverImage] = useState(false);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [activeTab, setActiveTab] = useState<"analytics" | "content" | "blog" | "resume">("analytics");
  const [dashboardRefreshKey, setDashboardRefreshKey] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [currentPage, setCurrentPage] = useState(1);
  const [chartGranularity, setChartGranularity] = useState<"day" | "week">("day");
  const [filterMode, setFilterMode] = useState<FilterMode>("day");
  const [filterDay, setFilterDay] = useState(() => getDayKey(new Date()));
  const [filterWeek, setFilterWeek] = useState(() => getWeekKey(new Date()));
  const [filterMonth, setFilterMonth] = useState(() => getMonthKey(new Date()));
  const [rangeStart, setRangeStart] = useState(() => getDayKey(new Date()));
  const [rangeEnd, setRangeEnd] = useState(() => getDayKey(new Date()));
  const contentTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const selectedEntry = useMemo(
    () => entries.find((entry) => entry.id === selectedEntryId) || null,
    [entries, selectedEntryId],
  );

  const articleTitles = useMemo(
    () => Object.fromEntries(entries.map((entry) => [entry.slug, entry.title])),
    [entries],
  );

  const events = report?.events || [];
  const totalPages = Math.max(1, Math.ceil(events.length / pageSize));
  const paginatedEvents = useMemo(
    () => events.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [events, currentPage, pageSize],
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [pageSize, report]);

  const filterRange = useMemo(
    () => getFilterRange(filterMode, filterDay, filterWeek, filterMonth, rangeStart, rangeEnd),
    [filterMode, filterDay, filterWeek, filterMonth, rangeStart, rangeEnd],
  );

  const filteredEvents = useMemo(
    () =>
      events.filter((event) => {
        const date = new Date(event.timestamp);
        return !Number.isNaN(date.getTime()) && date >= filterRange.start && date < filterRange.end;
      }),
    [events, filterRange],
  );

  const filteredStats = useMemo(() => {
    const visits = filteredEvents.filter((event) => event.type === "visit");
    return {
      uniqueVisits: new Set(visits.map((event) => event.visitorId)).size,
      totalVisits: visits.length,
      totalInteractions: filteredEvents.filter((event) => event.type === "interaction").length,
      resumeDownloads: filteredEvents.filter(
        (event) => event.type === "download" && event.target === "resume-download",
      ).length,
    };
  }, [filteredEvents]);

  const filteredTopTargets = useMemo(() => {
    const counts = new Map<string, number>();
    for (const event of filteredEvents) {
      if (!event.target) continue;
      counts.set(event.target, (counts.get(event.target) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([target, count]) => ({ target, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20);
  }, [filteredEvents]);

  const sourceStats = useMemo<SourceStat[]>(() => {
    const bySource = new Map<string, { visits: number; interactions: number; downloads: number }>();
    for (const event of filteredEvents) {
      const source = event.source || "direct";
      if (!bySource.has(source)) {
        bySource.set(source, { visits: 0, interactions: 0, downloads: 0 });
      }
      const row = bySource.get(source)!;
      if (event.type === "visit") row.visits += 1;
      else if (event.type === "interaction") row.interactions += 1;
      else if (event.type === "download") row.downloads += 1;
    }

    return Array.from(bySource.entries())
      .map(([source, row]) => ({
        source,
        ...row,
        conversionRate: row.visits > 0 ? ((row.interactions + row.downloads) / row.visits) * 100 : 0,
      }))
      .sort((a, b) => b.visits - a.visits);
  }, [filteredEvents]);

  const chartData = useMemo(() => {
    const getKey = chartGranularity === "day" ? getDayKey : getWeekKey;
    const buckets = new Map<
      string,
      { uniqueIps: Set<string>; pageVisits: number; clicks: number; downloads: number }
    >();

    for (const event of filteredEvents) {
      const date = new Date(event.timestamp);
      if (Number.isNaN(date.getTime())) continue;

      const key = getKey(date);
      if (!buckets.has(key)) {
        buckets.set(key, { uniqueIps: new Set(), pageVisits: 0, clicks: 0, downloads: 0 });
      }
      const bucket = buckets.get(key)!;

      if (event.type === "visit") {
        bucket.uniqueIps.add(event.visitorId);
        bucket.pageVisits += 1;
      } else if (event.type === "interaction") {
        bucket.clicks += 1;
      } else if (event.type === "download") {
        bucket.downloads += 1;
      }
    }

    return Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, bucket]) => ({
        date: key,
        "Unique Visits": bucket.uniqueIps.size,
        "Page Visits": bucket.pageVisits,
        Clicks: bucket.clicks,
        Downloads: bucket.downloads,
      }));
  }, [filteredEvents, chartGranularity]);

  const onExportCsv = () => {
    if (events.length === 0) {
      return;
    }

    const headers = ["Timestamp", "Type", "Page/Target", "Visitor", "Session", "Country", "Source"];
    const escapeCsvValue = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const rows = events.map((event) =>
      [
        event.timestamp,
        event.type,
        event.page,
        event.visitorId,
        event.sessionId || "",
        event.location,
        event.source || "direct",
      ]
        .map(escapeCsvValue)
        .join(","),
    );
    const csvContent = [headers.join(","), ...rows].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `analytics-export-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const loadAdminData = async () => {
    setLoading(true);
    setError("");

    try {
      const reportRes = await fetch("/api/admin/report", { credentials: "include" });
      if (reportRes.status === 401) {
        setReport(null);
        setEntries([]);
        setSelectedEntryId("");
        setDraft(null);
        return;
      }
      if (!reportRes.ok) {
        const message = await reportRes.text();
        throw new Error(message || "Failed to load admin report");
      }

      const entriesRes = await fetch("/api/admin/blog-entries", { credentials: "include" });
      if (!entriesRes.ok) {
        const message = await entriesRes.text();
        throw new Error(message || "Failed to load blog entries");
      }

      const resumeRes = await fetch("/api/admin/resume", { credentials: "include" });
      if (!resumeRes.ok) {
        const message = await resumeRes.text();
        throw new Error(message || "Failed to load resume info");
      }

      const reportData = (await reportRes.json()) as Report;
      const entryData = (await entriesRes.json()) as Article[];
      const resumeData = (await resumeRes.json()) as { resume: ResumeInfo | null };

      setReport(reportData);
      setEntries(entryData);
      setResume(resumeData.resume);
      if (entryData.length > 0) {
        setSelectedEntryId((current) =>
          current && entryData.some((entry) => entry.id === current) ? current : entryData[0].id,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin page");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAdminData();
  }, []);

  useEffect(() => {
    if (selectedEntry) {
      setDraft(toEditableEntry(selectedEntry));
    }
  }, [selectedEntry]);

  const onLogin = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      await apiRequest("POST", "/api/admin/login", { username, password });
      setUsername("");
      setPassword("");
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    }
  };

  const onLogout = async () => {
    await apiRequest("POST", "/api/admin/logout");
    setReport(null);
    setEntries([]);
    setResume(null);
    setSelectedEntryId("");
    setDraft(null);
    setSaveMessage("");
  };

  const onSaveEntry = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft) {
      return;
    }

    setSaving(true);
    setSaveMessage("");
    setError("");

    try {
      const response = await apiRequest("PUT", `/api/admin/blog-entries/${draft.id}`, {
        projectId: draft.projectId,
        title: draft.title,
        slug: draft.slug,
        status: draft.status,
        excerpt: draft.excerpt,
        content: draft.content,
        tags: [],
        publishedDate: draft.publishedDate,
        readTime: "1 min read",
        imageUrl: draft.imageUrl,
        deployedUrl: draft.deployedUrl,
        githubUrl: draft.githubUrl,
      });

      const updated = (await response.json()) as Article;
      setEntries((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
      setSelectedEntryId(updated.id);
      setDraft(toEditableEntry(updated));
      setSaveMessage("Blog entry saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save blog entry");
    } finally {
      setSaving(false);
    }
  };

  const onAddEntry = async () => {
    setSaving(true);
    setSaveMessage("");
    setError("");

    try {
      const timestamp = new Date().toISOString().slice(0, 10);
      const response = await apiRequest("POST", "/api/admin/blog-entries", {
        projectId: "",
        title: "New Blog Entry",
        slug: `new-blog-entry-${Date.now()}`,
        status: "unpublished",
        excerpt: "Add a short summary for this blog entry.",
        content: "Write the full article here.",
        tags: [],
        publishedDate: timestamp,
        readTime: "1 min read",
        imageUrl: "",
        deployedUrl: "",
        githubUrl: "",
      });

      const created = (await response.json()) as Article;
      setEntries((current) => [created, ...current]);
      setSelectedEntryId(created.id);
      setDraft(toEditableEntry(created));
      setActiveTab("blog");
      setSaveMessage("New blog entry created.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create blog entry");
    } finally {
      setSaving(false);
    }
  };

  const onUploadImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !draft) {
      return;
    }

    setUploadingImage(true);
    setSaveMessage("");
    setError("");

    try {
      const formData = new FormData();
      formData.append("image", file);

      const response = await fetch("/api/admin/blog-images", {
        method: "POST",
        body: formData,
        credentials: "include",
      });

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to upload image");
      }

      const data = (await response.json()) as { path: string; alt: string };
      const imageMarkup = `![${data.alt}](${data.path})`;
      const textarea = contentTextareaRef.current;

      if (textarea) {
        const start = textarea.selectionStart ?? draft.content.length;
        const end = textarea.selectionEnd ?? draft.content.length;
        const prefix = draft.content.slice(0, start);
        const suffix = draft.content.slice(end);
        const separatorBefore = prefix.endsWith("\n") || prefix.length === 0 ? "" : "\n\n";
        const separatorAfter = suffix.startsWith("\n") || suffix.length === 0 ? "" : "\n\n";
        const nextContent = `${prefix}${separatorBefore}${imageMarkup}${separatorAfter}${suffix}`;
        setDraft({ ...draft, content: nextContent });
      } else {
        setDraft({ ...draft, content: `${draft.content}\n\n${imageMarkup}`.trim() });
      }

      setSaveMessage("Image uploaded and inserted into the body.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload image");
    } finally {
      event.target.value = "";
      setUploadingImage(false);
    }
  };

  const onUploadCoverImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !draft) {
      return;
    }

    setUploadingCoverImage(true);
    setSaveMessage("");
    setError("");

    try {
      const formData = new FormData();
      formData.append("image", file);

      const response = await fetch("/api/admin/blog-images", {
        method: "POST",
        body: formData,
        credentials: "include",
      });

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to upload cover image");
      }

      const data = (await response.json()) as { path: string };
      setDraft({ ...draft, imageUrl: data.path });
      setSaveMessage("Cover image uploaded.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload cover image");
    } finally {
      event.target.value = "";
      setUploadingCoverImage(false);
    }
  };

  const onUploadResume = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setUploadingResume(true);
    setSaveMessage("");
    setError("");

    try {
      const formData = new FormData();
      formData.append("resume", file);

      const response = await fetch("/api/admin/resume", {
        method: "POST",
        body: formData,
        credentials: "include",
      });

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to upload resume");
      }

      const data = (await response.json()) as { resume: ResumeInfo };
      setResume(data.resume);
      setActiveTab("resume");
      setSaveMessage("Resume uploaded and replaced.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload resume");
    } finally {
      event.target.value = "";
      setUploadingResume(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white p-6 text-gray-900">
        <div className="mx-auto max-w-6xl">Loading admin page...</div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="min-h-screen bg-white p-6 text-gray-900">
        <div className="mx-auto max-w-md rounded-lg border border-gray-300 p-6 shadow-sm">
          <h1 className="mb-4 text-2xl font-semibold">Admin Login</h1>
          <form className="space-y-3" onSubmit={onLogin} data-analytics-ignore="true">
            <input
              className="w-full rounded border border-gray-300 px-3 py-2"
              type="text"
              placeholder="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
            <input
              className="w-full rounded border border-gray-300 px-3 py-2"
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              className="w-full rounded bg-blue-600 px-3 py-2 font-medium text-white hover:bg-blue-700"
              type="submit"
            >
              Sign in
            </button>
          </form>
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white p-6 text-gray-900" data-analytics-ignore="true">
      <div className="mx-auto max-w-7xl space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-semibold">Admin</h1>
            <p className="text-sm text-gray-500">Analytics, front page content, blog entries, and resume uploads</p>
          </div>
          <div className="flex gap-2">
            {activeTab === "blog" && (
              <button
                className="rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
                onClick={() => void onAddEntry()}
                type="button"
              >
                Add Blog Entry
              </button>
            )}
            <button
              className="rounded border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100"
              onClick={() => {
                setDashboardRefreshKey((key) => key + 1);
                void loadAdminData();
              }}
              type="button"
            >
              Refresh
            </button>
            <button
              className="rounded border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100"
              onClick={onLogout}
              type="button"
            >
              Logout
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              activeTab === "analytics" ? "bg-blue-600 text-white" : "border border-gray-300 hover:bg-gray-100"
            }`}
            onClick={() => setActiveTab("analytics")}
            type="button"
          >
            Analytics
          </button>
          <button
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              activeTab === "content" ? "bg-blue-600 text-white" : "border border-gray-300 hover:bg-gray-100"
            }`}
            onClick={() => setActiveTab("content")}
            type="button"
          >
            Front Page
          </button>
          <button
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              activeTab === "blog" ? "bg-blue-600 text-white" : "border border-gray-300 hover:bg-gray-100"
            }`}
            onClick={() => setActiveTab("blog")}
            type="button"
          >
            Blog Entries
          </button>
          <button
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              activeTab === "resume" ? "bg-blue-600 text-white" : "border border-gray-300 hover:bg-gray-100"
            }`}
            onClick={() => setActiveTab("resume")}
            type="button"
          >
            Resumes
          </button>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
        {saveMessage && <p className="text-sm text-green-600">{saveMessage}</p>}

        {activeTab === "analytics" ? (
          <>
            <AnalyticsDashboard articleTitles={articleTitles} refreshKey={dashboardRefreshKey} />

            <div className="border-t border-gray-200 pt-4">
              <h2 className="text-xl font-semibold">Event explorer</h2>
              <p className="text-xs text-gray-500">Raw events with custom date filters and CSV export.</p>
            </div>

            <div className="rounded-lg border border-gray-300 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex gap-1 rounded border border-gray-300 p-0.5 text-sm">
                  {(["day", "week", "month", "range"] as const).map((mode) => (
                    <button
                      key={mode}
                      className={`rounded px-3 py-1 capitalize ${
                        filterMode === mode ? "bg-blue-600 text-white" : "hover:bg-gray-100"
                      }`}
                      onClick={() => setFilterMode(mode)}
                      type="button"
                    >
                      {mode}
                    </button>
                  ))}
                </div>

                {filterMode === "day" && (
                  <input
                    className="rounded border border-gray-300 px-2 py-1 text-sm"
                    type="date"
                    value={filterDay}
                    onChange={(e) => setFilterDay(e.target.value)}
                  />
                )}
                {filterMode === "week" && (
                  <input
                    className="rounded border border-gray-300 px-2 py-1 text-sm"
                    type="date"
                    value={filterWeek}
                    onChange={(e) => {
                      const picked = new Date(`${e.target.value}T00:00:00.000Z`);
                      if (!Number.isNaN(picked.getTime())) {
                        setFilterWeek(getWeekKey(picked));
                      }
                    }}
                  />
                )}
                {filterMode === "month" && (
                  <input
                    className="rounded border border-gray-300 px-2 py-1 text-sm"
                    type="month"
                    value={filterMonth}
                    onChange={(e) => setFilterMonth(e.target.value)}
                  />
                )}
                {filterMode === "range" && (
                  <div className="flex items-center gap-2 text-sm">
                    <input
                      className="rounded border border-gray-300 px-2 py-1"
                      type="date"
                      value={rangeStart}
                      onChange={(e) => setRangeStart(e.target.value)}
                    />
                    <span className="text-gray-500">to</span>
                    <input
                      className="rounded border border-gray-300 px-2 py-1"
                      type="date"
                      value={rangeEnd}
                      onChange={(e) => setRangeEnd(e.target.value)}
                    />
                  </div>
                )}

                <p className="text-sm text-gray-500">
                  {filterRange.start.toISOString().slice(0, 10)} to{" "}
                  {new Date(filterRange.end.getTime() - 1).toISOString().slice(0, 10)}
                </p>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-4">
              <div className="rounded-lg border border-gray-300 p-4">
                <p className="text-sm text-gray-500">Unique Visits</p>
                <p className="text-2xl font-semibold">{filteredStats.uniqueVisits}</p>
              </div>
              <div className="rounded-lg border border-gray-300 p-4">
                <p className="text-sm text-gray-500">Page Visits</p>
                <p className="text-2xl font-semibold">{filteredStats.totalVisits}</p>
              </div>
              <div className="rounded-lg border border-gray-300 p-4">
                <p className="text-sm text-gray-500">Button/Link Clicks</p>
                <p className="text-2xl font-semibold">{filteredStats.totalInteractions}</p>
              </div>
              <div className="rounded-lg border border-gray-300 p-4">
                <p className="text-sm text-gray-500">CV Downloads</p>
                <p className="text-2xl font-semibold">{filteredStats.resumeDownloads}</p>
              </div>
            </div>

            <div className="rounded-lg border border-gray-300 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-lg font-semibold">Activity Over Time</h2>
                <div className="flex gap-1 rounded border border-gray-300 p-0.5 text-sm">
                  <button
                    className={`rounded px-3 py-1 ${chartGranularity === "day" ? "bg-blue-600 text-white" : "hover:bg-gray-100"}`}
                    onClick={() => setChartGranularity("day")}
                    type="button"
                  >
                    Day
                  </button>
                  <button
                    className={`rounded px-3 py-1 ${chartGranularity === "week" ? "bg-blue-600 text-white" : "hover:bg-gray-100"}`}
                    onClick={() => setChartGranularity("week")}
                    type="button"
                  >
                    Week
                  </button>
                </div>
              </div>
              {chartData.length === 0 ? (
                <p className="text-sm text-gray-500">No events yet.</p>
              ) : (
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="Unique Visits" stroke="#2563eb" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="Page Visits" stroke="#16a34a" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="Clicks" stroke="#d97706" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="Downloads" stroke="#dc2626" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>

            <div className="rounded-lg border border-gray-300 p-4">
              <h2 className="mb-3 text-lg font-semibold">Traffic Sources &amp; Conversion</h2>
              {sourceStats.length === 0 ? (
                <p className="text-sm text-gray-500">No visit data for this period.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-300 text-sm">
                    <thead className="bg-gray-100">
                      <tr>
                        <th className="px-3 py-2 text-left">Source</th>
                        <th className="px-3 py-2 text-right">Visits</th>
                        <th className="px-3 py-2 text-right">Clicks</th>
                        <th className="px-3 py-2 text-right">CV Downloads</th>
                        <th className="px-3 py-2 text-right">Conversion</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {sourceStats.map((row) => (
                        <tr key={row.source}>
                          <td className="px-3 py-2 capitalize">{row.source}</td>
                          <td className="px-3 py-2 text-right">{row.visits}</td>
                          <td className="px-3 py-2 text-right">{row.interactions}</td>
                          <td className="px-3 py-2 text-right">{row.downloads}</td>
                          <td className="px-3 py-2 text-right">{row.conversionRate.toFixed(1)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-2 text-xs text-gray-500">
                Conversion = (clicks + CV downloads) / visits for that source. Sources tag by referrer domain or
                a <code>?utm_source=</code> link param; direct means no referrer (bookmark, typed URL, or same-site nav).
              </p>
            </div>

            <div className="grid gap-4 lg:grid-cols-[1.1fr,1.9fr]">
              <div className="space-y-4">
                <div className="rounded-lg border border-gray-300 p-4 text-sm">
                  <p>
                    <strong>Counter file:</strong> {report.files.uniqueCountFile}
                  </p>
                  <p>
                    <strong>Event log file:</strong> {report.files.visitLogFile}
                  </p>
                </div>

                <div className="rounded-lg border border-gray-300 p-4">
                  <h2 className="mb-3 text-lg font-semibold">Top Clicked Targets</h2>
                  <div className="space-y-2 text-sm">
                    {filteredTopTargets.length === 0 ? (
                      <p className="text-gray-500">No interaction data yet.</p>
                    ) : (
                      filteredTopTargets.map((item) => (
                        <div key={item.target} className="flex items-center justify-between rounded bg-gray-50 px-3 py-2">
                          <span className="truncate pr-3">{item.target}</span>
                          <span className="font-medium">{item.count}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <label className="flex items-center gap-2 text-sm">
                    <span className="text-gray-600">Rows per page</span>
                    <select
                      className="rounded border border-gray-300 px-2 py-1"
                      value={pageSize}
                      onChange={(e) => setPageSize(Number(e.target.value))}
                    >
                      <option value={20}>20</option>
                      <option value={30}>30</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                    </select>
                  </label>
                  <button
                    className="rounded border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
                    onClick={onExportCsv}
                    disabled={events.length === 0}
                    type="button"
                  >
                    Export CSV
                  </button>
                </div>

                <div className="overflow-x-auto rounded-lg border border-gray-300">
                  <table className="min-w-full divide-y divide-gray-300 text-sm">
                    <thead className="bg-gray-100">
                      <tr>
                        <th className="px-3 py-2 text-left">Timestamp</th>
                        <th className="px-3 py-2 text-left">Type</th>
                        <th className="px-3 py-2 text-left">Page / Target</th>
                        <th className="px-3 py-2 text-left">Visitor</th>
                        <th className="px-3 py-2 text-left">Country</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {paginatedEvents.map((analyticsEvent, index) => (
                        <tr key={`${analyticsEvent.timestamp}-${analyticsEvent.visitorId}-${index}`}>
                          <td className="whitespace-nowrap px-3 py-2">{analyticsEvent.timestamp}</td>
                          <td className="px-3 py-2 capitalize">{analyticsEvent.type}</td>
                          <td className="px-3 py-2">{analyticsEvent.page}</td>
                          <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{analyticsEvent.visitorId}</td>
                          <td className="px-3 py-2">{analyticsEvent.location}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-gray-500">
                    {events.length === 0
                      ? "No events yet."
                      : `Showing ${(currentPage - 1) * pageSize + 1}-${Math.min(currentPage * pageSize, events.length)} of ${events.length}`}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      className="rounded border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
                      onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                      disabled={currentPage <= 1}
                      type="button"
                    >
                      Previous
                    </button>
                    <span className="text-sm text-gray-600">
                      Page {currentPage} of {totalPages}
                    </span>
                    <button
                      className="rounded border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
                      onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                      disabled={currentPage >= totalPages}
                      type="button"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : activeTab === "content" ? (
          <ContentEditor />
        ) : activeTab === "blog" ? (
          <div className="grid gap-4 lg:grid-cols-[320px,1fr]">
            <div className="rounded-lg border border-gray-300">
              <div className="border-b border-gray-300 px-4 py-3">
                <h2 className="font-semibold">Entries</h2>
              </div>
              <div className="max-h-[70vh] overflow-y-auto">
                {entries.map((entry) => (
                  <button
                    key={entry.id}
                    className={`block w-full border-b border-gray-200 px-4 py-3 text-left last:border-b-0 ${
                      selectedEntryId === entry.id ? "bg-blue-50" : "hover:bg-gray-50"
                    }`}
                    onClick={() => {
                      setSelectedEntryId(entry.id);
                      setSaveMessage("");
                    }}
                    type="button"
                  >
                    <p className="font-medium">{entry.title}</p>
                    <p className="text-sm text-gray-500">{entry.slug}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-gray-300 p-6">
              {draft ? (
                <form className="space-y-4" onSubmit={onSaveEntry}>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-semibold">{draft.title || "Untitled Post"}</h2>
                      <p className="text-sm text-gray-500">{draft.slug}</p>
                    </div>
                    <label className="flex items-center gap-3 text-sm">
                      <span className="font-medium text-gray-600">
                        {draft.status === "published" ? "Published" : "Unpublished"}
                      </span>
                      <button
                        className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
                          draft.status === "published" ? "bg-green-600" : "bg-gray-300"
                        }`}
                        onClick={() =>
                          setDraft({
                            ...draft,
                            status: draft.status === "published" ? "unpublished" : "published",
                          })
                        }
                        type="button"
                      >
                        <span
                          className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                            draft.status === "published" ? "translate-x-6" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </label>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">Project ID</span>
                      <input
                        className="w-full rounded border border-gray-300 px-3 py-2 bg-gray-50"
                        value={draft.projectId}
                        readOnly
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">Published Date</span>
                      <input
                        className="w-full rounded border border-gray-300 px-3 py-2"
                        type="date"
                        value={draft.publishedDate}
                        onChange={(e) => setDraft({ ...draft, publishedDate: e.target.value })}
                      />
                    </label>
                  </div>

                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Title</span>
                    <input
                      className="w-full rounded border border-gray-300 px-3 py-2"
                      value={draft.title}
                      onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                      required
                    />
                  </label>

                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Slug</span>
                    <input
                      className="w-full rounded border border-gray-300 px-3 py-2"
                      value={draft.slug}
                      onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                      required
                    />
                  </label>

                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Excerpt</span>
                    <textarea
                      className="min-h-24 w-full rounded border border-gray-300 px-3 py-2"
                      value={draft.excerpt}
                      onChange={(e) => setDraft({ ...draft, excerpt: e.target.value })}
                      required
                    />
                  </label>

                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Body</span>
                    <textarea
                      ref={contentTextareaRef}
                      className="min-h-64 w-full rounded border border-gray-300 px-3 py-2"
                      value={draft.content}
                      onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                      required
                    />
                  </label>

                  <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-4 text-sm">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium">Inline images</p>
                        <p className="text-gray-500">
                          Upload diagrams to store them in `blog_entries/img` and insert them into the body where the cursor is.
                        </p>
                      </div>
                      <label className="inline-flex cursor-pointer items-center rounded border border-gray-300 bg-white px-3 py-2 hover:bg-gray-100">
                        <span>{uploadingImage ? "Uploading..." : "Upload Image"}</span>
                        <input
                          className="hidden"
                          type="file"
                          accept="image/*"
                          disabled={uploadingImage}
                          onChange={onUploadImage}
                        />
                      </label>
                    </div>
                    <p className="mt-2 text-gray-500">
                      Images use markdown syntax like `![diagram](/content/blog_entries/img/file.png)`.
                    </p>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">Deployed URL</span>
                      <input
                        className="w-full rounded border border-gray-300 px-3 py-2"
                        type="url"
                        value={draft.deployedUrl}
                        onChange={(e) => setDraft({ ...draft, deployedUrl: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">GitHub URL</span>
                      <input
                        className="w-full rounded border border-gray-300 px-3 py-2"
                        type="url"
                        value={draft.githubUrl}
                        onChange={(e) => setDraft({ ...draft, githubUrl: e.target.value })}
                      />
                    </label>
                  </div>

                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Image URL</span>
                    <input
                      className="w-full rounded border border-gray-300 px-3 py-2"
                      type="text"
                      value={draft.imageUrl}
                      onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
                    />
                  </label>
                  <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-4 text-sm">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium">Cover image upload</p>
                        <p className="text-gray-500">
                          Upload a local image to store it in `blog_entries/img` and fill the Image URL field automatically.
                        </p>
                      </div>
                      <label className="inline-flex cursor-pointer items-center rounded border border-gray-300 bg-white px-3 py-2 hover:bg-gray-100">
                        <span>{uploadingCoverImage ? "Uploading..." : "Upload Cover Image"}</span>
                        <input
                          className="hidden"
                          type="file"
                          accept="image/*"
                          disabled={uploadingCoverImage}
                          onChange={onUploadCoverImage}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      className="rounded bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70"
                      disabled={saving}
                      type="submit"
                    >
                      {saving ? "Saving..." : "Save Entry"}
                    </button>
                  </div>
                </form>
              ) : (
                <p className="text-sm text-gray-500">Select a blog entry to edit.</p>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-gray-300 p-6">
            <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
              <div className="space-y-2">
                <h2 className="text-lg font-semibold">Current Resume</h2>
                {resume ? (
                  <>
                    <p className="text-sm text-gray-700">
                      <strong>Filename:</strong> {resume.filename}
                    </p>
                    <p className="text-sm text-gray-700">
                      <strong>Updated:</strong> {resume.updatedAt}
                    </p>
                    <p className="text-sm text-gray-700">
                      <strong>Size:</strong> {Math.round(resume.size / 1024)} KB
                    </p>
                    <a
                      className="inline-flex rounded border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100"
                      href="/api/resume/download"
                    >
                      Download Current Resume
                    </a>
                  </>
                ) : (
                  <p className="text-sm text-gray-500">No resume is currently available.</p>
                )}
              </div>

              <div className="w-full max-w-md rounded-lg border border-dashed border-gray-300 bg-gray-50 p-4 text-sm">
                <p className="font-medium">Replace resume PDF</p>
                <p className="mt-1 text-gray-500">
                  Upload a PDF to replace the current public resume download.
                </p>
                <label className="mt-4 inline-flex cursor-pointer items-center rounded border border-gray-300 bg-white px-3 py-2 hover:bg-gray-100">
                  <span>{uploadingResume ? "Uploading..." : "Upload Resume PDF"}</span>
                  <input
                    className="hidden"
                    type="file"
                    accept="application/pdf,.pdf"
                    disabled={uploadingResume}
                    onChange={onUploadResume}
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
