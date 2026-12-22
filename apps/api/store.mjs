import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql, eq, like } from "drizzle-orm";
import { pool } from "./pool.mjs";
import { operations } from "./operations.mjs";
import { accounts, cells, boards, events } from "./schema.mjs";
let ready;
export async function connect() {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
  ready ??= initialize().catch((error) => {
    ready = undefined;
    throw error;
  });
  return ready;
}
async function initialize() {
  const client = await pool.connect();
  const lock = drizzle(client);
  try {
    await lock.execute(sql`select pg_advisory_lock(8675309)`);
    await migrate(lock, { migrationsFolder: process.cwd() + "/drizzle/pg" });
  } finally {
    try {
      await lock.execute(sql`select pg_advisory_unlock(8675309)`);
    } finally {
      client.release();
    }
  }
  const db = drizzle(pool);
  if (!process.env.BETTER_AUTH_SECRET) {
    const [migrated] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(like(accounts.password, "ba:%"))
      .limit(1);
    if (migrated)
      throw Error("BETTER_AUTH_SECRET required for migrated accounts");
  }
  const auth = process.env.BETTER_AUTH_SECRET
    ? await (await import("./auth.mjs")).sessions(db)
    : undefined;
  return {
    auth,
    operation(name, args) {
      const build = operations[name];
      if (!build) throw Error("Missing database operation " + name);
      async function execute(connection = db) {
        const rows = await build(connection, ...args);
        return { results: Array.isArray(rows) ? rows : rows.rows };
      }
      return {
        execute,
        first: async () => (await execute()).results[0],
        all: execute,
        run: execute,
      };
    },
    batch: (statements) =>
      db.transaction(
        async (tx) => {
          const results = [];
          for (const statement of statements)
            results.push(await statement.execute(tx));
          return results;
        },
        { isolationLevel: "repeatable read" },
      ),
    async objectList(board) {
      const rows = await db
        .select({
          item: sql`jsonb_object_agg(field,value::jsonb) || jsonb_build_object('id',object)`,
        })
        .from(cells)
        .where(eq(cells.board, board))
        .groupBy(cells.object)
        .having(sql`not bool_or(field='deleted' and value='true')`);
      return JSON.stringify(rows.map((row) => row.item));
    },
    async initial(board) {
      // One statement snapshot for board metadata, event cursor and compact registers.
      const {
        rows: [row],
      } = await db.execute(sql`
 SELECT b.*, coalesce((SELECT max(seq) FROM ${events} WHERE board=b.id),0) AS cursor,
 (SELECT json_agg(r) FROM (
 SELECT object AS id, json_object_agg(field,value::json) AS data,
 min(stamp) AS base, CASE WHEN min(stamp)<>max(stamp) THEN json_object_agg(field,stamp) END AS stamps
 FROM ${cells} WHERE board=b.id GROUP BY object
 ) r) AS entries
 FROM ${boards} b WHERE b.id=${board}`);
      const { cursor, entries, ...meta } = row;
      const stamps = [];
      const objects = (Array.isArray(entries) ? entries : []).map(
        ({ id, data, base, stamps: fields }) => {
          const o = { id, ...data, _base: stamps.length };
          stamps.push(base);
          if (fields) o._stamps = fields;
          return o;
        },
      );
      return { ...meta, initial: { cursor, objects, stamps, reset: true } };
    },
    append: (board, actor, ops) =>
      db.transaction(async (tx) => {
        // Allocate sequence numbers under the board lock. Only inserts accepted
        // by the operation ID constraint may contribute changes to the registers.
        await tx
          .select({ id: boards.id })
          .from(boards)
          .where(eq(boards.id, board))
          .for("update");
        await tx.execute(sql`
 WITH accepted AS (
 INSERT INTO ${events}(board,op,payload,created)
 SELECT ${board},${board + ":" + actor + ":"}::text || (e->>'op'),e::text,${Date.now()} FROM jsonb_array_elements(${JSON.stringify(ops)}::jsonb) e
 ON CONFLICT DO NOTHING RETURNING payload::jsonb AS edit
 ), changes AS (
 SELECT DISTINCT ON (edit->>'id',key) edit->>'id' AS object,key,value::text AS data,edit->>'stamp' AS stamp
 FROM accepted, LATERAL jsonb_each(edit->'patch')
 ORDER BY edit->>'id',key,edit->>'stamp' DESC
 )
 INSERT INTO ${cells}(board,object,field,value,stamp)
 SELECT ${board},object,key,data,stamp FROM changes
 ON CONFLICT(board,object,field) DO UPDATE SET value=excluded.value,stamp=excluded.stamp WHERE excluded.stamp>cells.stamp`);
      }),
  };
}
