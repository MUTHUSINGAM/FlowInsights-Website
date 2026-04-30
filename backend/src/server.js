import "./envLoad.js";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import { z } from "zod";
import * as store from "./firestoreStore.js";
import { requireAuth, requireOrgScope, signToken } from "./auth.js";
import { encryptSecret, decryptSecret } from "./cryptoToken.js";
import { generateAssistantReply, hasOpenAIKey } from "./openaiClient.js";
import {
  validateClickUpToken,
  fetchClickUpTeams,
  fetchTeamTasks,
  mapClickUpStatus,
  mapClickUpPriority,
  dueDateFromClickUp,
  validateIntegration,
  validateNotionToken,
  validateSlackToken,
  validateJiraToken,
  validateGitHubToken,
  validateAsanaToken,
  validateTrelloToken,
  validateLinearToken,
} from "./integrations.js";

const app = express();

/** Express 4 does not catch async route errors; forward rejections to error middleware. */
function wireAsyncRoutes(expressApp) {
  for (const method of ["get", "post", "put", "delete", "patch"]) {
    const orig = expressApp[method].bind(expressApp);
    expressApp[method] = (path, ...handlers) =>
      orig(
        path,
        ...handlers.map((h) =>
          typeof h === "function" && h.constructor.name === "AsyncFunction"
            ? (req, res, next) => void Promise.resolve(h(req, res, next)).catch(next)
            : h
        )
      );
  }
}
wireAsyncRoutes(app);

const PORT = Number(process.env.PORT || 8080);
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "http://localhost:3000";
const EXTRA_ORIGINS = (process.env.FRONTEND_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const isLocalhost =
        /^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || /^http:\/\/localhost:\d+$/.test(origin);
      const isVercel = /^https:\/\/.*\.vercel\.app$/.test(origin);
      if (
        origin === FRONTEND_ORIGIN ||
        EXTRA_ORIGINS.includes(origin) ||
        isLocalhost ||
        isVercel
      ) {
        return callback(null, true);
      }
      return callback(new Error("CORS not allowed"));
    },
  })
);
app.use(express.json({ limit: "2mb" }));

app.get("/", (_, res) => {
  res.json({
    service: "FlowInsight API",
    status: "ok",
    datastore: "Firestore",
    docs: {
      health: "/api/health",
      authSignup: "/api/auth/signup",
      authLogin: "/api/auth/login",
      dashboard: "/api/dashboard",
    },
  });
});

const signupRoleSchema = z.enum(["OWNER", "ADMIN", "MEMBER"]);

const signupSchema = z.object({
  orgName: z.string().min(2),
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: signupRoleSchema.default("OWNER"),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

app.get("/api/health", (_, res) => res.json({ ok: true }));

app.get("/api/health/db", async (_, res) => {
  try {
    await store.healthCheckFirestore();
    return res.json({ ok: true, message: "Firestore reachable" });
  } catch (e) {
    return res.status(503).json({
      ok: false,
      error: String(e?.message || e),
      hint: "Set Firebase Admin credentials (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY).",
    });
  }
});

app.post("/api/auth/signup", async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { orgName, name, email, password, role } = parsed.data;
  let slug = orgName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) slug = `org-${Date.now()}`;
  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const { org, user } = await store.createOrganizationAndOwner({
      orgName,
      slug,
      name,
      email,
      passwordHash,
      role,
    });
    const token = signToken({
      id: user.id,
      orgId: org.id,
      name,
      email,
      role: user.role,
    });
    return res.status(201).json({
      token,
      user: {
        id: user.id,
        name,
        email,
        role: user.role,
        orgId: org.id,
        orgName: org.name,
        orgSlug: org.slug,
      },
    });
  } catch (e) {
    if (e?.code === "SLUG_EXISTS" || e?.message === "slug_exists") {
      return res.status(409).json({ error: "Organization slug already exists" });
    }
    console.error("Signup error:", e);
    return res.status(500).json({
      error: "Signup failed",
      details: process.env.NODE_ENV === "production" ? undefined : String(e?.message || e),
    });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { email, password } = parsed.data;
  const user = await store.findUserByEmail(email);
  if (!user) return res.status(401).json({ error: "Invalid credentials" });
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return res.status(401).json({ error: "Invalid credentials" });
  const org = await store.getOrganization(user.orgId);
  if (!org) return res.status(401).json({ error: "Invalid credentials" });
  const token = signToken({ id: user.id, orgId: org.id, ...user });
  return res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      orgId: org.id,
      orgName: org.name,
      orgSlug: org.slug,
    },
  });
});

const googleAuthSchema = z.object({
  idToken: z.string().min(1),
  email: z.string().email(),
  displayName: z.string().min(1),
  photoURL: z.string().optional(),
});

