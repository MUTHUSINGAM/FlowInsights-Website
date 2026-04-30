import { randomUUID } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getFirestore, firebaseMissingEnvHint } from "./firebaseAdmin.js";

function db() {
  const d = getFirestore();
  if (!d) {
    const hint = firebaseMissingEnvHint();
    throw new Error(
      hint
        ? `Firestore not initialized. ${hint}`
        : "Firestore not initialized — check Firebase Admin credentials (invalid key or init error)."
    );
  }
  return d;
}

function toIso(v) {
  if (v == null) return null;
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (v?.toDate) return v.toDate().toISOString();
  if (typeof v === "string") return v;
  return v;
}

function mapUserDoc(id, data, orgId) {
  if (!data) return null;
  return {
    id,
    orgId,
    name: data.name,
    email: data.email,
    orgSlug: data.orgSlug ?? null,
    orgName: data.orgName ?? null,
    passwordHash: data.passwordHash,
    role: data.role,
    lastSeenAt: data.lastSeenAt ? toIso(data.lastSeenAt) : null,
    createdAt: toIso(data.createdAt),
  };
}

function mapTaskDoc(id, data) {
  if (!data) return null;
  return {
    id,
    orgId: data.orgId,
    title: data.title,
    priority: data.priority,
    deadline: data.deadline instanceof Timestamp ? data.deadline.toDate().toISOString() : data.deadline,
    goal: data.goal ?? null,
    status: data.status,
    reasoning: data.reasoning ?? null,
    clickupTaskId: data.clickupTaskId ?? null,
    createdById: data.createdById ?? null,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

export async function healthCheckFirestore() {
  await db().collection("_health").doc("ping").set({ t: FieldValue.serverTimestamp() }, { merge: true });
  return true;
}

export async function getOrgIdBySlug(slug) {
  const doc = await db().collection("orgSlugs").doc(slug).get();
  if (!doc.exists) return null;
  return doc.data()?.orgId || null;
}

export async function findOrgBySlug(slug) {
  const orgId = await getOrgIdBySlug(slug);
  if (!orgId) return null;
  const o = await db().collection("organizations").doc(orgId).get();
  if (!o.exists) return null;
  return { id: orgId, ...o.data(), createdAt: toIso(o.data()?.createdAt) };
}

export async function createOrganizationAndOwner({ orgName, slug, name, email, passwordHash, role }) {
  const orgId = randomUUID();
  const userId = randomUUID();
  const orgRef = db().collection("organizations").doc(orgId);
  const slugRef = db().collection("orgSlugs").doc(slug);
  const signupRef = db().collection("signupRecords").doc(userId);
  const emailLower = email.trim().toLowerCase();
  const now = FieldValue.serverTimestamp();

  await db().runTransaction(async (t) => {
    const s = await t.get(slugRef);
    if (s.exists) throw Object.assign(new Error("slug_exists"), { code: "SLUG_EXISTS" });
    t.set(slugRef, { orgId, slug, orgName, createdAt: now });
    t.set(orgRef, {
      name: orgName,
      slug,
      ownerUserId: userId,
      ownerEmail: emailLower,
      createdAt: now,
      updatedAt: now,
    });
    t.set(orgRef.collection("users").doc(userId), {
      name,
      email,
      emailLower,
      passwordHash,
      role,
      orgSlug: slug,
      orgName,
      lastSeenAt: null,
      createdAt: now,
    });
    t.set(signupRef, {
      type: "ORG_SIGNUP",
      orgId,
      userId,
      orgName,
      orgSlug: slug,
      userDisplayName: name,
      email,
      emailLower,
      role,
      createdAt: now,
    });
  });

  return {
    org: { id: orgId, name: orgName, slug },
    user: { id: userId, orgId, name, email, role, passwordHash },
  };
}

export async function findUserByOrgAndEmail(orgId, email) {
  const snap = await db()
    .collection("organizations")
    .doc(orgId)
    .collection("users")
    .where("email", "==", email)
    .limit(1)
    .get();
  if (snap.empty) return null;
  const d = snap.docs[0];
  return mapUserDoc(d.id, d.data(), orgId);
}

export async function findUserByEmail(email) {
  const emailLower = email.trim().toLowerCase();
  const signupSnap = await db()
    .collection("signupRecords")
    .where("emailLower", "==", emailLower)
    .limit(1)
    .get();
  
  if (signupSnap.empty) return null;
  
  const signupData = signupSnap.docs[0].data();
  const orgId = signupData.orgId;
  const userId = signupSnap.docs[0].id;
  
  const userDoc = await db()
    .collection("organizations")
    .doc(orgId)
    .collection("users")
    .doc(userId)
    .get();
  
  if (!userDoc.exists) return null;
  return mapUserDoc(userId, userDoc.data(), orgId);
}

export async function getUser(orgId, userId) {
  const d = await db().collection("organizations").doc(orgId).collection("users").doc(userId).get();
  if (!d.exists) return null;
  return mapUserDoc(d.id, d.data(), orgId);
}

export async function getOrganization(orgId) {
  const d = await db().collection("organizations").doc(orgId).get();
  if (!d.exists) return null;
  const data = d.data();
  return {
    id: orgId,
    name: data.name,
    slug: data.slug,
    ownerUserId: data.ownerUserId ?? null,
    ownerEmail: data.ownerEmail ?? null,
    createdAt: toIso(data.createdAt),
  };
}

export async function updateUserLastSeen(orgId, userId) {
  const orgRef = db().collection("organizations").doc(orgId);
  const userRef = orgRef.collection("users").doc(userId);
  const [orgSnap, userSnap] = await Promise.all([orgRef.get(), userRef.get()]);
  if (!orgSnap.exists || !userSnap.exists) return;
  await userRef.update({ lastSeenAt: FieldValue.serverTimestamp() });
}

export async function updateUserProfile(orgId, userId, updates) {
  const userRef = db().collection("organizations").doc(orgId).collection("users").doc(userId);
  await userRef.update({
    ...updates,
    updatedAt: FieldValue.serverTimestamp(),
  });
}

export async function listActiveUsers(orgId, sinceDate) {
  const snap = await db().collection("organizations").doc(orgId).collection("users").limit(50).get();
  const out = [];
  snap.forEach((doc) => {
    const u = mapUserDoc(doc.id, doc.data(), orgId);
    if (u.lastSeenAt && new Date(u.lastSeenAt) >= sinceDate) {
      out.push({ id: u.id, name: u.name, email: u.email, role: u.role, lastSeenAt: u.lastSeenAt });
    }
  });
  out.sort((a, b) => new Date(b.lastSeenAt) - new Date(a.lastSeenAt));
  return out.slice(0, 20);
}

export async function listTasks(orgId, { limit = 500, order = "createdDesc" } = {}) {
  let snap;
  try {
    let q = db().collection("organizations").doc(orgId).collection("tasks");
    if (order === "createdDesc") q = q.orderBy("createdAt", "desc").limit(limit);
    else q = q.limit(limit);
    snap = await q.get();
  } catch {
    snap = await db().collection("organizations").doc(orgId).collection("tasks").limit(limit).get();
  }
  const tasks = snap.docs.map((d) => mapTaskDoc(d.id, { orgId, ...d.data() }));
  if (order === "createdDesc") {
    tasks.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }
  if (order === "priority") {
    const pr = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
    tasks.sort((a, b) => (pr[b.priority] || 0) - (pr[a.priority] || 0) || new Date(a.deadline) - new Date(b.deadline));
  }
  return tasks;
}

export async function createTask(orgId, userId, data) {
  const id = randomUUID();
  const ref = db().collection("organizations").doc(orgId).collection("tasks").doc(id);
  const now = FieldValue.serverTimestamp();
  const row = {
    orgId,
    title: data.title,
    priority: data.priority,
    deadline: Timestamp.fromDate(new Date(data.deadline)),
    goal: data.goal ?? null,
    status: data.status,
    reasoning: data.reasoning ?? null,
    clickupTaskId: data.clickupTaskId ?? null,
    createdById: userId,
    createdAt: now,
    updatedAt: now,
  };
  await ref.set(row);
  const d = await ref.get();
  return mapTaskDoc(id, d.data());
}

export async function upsertTaskByClickUpId(orgId, userId, { clickupTaskId, title, priority, deadline, goal, status, reasoning }) {
  const col = db().collection("organizations").doc(orgId).collection("tasks");
  const existing = await col.where("clickupTaskId", "==", clickupTaskId).limit(1).get();
  const now = FieldValue.serverTimestamp();
  const deadlineTs = Timestamp.fromDate(deadline instanceof Date ? deadline : new Date(deadline));
  if (!existing.empty) {
    const doc = existing.docs[0];
    await doc.ref.update({
      title,
      priority,
      deadline: deadlineTs,
      status,
      reasoning,
      updatedAt: now,
    });
    const d = await doc.ref.get();
    return mapTaskDoc(doc.id, d.data());
  }
  const id = randomUUID();
  const ref = col.doc(id);
  await ref.set({
    orgId,
    title,
    priority,
    deadline: deadlineTs,
    goal: goal ?? "ClickUp",
    status,
    reasoning,
    clickupTaskId,
    createdById: userId,
    createdAt: now,
    updatedAt: now,
  });
  const d = await ref.get();
  return mapTaskDoc(id, d.data());
}

export async function listGoals(orgId, limit = 50) {
  let snap;
  try {
    snap = await db()
      .collection("organizations")
      .doc(orgId)
      .collection("goals")
      .orderBy("createdAt", "desc")
      .limit(limit)
      .get();
  } catch {
    snap = await db().collection("organizations").doc(orgId).collection("goals").limit(limit).get();
  }
  const goals = snap.docs.map((d) => {
    const x = d.data();
    return {
      id: d.id,
      orgId,
      title: x.title,
      period: x.period,
      progress: x.progress,
      createdAt: toIso(x.createdAt),
      updatedAt: toIso(x.updatedAt),
    };
  });
  goals.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  return goals;
}

export async function createGoal(orgId, { title, period, progress }) {
  const id = randomUUID();
  const ref = db().collection("organizations").doc(orgId).collection("goals").doc(id);
  const now = FieldValue.serverTimestamp();
  await ref.set({ title, period, progress, createdAt: now, updatedAt: now });
  const d = await ref.get();
  const x = d.data();
  return { id, orgId, title, period, progress, createdAt: toIso(x.createdAt), updatedAt: toIso(x.updatedAt) };
}

export async function listFiles(orgId, limit = 50) {
  const snap = await db()
    .collection("organizations")
    .doc(orgId)
    .collection("files")
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();
  return snap.docs.map((d) => {
    const x = d.data();
    return {
      id: d.id,
      orgId,
      name: x.name,
      type: x.type,
      sizeBytes: x.sizeBytes,
      storageKey: x.storageKey ?? null,
      createdAt: toIso(x.createdAt),
    };
  });
}

export async function createFileRecord(orgId, { name, type, sizeBytes }) {
  const id = randomUUID();
  const ref = db().collection("organizations").doc(orgId).collection("files").doc(id);
  await ref.set({
    name,
    type,
    sizeBytes,
    createdAt: FieldValue.serverTimestamp(),
  });
  const d = await ref.get();
  const x = d.data();
  return { id, orgId, name, type, sizeBytes, storageKey: null, createdAt: toIso(x.createdAt) };
}

export async function createChatMessage(orgId, userId, { role, content }) {
  const id = randomUUID();
  const ref = db().collection("organizations").doc(orgId).collection("messages").doc(id);
  await ref.set({
    userId,
    role,
    content,
    createdAt: FieldValue.serverTimestamp(),
  });
  const d = await ref.get();
  const x = d.data();
  return {
    id,
    orgId,
    userId,
    role,
    content,
    createdAt: toIso(x.createdAt),
  };
}

export async function listChatMessages(orgId, limit = 100) {
  let snap;
  try {
    snap = await db()
      .collection("organizations")
      .doc(orgId)
      .collection("messages")
      .orderBy("createdAt", "asc")
      .limit(limit)
      .get();
  } catch {
    snap = await db().collection("organizations").doc(orgId).collection("messages").limit(limit).get();
  }
  const msgs = snap.docs.map((d) => {
    const x = d.data();
    return {
      id: d.id,
      orgId,
      userId: x.userId,
      role: x.role,
      content: x.content,
      createdAt: toIso(x.createdAt),
    };
  });
  msgs.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  return msgs;
}

export async function countInCollection(orgId, sub, cap = 500) {
  const snap = await db().collection("organizations").doc(orgId).collection(sub).limit(cap).get();
  return snap.size;
}

export async function getIntegration(orgId, provider) {
  const d = await db()
    .collection("organizations")
    .doc(orgId)
    .collection("integrations")
    .doc(provider)
    .get();
  if (!d.exists) return null;
  return { orgId, provider: d.id, apiTokenEncrypted: d.data().apiTokenEncrypted };
}

export async function listIntegrations(orgId) {
  const snap = await db()
    .collection("organizations")
    .doc(orgId)
    .collection("integrations")
    .get();
  
  return snap.docs.map(doc => ({
    provider: doc.id,
    connected: true,
    updatedAt: toIso(doc.data().updatedAt),
  }));
}

export async function setIntegration(orgId, provider, apiTokenEncrypted) {
  await db()
    .collection("organizations")
    .doc(orgId)
    .collection("integrations")
    .doc(provider)
    .set(
      {
        apiTokenEncrypted,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
}

export async function deleteIntegration(orgId, provider) {
  await db().collection("organizations").doc(orgId).collection("integrations").doc(provider).delete();
}

/** Context chunks for chat retrieval (replaces LanceDB on Vercel) */
export async function addContextChunk(orgId, { entityType, entityId, text }) {
  const id = randomUUID();
  await db()
    .collection("organizations")
    .doc(orgId)
    .collection("contextChunks")
    .doc(id)
    .set({
      entity_type: entityType,
      entity_id: entityId,
      chunk_text: text,
      created_at: new Date().toISOString(),
    });
}

export async function searchContextChunks(orgId, queryText, limit = 10) {
  const snap = await db().collection("organizations").doc(orgId).collection("contextChunks").limit(300).get();
  const q = String(queryText || "").toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  const rows = snap.docs.map((d) => {
    const r = d.data();
    const text = String(r.chunk_text || "").toLowerCase();
    const score = tokens.reduce((s, t) => s + (text.includes(t) ? 1 : 0), 0);
    return {
      id: d.id,
      entity_type: r.entity_type,
      entity_id: r.entity_id,
      chunk_text: r.chunk_text,
      created_at: r.created_at,
      _fallbackScore: score,
    };
  });
  rows.sort((a, b) => b._fallbackScore - a._fallbackScore);
  return rows.slice(0, limit);
}

export async function listContextChunks(orgId, limit = 100) {
  let snap;
  try {
    snap = await db()
      .collection("organizations")
      .doc(orgId)
      .collection("contextChunks")
      .orderBy("created_at", "desc")
      .limit(limit)
      .get();
  } catch {
    snap = await db().collection("organizations").doc(orgId).collection("contextChunks").limit(limit).get();
  }
  return snap.docs.map((d) => {
    const r = d.data();
    return {
      id: d.id,
      org_id: orgId,
      entity_type: r.entity_type,
      entity_id: r.entity_id,
      chunk_text: r.chunk_text,
      created_at: r.created_at,
    };
  });
}

export async function countUsers(orgId) {
  return countInCollection(orgId, "users", 100);
}
