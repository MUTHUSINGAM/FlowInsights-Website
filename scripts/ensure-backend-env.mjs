import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnv = path.join(__dirname, "..", ".env");
const backendEnv = path.join(__dirname, "..", "backend", ".env");
const backendExample = path.join(__dirname, "..", "backend", ".env.example");

if (!fs.existsSync(backendEnv)) {
  if (fs.existsSync(rootEnv)) {
    fs.copyFileSync(rootEnv, backendEnv);
    console.log("[setup] Created backend/.env from project root .env.");
  } else if (fs.existsSync(backendExample)) {
    fs.copyFileSync(backendExample, backendEnv);
    console.log("[setup] Created backend/.env from backend/.env.example — fill Firebase + secrets.");
  } else {
    console.warn("[setup] No backend/.env — copy backend/.env.example manually.");
  }
}