app.post("/api/auth/google", async (req, res) => {
  const parsed = googleAuthSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  
  const { email, displayName, photoURL } = parsed.data;
  
  try {
    let user = await store.findUserByEmail(email);
    let org;
    
    if (!user) {
      const orgName = displayName.split(" ")[0] + "'s Organization";
      let slug = orgName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      if (!slug) slug = `org-${Date.now()}`;
      
      const result = await store.createOrganizationAndOwner({
        orgName,
        slug,
        name: displayName,
        email,
        passwordHash: await bcrypt.hash(Math.random().toString(36), 10),
        role: "OWNER",
      });
      
      user = result.user;
      org = result.org;
      
      if (photoURL) {
        await store.updateUserProfile(org.id, user.id, { photoURL });
      }
    } else {
      org = await store.getOrganization(user.orgId);
      if (!org) return res.status(500).json({ error: "Organization not found" });
    }
    
    const token = signToken({ id: user.id, orgId: org.id, ...user });
    
    return res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        orgId: org.id,
        orgName: org.name,
        orgSlug: org.slug,
        photoURL,
      },
    });
  } catch (e) {
    console.error("Google auth error:", e);
    return res.status(500).json({
      error: "Google authentication failed",
      details: process.env.NODE_ENV === "production" ? undefined : String(e?.message || e),
    });
  }
});

app.get("/api/me", requireAuth, requireOrgScope, async (req, res) => {
  const user = await store.getUser(req.orgId, req.auth.sub);
  if (!user) return res.status(401).json({ error: "Unauthorized" });
  const org = await store.getOrganization(req.orgId);
  return res.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      orgId: user.orgId,
      orgName: org?.name,
      orgSlug: org?.slug,
    },
  });
});

app.get("/api/dashboard", requireAuth, requireOrgScope, async (req, res) => {
  const [tasks, goals, files] = await Promise.all([
    store.listTasks(req.orgId, { limit: 20, order: "createdDesc" }),
    store.listGoals(req.orgId, 20),
    store.listFiles(req.orgId, 20),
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
  const tasks = await store.listTasks(req.orgId, { limit: 500, order: "priority" });
  res.json({ tasks });
});

app.post("/api/tasks", requireAuth, requireOrgScope, async (req, res) => {
  const parsed = taskSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const task = await store.createTask(req.orgId, req.auth.sub, {
    ...parsed.data,
    deadline: parsed.data.deadline,
  });
  await store.addContextChunk(req.orgId, {
    entityType: "task",
    entityId: task.id,
    text: task.title,
  });
  res.status(201).json({ task });
});

app.get("/api/goals", requireAuth, requireOrgScope, async (req, res) => {
  const goals = await store.listGoals(req.orgId, 100);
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
  const goal = await store.createGoal(req.orgId, parsed.data);
  await store.addContextChunk(req.orgId, {
    entityType: "goal",
    entityId: goal.id,
    text: goal.title,
  });
  res.status(201).json({ goal });
});

app.get("/api/files", requireAuth, requireOrgScope, async (req, res) => {
  const files = await store.listFiles(req.orgId, 200);
  res.json({ files });
});

const fileSchema = z.object({
  name: z.string().min(1),
  type: z.string().min(1),
  sizeBytes: z.number().int().nonnegative(),
});

app.post("/api/files", requireAuth, requireOrgScope, async (req, res) => {
  const parsed = fileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const row = await store.createFileRecord(req.orgId, parsed.data);
  await store.addContextChunk(req.orgId, {
    entityType: "file",
    entityId: row.id,
    text: row.name,
  });
  return res.status(201).json({ file: row });
});

const chatSchema = z.object({ content: z.string().min(1) });
app.post("/api/chat", requireAuth, requireOrgScope, async (req, res) => {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const userMsg = await store.createChatMessage(req.orgId, req.auth.sub, {
    role: "user",
    content: parsed.data.content,
  });

  if (!hasOpenAIKey()) {
    return res.status(503).json({
      error: "AI chat is not configured",
      hint: "Set OPENAI_API_KEY in environment, redeploy, then try again.",
    });
  }

  try {
    const [org, tasks, goals, files, retrieved] = await Promise.all([
      store.getOrganization(req.orgId),
      store.listTasks(req.orgId, { limit: 8, order: "priority" }),
      store.listGoals(req.orgId, 5),
      store.listFiles(req.orgId, 10),
      store.searchContextChunks(req.orgId, parsed.data.content, 10),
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
          score: r._fallbackScore ?? null,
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
        files: (files || []).map((f) => ({
          name: f.name,
          type: f.type,
          sizeBytes: f.sizeBytes,
          createdAt: f.createdAt,
        })),
      },
    });

    const aiMsg = await store.createChatMessage(req.orgId, req.auth.sub, {
      role: "assistant",
      content: assistantText,
    });

    await Promise.all([
      store.addContextChunk(req.orgId, {
        entityType: "chat",
        entityId: userMsg.id,
        text: userMsg.content,
      }),
      store.addContextChunk(req.orgId, {
        entityType: "chat",
        entityId: aiMsg.id,
        text: aiMsg.content,
      }),
    ]);

    return res.status(201).json({ reply: assistantText, ids: [userMsg.id, aiMsg.id] });
  } catch (e) {
    console.error("Chat error:", e);
    return res.status(500).json({
      error: "Chat failed",
      details: process.env.NODE_ENV === "production" ? undefined : String(e?.message || e),
      hint: "Check OPENAI_API_KEY, OPENAI_MODEL, and Firebase. Then retry.",
    });
  }
});

app.post("/api/presence/ping", requireAuth, requireOrgScope, async (req, res) => {
  await store.updateUserLastSeen(req.orgId, req.auth.sub);
  return res.json({ ok: true, ts: new Date().toISOString() });
});

app.get("/api/users/active", requireAuth, requireOrgScope, async (req, res) => {
  const windowMinutes = Math.min(60, Math.max(1, Number(req.query.minutes) || 10));
  const since = new Date(Date.now() - windowMinutes * 60 * 1000);
  const users = await store.listActiveUsers(req.orgId, since);
  return res.json({ windowMinutes, users });
});

app.get("/api/chat/history", requireAuth, requireOrgScope, async (req, res) => {
  const messages = await store.listChatMessages(req.orgId, 100);
  res.json({ messages });
});

app.get("/api/lancedb", requireAuth, requireOrgScope, async (req, res) => {
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 100));
  const rows = await store.listContextChunks(req.orgId, limit);
  res.json({
    orgId: req.orgId,
    count: rows.length,
    limit,
    store: "firestore:organizations/{orgId}/contextChunks",
    rows,
  });
});

