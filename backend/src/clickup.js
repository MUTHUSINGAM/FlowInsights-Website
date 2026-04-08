const BASE = "https://api.clickup.com/api/v2";

export async function validateClickUpToken(token) {
  const res = await fetch(`${BASE}/user`, {
    headers: { Authorization: token.trim() },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`ClickUp auth failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function fetchClickUpTeams(token) {
  const res = await fetch(`${BASE}/team`, {
    headers: { Authorization: token.trim() },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`ClickUp teams failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function fetchTeamTasks(token, teamId, page = 0) {
  const url = `${BASE}/team/${teamId}/task?page=${page}&include_closed=false`;
  const res = await fetch(url, {
    headers: { Authorization: token.trim() },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`ClickUp tasks failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

export function mapClickUpStatus(statusObj) {
  if (!statusObj) return "TODO";
  const s = String(statusObj.status || statusObj.type || statusObj || "").toLowerCase();
  if (s.includes("complete") || s === "closed") return "DONE";
  if (s.includes("progress")) return "IN_PROGRESS";
  return "TODO";
}

export function mapClickUpPriority(p) {
  if (p == null) return "MEDIUM";
  const v = typeof p === "object" && p?.priority != null ? p.priority : p;
  const n = Number(v);
  if (Number.isFinite(n)) {
    if (n >= 4) return "CRITICAL";
    if (n === 3) return "HIGH";
    if (n === 2) return "MEDIUM";
    if (n === 1) return "LOW";
  }
  const str = String(v || "").toLowerCase();
  if (str.includes("urgent")) return "CRITICAL";
  if (str.includes("high")) return "HIGH";
  if (str.includes("low")) return "LOW";
  return "MEDIUM";
}

export function dueDateFromClickUp(ms) {
  if (!ms) return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const n = Number(ms);
  if (Number.isFinite(n) && n > 1e12) return new Date(n);
  if (Number.isFinite(n) && n > 1e9) return new Date(n * 1000);
  return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
}
