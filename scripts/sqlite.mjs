import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
const sqlite = new DatabaseSync(process.env.DB_FILE || "mirro.sqlite");
sqlite.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
if (
  !sqlite.prepare("SELECT name FROM sqlite_master WHERE name='accounts'").get()
)
  sqlite.exec(
    fs.readFileSync(
      new URL("../drizzle/0000_initial.sql", import.meta.url),
      "utf8",
    ),
  );
sqlite.exec(
  fs.readFileSync(
    new URL("../drizzle/0001_indexes.sql", import.meta.url),
    "utf8",
  ),
);
sqlite.exec(
  fs.readFileSync(
    new URL("../drizzle/0002_limits.sql", import.meta.url),
    "utf8",
  ),
);
sqlite.exec(
  "CREATE INDEX IF NOT EXISTS cells_list ON cells(board,object,field,value)",
);
const statements = new Map();
function prepare(sql) {
  if (!statements.has(sql)) statements.set(sql, sqlite.prepare(sql));
  return statements.get(sql);
}
export const DB = {
  append(board, actor, ops) {
    const event = prepare(
      "INSERT OR IGNORE INTO events(board,op,payload,created) VALUES(?,?,?,?)",
    );
    const cell = prepare(
      "INSERT INTO cells(board,object,field,value,stamp) VALUES(?,?,?,?,?) ON CONFLICT(board,object,field) DO UPDATE SET value=excluded.value,stamp=excluded.stamp WHERE excluded.stamp>cells.stamp",
    );
    sqlite.exec("BEGIN");
    try {
      for (const op of ops) {
        if (
          !event.run(
            board,
            board + ":" + actor + ":" + op.op,
            JSON.stringify(op),
            Date.now(),
          ).changes
        )
          continue;
        for (const [key, value] of Object.entries(op.patch))
          cell.run(board, op.id, key, JSON.stringify(value), op.stamp);
      }
      sqlite.exec("COMMIT");
    } catch (e) {
      sqlite.exec("ROLLBACK");
      throw e;
    }
  },
  objectList(board) {
    // Stored fields are JSON scalars. Build one result instead of decoding every row separately.
    const row =
      prepare(`SELECT '[' || coalesce(group_concat(item), '') || ']' AS data FROM (
      SELECT '{"id":'||json_quote(object)||','||group_concat(json_quote(field)||':'||value)||'}' AS item
      FROM cells WHERE board=? GROUP BY object HAVING max(field='deleted' AND value='true')=0
    )`).get(board);
    return row.data;
  },
  prepare(sql) {
    return {
      bind(...params) {
        return {
          async first() {
            return prepare(sql).get(...params) || null;
          },
          async all() {
            return { results: prepare(sql).all(...params) };
          },
          async run() {
            return prepare(sql).run(...params);
          },
          execute() {
            const s = prepare(sql);
            return /^\s*(SELECT|WITH|PRAGMA)/i.test(sql)
              ? { results: s.all(...params) }
              : s.run(...params);
          },
        };
      },
    };
  },
  async batch(stmts) {
    sqlite.exec("BEGIN");
    try {
      const r = stmts.map((s) => s.execute());
      sqlite.exec("COMMIT");
      return r;
    } catch (e) {
      sqlite.exec("ROLLBACK");
      throw e;
    }
  },
};
