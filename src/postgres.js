import pg from "pg";
import { readFileSync } from "node:fs";
pg.types.setTypeParser(20, Number);
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  allowExitOnIdle: true,
  max: 6,
  statement_timeout: 15000,
  connectionTimeoutMillis: 10000,
});
pool.on("error", () => console.error("Idle database connection failed"));
let ready;
async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
export async function connect() {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
  ready ??= transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(8675309)");
    const schema = readFileSync(
      process.cwd() + "/drizzle/0000_initial.sql",
      "utf8",
    )
      .replaceAll("INTEGER PRIMARY KEY AUTOINCREMENT", "BIGSERIAL PRIMARY KEY")
      .replaceAll("INTEGER", "BIGINT")
      .replaceAll("CREATE TABLE ", "CREATE TABLE IF NOT EXISTS ")
      .replaceAll("CREATE INDEX ", "CREATE INDEX IF NOT EXISTS ");
    await client.query(schema);
    await client.query(
      readFileSync(process.cwd() + "/drizzle/0002_limits.sql", "utf8"),
    );
    await client.query(
      readFileSync(process.cwd() + "/drizzle/0001_indexes.sql", "utf8"),
    );
  }).catch((e) => {
    ready = null;
    throw e;
  });
  await ready;
  return DB;
}
const DB = {
  async objectList(board) {
    const { rows } = await pool.query(
      `SELECT coalesce(json_agg(item)::text,'[]') AS data FROM (
     SELECT ('{"id":'||to_json(object)::text||','||string_agg(to_json(field)::text||':'||value,',')||'}')::json AS item
     FROM cells WHERE board=$1 GROUP BY object HAVING NOT bool_or(field='deleted' AND value='true')
    ) objects`,
      [board],
    );
    return rows[0].data;
  },
  // Fetch the cursor and the visible snapshot in one statement snapshot.
  // One stamp covers all fields until an object receives a partial change.
  async initial(board) {
    const { rows } = await pool.query(
      `
      SELECT b.*, COALESCE((SELECT max(seq) FROM events WHERE board=b.id),0) AS cursor,
        (SELECT json_agg(r) FROM (
          SELECT object AS id, json_object_agg(field, value::json) AS data,
            min(stamp) AS base,
            CASE WHEN min(stamp) <> max(stamp) THEN json_object_agg(field, stamp) END AS stamps
          FROM cells WHERE board=b.id GROUP BY object
        ) r) AS entries
      FROM boards b WHERE b.id=$1`,
      [board],
    );
    const { cursor, entries, ...meta } = rows[0];
    const stamps = [];
    const objects = (entries || []).map(
      ({ id, data, base, stamps: fields }) => {
        const o = { id, ...data, _base: stamps.length };
        stamps.push(base);
        if (fields) o._stamps = fields;
        return o;
      },
    );
    return { ...meta, initial: { cursor, objects, stamps, reset: true } };
  },
  prepare(sql) {
    let i = 0;
    const text =
      sql
        .replaceAll("?", () => "$" + ++i)
        .replace(
          "json_group_object(field,json(value))",
          "json_object_agg(field,value::json)::text",
        )
        .replace(
          "json_group_object(field,stamp)",
          "json_object_agg(field,stamp)::text",
        )
        .replace("INSERT OR IGNORE INTO", "INSERT INTO") +
      (sql.startsWith("INSERT OR IGNORE") ? " ON CONFLICT DO NOTHING" : "");
    return {
      bind(...values) {
        const execute = async (client = pool) => ({
          results: (await client.query(text, values)).rows,
        });
        return {
          execute,
          first: async () => (await execute()).results[0],
          all: execute,
          run: execute,
        };
      },
    };
  },
  batch: (stmts) =>
    transaction(async (client) => {
      await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const results = [];
      for (const s of stmts) results.push(await s.execute(client));
      return results;
    }),
  // Serialize event sequence allocation per board so a poll never skips an uncommitted edit.
  append: (board, actor, ops) =>
    transaction(async (client) => {
      await client.query("SELECT id FROM boards WHERE id=$1 FOR UPDATE", [
        board,
      ]);
      await client.query(
        `WITH accepted AS (
 INSERT INTO events(board,op,payload,created)
 SELECT $1,$2::text || (e->>'op'),e::text,$3 FROM jsonb_array_elements($4::jsonb) e
 ON CONFLICT DO NOTHING RETURNING payload::jsonb AS edit
 ), changes AS (
 SELECT DISTINCT ON (edit->>'id',key) edit->>'id' AS object,key,value::text AS data,edit->>'stamp' AS stamp
 FROM accepted, LATERAL jsonb_each(edit->'patch')
 ORDER BY edit->>'id',key,edit->>'stamp' DESC
 )
 INSERT INTO cells(board,object,field,value,stamp)
 SELECT $1,object,key,data,stamp FROM changes
 ON CONFLICT(board,object,field) DO UPDATE SET value=excluded.value, stamp=excluded.stamp WHERE excluded.stamp>cells.stamp`,
        [board, board + ":" + actor + ":", Date.now(), JSON.stringify(ops)],
      );
    }),
};
