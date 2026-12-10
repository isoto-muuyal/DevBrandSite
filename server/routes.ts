import type { Express, Request, Response } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { commentUpdateSchema, contactQuestionSchema, toPublicComments } from "@shared/comments";
import path from "path";
import fs from "fs";
import { ZodError } from "zod";
import { adminSecrets } from "./admin-secrets";
import {
  classifySource,
  getAnalyticsReport,
  getDashboard,
  getUniqueVisitCount,
  isBotUserAgent,
  parseDashboardRange,
  recordEvent,
  sanitizeSessionId,
} from "./analytics";
import { sendContactMessageWithMailerSend } from "./mailersend";
import { insertArticleSchema } from "@shared/schema";
import { siteContentSchema } from "@shared/site-content";
import multer from "multer";

function normalizeIp(ip: string) {
  if (ip.startsWith("::ffff:")) {
    return ip.slice(7);
  }
  return ip;
}

function getClientIp(req: Request): string {
  const candidates = [
    req.headers["cf-connecting-ip"],
    req.headers["true-client-ip"],
    req.headers["x-real-ip"],
    req.headers["x-client-ip"],
    req.headers["x-forwarded-for"],
    req.ip,
    req.socket.remoteAddress,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return normalizeIp(candidate.split(",")[0].trim());
    }
    if (Array.isArray(candidate) && candidate.length > 0) {
      return normalizeIp(candidate[0]);
    }
  }

  return "unknown";
}

// Country only: finer-grained location is unnecessary for aggregate analytics.
function getLocationFromHeaders(req: Request): string {
  const country =
    req.headers["cf-ipcountry"] ||
    req.headers["x-vercel-ip-country"] ||
    req.headers["cloudfront-viewer-country"] ||
    req.headers["x-appengine-country"];

  return typeof country === "string" && country.trim() ? country.trim() : "unknown";
}

function isBotRequest(req: Request): boolean {
  const userAgent = req.headers["user-agent"];
  return isBotUserAgent(typeof userAgent === "string" ? userAgent : undefined);
}

function requireAdmin(req: Request, res: Response): boolean {
  if ((req.session as any)?.isAdmin) {
    return true;
  }

  res.status(401).json({ message: "Unauthorized" });
  return false;
}

function getTrafficSource(req: Request, params: Record<string, unknown>) {
  const referrer = typeof params.referrer === "string" ? params.referrer.trim() : "";
  const utmSource = typeof params.utmSource === "string" ? params.utmSource.trim() : "";
  const source = classifySource(referrer, utmSource, req.headers.host);

  return { referrer, source };
}

function buildBaseEvent(req: Request, page: string, params: Record<string, unknown> = {}) {
  return {
    ip: getClientIp(req),
    sessionId: sanitizeSessionId(params.sessionId),
    location: getLocationFromHeaders(req),
    page,
    timestamp: new Date().toISOString(),
    ...getTrafficSource(req, params),
  };
}

// Contact form throttle: per client, in memory only (IPs are never persisted).
const CONTACT_LIMIT = 5;
const CONTACT_WINDOW_MS = 60 * 60 * 1000;
const contactAttempts = new Map<string, number[]>();

function isContactRateLimited(clientKey: string, now = Date.now()): boolean {
  const recent = (contactAttempts.get(clientKey) || []).filter((time) => now - time < CONTACT_WINDOW_MS);
  if (recent.length >= CONTACT_LIMIT) {
    contactAttempts.set(clientKey, recent);
    return true;
  }
  recent.push(now);
  contactAttempts.set(clientKey, recent);
  if (contactAttempts.size > 10_000) {
    contactAttempts.clear();
  }
  return false;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
      return;
    }

    cb(new Error("Only image uploads are allowed"));
  },
});

const resumeUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    const isPdf = file.mimetype === "application/pdf" || path.extname(file.originalname || "").toLowerCase() === ".pdf";
    if (isPdf) {
      cb(null, true);
      return;
    }

    cb(new Error("Only PDF uploads are allowed"));
  },
});

