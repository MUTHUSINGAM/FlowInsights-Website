import dotenv from "dotenv";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendEnv = path.join(__dirname, "../.env");
const rootEnv = path.join(__dirname, "../../.env");

/**
 * Vercel injects env vars; skip reading .env files on the platform.
 * Load root first, then backend — backend/.env wins so Firebase keys there are not overwritten by a minimal root .env.
 */
if (!process.env.VERCEL) {
  if (fs.existsSync(rootEnv)) dotenv.config({ path: rootEnv, override: true });
  if (fs.existsSync(backendEnv)) dotenv.config({ path: backendEnv, override: true });
}

if (!process.env.FIREBASE_PROJECT_ID && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.warn(
    "[env] Firebase Admin not configured: set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY (or GOOGLE_APPLICATION_CREDENTIALS)."
  );
}
