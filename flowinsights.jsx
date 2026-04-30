import { useState, useRef, useEffect, useCallback } from "react";
import { signInWithGoogle, signOutUser } from "./firebase";
/** Same-origin `/api` on Vercel; dev uses Vite proxy → backend :8080 */
const API_BASE = import.meta.env.VITE_API_URL || "/api";

const CHAT_SUGGESTIONS = [
  "What should I focus on today?",
  "Summarize my active goals",
  "Which tasks are most urgent?",
  "What's the team working on?",
];

const fileIcon = (type) => {
  const icons = { pdf: "📄", docx: "📝", md: "📋", jpg: "🖼️", mp4: "🎬" };
  return icons[type] || "📁";
};

const priorityColor = (p) => {
  const value = String(p || "").toUpperCase();
  if (value === "CRITICAL") return { bg: "#fff1f0", text: "#c2410c", border: "#fdba74" };
  if (value === "HIGH") return { bg: "#fff7ed", text: "#ea580c", border: "#fdba74" };
  if (value === "MEDIUM") return { bg: "#fffbeb", text: "#b45309", border: "#fcd34d" };
  return { bg: "#fffaf5", text: "#9a3412", border: "#fed7aa" };
};

const canManageGoals = (role) => ["OWNER", "ADMIN"].includes(role);
const STORAGE_PLATFORM = {
  vectorStore: "Firestore: contextChunks (keyword retrieval for chat)",
  backendStore: "Firebase Cloud Firestore (org-scoped collections)",
};

const priorityRank = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };

const createPseudoEmbedding = (text) => {
  const source = String(text || "");
  const vec = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < source.length; i += 1) {
    vec[i % vec.length] += source.charCodeAt(i) % 97;
  }
  return vec.map(v => Number((v / 100).toFixed(3)));
};

const rankTasks = (tasks, goals = []) => {
  const goalTitles = new Set((goals || []).map(g => String(g.title || "").trim()).filter(Boolean));
  return [...tasks].sort((a, b) => {
    const aGoalHit = a?.goal && goalTitles.has(String(a.goal).trim()) ? 1 : 0;
    const bGoalHit = b?.goal && goalTitles.has(String(b.goal).trim()) ? 1 : 0;
    if (bGoalHit !== aGoalHit) return bGoalHit - aGoalHit;

    const p = (priorityRank[String(b.priority || "").toUpperCase()] || 0) - (priorityRank[String(a.priority || "").toUpperCase()] || 0);
    if (p !== 0) return p;
    return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
  });
};

const formatTaskDate = (d) => {
  try {
    const x = d == null ? null : new Date(d);
    if (!x || Number.isNaN(x.getTime())) return "";
    return x.toISOString().slice(0, 10);
  } catch {
    return String(d);
  }
};

// ─── AUTH SCREEN ────────────────────────────────────────────────────────────

