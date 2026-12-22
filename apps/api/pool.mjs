import pg from "pg";
pg.types.setTypeParser(20, Number);
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  allowExitOnIdle: true,
  max: 6,
  statement_timeout: 15000,
  connectionTimeoutMillis: 10000,
});
pool.on("error", () => console.error("Idle database connection failed"));
