import "./envLoad.js";
import express from "express";
import { getDatabaseUrlProblems, prismaErrorHint } from "./dbEnvCheck.js";
import cors from "cors";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "./db.js";
import { requireAuth, requireOrgScope, signToken } from "./auth.js";
import { indexEntity, listVectorsByOrg, searchVectorsByOrg } from "./lancedb.js";
import { encryptSecret, decryptSecret } from "./cryptoToken.js";
import { generateAssistantReply, hasOpenAIKey } from "./openaiClient.js";
import {
  validateClickUpToken,
  fetchClickUpTeams,
  fetchTeamTasks,
  mapClickUpStatus,
  mapClickUpPriority,
  dueDateFromClickUp,
} from "./clickup.js";

const app = express();
const PORT = Number(process.env.PORT || 8080);
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "http://localhost:5173";
const EXTRA_ORIGINS = (process.env.FRONTEND_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    const isLocalhost = /^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || /^http:\/\/localhost:\d+$/.test(origin);
    if (origin === FRONTEND_ORIGIN || EXTRA_ORIGINS.includes(origin) || isLocalhost) return callback(null, true);
    return callback(new Error("CORS not allowed"));
  },
}));
app.use(express.json({ limit: "2mb" }));

app.get("/", (_, res) => {
  res.json({
    service: "FlowInsight API",
    status: "ok",
    docs: {
      health: "/api/health",
      authSignup: "/api/auth/signup",
      authLogin: "/api/auth/login",
      dashboard: "/api/dashboard",
    },
  });
});

const signupSchema = z.object({
  orgName: z.string().min(2),
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  orgSlug: z.string().min(2),
});

app.get("/api/health", (_, res) => res.json({ ok: true }));

app.get("/api/health/db", async (_, res) => {
  const envIssues = getDatabaseUrlProblems();
  if (envIssues.length) {
    return res.status(503).json({ ok: false, envIssues, hint: envIssues[0] });
  }
  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.json({ ok: true, message: "PostgreSQL reachable" });
  } catch (e) {
    const hint = prismaErrorHint(e?.message);
    return res.status(503).json({
      ok: false,
      error: String(e?.message || e),
      hint: hint || "See Supabase Dashboard → Connect for the exact connection string.",
    });
  }
});

app.post("/api/auth/signup", async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { orgName, name, email, password } = parsed.data;
  let slug = orgName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!slug) slug = `org-${Date.now()}`;
  try {
    const existing = await prisma.organization.findUnique({ where: { slug } });
    if (existing) return res.status(409).json({ error: "Organization slug already exists" });
    const passwordHash = await bcrypt.hash(password, 10);
    const org = await prisma.organization.create({ data: { name: orgName, slug } });
    const user = await prisma.user.create({
      data: { orgId: org.id, name, email, passwordHash, role: "OWNER" },
    });
    const token = signToken(user);
    return res.status(201).json({ token, user: { id: user.id, name, email, role: user.role, orgId: org.id, orgName: org.name, orgSlug: org.slug } });
  } catch (e) {
    console.error("Signup error:", e);
    const envIssues = getDatabaseUrlProblems();
    const hint = prismaErrorHint(e?.message);
    const details = String(e?.message || e);
    return res.status(500).json({
      error: "Signup failed",
      details: process.env.NODE_ENV === "production" ? undefined : details,
      envIssues: envIssues.length ? envIssues : undefined,
      hint: hint || (envIssues[0] ?? undefined),
    });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { email, password, orgSlug } = parsed.data;
  const org = await prisma.organization.findUnique({ where: { slug: orgSlug } });
  if (!org) return res.status(401).json({ error: "Invalid credentials" });
  const user = await prisma.user.findUnique({ where: { orgId_email: { orgId: org.id, email } } });
  if (!user) return res.status(401).json({ error: "Invalid credentials" });
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return res.status(401).json({ error: "Invalid credentials" });
  const token = signToken(user);
  return res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role, orgId: org.id, orgName: org.name, orgSlug: org.slug } });
});