export async function registerRoutes(app: Express): Promise<Server> {
  app.get("/content/blog_entries/img/:filename", async (req, res) => {
    try {
      const image = await storage.getBlogImage(req.params.filename);
      if (!image) {
        return res.status(404).end();
      }

      res.setHeader("Content-Type", image.contentType);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.status(200).send(image.body);
    } catch {
      res.status(500).end();
    }
  });

  app.get("/api/health", (_req, res) => {
    res.status(200).json({
      status: "healthy",
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    });
  });

  app.post("/api/visit", (req, res) => {
    if (isBotRequest(req)) {
      return res.status(200).json({ isUnique: false, uniqueVisits: getUniqueVisitCount() });
    }

    const page = typeof req.body?.page === "string" && req.body.page.trim() ? req.body.page.trim() : "/";
    const result = recordEvent({
      ...buildBaseEvent(req, page, req.body || {}),
      type: "visit",
    });

    res.status(200).json(result);
  });

  app.post("/api/interaction", (req, res) => {
    if (isBotRequest(req)) {
      return res.status(200).json({ ok: true });
    }

    const page = typeof req.body?.page === "string" && req.body.page.trim() ? req.body.page.trim() : "/";
    const target = typeof req.body?.target === "string" && req.body.target.trim() ? req.body.target.trim().slice(0, 120) : "unknown-target";
    const href = typeof req.body?.href === "string" && /^https?:\/\//.test(req.body.href) ? req.body.href.slice(0, 300) : undefined;

    recordEvent({
      ...buildBaseEvent(req, `${page} :: ${target}`, req.body || {}),
      type: "interaction",
      target,
      href,
    });

    res.status(200).json({ ok: true });
  });

  app.get("/api/last-updated", async (_req, res) => {
    const filePath = path.resolve(process.cwd(), "dist", "last-updated.txt");
    try {
      const raw = (await fs.promises.readFile(filePath, "utf8")).trim();
      const parsed = new Date(raw);
      res.json({ lastUpdated: Number.isNaN(parsed.getTime()) ? null : parsed.toISOString() });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return res.json({ lastUpdated: null });
      }
      res.status(500).json({ lastUpdated: null });
    }
  });

  app.get("/api/visit/summary", (_req, res) => {
    res.json({ uniqueVisits: getUniqueVisitCount() });
  });

  app.post("/api/admin/login", (req, res) => {
    const { username, password } = req.body || {};

    if (username === adminSecrets.username && password === adminSecrets.password) {
      (req.session as any).isAdmin = true;
      return res.status(200).json({ message: "Login successful" });
    }

    res.status(401).json({ message: "Invalid username or password" });
  });

  app.post("/api/admin/logout", (req, res) => {
    req.session.destroy(() => {
      res.status(200).json({ message: "Logged out" });
    });
  });

  app.get("/api/admin/report", (req, res) => {
    if (!requireAdmin(req, res)) {
      return;
    }

    res.status(200).json(getAnalyticsReport());
  });

  app.get("/api/admin/analytics", (req, res) => {
    if (!requireAdmin(req, res)) {
      return;
    }

    try {
      res.status(200).json(getDashboard(parseDashboardRange(req.query.days)));
    } catch (error) {
      console.error("Failed to build analytics dashboard:", error);
      res.status(500).json({ message: "Failed to build analytics dashboard" });
    }
  });

  app.get("/api/site-content", async (_req, res) => {
    try {
      const content = await storage.getSiteContent();
      res.setHeader("Cache-Control", "no-cache");
      res.status(200).json(content);
    } catch (error) {
      console.error("Failed to load site content:", error);
      res.status(500).json({ message: "Failed to load site content" });
    }
  });

  app.put("/api/admin/site-content", async (req, res) => {
    if (!requireAdmin(req, res)) {
      return;
    }

    try {
      const payload = siteContentSchema.parse(req.body);
      const saved = await storage.saveSiteContent(payload);
      res.status(200).json(saved);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ message: "Invalid site content payload" });
      }

      console.error("Failed to save site content:", error);
      res.status(500).json({ message: "Failed to save site content" });
    }
  });

  app.get("/api/admin/blog-entries", async (req, res) => {
    if (!requireAdmin(req, res)) {
      return;
    }

    try {
      const articles = await storage.getArticles();
      res.status(200).json(articles);
    } catch {
      res.status(500).json({ message: "Failed to load blog entries" });
    }
  });

  app.get("/api/admin/resume", async (req, res) => {
    if (!requireAdmin(req, res)) {
      return;
    }

    try {
      const resume = await storage.getResumeInfo();
      res.status(200).json({ resume });
    } catch {
      res.status(500).json({ message: "Failed to load resume info" });
    }
  });

  app.post(
    "/api/admin/blog-images",
    (req, res, next) => {
      if (!requireAdmin(req, res)) {
        return;
      }
      next();
    },
    upload.single("image"),
    async (req, res) => {
      if (!req.file) {
        return res.status(400).json({ message: "No image uploaded" });
      }

      try {
        const saved = await storage.saveBlogImage({
          buffer: req.file.buffer,
          mimeType: req.file.mimetype,
          originalName: req.file.originalname,
        });

        res.status(201).json(saved);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to upload image";
        res.status(500).json({ message });
      }
    },
  );

  app.post(
    "/api/admin/resume",
    (req, res, next) => {
      if (!requireAdmin(req, res)) {
        return;
      }
      next();
    },
    resumeUpload.single("resume"),
    async (req, res) => {
      if (!req.file) {
        return res.status(400).json({ message: "No resume uploaded" });
      }

      try {
        const saved = await storage.saveResume({
          buffer: req.file.buffer,
          mimeType: req.file.mimetype,
          originalName: req.file.originalname,
        });

        res.status(201).json({ resume: saved });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to upload resume";
        res.status(500).json({ message });
      }
    },
  );

  app.post("/api/admin/blog-entries", async (req, res) => {
    if (!requireAdmin(req, res)) {
      return;
    }

    try {
      const payload = insertArticleSchema.parse(req.body);
      const created = await storage.createArticle(payload);
      res.status(201).json(created);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ message: "Invalid blog entry payload" });
      }

      const message = error instanceof Error ? error.message : "Failed to create blog entry";
      res.status(400).json({ message });
    }
  });

  app.put("/api/admin/blog-entries/:id", async (req, res) => {
    if (!requireAdmin(req, res)) {
      return;
    }

    try {
      const payload = insertArticleSchema.parse(req.body);
      const updated = await storage.updateArticle(req.params.id, payload);

      if (!updated) {
        return res.status(404).json({ message: "Blog entry not found" });
      }

      res.status(200).json(updated);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ message: "Invalid blog entry payload" });
      }

      const message = error instanceof Error ? error.message : "Failed to update blog entry";
      res.status(400).json({ message });
    }
  });

  app.get("/api/projects", async (_req, res) => {
    try {
      const projects = await storage.getProjects();
      res.json(projects);
    } catch {
      res.status(500).json({ message: "Failed to fetch projects" });
    }
  });

  app.get("/api/projects/featured", async (_req, res) => {
    try {
      const projects = await storage.getFeaturedProjects();
      res.json(projects);
    } catch {
      res.status(500).json({ message: "Failed to fetch featured projects" });
    }
  });

  app.get("/api/projects/:id", async (req, res) => {
    try {
      const project = await storage.getProject(req.params.id);
      if (!project) {
        return res.status(404).json({ message: "Project not found" });
      }
      res.json(project);
    } catch {
      res.status(500).json({ message: "Failed to fetch project" });
    }
  });

  app.post("/api/contact", async (req, res) => {
    try {
      const question = contactQuestionSchema.parse(req.body);

      // Silently accept bots and honeypot hits so they get no signal to retry.
      if (question.website || isBotRequest(req)) {
        return res.status(201).json({ message: "Message sent successfully" });
      }

      if (isContactRateLimited(getClientIp(req))) {
        return res.status(429).json({ message: "Too many messages. Please try again later." });
      }

      const comment = await storage.createComment({
        message: question.message,
        ...(question.email ? { email: question.email } : {}),
        isPublic: question.isPublic,
      });

      // The question is already saved (visible in admin), so an email failure is logged, not surfaced.
      try {
        await sendContactMessageWithMailerSend(question);
      } catch (error) {
        console.error("Failed to email contact question:", error);
      }

      recordEvent({
        ...buildBaseEvent(req, "/ :: contact-submit", {
          ...req.query,
          sessionId: question.analyticsSessionId,
        }),
        type: "contact",
        target: "contact-submit",
      });

      res.status(201).json({ message: "Message sent successfully", id: comment.id, published: comment.isPublic });
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ message: "Invalid contact form data" });
      }

      console.error("Failed to process contact message:", error);
      res.status(500).json({ message: "Failed to send message" });
    }
  });

  app.get("/api/comments", async (_req, res) => {
    try {
      const comments = await storage.getComments();
      res.setHeader("Cache-Control", "no-cache");
      res.status(200).json(toPublicComments(comments));
    } catch (error) {
      console.error("Failed to load comments:", error);
      res.status(500).json({ message: "Failed to load comments" });
    }
  });

  app.get("/api/admin/comments", async (req, res) => {
    if (!requireAdmin(req, res)) {
      return;
    }

    try {
      const comments = await storage.getComments();
      res.status(200).json(comments.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    } catch (error) {
      console.error("Failed to load admin comments:", error);
      res.status(500).json({ message: "Failed to load comments" });
    }
  });

  app.patch("/api/admin/comments/:id", async (req, res) => {
    if (!requireAdmin(req, res)) {
      return;
    }

    try {
      const update = commentUpdateSchema.parse(req.body);
      const updated = await storage.updateComment(req.params.id, update);
      if (!updated) {
        return res.status(404).json({ message: "Comment not found" });
      }
      res.status(200).json(updated);
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({ message: "Invalid comment update" });
      }

      console.error("Failed to update comment:", error);
      res.status(500).json({ message: "Failed to update comment" });
    }
  });

  app.delete("/api/admin/comments/:id", async (req, res) => {
    if (!requireAdmin(req, res)) {
      return;
    }

    try {
      const deleted = await storage.deleteComment(req.params.id);
      if (!deleted) {
        return res.status(404).json({ message: "Comment not found" });
      }
      res.status(200).json({ ok: true });
    } catch (error) {
      console.error("Failed to delete comment:", error);
      res.status(500).json({ message: "Failed to delete comment" });
    }
  });

  app.get("/api/articles", async (_req, res) => {
    try {
      const articles = await storage.getPublishedArticles();
      res.json(articles);
    } catch {
      res.status(500).json({ message: "Failed to fetch articles" });
    }
  });

  app.get("/api/articles/:slug", async (req, res) => {
    try {
      const article = await storage.getPublishedArticle(req.params.slug);
      if (!article) {
        return res.status(404).json({ message: "Article not found" });
      }
      res.json(article);
    } catch {
      res.status(500).json({ message: "Failed to fetch article" });
    }
  });

  app.get("/api/resume/download", async (req, res) => {
    try {
      const resume = await storage.getResume();
      if (!resume) {
        res.status(404).json({ message: "Resume file not found" });
        return;
      }

      if (!isBotRequest(req)) {
        recordEvent({
          ...buildBaseEvent(req, "/contact :: resume-download", req.query || {}),
          type: "download",
          target: "resume-download",
        });
      }

      res.setHeader("Content-Type", resume.contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${resume.filename}"`);
      res.status(200).send(resume.body);
    } catch {
      res.status(500).json({ message: "Failed to download resume" });
    }
  });

  return createServer(app);
}
