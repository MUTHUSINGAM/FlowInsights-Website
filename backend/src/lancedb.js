import * as lancedb from "@lancedb/lancedb";

const lancedbPath = process.env.LANCEDB_PATH || "./lancedb-data";

const toEmbedding = (text) => {
  const source = String(text || "");
  const vec = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < source.length; i += 1) vec[i % vec.length] += source.charCodeAt(i) % 97;
  return vec.map((v) => Number((v / 100).toFixed(6)));
};

async function getTable() {
  const db = await lancedb.connect(lancedbPath);
  const name = "knowledge_vectors";
  const tables = await db.tableNames();
  if (!tables.includes(name)) {
    return db.createTable(name, [
      {
        id: crypto.randomUUID(),
        org_id: "bootstrap",
        entity_type: "task",
        entity_id: "bootstrap",
        chunk_text: "bootstrap",
        // Use a typed array so LanceDB infers a fixed-size vector column
        embedding: new Float32Array([0, 0, 0, 0, 0, 0]),
        created_at: new Date().toISOString(),
      },
    ]);
  }
  return db.openTable(name);
}

export async function indexEntity({ orgId, entityType, entityId, text }) {
  const table = await getTable();
  const emb = toEmbedding(text);
  await table.add([
    {
      id: crypto.randomUUID(),
      org_id: orgId,
      entity_type: entityType,
      entity_id: entityId,
      chunk_text: text,
      embedding: new Float32Array(emb),
      created_at: new Date().toISOString(),
    },
  ]);
}

export async function listVectorsByOrg(orgId, limit = 50) {
  const table = await getTable();
  const result = await table.query().where(`org_id = '${orgId}'`).limit(limit).toArray();
  return result;
}

export async function searchVectorsByOrg(orgId, queryText, limit = 8) {
  const table = await getTable();
  const query = toEmbedding(queryText);
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 8));
  try {
    const rows = await table
      .query()
      .nearestTo(new Float32Array(query))
      .column("embedding")
      .where(`org_id = '${orgId}'`)
      .limit(safeLimit)
      .toArray();
    return rows;
  } catch {
    // Fallback for legacy tables where embedding is List<Float64>, not a vector column.
    const rows = await table.query().where(`org_id = '${orgId}'`).limit(300).toArray();
    const q = String(queryText || "").toLowerCase();
    return rows
      .map((r) => {
        const text = String(r.chunk_text || "").toLowerCase();
        const score = q && text ? q.split(/\s+/).filter(Boolean).reduce((s, token) => s + (text.includes(token) ? 1 : 0), 0) : 0;
        return { ...r, _fallbackScore: score };
      })
      .sort((a, b) => b._fallbackScore - a._fallbackScore)
      .slice(0, safeLimit);
  }
}

export { toEmbedding };
