import dotenv from "dotenv";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const backendEnv = path.join(__dirname, "../.env");
const rootEnv = path.join(__dirname, "../../.env");

function hasDbPlaceholder(url) {
  return Boolean(url && /\[YOUR-PASSWORD\]|\[YOUR_PASSWORD\]/i.test(url));
}

/**
 * Load backend/.env first, then project root .env with override.
 * Root wins for keys it defines — but if root leaves a placeholder DATABASE_URL/DIRECT_URL,
 * keep the backend values (common when root .env is an old template).
 */
let backendParsed = {};
if (fs.existsSync(backendEnv)) {
  try {
    backendParsed = dotenv.parse(fs.readFileSync(backendEnv, "utf8"));
  } catch {
    backendParsed = {};
  }
  dotenv.config({ path: backendEnv, override: true });
}
if (fs.existsSync(rootEnv)) {
  dotenv.config({ path: rootEnv, override: true });
}

if (hasDbPlaceholder(process.env.DATABASE_URL) && backendParsed.DATABASE_URL && !hasDbPlaceholder(backendParsed.DATABASE_URL)) {
  process.env.DATABASE_URL = backendParsed.DATABASE_URL;
  console.warn("[env] Root .env had placeholder DATABASE_URL — using backend/.env.");
}
if (hasDbPlaceholder(process.env.DIRECT_URL) && backendParsed.DIRECT_URL && !hasDbPlaceholder(backendParsed.DIRECT_URL)) {
  process.env.DIRECT_URL = backendParsed.DIRECT_URL;
  console.warn("[env] Root .env had placeholder DIRECT_URL — using backend/.env.");
}

if (!process.env.DATABASE_URL) {
  console.warn(
    "[env] DATABASE_URL is missing. Set it in the project root .env or backend/.env (root wins)."
  );
} else if (hasDbPlaceholder(process.env.DATABASE_URL)) {
  console.error(
    "[env] DATABASE_URL still has [YOUR-PASSWORD] — set the real password in backend/.env (URL-encode # as %23)."
  );
}