app.get("/api/me", requireAuth, requireOrgScope, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.auth.sub } });
  if (!user || user.orgId !== req.orgId) return res.status(401).json({ error: "Unauthorized" });
  const org = await prisma.organization.findUnique({ where: { id: req.orgId } });
  return res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role, orgId: user.orgId, orgName: org?.name, orgSlug: org?.slug } });
});

app.get("/api/dashboard", requireAuth, requireOrgScope, async (req, res) => {
  const [tasks, goals, files] = await Promise.all([
    prisma.task.findMany({ where: { orgId: req.orgId }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.goal.findMany({ where: { orgId: req.orgId }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.fileRecord.findMany({ where: { orgId: req.orgId }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  res.json({ tasks, goals, files });
});

const taskSchema = z.object({
  title: z.string().min(3),
  priority: z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]),
  deadline: z.string(),
  goal: z.string().optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "DONE"]).default("TODO"),
  reasoning: z.string().optional(),
});

app.get("/api/tasks", requireAuth, requireOrgScope, async (req, res) => {
  const tasks = await prisma.task.findMany({
    where: { orgId: req.orgId },
    orderBy: [{ priority: "desc" }, { deadline: "asc" }],
  });
  res.json({ tasks });
});

app.post("/api/tasks", requireAuth, requireOrgScope, async (req, res) => {
  const parsed = taskSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const task = await prisma.task.create({
    data: { ...parsed.data, deadline: new Date(parsed.data.deadline), orgId: req.orgId, createdById: req.auth.sub },
  });
  await indexEntity({ orgId: req.orgId, entityType: "task", entityId: task.id, text: task.title });
  res.status(201).json({ task });
});

app.get("/api/goals", requireAuth, requireOrgScope, async (req, res) => {
  const goals = await prisma.goal.findMany({ where: { orgId: req.orgId }, orderBy: { createdAt: "desc" } });
  res.json({ goals });
});

const goalSchema = z.object({
  title: z.string().min(2),
  period: z.string().min(2),
  progress: z.number().int().min(0).max(100).default(0),
});

app.post("/api/goals", requireAuth, requireOrgScope, async (req, res) => {
  const parsed = goalSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const goal = await prisma.goal.create({
    data: {
      orgId: req.orgId,
      title: parsed.data.title,
      period: parsed.data.period,
      progress: parsed.data.progress,
    },
  });
  await indexEntity({ orgId: req.orgId, entityType: "goal", entityId: goal.id, text: goal.title });
  res.status(201).json({ goal });
});

app.get("/api/files", requireAuth, requireOrgScope, async (req, res) => {
  const files = await prisma.fileRecord.findMany({ where: { orgId: req.orgId }, orderBy: { createdAt: "desc" } });
  res.json({ files });
});

const fileSchema = z.object({
  name: z.string().min(1),
  type: z.string().min(1),
  sizeBytes: z.number().int().nonnegative(),
});

// Note: This stores metadata only (no binary upload).
app.post("/api/files", requireAuth, requireOrgScope, async (req, res) => {
  const parsed = fileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const row = await prisma.fileRecord.create({
    data: {
      orgId: req.orgId,
      name: parsed.data.name,
      type: parsed.data.type,
      sizeBytes: parsed.data.sizeBytes,
    },
  });
  await indexEntity({ orgId: req.orgId, entityType: "file", entityId: row.id, text: row.name });
  return res.status(201).json({ file: row });
});

const chatSchema = z.object({ content: z.string().min(1) });
app.post("/api/chat", requireAuth, requireOrgScope, async (req, res) => {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const userMsg = await prisma.chatMessage.create({
    data: { orgId: req.orgId, userId: req.auth.sub, role: "user", content: parsed.data.content },
  });

  if (!hasOpenAIKey()) {
    return res.status(503).json({
      error: "AI chat is not configured",
      hint: "Set OPENAI_API_KEY in backend/.env, restart the backend, then try again.",
    });
  }

  try {
    const [org, tasks, goals, files, retrieved] = await Promise.all([
      prisma.organization.findUnique({ where: { id: req.orgId } }),
      prisma.task.findMany({
        where: { orgId: req.orgId },
        orderBy: [{ priority: "desc" }, { deadline: "asc" }],
        take: 8,
      }),
      prisma.goal.findMany({
        where: { orgId: req.orgId },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      prisma.fileRecord.findMany({
        where: { orgId: req.orgId },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      searchVectorsByOrg(req.orgId, parsed.data.content, 10),
    ]);

    const assistantText = await generateAssistantReply({
      orgName: org?.name,
      userName: req.auth?.name,
      userRole: req.auth?.role,
      message: parsed.data.content,
      context: {
        retrievedVectors: (retrieved || []).map((r) => ({
          entityType: r.entity_type,
          entityId: r.entity_id,
          text: r.chunk_text,
          score: r._distance ?? r._score ?? null,
          createdAt: r.created_at,
        })),
        tasks: (tasks || []).map((t) => ({
          title: t.title,
          priority: t.priority,
          status: t.status,
          deadline: t.deadline,
          goal: t.goal,
          reasoning: t.reasoning,
          externalSource: t.clickupTaskId ? "CLICKUP" : "LOCAL",
        })),
        goals: (goals || []).map((g) => ({ title: g.title, period: g.period, progress: g.progress })),
        files: (files || []).map((f) => ({ name: f.name, type: f.type, sizeBytes: f.sizeBytes, createdAt: f.createdAt })),
      },
    });

    const aiMsg = await prisma.chatMessage.create({
      data: { orgId: req.orgId, userId: req.auth.sub, role: "assistant", content: assistantText },
    });

    await Promise.all([
      indexEntity({ orgId: req.orgId, entityType: "chat", entityId: userMsg.id, text: userMsg.content }),
      indexEntity({ orgId: req.orgId, entityType: "chat", entityId: aiMsg.id, text: aiMsg.content }),
    ]);

    return res.status(201).json({ reply: assistantText, ids: [userMsg.id, aiMsg.id] });
  } catch (e) {
    console.error("Chat error:", e);
    return res.status(500).json({
      error: "Chat failed",
      details: process.env.NODE_ENV === "production" ? undefined : String(e?.message || e),
      hint: "Check OPENAI_API_KEY, OPENAI_MODEL, and network access. Then retry.",
    });
  }
});

// Presence (Active users)
app.post("/api/presence/ping", requireAuth, requireOrgScope, async (req, res) => {
  await prisma.user.update({
    where: { id: req.auth.sub },
    data: { lastSeenAt: new Date() },
  });
  return res.json({ ok: true, ts: new Date().toISOString() });
});

app.get("/api/users/active", requireAuth, requireOrgScope, async (req, res) => {
  const windowMinutes = Math.min(60, Math.max(1, Number(req.query.minutes) || 10));
  const since = new Date(Date.now() - windowMinutes * 60 * 1000);
  const users = await prisma.user.findMany({
    where: { orgId: req.orgId, lastSeenAt: { gte: since } },
    orderBy: { lastSeenAt: "desc" },
    take: 20,
    select: { id: true, name: true, email: true, role: true, lastSeenAt: true },
  });
  return res.json({ windowMinutes, users });
});

app.get("/api/chat/history", requireAuth, requireOrgScope, async (req, res) => {
  const messages = await prisma.chatMessage.findMany({ where: { orgId: req.orgId }, orderBy: { createdAt: "asc" }, take: 100 });
  res.json({ messages });
});

app.get("/api/lancedb", requireAuth, requireOrgScope, async (req, res) => {
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 100));
  const rows = await listVectorsByOrg(req.orgId, limit);
  res.json({
    orgId: req.orgId,
    count: rows.length,
    limit,
    lancedbPath: process.env.LANCEDB_PATH || "./lancedb-data",
    rows,
  });
});

app.get("/api/metrics", requireAuth, requireOrgScope, async (req, res) => {
  const [users, tasks, goals, files, chats] = await Promise.all([
    prisma.user.count({ where: { orgId: req.orgId } }),
    prisma.task.count({ where: { orgId: req.orgId } }),
    prisma.goal.count({ where: { orgId: req.orgId } }),
    prisma.fileRecord.count({ where: { orgId: req.orgId } }),
    prisma.chatMessage.count({ where: { orgId: req.orgId } }),
  ]);
  res.json({
    users,
    tasks,
    goals,
    files,
    chats,
    apiLatencyMsP95: 0,
  });
});

const clickUpTokenSchema = z.object({ apiToken: z.string().min(10) });

app.get("/api/integrations/clickup", requireAuth, requireOrgScope, async (req, res) => {
  const row = await prisma.integration.findUnique({
    where: { orgId_provider: { orgId: req.orgId, provider: "CLICKUP" } },
  });
  res.json({ connected: Boolean(row) });
});

app.post("/api/integrations/clickup", requireAuth, requireOrgScope, async (req, res) => {
  const parsed = clickUpTokenSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  try {
    await validateClickUpToken(parsed.data.apiToken);
    const enc = encryptSecret(parsed.data.apiToken);
    await prisma.integration.upsert({
      where: { orgId_provider: { orgId: req.orgId, provider: "CLICKUP" } },
      create: { orgId: req.orgId, provider: "CLICKUP", apiTokenEncrypted: enc },
      update: { apiTokenEncrypted: enc },
    });
    return res.json({ ok: true, connected: true });
  } catch (e) {
    console.error("ClickUp connect:", e);
    return res.status(400).json({ error: e?.message || "ClickUp connect failed" });
  }
});

app.delete("/api/integrations/clickup", requireAuth, requireOrgScope, async (req, res) => {
  await prisma.integration.deleteMany({ where: { orgId: req.orgId, provider: "CLICKUP" } });
  res.json({ ok: true });
});

app.post("/api/integrations/clickup/sync", requireAuth, requireOrgScope, async (req, res) => {
  const integ = await prisma.integration.findUnique({
    where: { orgId_provider: { orgId: req.orgId, provider: "CLICKUP" } },
  });
  if (!integ) return res.status(400).json({ error: "Connect ClickUp first" });
  try {
    const token = decryptSecret(integ.apiTokenEncrypted);
    const teamsData = await fetchClickUpTeams(token);
    const teamId = teamsData.teams?.[0]?.id;
    if (!teamId) return res.status(400).json({ error: "No ClickUp workspace (team) found" });
    const page = await fetchTeamTasks(token, teamId, 0);
    const cuTasks = page.tasks || [];
    let synced = 0;
    for (const t of cuTasks.slice(0, 100)) {
      const title = String(t.name || "Untitled");
      const status = mapClickUpStatus(t.status);
      const priority = mapClickUpPriority(t.priority);
      const deadline = dueDateFromClickUp(t.due_date);
      const reasoning = t.text_content ? String(t.text_content).slice(0, 2000) : "Synced from ClickUp";
      const task = await prisma.task.upsert({
        where: {
          orgId_clickupTaskId: { orgId: req.orgId, clickupTaskId: String(t.id) },
        },
        create: {
          orgId: req.orgId,
          title,
          priority,
          deadline,
          goal: "ClickUp",
          status,
          reasoning,
          clickupTaskId: String(t.id),
          createdById: req.auth.sub,
        },
        update: { title, priority, deadline, status, reasoning },
      });
      await indexEntity({
        orgId: req.orgId,
        entityType: "task",
        entityId: task.id,
        text: `${title}\n${reasoning}`,
      });
      synced += 1;
    }
    return res.json({ ok: true, synced, totalFromClickUp: cuTasks.length });
  } catch (e) {
    console.error("ClickUp sync:", e);
    return res.status(500).json({ error: e?.message || "ClickUp sync failed" });
  }
});

app.listen(PORT, async () => {
  try {
    await prisma.$connect();
    console.log("PostgreSQL: connected");
  } catch (e) {
    console.error("PostgreSQL: connection failed — check backend/.env DATABASE_URL and DIRECT_URL", e?.message || e);
  }
  console.log(`FlowInsight backend listening on http://localhost:${PORT}`);
});
