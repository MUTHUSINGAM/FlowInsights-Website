import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import admin from "firebase-admin";

const backendRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function normalizePrivateKey(raw) {
  if (raw == null || raw === "") return "";
  let k = String(raw).trim();
  if ((k.startsWith('"') && k.endsWith('"')) || (k.startsWith("'") && k.endsWith("'"))) {
    k = k.slice(1, -1);
  }
  if (k.includes("\\n")) k = k.replace(/\\n/g, "\n");
  return k.trim();
}

/** Tutorial placeholders and non-PEM strings should not be passed to credential.cert(). */
function isInvalidOrPlaceholderPrivateKey(k) {
  if (!k) return true;
  if (/\.{3}\s*all\s*lines\s*\.{3}/i.test(k)) return true;
  if (!k.includes("BEGIN PRIVATE KEY")) return true;
  return false;
}

function resolveServiceAccountPath(raw) {
  if (raw == null || raw === "") return null;
  let p = String(raw).trim();
  if ((p.startsWith('"') && p.endsWith('"')) || (p.startsWith("'") && p.endsWith("'"))) {
    p = p.slice(1, -1);
  }
  if (path.isAbsolute(p) && fs.existsSync(p)) return p;
  const fromBackend = path.resolve(backendRoot, p);
  if (fs.existsSync(fromBackend)) return fromBackend;
  const fromCwd = path.resolve(process.cwd(), p);
  if (fs.existsSync(fromCwd)) return fromCwd;
  return null;
}

function initFromServiceAccountFile(absPath) {
  const sa = JSON.parse(fs.readFileSync(absPath, "utf8"));
  if (!sa.project_id || !sa.client_email || !sa.private_key) return false;
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: sa.project_id,
      clientEmail: sa.client_email,
      privateKey: normalizePrivateKey(sa.private_key),
    }),
  });
  return true;
}

function initFirebase() {
  if (admin.apps.length) return;

  const jsonRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (jsonRaw) {
    try {
      const parsed = JSON.parse(jsonRaw);
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        admin.initializeApp({
          credential: admin.credential.cert({
            projectId: parsed.project_id,
            clientEmail: parsed.client_email,
            privateKey: normalizePrivateKey(parsed.private_key),
          }),
        });
        return;
      }
    } catch {
      console.warn("[firebase] FIREBASE_SERVICE_ACCOUNT_JSON is set but invalid JSON.");
    }
  }

  const credEnv = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const resolvedCred = resolveServiceAccountPath(credEnv);
  if (credEnv && resolvedCred) {
    try {
      if (initFromServiceAccountFile(resolvedCred)) return;
    } catch (e) {
      console.warn("[firebase] Could not load service account file:", resolvedCred, e?.message || e);
    }
  } else if (credEnv) {
    console.warn(
      "[firebase] GOOGLE_APPLICATION_CREDENTIALS is set but file not found:",
      credEnv,
      "(tried backend folder and process.cwd())"
    );
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  let privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);
  if (privateKey && isInvalidOrPlaceholderPrivateKey(privateKey)) {
    console.warn(
      "[firebase] FIREBASE_PRIVATE_KEY is not a PEM key (file paths belong in GOOGLE_APPLICATION_CREDENTIALS, not FIREBASE_PRIVATE_KEY)."
    );
    privateKey = "";
  }

  if (projectId && clientEmail && privateKey) {
    admin.initializeApp({
      credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
    });
    return;
  }

  console.warn(
    "[firebase] Firebase Admin did not initialize — fix GOOGLE_APPLICATION_CREDENTIALS (path to JSON), FIREBASE_SERVICE_ACCOUNT_JSON, or FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY."
  );
}

initFirebase();

export function getFirestore() {
  if (!admin.apps.length) initFirebase();
  return admin.apps.length ? admin.firestore() : null;
}

export function firebaseMissingEnvHint() {
  const hasJson = Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const credPath = resolveServiceAccountPath(process.env.GOOGLE_APPLICATION_CREDENTIALS);
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKeyRaw = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);
  const privateKey = isInvalidOrPlaceholderPrivateKey(privateKeyRaw) ? "" : privateKeyRaw;
  if (credPath || hasJson) return null;
  if (projectId && clientEmail && privateKey) return null;
  return "Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY in backend/.env (private key as one line with \\n for newlines), or set GOOGLE_APPLICATION_CREDENTIALS to your service account JSON path (e.g. ./serviceAccountKey.json next to backend/package.json), or FIREBASE_SERVICE_ACCOUNT_JSON to the full JSON string.";
}

export { admin };
