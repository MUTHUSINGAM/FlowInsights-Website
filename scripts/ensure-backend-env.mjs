import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnv = path.join(__dirname, "..", ".env");
const backendEnv = path.join(__dirname, "..", "backend", ".env");

if (!fs.existsSync(rootEnv)) {
  console.warn("[setup] No project root .env — add DATABASE_URL + DIRECT_URL.");
  process.exit(0);
}

const rootText = fs.readFileSync(rootEnv, "utf8");

if (!fs.existsSync(backendEnv)) {
  fs.copyFileSync(rootEnv, backendEnv);
  console.log("[setup] Created backend/.env from project root .env.");
  process.exit(0);
}

const backText = fs.readFileSync(backendEnv, "utf8");

/** Template backend/.env still has placeholder project ref. */
const backendIsTemplate = /YOUR_REF|YOUR_REGION/i.test(backText);
/** Root has a real Supabase project ref (not that template). */
const rootLooksReal = !/YOUR_REF/i.test(rootText) && /pooler\.supabase\.com|supabase\.co/i.test(rootText);

if (backendIsTemplate && rootLooksReal) {
  fs.copyFileSync(rootEnv, backendEnv);
  console.log("[setup] Replaced backend/.env with project root .env (backend had template YOUR_REF).");
}
