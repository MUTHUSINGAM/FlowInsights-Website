/**
 * Detects common Supabase / .env mistakes before Prisma connects.
 */

export function getDatabaseUrlProblems() {
  const url = process.env.DATABASE_URL || "";
  const issues = [];

  if (!url) {
    issues.push("DATABASE_URL is empty.");
    return issues;
  }

  if (/\[YOUR-PASSWORD\]|\[YOUR_PASSWORD\]/i.test(url)) {
    issues.push(
      'DATABASE_URL still contains the placeholder [YOUR-PASSWORD]. Replace it with the real database password from Supabase: Project Settings → Database → Database password (not your Supabase login).'
    );
  }

  if (/YOUR_PASSWORD|YOUR_REF|YOUR_REGION/i.test(url) && !/postgres\.[a-z0-9]{10,}/i.test(url)) {
    issues.push(
      "DATABASE_URL looks like a template (YOUR_REF / YOUR_PASSWORD). Copy the URI from Supabase Dashboard → Connect → ORMs / Prisma."
    );
  }

  return issues;
}

export function prismaErrorHint(message) {
  const m = String(message || "");
  if (/credentials|Authentication failed|P1000/i.test(m)) {
    return "Database rejected the password. In Supabase: Settings → Database → copy or reset the database password, put it in DATABASE_URL (URL-encode special characters like @ # %).";
  }
  if (/Can't reach|ECONNREFUSED|ETIMEDOUT|P1001/i.test(m)) {
    if (/pooler\.supabase\.com:5432/i.test(m)) {
      return "Prisma cannot reach the pooler on port 5432. Set DIRECT_URL to Supabase Connect → Direct connection (host db.<project-ref>.supabase.co:5432, user postgres), not pooler:5432. If the password contains # or @, URL-encode it.";
    }
    return "Cannot reach the host. Check: (1) Supabase project is not paused, (2) firewall/VPN allows outbound 6543/5432, (3) set DIRECT_URL to db.<ref>.supabase.co for migrations.";
  }
  if (/does not exist|P2021|42P01|relation\s+"[^"]+"\s+does not exist/i.test(m)) {
    return 'Schema missing on this database. From the backend folder run: npm run db:push (uses DIRECT_URL). Then restart the API and try signup again.';
  }
  return null;
}