function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [org, setOrg] = useState("");
  const [signupRole, setSignupRole] = useState("OWNER");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleGoogleSignIn = async () => {
    setError("");
    setLoading(true);
    try {
      const { user: googleUser, idToken } = await signInWithGoogle();
      
      const response = await fetch(`${API_BASE}/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idToken,
          email: googleUser.email,
          displayName: googleUser.displayName,
          photoURL: googleUser.photoURL,
        }),
      });
      
      const data = await response.json();
      if (!response.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Google sign-in failed");
      }
      
      onAuth({
        ...data.user,
        token: data.token,
        org: data.user.orgName,
        org_id: data.user.orgId,
        user_id: data.user.id,
        avatar: data.user.photoURL || data.user.name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase(),
        photoURL: data.user.photoURL,
      });
    } catch (e) {
      setError(e.message || "Google sign-in failed");
    }
    setLoading(false);
  };

  const handleSubmit = async () => {
    setError("");
    setLoading(true);
    try {
      if (mode === "login") {
        const response = await fetch(`${API_BASE}/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const data = await response.json();
        if (!response.ok) {
          const loginMsg = [data.hint, ...(data.envIssues || []), data.details, typeof data.error === "string" ? data.error : JSON.stringify(data.error || "Login failed")].filter(Boolean).join(" ");
          throw new Error(loginMsg || "Login failed");
        }
        onAuth({ ...data.user, token: data.token, org: data.user.orgName, org_id: data.user.orgId, user_id: data.user.id, avatar: data.user.name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase() });
      } else {
        if (!name || !org || !email || !password) { setError("All fields required"); setLoading(false); return; }
        const response = await fetch(`${API_BASE}/auth/signup`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orgName: org, name, email, password, role: signupRole }),
        });
        const data = await response.json();
        if (!response.ok) {
          const signupMsg = [data.hint, ...(data.envIssues || []), data.details, typeof data.error === "string" ? data.error : JSON.stringify(data.error || "Signup failed")].filter(Boolean).join(" ");
          throw new Error(signupMsg || "Signup failed");
        }
        onAuth({ ...data.user, token: data.token, org: data.user.orgName, org_id: data.user.orgId, user_id: data.user.id, avatar: data.user.name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase() });
      }
    } catch (e) {
      setError(e.message || "Authentication failed");
    }
    setLoading(false);
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", fontFamily: "'DM Sans', 'Segoe UI', sans-serif", background: "#fff7ed" }}>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet" />
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "2rem" }}>
        <div style={{ width: "100%", maxWidth: 400 }}>
          <div style={{ marginBottom: "2.5rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "0.75rem" }}>
              <div style={{ width: 36, height: 36, borderRadius: 10, background: "linear-gradient(135deg, #f97316, #fb923c)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M3 10L10 3L17 10" stroke="white" strokeWidth="2" strokeLinecap="round"/><rect x="7" y="10" width="6" height="8" rx="1" stroke="white" strokeWidth="1.5"/></svg>
              </div>
              <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 22, fontWeight: 700, color: "#7c2d12", letterSpacing: "-0.5px" }}>FlowInsight</span>
            </div>
            <p style={{ color: "#9a3412", fontSize: 14, margin: 0 }}>Know what matters. Do it first.</p>
          </div>

          <div style={{ background: "#ffffff", borderRadius: 16, border: "1px solid #fed7aa", padding: "2rem" }}>
            <div style={{ display: "flex", background: "#0f172a", borderRadius: 10, padding: 4, marginBottom: "1.5rem" }}>
              {["login", "signup"].map(m => (
                <button key={m} onClick={() => setMode(m)} style={{ flex: 1, padding: "8px", borderRadius: 7, border: "none", background: mode === m ? "#1e293b" : "transparent", color: mode === m ? "#e2e8f0" : "#64748b", fontWeight: 500, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>
                  {m === "login" ? "Sign In" : "Sign Up"}
                </button>
              ))}
            </div>

            {mode === "signup" && (
              <>
                <input value={name} onChange={e => setName(e.target.value)} placeholder="Full name" style={inputStyle} />
                <input value={org} onChange={e => setOrg(e.target.value)} placeholder="Organization name" style={inputStyle} />
                <label style={{ display: "block", fontSize: 12, color: "#9a3412", marginBottom: 6, fontWeight: 500 }}>Your role in this organization</label>
                <select value={signupRole} onChange={e => setSignupRole(e.target.value)} style={{ ...inputStyle, cursor: "pointer" }}>
                  <option value="OWNER">Owner — full access</option>
                  <option value="ADMIN">Admin — manage goals &amp; most settings</option>
                  <option value="MEMBER">Member — standard access</option>
                </select>
              </>
            )}
            <input value={email} onChange={e => setEmail(e.target.value)} placeholder="Email address" type="email" style={inputStyle} />
            <input value={password} onChange={e => setPassword(e.target.value)} placeholder="Password" type="password" style={inputStyle} />

            {error && <div style={{ color: "#f87171", fontSize: 13, marginBottom: "1rem", padding: "8px 12px", background: "#1f1010", borderRadius: 8 }}>{error}</div>}

            <button onClick={handleGoogleSignIn} disabled={loading} style={{ width: "100%", padding: "12px", borderRadius: 10, border: "1px solid #fed7aa", background: "#ffffff", color: "#7c2d12", fontWeight: 600, fontSize: 15, cursor: "pointer", fontFamily: "inherit", marginBottom: "12px", display: "flex", alignItems: "center", justifyContent: "center", gap: "10px" }}>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" fill="#4285F4"/>
                <path d="M9.003 18c2.43 0 4.467-.806 5.956-2.184l-2.909-2.258c-.806.54-1.837.86-3.047.86-2.344 0-4.328-1.584-5.036-3.711H.96v2.332C2.44 15.983 5.485 18 9.003 18z" fill="#34A853"/>
                <path d="M3.964 10.712c-.18-.54-.282-1.117-.282-1.71 0-.593.102-1.17.282-1.71V4.96H.957C.347 6.175 0 7.55 0 9.002c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05"/>
                <path d="M9.003 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.464.891 11.426 0 9.003 0 5.485 0 2.44 2.017.96 4.958L3.967 7.29c.708-2.127 2.692-3.71 5.036-3.71z" fill="#EA4335"/>
              </svg>
              {loading ? "Signing in..." : mode === "login" ? "Sign in with Google" : "Sign up with Google"}
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: "12px", margin: "12px 0" }}>
              <div style={{ flex: 1, height: "1px", background: "#fed7aa" }} />
              <span style={{ color: "#9a3412", fontSize: 12, fontWeight: 500 }}>OR</span>
              <div style={{ flex: 1, height: "1px", background: "#fed7aa" }} />
            </div>

            <button onClick={handleSubmit} disabled={loading} style={{ width: "100%", padding: "12px", borderRadius: 10, border: "none", background: loading ? "#c2410c" : "linear-gradient(135deg, #f97316, #fb923c)", color: "#fff", fontWeight: 600, fontSize: 15, cursor: "pointer", fontFamily: "inherit" }}>
              {loading ? "Authenticating..." : mode === "login" ? "Sign in with Email" : "Create Organization"}
            </button>

            {mode === "login" && <div style={{ marginTop: "1.25rem", padding: "12px", background: "#fff7ed", borderRadius: 10, color: "#9a3412", fontSize: 12 }}>Sign in with Google or your email and password.</div>}
          </div>
        </div>
      </div>

      <div style={{ flex: 1, background: "linear-gradient(135deg, #fff7ed 0%, #ffedd5 50%, #fff7ed 100%)", display: "flex", alignItems: "center", justifyContent: "center", padding: "3rem", position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", inset: 0, backgroundImage: "radial-gradient(circle at 30% 40%, rgba(249,115,22,0.15) 0%, transparent 50%), radial-gradient(circle at 70% 70%, rgba(251,146,60,0.1) 0%, transparent 50%)" }} />
        <div style={{ position: "relative", textAlign: "center", color: "#7c2d12" }}>
          <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 32, fontWeight: 700, lineHeight: 1.2, marginBottom: "1rem", letterSpacing: "-0.5px" }}>Your organization's<br /><span style={{ background: "linear-gradient(90deg, #ea580c, #fb923c)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>intelligence layer</span></h2>
          <p style={{ color: "#9a3412", fontSize: 16, lineHeight: 1.7, maxWidth: 360 }}>Goal-aware priorities across your team tools, with private-by-default context for every role.</p>
          <div style={{ marginTop: "2rem", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            {["Goal-aware priorities", "Role-based views", "Top tasks with reasons", "Private-by-default context"].map(f => (
              <div key={f} style={{ padding: "12px 16px", background: "rgba(255,255,255,0.8)", borderRadius: 12, border: "1px solid #fed7aa", fontSize: 13, color: "#9a3412" }}>{f}</div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const inputStyle = { display: "block", width: "100%", padding: "10px 14px", marginBottom: "12px", background: "#ffffff", border: "1px solid #fed7aa", borderRadius: 10, color: "#7c2d12", fontSize: 14, fontFamily: "'DM Sans', sans-serif", boxSizing: "border-box", outline: "none" };

// ─── SIDEBAR ─────────────────────────────────────────────────────────────────

const NAV = [
  { id: "dashboard", label: "Dashboard", icon: "M3 12L12 3L21 12M5 10V20H9V14H15V20H19V10" },
  { id: "chat", label: "AI Chat", icon: "M8 12H8.01M12 12H12.01M16 12H16.01M21 12C21 16.4183 16.9706 20 12 20C10.4607 20 9.01172 19.6565 7.74467 19.0511L3 20L4.39499 16.28C3.51156 15.0423 3 13.5743 3 12C3 7.58172 7.02944 4 12 4C16.9706 4 21 7.58172 21 12Z" },
  { id: "tasks", label: "Top Tasks", icon: "M9 12L11 14L15 10M21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12Z" },
  { id: "goals", label: "Goals", icon: "M13 10V3L4 14H11L11 21L20 10H13Z" },
  { id: "files", label: "Files", icon: "M9 12H15M9 16H15M17 21H7C5.89543 21 5 20.1046 5 19V5C5 3.89543 5.89543 3 7 3H12.5858C12.851 3 13.1054 3.10536 13.2929 3.29289L18.7071 8.70711C18.8946 8.89464 19 9.14899 19 9.41421V19C19 20.1046 18.1046 21 17 21Z" },
  { id: "integrations", label: "Integrations", icon: "M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" },
  { id: "active", label: "Active Users", icon: "M16 21V19a4 4 0 00-4-4H6a4 4 0 00-4 4v2M12 7a4 4 0 11-8 0 4 4 0 018 0M20 8v6M23 11h-6" },
  { id: "settings", label: "Settings", icon: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z" },
];

function ActiveUsers({ token }) {
  const [users, setUsers] = useState([]);
  const [minutes, setMinutes] = useState(10);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await fetch(`${API_BASE}/users/active?minutes=${minutes}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || data?.details || "Failed to load active users");
      setUsers(data.users || []);
    } catch (e) {
      setError(e?.message || "Failed to load active users");
    }
  }, [token, minutes]);

  useEffect(() => { load(); }, [load]);

  return (
    <div style={{ padding: "2rem", overflowY: "auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "1.5rem" }}>
        <div>
          <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 24, fontWeight: 700, color: "#f1f5f9", margin: "0 0 6px" }}>Active Users</h1>
          <p style={{ color: "#64748b", fontSize: 14, margin: 0 }}>Users active in the last {minutes} minutes.</p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} style={{ ...inputStyle, marginBottom: 0, background: "#0d1117" }}>
            {[5, 10, 15, 30, 60].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
          <button onClick={load} style={{ padding: "10px 14px", borderRadius: 10, border: "1px solid #1e293b", background: "#111827", color: "#e2e8f0", cursor: "pointer", fontFamily: "inherit" }}>Refresh</button>
        </div>
      </div>

      {error && <div style={{ color: "#f87171", fontSize: 13, marginBottom: "1rem", padding: "10px 12px", background: "#1f1010", borderRadius: 10, border: "1px solid #7f1d1d" }}>{error}</div>}

      <div style={{ background: "#111827", borderRadius: 14, border: "1px solid #1e293b", overflow: "hidden" }}>
        <div style={{ padding: "12px 20px", borderBottom: "1px solid #1e293b", display: "grid", gridTemplateColumns: "2fr 2fr 1fr 1fr", gap: 16 }}>
          {["Name", "Email", "Role", "Last seen"].map(h => <span key={h} style={{ fontSize: 11, fontWeight: 600, color: "#475569", textTransform: "uppercase", letterSpacing: "0.5px" }}>{h}</span>)}
        </div>
        {users.length === 0 ? (
          <div style={{ padding: "16px 20px", color: "#64748b", fontSize: 13 }}>No active users in this window.</div>
        ) : (
          users.map(u => (
            <div key={u.id} style={{ padding: "14px 20px", borderBottom: "1px solid #1e293b", display: "grid", gridTemplateColumns: "2fr 2fr 1fr 1fr", gap: 16, alignItems: "center" }}>
              <span style={{ fontSize: 13, fontWeight: 500, color: "#e2e8f0" }}>{u.name}</span>
              <span style={{ fontSize: 12, color: "#94a3b8" }}>{u.email}</span>
              <span style={{ fontSize: 12, color: "#64748b", background: "#1e293b", padding: "2px 8px", borderRadius: 999, display: "inline-block", width: "fit-content" }}>{u.role}</span>
              <span style={{ fontSize: 12, color: "#64748b" }}>{u.lastSeenAt ? new Date(u.lastSeenAt).toLocaleString() : "-"}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function Sidebar({ active, setActive, user, onLogout }) {
  const roleColors = { CEO: "#f97316", Manager: "#10b981", Lead: "#f59e0b", Employee: "#64748b" };
  return (
    <div style={{ width: 240, background: "#fffaf5", borderRight: "1px solid #fed7aa", display: "flex", flexDirection: "column", flexShrink: 0 }}>
      <div style={{ padding: "20px 16px", borderBottom: "1px solid #1e293b" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: "linear-gradient(135deg, #f97316, #fb923c)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none"><path d="M3 10L10 3L17 10" stroke="white" strokeWidth="2" strokeLinecap="round"/><rect x="7" y="10" width="6" height="8" rx="1" stroke="white" strokeWidth="1.5"/></svg>
          </div>
          <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: 16, color: "#7c2d12", letterSpacing: "-0.3px" }}>FlowInsight</span>
        </div>
        <div style={{ marginTop: 12, padding: "10px 12px", background: "linear-gradient(145deg, #1c1917, #292524)", borderRadius: 10, border: "1px solid #fed7aa" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: "linear-gradient(135deg, #f97316, #ea580c)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700, color: "#fff", flexShrink: 0 }}>{user.avatar}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: "#e2e8f0", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={user.name}>{user.name}</div>
              <div style={{ fontSize: 11, color: roleColors[user.role] || "#64748b", fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={`${user.role} · ${user.org}`}>{user.role} · {user.org}</div>
            </div>
          </div>
        </div>
      </div>

      <nav style={{ flex: 1, padding: "12px 8px", overflowY: "auto" }}>
        {NAV.map(item => (
          <button key={item.id} onClick={() => setActive(item.id)} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "9px 12px", borderRadius: 9, border: "none", background: active === item.id ? "#ffedd5" : "transparent", color: active === item.id ? "#c2410c" : "#9a3412", fontWeight: active === item.id ? 600 : 400, fontSize: 14, cursor: "pointer", marginBottom: 2, textAlign: "left", fontFamily: "'DM Sans', sans-serif", transition: "all 0.15s" }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d={item.icon} />
            </svg>
            {item.label}
            {item.id === "chat" && <span style={{ marginLeft: "auto", width: 6, height: 6, borderRadius: "50%", background: "#10b981" }} />}
          </button>
        ))}
      </nav>

      <div style={{ padding: "12px 8px", borderTop: "1px solid #1e293b" }}>
        <button onClick={onLogout} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "9px 12px", borderRadius: 9, border: "none", background: "transparent", color: "#475569", fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17L21 12L16 7M21 12H9"/></svg>
          Sign Out
        </button>
      </div>
    </div>
  );
}

// ─── DASHBOARD ────────────────────────────────────────────────────────────────

function Dashboard({ user, setActive, tasks = [], goals = [], files = [], usersCount = 1 }) {
  const cards = [
    { label: "Active Tasks", value: tasks.length, color: "#ea580c", sub: `${tasks.filter(t => String(t.status).includes("IN_PROGRESS")).length} in progress` },
    { label: "Active Goals", value: goals.length, color: "#f97316", sub: `${goals.length ? Math.round(goals.reduce((s, g) => s + (g.progress || 0), 0) / goals.length) : 0}% avg progress` },
    { label: "Team Members", value: usersCount, color: "#fb923c", sub: "Tenant-scoped users" },
    { label: "Files Uploaded", value: files.length, color: "#fdba74", sub: "Stored in your org scope" },
  ];

  return (
    <div style={{ padding: "2rem", overflowY: "auto", height: "100%" }}>
      <div style={{ marginBottom: "2rem" }}>
        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 26, fontWeight: 700, color: "#f1f5f9", margin: "0 0 6px", letterSpacing: "-0.5px" }}>Good morning, {user.name.split(" ")[0]} 👋</h1>
        <p style={{ color: "#64748b", fontSize: 14, margin: 0 }}>Here's what's happening at {user.org} today.</p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, marginBottom: "2rem" }}>
        {cards.map(c => (
          <div key={c.label} style={{ background: "#111827", borderRadius: 14, border: "1px solid #1e293b", padding: "1.25rem" }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: c.color + "20", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
              <div style={{ width: 16, height: 16, borderRadius: 4, background: c.color }} />
            </div>
            <div style={{ fontSize: 28, fontWeight: 700, color: "#f1f5f9", fontFamily: "'Space Grotesk', sans-serif", lineHeight: 1 }}>{c.value}</div>
            <div style={{ fontSize: 13, color: "#94a3b8", marginTop: 4 }}>{c.label}</div>
            <div style={{ fontSize: 11, color: "#475569", marginTop: 4 }}>{c.sub}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
        <div style={{ background: "#111827", borderRadius: 14, border: "1px solid #1e293b", padding: "1.5rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
            <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600, color: "#e2e8f0", fontSize: 16, margin: 0 }}>Priority Tasks</h3>
            <button onClick={() => setActive("tasks")} style={{ fontSize: 12, color: "#f97316", background: "none", border: "none", cursor: "pointer", fontFamily: "inherit" }}>View all →</button>
          </div>
          {rankTasks(tasks, goals).slice(0, 3).map(t => {
            const pc = priorityColor(t.priority);
            return (
              <div key={t.id} style={{ padding: "10px 12px", background: "#0d1117", borderRadius: 10, marginBottom: 8, border: "1px solid #1e293b", display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 8, height: 8, borderRadius: 2, background: pc.text, flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 500, color: "#e2e8f0", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.title}</div>
                  <div style={{ fontSize: 11, color: "#475569", marginTop: 2 }}>Due {formatTaskDate(t.deadline)} · {t.goal || "—"}</div>
                </div>
                <span style={{ fontSize: 11, fontWeight: 600, color: pc.text, background: pc.bg, padding: "2px 8px", borderRadius: 20, flexShrink: 0, border: `1px solid ${pc.border}` }}>{t.priority}</span>
              </div>
            );
          })}
        </div>

        <div style={{ background: "#111827", borderRadius: 14, border: "1px solid #1e293b", padding: "1.5rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
            <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600, color: "#e2e8f0", fontSize: 16, margin: 0 }}>Active Goals</h3>
            <button onClick={() => setActive("goals")} style={{ fontSize: 12, color: "#f97316", background: "none", border: "none", cursor: "pointer", fontFamily: "inherit" }}>View all →</button>
          </div>
          {goals.map(g => (
            <div key={g.id} style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 500, color: "#e2e8f0" }}>{g.title}</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: g.color || "#ea580c" }}>{g.progress}%</span>
              </div>
              <div style={{ height: 5, background: "#1e293b", borderRadius: 3, overflow: "hidden" }}>
                <div style={{ height: "100%", width: g.progress + "%", background: g.color || "#ea580c", borderRadius: 3, transition: "width 0.6s" }} />
              </div>
              <div style={{ fontSize: 11, color: "#475569", marginTop: 4 }}>{g.period}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── AI CHAT ──────────────────────────────────────────────────────────────────

function Chat({ user, onStoreChat }) {
  const [messages, setMessages] = useState([
    { role: "assistant", content: `Hi ${user.name.split(" ")[0]}! I'm your FlowInsights AI assistant. I have context on your tasks, goals, and files — all filtered for your **${user.role}** role. What would you like to know?` }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const sendMessage = useCallback(async (text) => {
    const userMsg = text || input.trim();
    if (!userMsg || loading) return;
    setInput("");
    setMessages(prev => [...prev, { role: "user", content: userMsg }]);
    setLoading(true);

    try {
      const reply = await onStoreChat(userMsg);
      setMessages(prev => [...prev, { role: "assistant", content: reply }]);
    } catch (e) {
      setMessages(prev => [...prev, { role: "assistant", content: "I encountered an error. Please try again." }]);
    }
    setLoading(false);
  }, [input, loading, messages, user]);

  const renderContent = (text) => {
    return text.split('\n').map((line, i) => {
      if (line.startsWith('**') && line.endsWith('**')) return <strong key={i} style={{ display: "block", color: "#e2e8f0", marginBottom: 4 }}>{line.slice(2, -2)}</strong>;
      if (line.startsWith('- ')) return <div key={i} style={{ display: "flex", gap: 8, marginBottom: 4 }}><span style={{ color: "#f97316" }}>•</span><span>{line.slice(2)}</span></div>;
      if (line.startsWith('# ')) return <strong key={i} style={{ display: "block", fontSize: 15, color: "#f1f5f9", marginBottom: 6 }}>{line.slice(2)}</strong>;
      return <span key={i}>{line}{'\n'}</span>;
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "#0d1117" }}>
      <div style={{ padding: "16px 24px", borderBottom: "1px solid #1e293b", background: "#111827" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 10, height: 10, borderRadius: "50%", background: "#10b981" }} />
          <span style={{ fontWeight: 600, color: "#e2e8f0", fontSize: 15 }}>FlowInsights AI</span>
          <span style={{ fontSize: 12, color: "#475569", background: "#1e293b", padding: "2px 10px", borderRadius: 20 }}>Context-aware · Role: {user.role}</span>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "1.5rem" }}>
        {messages.map((m, i) => (
          <div key={i} style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start", marginBottom: 16 }}>
            {m.role === "assistant" && (
              <div style={{ width: 32, height: 32, borderRadius: 10, background: "linear-gradient(135deg, #f97316, #fb923c)", display: "flex", alignItems: "center", justifyContent: "center", marginRight: 10, flexShrink: 0, marginTop: 2 }}>
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none"><path d="M10 2L12.5 7.5L18 8.5L14 12.5L15 18L10 15.5L5 18L6 12.5L2 8.5L7.5 7.5L10 2Z" stroke="white" strokeWidth="1.5"/></svg>
              </div>
            )}
            <div style={{ maxWidth: "72%", padding: "12px 16px", borderRadius: m.role === "user" ? "16px 16px 4px 16px" : "16px 16px 16px 4px", background: m.role === "user" ? "linear-gradient(135deg, #f97316, #fb923c)" : "#111827", border: m.role === "assistant" ? "1px solid #1e293b" : "none", color: "#e2e8f0", fontSize: 14, lineHeight: 1.7 }}>
              {renderContent(m.content)}
            </div>
          </div>
        ))}
        {loading && (
          <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
            <div style={{ width: 32, height: 32, borderRadius: 10, background: "linear-gradient(135deg, #f97316, #fb923c)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none"><path d="M10 2L12.5 7.5L18 8.5L14 12.5L15 18L10 15.5L5 18L6 12.5L2 8.5L7.5 7.5L10 2Z" stroke="white" strokeWidth="1.5"/></svg>
            </div>
            <div style={{ padding: "12px 16px", background: "#111827", border: "1px solid #1e293b", borderRadius: "16px 16px 16px 4px", display: "flex", gap: 6, alignItems: "center" }}>
              {[0, 1, 2].map(i => <div key={i} style={{ width: 6, height: 6, borderRadius: "50%", background: "#f97316", animation: `pulse 1.2s ease-in-out ${i * 0.2}s infinite` }} />)}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div style={{ padding: "12px 24px 20px" }}>
        <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
          {CHAT_SUGGESTIONS.map(s => (
            <button key={s} onClick={() => sendMessage(s)} style={{ padding: "6px 12px", background: "#111827", border: "1px solid #1e293b", borderRadius: 20, color: "#64748b", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>{s}</button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 10, background: "#111827", border: "1px solid #1e293b", borderRadius: 14, padding: "8px 8px 8px 16px" }}>
          <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === "Enter" && !e.shiftKey && sendMessage()} placeholder="Ask about your tasks, goals, or team…" style={{ flex: 1, background: "none", border: "none", color: "#e2e8f0", fontSize: 14, outline: "none", fontFamily: "inherit" }} />
          <button onClick={() => sendMessage()} disabled={!input.trim() || loading} style={{ padding: "8px 16px", borderRadius: 10, border: "none", background: input.trim() && !loading ? "linear-gradient(135deg, #f97316, #fb923c)" : "#1e293b", color: "#fff", fontWeight: 600, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>Send</button>
        </div>
      </div>
      <style>{`@keyframes pulse { 0%, 100% { opacity: 0.3; transform: scale(0.8); } 50% { opacity: 1; transform: scale(1); } }`}</style>
    </div>
  );
}

// ─── TOP TASKS ────────────────────────────────────────────────────────────────

function TopTasks({ user, tasksSource }) {
  const tasks = rankTasks(tasksSource || []).slice(0, 5);
  return (
    <div style={{ padding: "2rem", overflowY: "auto" }}>
      <div style={{ marginBottom: "2rem" }}>
        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 24, fontWeight: 700, color: "#f1f5f9", margin: "0 0 6px" }}>Top Priority Tasks</h1>
        <p style={{ color: "#64748b", fontSize: 14, margin: 0 }}>Ranked by deadline, goal alignment, and role relevance for your {user.role} view.</p>
      </div>
      {tasks.map((t, i) => {
        const pc = priorityColor(t.priority);
        return (
          <div key={t.id} style={{ background: "#111827", borderRadius: 14, border: "1px solid #1e293b", padding: "1.25rem 1.5rem", marginBottom: 12, display: "flex", gap: 16, alignItems: "flex-start" }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: i === 0 ? "linear-gradient(135deg, #f97316, #fb923c)" : "#1e293b", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, color: i === 0 ? "#fff" : "#64748b", fontSize: 16, flexShrink: 0 }}>#{i + 1}</div>
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600, color: "#e2e8f0", fontSize: 15, margin: 0 }}>{t.title}</h3>
                <span style={{ fontSize: 11, fontWeight: 600, color: pc.text, background: pc.bg, padding: "2px 8px", borderRadius: 20, border: `1px solid ${pc.border}` }}>{t.priority}</span>
                <span style={{ fontSize: 11, color: "#475569", background: "#1e293b", padding: "2px 8px", borderRadius: 20 }}>{t.status}</span>
              </div>
              <div style={{ display: "flex", gap: 16, marginBottom: 10 }}>
                <span style={{ fontSize: 12, color: "#64748b" }}>📅 Due {formatTaskDate(t.deadline)}</span>
                <span style={{ fontSize: 12, color: "#64748b" }}>🎯 {t.goal}</span>
              </div>
              <div style={{ padding: "8px 12px", background: "#0d1117", borderRadius: 8, border: "1px solid #1e293b" }}>
                <span style={{ fontSize: 12, color: "#94a3b8" }}>💡 {t.reasoning}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── GOALS ───────────────────────────────────────────────────────────────────

function Goals({ user, goalsSource, onCreateGoal }) {
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ title: "", period: "Q2 2026", progress: 0 });

  const addGoal = async () => {
    if (!form.title) return;
    await onCreateGoal?.(form);
    setForm({ title: "", period: "Q2 2026", progress: 0 });
    setShowNew(false);
  };

  return (
    <div style={{ padding: "2rem", overflowY: "auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "2rem" }}>
        <div>
          <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 24, fontWeight: 700, color: "#f1f5f9", margin: "0 0 6px" }}>Goals</h1>
          <p style={{ color: "#64748b", fontSize: 14, margin: 0 }}>Track quarterly and half-yearly objectives.</p>
        </div>
        {canManageGoals(user.role) && (
          <button onClick={() => setShowNew(!showNew)} style={{ padding: "9px 18px", background: "linear-gradient(135deg, #f97316, #fb923c)", border: "none", borderRadius: 10, color: "#fff", fontWeight: 600, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>+ New Goal</button>
        )}
      </div>

      {showNew && (
        <div style={{ background: "#111827", border: "1px solid #f97316", borderRadius: 14, padding: "1.5rem", marginBottom: 20 }}>
          <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", color: "#e2e8f0", fontSize: 16, margin: "0 0 1rem" }}>Create Goal</h3>
          <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Goal title" style={{ ...inputStyle, background: "#0d1117", marginBottom: 10 }} />
          <select value={form.period} onChange={e => setForm({ ...form, period: e.target.value })} style={{ ...inputStyle, background: "#0d1117", marginBottom: 10 }}>
            {["Q1 2026", "Q2 2026", "H1 2026", "H2 2026", "Annual 2026"].map(p => <option key={p}>{p}</option>)}
          </select>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={addGoal} style={{ padding: "9px 18px", background: "#f97316", border: "none", borderRadius: 10, color: "#fff", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>Create</button>
            <button onClick={() => setShowNew(false)} style={{ padding: "9px 18px", background: "#1e293b", border: "none", borderRadius: 10, color: "#94a3b8", cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16 }}>
        {(goalsSource || []).map(g => (
            <div key={g.id} style={{ background: "#111827", borderRadius: 16, border: "1px solid #1e293b", padding: "1.5rem", position: "relative", overflow: "hidden" }}>
            <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: g.color || "#ea580c" }} />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "1rem" }}>
              <div>
                <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600, color: "#e2e8f0", fontSize: 16, margin: "0 0 4px" }}>{g.title}</h3>
                <span style={{ fontSize: 12, color: "#64748b", background: "#1e293b", padding: "2px 10px", borderRadius: 20 }}>{g.period}</span>
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, fontFamily: "'Space Grotesk', sans-serif", color: g.color || "#ea580c" }}>{g.progress}%</div>
            </div>
            <div style={{ height: 6, background: "#1e293b", borderRadius: 3, overflow: "hidden", marginBottom: 12 }}>
              <div style={{ height: "100%", width: g.progress + "%", background: g.color || "#ea580c", borderRadius: 3 }} />
            </div>
            <div style={{ display: "flex", gap: 16 }}>
              <span style={{ fontSize: 12, color: "#64748b" }}>📋 {g.tasks ?? 0} linked tasks</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── FILES ───────────────────────────────────────────────────────────────────

function Files({ filesSource = [], token = "", onUploaded }) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef();

  const uploadMeta = async (file) => {
    const name = file?.name || "unnamed";
    const sizeBytes = Number(file?.size || 0);
    const ext = String(name.split(".").pop() || "").toLowerCase();
    const type = ext || String(file?.type || "file").split("/").pop() || "file";

    const res = await fetch(`${API_BASE}/files`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name, type, sizeBytes }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || data?.error || data?.details || "File save failed");
    return data.file;
  };

  const handleDrop = (e) => {
    e.preventDefault(); setDragging(false);
    const picked = Array.from(e.dataTransfer.files || []);
    if (!picked.length) return;
    setError("");
    setUploading(true);
    Promise.all(picked.map(uploadMeta))
      .then(() => onUploaded?.())
      .catch((err) => setError(err?.message || "Upload failed"))
      .finally(() => setUploading(false));
  };

  const handleSelect = (e) => {
    const picked = Array.from(e.target.files || []);
    if (!picked.length) return;
    setError("");
    setUploading(true);
    Promise.all(picked.map(uploadMeta))
      .then(() => onUploaded?.())
      .catch((err) => setError(err?.message || "Upload failed"))
      .finally(() => setUploading(false));
  };

  return (
    <div style={{ padding: "2rem", overflowY: "auto" }}>
      <div style={{ marginBottom: "2rem" }}>
        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 24, fontWeight: 700, color: "#f1f5f9", margin: "0 0 6px" }}>Files</h1>
        <p style={{ color: "#64748b", fontSize: 14, margin: 0 }}>Upload PDFs, DOCX, images, videos, and markdown for AI context.</p>
      </div>

      <div onDrop={handleDrop} onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onClick={() => inputRef.current?.click()} style={{ border: `2px dashed ${dragging ? "#f97316" : "#1e293b"}`, borderRadius: 16, padding: "2.5rem", textAlign: "center", cursor: uploading ? "progress" : "pointer", marginBottom: "1.5rem", background: dragging ? "rgba(249,115,22,0.08)" : "transparent", transition: "all 0.2s", opacity: uploading ? 0.7 : 1 }}>
        <input ref={inputRef} type="file" multiple accept=".pdf,.docx,.md,.jpg,.png,.mp4" onChange={handleSelect} style={{ display: "none" }} />
        <div style={{ fontSize: 36, marginBottom: 12 }}>📁</div>
        <div style={{ color: "#e2e8f0", fontWeight: 600, marginBottom: 4 }}>{uploading ? "Saving files..." : "Drop files here or click to upload"}</div>
        <div style={{ color: "#475569", fontSize: 13 }}>PDF, DOCX, Markdown, Images, Videos</div>
      </div>

      {error && <div style={{ color: "#f87171", fontSize: 13, marginBottom: "1rem", padding: "10px 12px", background: "#1f1010", borderRadius: 10, border: "1px solid #7f1d1d" }}>{error}</div>}

      <div style={{ background: "#111827", borderRadius: 14, border: "1px solid #1e293b", overflow: "hidden" }}>
        <div style={{ padding: "12px 20px", borderBottom: "1px solid #1e293b", display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", gap: 16 }}>
          {["File", "Type", "Size", "Uploaded"].map(h => <span key={h} style={{ fontSize: 11, fontWeight: 600, color: "#475569", textTransform: "uppercase", letterSpacing: "0.5px" }}>{h}</span>)}
        </div>
        {filesSource.map(f => (
          <div key={f.id} style={{ padding: "14px 20px", borderBottom: "1px solid #1e293b", display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", gap: 16, alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 20 }}>{fileIcon(f.type)}</span>
              <span style={{ fontSize: 13, fontWeight: 500, color: "#e2e8f0" }}>{f.name}</span>
            </div>
            <span style={{ fontSize: 12, color: "#64748b", background: "#1e293b", padding: "2px 8px", borderRadius: 6, display: "inline-block" }}>{f.type.toUpperCase()}</span>
            <span style={{ fontSize: 12, color: "#64748b" }}>{f.size || (f.sizeBytes ? `${(f.sizeBytes / (1024 * 1024)).toFixed(1)} MB` : "-")}</span>
            <span style={{ fontSize: 12, color: "#64748b" }}>{f.uploaded || (f.createdAt ? new Date(f.createdAt).toISOString().slice(0, 10) : "-")}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── INTEGRATIONS ─────────────────────────────────────────────────────────────

const INTEGRATION_CONFIGS = {
  CLICKUP: {
    name: "ClickUp",
    icon: "📋",
    color: "#7B68EE",
    fields: [{ key: "apiToken", label: "API Token", type: "password", placeholder: "pk_..." }],
    syncable: true,
    description: "Connect ClickUp to sync tasks and priorities",
  },
  NOTION: {
    name: "Notion",
    icon: "📓",
    color: "#000000",
    fields: [{ key: "apiToken", label: "Integration Token", type: "password", placeholder: "secret_..." }],
    syncable: true,
    description: "Import databases and pages from Notion",
  },
  SLACK: {
    name: "Slack",
    icon: "💬",
    color: "#4A154B",
    fields: [{ key: "apiToken", label: "Bot Token", type: "password", placeholder: "xoxb-..." }],
    syncable: false,
    description: "Connect Slack for team communication context",
  },
  JIRA: {
    name: "Jira",
    icon: "🔷",
    color: "#0052CC",
    fields: [
      { key: "domain", label: "Domain", type: "text", placeholder: "yourcompany" },
      { key: "email", label: "Email", type: "email", placeholder: "you@company.com" },
      { key: "apiToken", label: "API Token", type: "password", placeholder: "Your Jira API token" }
    ],
    syncable: true,
    description: "Sync issues and projects from Jira",
  },
  GITHUB: {
    name: "GitHub",
    icon: "🐙",
    color: "#181717",
    fields: [{ key: "apiToken", label: "Personal Access Token", type: "password", placeholder: "ghp_..." }],
    syncable: true,
    description: "Import issues and pull requests",
  },
  ASANA: {
    name: "Asana",
    icon: "✓",
    color: "#F06A6A",
    fields: [{ key: "apiToken", label: "Personal Access Token", type: "password", placeholder: "Your Asana token" }],
    syncable: true,
    description: "Connect Asana workspaces and tasks",
  },
  TRELLO: {
    name: "Trello",
    icon: "📋",
    color: "#0079BF",
    fields: [
      { key: "apiKey", label: "API Key", type: "text", placeholder: "Your API key" },
      { key: "apiToken", label: "Token", type: "password", placeholder: "Your Trello token" }
    ],
    syncable: true,
    description: "Sync boards and cards from Trello",
  },
  LINEAR: {
    name: "Linear",
    icon: "⚡",
    color: "#5E6AD2",
    fields: [{ key: "apiToken", label: "API Key", type: "password", placeholder: "lin_api_..." }],
    syncable: true,
    description: "Import issues from Linear",
  },
};

function IntegrationCard({ config, provider, token, onConnect, onDisconnect, onSync }) {
  const [formData, setFormData] = useState({});
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const checkStatus = async () => {
      try {
        const res = await fetch(`${API_BASE}/integrations/${provider}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        if (res.ok) setConnected(Boolean(data.connected));
      } catch (e) {
        console.error(`Failed to check ${provider} status:`, e);
      }
    };
    checkStatus();
  }, [provider, token]);

  const handleConnect = async () => {
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/integrations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ provider, credentials: formData }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Connection failed");
      setConnected(true);
      setExpanded(false);
      await onConnect?.();
    } catch (e) {
      setError(e.message || "Connection failed");
    }
    setLoading(false);
  };

  const handleDisconnect = async () => {
    setLoading(true);
    try {
      await fetch(`${API_BASE}/integrations/${provider}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      setConnected(false);
      setFormData({});
    } catch (e) {
      setError(e.message || "Disconnect failed");
    }
    setLoading(false);
    await onDisconnect?.();
  };

  return (
    <div style={{ background: "#ffffff", borderRadius: 16, border: "1px solid #fed7aa", padding: "1.5rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: expanded ? "1rem" : 0 }}>
        <div style={{ width: 44, height: 44, borderRadius: 12, background: "#ffedd5", border: "1px solid #fed7aa", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22 }}>
          {config.icon}
        </div>
        <div style={{ flex: 1 }}>
          <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600, color: "#7c2d12", fontSize: 16, margin: 0 }}>
            {config.name}
          </h3>
          <span style={{ fontSize: 12, color: connected ? "#16a34a" : "#9a3412" }}>
            {connected ? "✓ Connected" : "Not connected"}
          </span>
        </div>
        {!connected && (
          <button
            onClick={() => setExpanded(!expanded)}
            style={{ padding: "8px 16px", background: expanded ? "#f97316" : "linear-gradient(135deg, #f97316, #fb923c)", border: "none", borderRadius: 8, color: "#fff", fontWeight: 600, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}
          >
            {expanded ? "Cancel" : "Connect"}
          </button>
        )}
        {connected && (
          <button
            onClick={handleDisconnect}
            disabled={loading}
            style={{ padding: "8px 16px", background: "transparent", border: "1px solid #fecaca", borderRadius: 8, color: "#b91c1c", fontWeight: 600, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}
          >
            Disconnect
          </button>
        )}
      </div>

      {expanded && (
        <>
          <p style={{ fontSize: 13, color: "#9a3412", marginBottom: 12 }}>{config.description}</p>
          {error && (
            <div style={{ color: "#b91c1c", fontSize: 13, marginBottom: 12, padding: "8px 12px", background: "#fef2f2", borderRadius: 8 }}>
              {error}
            </div>
          )}
          {config.fields.map(field => (
            <input
              key={field.key}
              type={field.type}
              value={formData[field.key] || ""}
              onChange={e => setFormData({ ...formData, [field.key]: e.target.value })}
              placeholder={field.placeholder}
              style={{ ...inputStyle, marginBottom: 10 }}
            />
          ))}
          <button
            onClick={handleConnect}
            disabled={loading || !Object.values(formData).every(v => v?.trim())}
            style={{ padding: "10px 20px", background: "linear-gradient(135deg, #f97316, #fb923c)", border: "none", borderRadius: 10, color: "#fff", fontWeight: 600, cursor: "pointer", fontFamily: "inherit", width: "100%" }}
          >
            {loading ? "Connecting..." : "Connect"}
          </button>
        </>
      )}
    </div>
  );
}

function Integrations({ token, onSynced }) {
  const [clickupApiKey, setClickupApiKey] = useState("");
  const [clickupConnected, setClickupConnected] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [lastSync, setLastSync] = useState(null);

  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  const refreshClickUpStatus = useCallback(async () => {
    const res = await fetch(`${API_BASE}/integrations/clickup`, { headers: { Authorization: `Bearer ${token}` } });
    const data = await res.json();
    if (res.ok) setClickupConnected(Boolean(data.connected));
  }, [token]);

  useEffect(() => { refreshClickUpStatus(); }, [refreshClickUpStatus]);

  const syncClickUp = async () => {
    setError("");
    setSyncing(true);
    try {
      const res = await fetch(`${API_BASE}/integrations/clickup/sync`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Sync failed");
      setLastSync(data);
      await onSynced?.();
    } catch (e) {
      setError(e.message || "Sync failed");
    }
    setSyncing(false);
  };

  const connectClickUp = async () => {
    if (!clickupApiKey.trim()) return;
    setError("");
    setSyncing(true);
    try {
      const res = await fetch(`${API_BASE}/integrations/clickup`, { method: "POST", headers, body: JSON.stringify({ apiToken: clickupApiKey.trim() }) });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Connect failed");
      setClickupConnected(true);
      await syncClickUp();
    } catch (e) {
      setError(e.message || "Connect failed");
    }
    setSyncing(false);
  };

  const disconnectClickUp = async () => {
    await fetch(`${API_BASE}/integrations/clickup`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    setClickupConnected(false);
    setClickupApiKey("");
    setLastSync(null);
  };

  return (
    <div style={{ padding: "2rem", overflowY: "auto" }}>
      <div style={{ marginBottom: "2rem" }}>
        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 24, fontWeight: 700, color: "#7c2d12", margin: "0 0 6px" }}>Integrations</h1>
        <p style={{ color: "#9a3412", fontSize: 14, margin: 0 }}>Connect your productivity tools to sync tasks and context into FlowInsight.</p>
      </div>

      <div style={{ background: "#ffffff", borderRadius: 16, border: "1px solid #fed7aa", padding: "1.5rem", marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: "1.25rem" }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: "#ffedd5", border: "1px solid #fed7aa", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22 }}>📋</div>
          <div>
            <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600, color: "#7c2d12", fontSize: 16, margin: 0 }}>ClickUp</h3>
            <span style={{ fontSize: 12, color: clickupConnected ? "#16a34a" : "#9a3412" }}>{clickupConnected ? "✓ Connected" : "Not connected"}</span>
          </div>
        </div>
        {error && <div style={{ color: "#b91c1c", fontSize: 13, marginBottom: 12, padding: "8px 12px", background: "#fef2f2", borderRadius: 8 }}>{error}</div>}
        <p style={{ fontSize: 13, color: "#9a3412", marginBottom: 12 }}>Paste your ClickUp personal API token (from ClickUp Settings → Apps).</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <input value={clickupApiKey} onChange={e => setClickupApiKey(e.target.value)} placeholder="pk_..." type="password" autoComplete="off" style={{ ...inputStyle, flex: 1, minWidth: 200, margin: 0 }} />
          <button onClick={connectClickUp} disabled={syncing || !clickupApiKey.trim()} style={{ padding: "10px 20px", background: "linear-gradient(135deg, #f97316, #fb923c)", border: "none", borderRadius: 10, color: "#fff", fontWeight: 600, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>{syncing ? "Working..." : "Connect & sync"}</button>
          {clickupConnected && (
            <>
              <button onClick={syncClickUp} disabled={syncing} style={{ padding: "10px 20px", background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 10, color: "#c2410c", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>Sync again</button>
              <button onClick={disconnectClickUp} style={{ padding: "10px 20px", background: "transparent", border: "1px solid #fecaca", borderRadius: 10, color: "#b91c1c", cursor: "pointer", fontFamily: "inherit" }}>Disconnect</button>
            </>
          )}
        </div>
        {lastSync && <p style={{ fontSize: 12, color: "#9a3412", marginTop: 12 }}>Last sync: {lastSync.synced} tasks stored and vector-indexed (up to 100).</p>}
      </div>

      <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 18, fontWeight: 600, color: "#7c2d12", marginBottom: "1rem" }}>More Integrations</h2>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        {Object.entries(INTEGRATION_CONFIGS)
          .filter(([key]) => key !== "CLICKUP")
          .map(([provider, config]) => (
            <IntegrationCard
              key={provider}
              config={config}
              provider={provider}
              token={token}
              onConnect={onSynced}
              onDisconnect={onSynced}
            />
          ))}
      </div>
    </div>
  );
}

// ─── SETTINGS ─────────────────────────────────────────────────────────────────

function Settings({ user }) {
  const members = [{ name: user.name, role: user.role, avatar: user.avatar, email: user.email }];
  return (
    <div style={{ padding: "2rem", overflowY: "auto" }}>
      <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 24, fontWeight: 700, color: "#f1f5f9", margin: "0 0 2rem" }}>Settings</h1>

      <div style={{ background: "#111827", borderRadius: 16, border: "1px solid #1e293b", padding: "1.5rem", marginBottom: 20 }}>
        <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600, color: "#e2e8f0", fontSize: 16, margin: "0 0 1rem" }}>Organization</h3>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div style={{ padding: "12px 16px", background: "#0d1117", borderRadius: 10, border: "1px solid #1e293b" }}>
            <div style={{ fontSize: 11, color: "#475569", marginBottom: 4 }}>ORG NAME</div>
            <div style={{ fontSize: 14, fontWeight: 500, color: "#e2e8f0" }}>{user.org}</div>
          </div>
          <div style={{ padding: "12px 16px", background: "#0d1117", borderRadius: 10, border: "1px solid #1e293b" }}>
            <div style={{ fontSize: 11, color: "#475569", marginBottom: 4 }}>PLAN</div>
            <div style={{ fontSize: 14, fontWeight: 500, color: "#e2e8f0" }}>Base · 5 seats</div>
          </div>
          <div style={{ padding: "12px 16px", background: "#0d1117", borderRadius: 10, border: "1px solid #1e293b" }}>
            <div style={{ fontSize: 11, color: "#475569", marginBottom: 4 }}>ORG ID</div>
            <div style={{ fontSize: 13, color: "#64748b", fontFamily: "monospace" }}>{user.org_id}</div>
          </div>
          <div style={{ padding: "12px 16px", background: "#0d1117", borderRadius: 10, border: "1px solid #1e293b" }}>
            <div style={{ fontSize: 11, color: "#475569", marginBottom: 4 }}>YOUR ROLE</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: "#f97316" }}>{user.role}</div>
          </div>
        </div>
      </div>

      <div style={{ background: "#111827", borderRadius: 16, border: "1px solid #1e293b", padding: "1.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
          <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600, color: "#e2e8f0", fontSize: 16, margin: 0 }}>Team Members</h3>
          <span style={{ fontSize: 12, color: "#64748b" }}>{members.length}/5 seats used</span>
        </div>
        {members.map((m, i) => {
          const roleColors = { OWNER: "#ea580c", ADMIN: "#f59e0b", MEMBER: "#9a3412", CEO: "#ea580c", Manager: "#f59e0b", Lead: "#fb923c", Employee: "#9a3412" };
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: i < members.length - 1 ? "1px solid #1e293b" : "none" }}>
              <div style={{ width: 36, height: 36, borderRadius: 10, background: "linear-gradient(135deg, #f97316, #fb923c)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: "#fff" }}>{m.avatar}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 500, color: "#e2e8f0" }}>{m.name}</div>
                <div style={{ fontSize: 12, color: "#64748b" }}>{m.email}</div>
              </div>
              <span style={{ fontSize: 12, fontWeight: 600, color: roleColors[m.role], background: roleColors[m.role] + "20", padding: "3px 10px", borderRadius: 20 }}>{m.role}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── ROOT APP ─────────────────────────────────────────────────────────────────

export default function App() {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem("flowinsight_token") || "");
  const [active, setActive] = useState("dashboard");
  const [backendData, setBackendData] = useState({ organizations: [], users: [], tasks: [], goals: [], files: [], chatHistory: [] });

  const loadData = useCallback(async (authToken) => {
    if (!authToken) return;
    const headers = { Authorization: `Bearer ${authToken}` };
    const [dashboardRes, chatRes, metricsRes] = await Promise.all([
      fetch(`${API_BASE}/dashboard`, { headers }),
      fetch(`${API_BASE}/chat/history`, { headers }),
      fetch(`${API_BASE}/metrics`, { headers }),
    ]);
    const dashboard = await dashboardRes.json();
    const chat = await chatRes.json();
    const metrics = await metricsRes.json();
    setBackendData({
      organizations: user ? [{ org_id: user.org_id, org: user.org }] : [],
      users: user ? [{ user_id: user.user_id, name: user.name, email: user.email, role: user.role, org_id: user.org_id }] : [],
      tasks: dashboard.tasks || [],
      goals: dashboard.goals || [],
      files: dashboard.files || [],
      chatHistory: chat.messages || [],
      metrics,
    });
  }, [user]);

  const createGoal = useCallback(async (form) => {
    const response = await fetch(`${API_BASE}/goals`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(form),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Goal create failed");
    await loadData(token);
  }, [token, loadData]);

  const storeChat = useCallback(async (userText) => {
    const response = await fetch(`${API_BASE}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ content: userText }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Chat failed");
    await loadData(token);
    return data.reply;
  }, [token, loadData]);

  useEffect(() => {
    if (token && user) loadData(token);
  }, [token, user, loadData]);

  useEffect(() => {
    if (!token || !user) return undefined;
    const ping = async () => {
      try {
        await fetch(`${API_BASE}/presence/ping`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // ignore
      }
    };
    ping();
    const id = setInterval(ping, 30000);
    return () => clearInterval(id);
  }, [token, user]);

  if (!user) {
    return <AuthScreen onAuth={(sessionUser) => {
      setUser(sessionUser);
      setToken(sessionUser.token);
      localStorage.setItem("flowinsight_token", sessionUser.token);
    }} />;
  }

  const pages = {
    dashboard: <Dashboard user={user} setActive={setActive} tasks={backendData.tasks} goals={backendData.goals} files={backendData.files} usersCount={(backendData.users || []).length} />,
    chat: <Chat user={user} onStoreChat={storeChat} />,
    tasks: <TopTasks user={user} tasksSource={backendData.tasks || []} />,
    goals: <Goals user={user} goalsSource={backendData.goals || []} onCreateGoal={createGoal} />,
    files: <Files token={token} filesSource={backendData.files || []} onUploaded={() => loadData(token)} />,
    integrations: <Integrations token={token} onSynced={() => loadData(token)} />,
    active: <ActiveUsers token={token} />,
    settings: <Settings user={user} />
  };

  return (
    <div style={{ display: "flex", height: "100vh", fontFamily: "'DM Sans', 'Segoe UI', sans-serif", background: "#fff7ed", overflow: "hidden" }}>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet" />
      <Sidebar active={active} setActive={setActive} user={user} onLogout={() => { setUser(null); setToken(""); localStorage.removeItem("flowinsight_token"); }} />
      <main style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column" }}>
        {pages[active]}
      </main>
    </div>
  );
}