app.get("/api/metrics", requireAuth, requireOrgScope, async (req, res) => {
  const [users, tasks, goals, files, chats] = await Promise.all([
    store.countUsers(req.orgId),
    store.countInCollection(req.orgId, "tasks"),
    store.countInCollection(req.orgId, "goals"),
    store.countInCollection(req.orgId, "files"),
    store.countInCollection(req.orgId, "messages"),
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

const integrationSchema = z.object({
  provider: z.enum(["CLICKUP", "NOTION", "SLACK", "JIRA", "GITHUB", "ASANA", "TRELLO", "LINEAR"]),
  credentials: z.record(z.string()),
});

app.get("/api/integrations", requireAuth, requireOrgScope, async (req, res) => {
  const integrations = await store.listIntegrations(req.orgId);
  res.json({ integrations });
});

app.get("/api/integrations/:provider", requireAuth, requireOrgScope, async (req, res) => {
  const provider = req.params.provider.toUpperCase();
  const row = await store.getIntegration(req.orgId, provider);
  res.json({ connected: Boolean(row), provider });
});

app.post("/api/integrations", requireAuth, requireOrgScope, async (req, res) => {
  const parsed = integrationSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  
  const { provider, credentials } = parsed.data;
  
  try {
    await validateIntegration(provider, credentials);
    const encryptedCreds = encryptSecret(JSON.stringify(credentials));
    await store.setIntegration(req.orgId, provider, encryptedCreds);
    return res.json({ ok: true, connected: true, provider });
  } catch (e) {
    console.error(`${provider} connect:`, e);
    return res.status(400).json({ error: e?.message || `${provider} connect failed` });
  }
});

app.delete("/api/integrations/:provider", requireAuth, requireOrgScope, async (req, res) => {
  const provider = req.params.provider.toUpperCase();
  await store.deleteIntegration(req.orgId, provider);
  res.json({ ok: true, provider });
});

app.get("/api/integrations/clickup", requireAuth, requireOrgScope, async (req, res) => {
  const row = await store.getIntegration(req.orgId, "CLICKUP");
  res.json({ connected: Boolean(row) });
});

app.post("/api/integrations/clickup", requireAuth, requireOrgScope, async (req, res) => {
  const parsed = clickUpTokenSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  try {
    await validateClickUpToken(parsed.data.apiToken);
    const enc = encryptSecret(parsed.data.apiToken);
    await store.setIntegration(req.orgId, "CLICKUP", enc);
    return res.json({ ok: true, connected: true });
  } catch (e) {
    console.error("ClickUp connect:", e);
    return res.status(400).json({ error: e?.message || "ClickUp connect failed" });
  }
});

app.delete("/api/integrations/clickup", requireAuth, requireOrgScope, async (req, res) => {
  await store.deleteIntegration(req.orgId, "CLICKUP");
  res.json({ ok: true });
});

app.post("/api/integrations/clickup/sync", requireAuth, requireOrgScope, async (req, res) => {
  const integ = await store.getIntegration(req.orgId, "CLICKUP");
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
      const task = await store.upsertTaskByClickUpId(req.orgId, req.auth.sub, {
        clickupTaskId: String(t.id),
        title,
        priority,
        deadline,
        goal: "ClickUp",
        status,
        reasoning,
      });
      await store.addContextChunk(req.orgId, {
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

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  console.error(err);
  const msg = String(err?.message || err);
  if (msg.includes("Firestore not initialized")) {
    return res.status(503).json({
      error: "Database unavailable",
      details: process.env.NODE_ENV === "production" ? undefined : msg,
      hint: "Configure Firebase Admin in backend/.env, then restart. Check GET /api/health/db.",
    });
  }
  return res.status(500).json({
    error: "Request failed",
    details: process.env.NODE_ENV === "production" ? undefined : msg,
  });
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`FlowInsight backend listening on http://localhost:${PORT}`);
  });
}

export default app;
