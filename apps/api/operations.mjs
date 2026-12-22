import {
  and,
  or,
  eq,
  inArray,
  isNull,
  like,
  lt,
  lte,
  gt,
  desc,
  exists,
  sql,
  getTableColumns,
} from "drizzle-orm";
import {
  accounts as a,
  sessionsTable as s,
  recovery as r,
  workspaces as w,
  boards as b,
  grants as g,
  invites as i,
  cells as c,
  events as e,
  versions as v,
  notifications as n,
  presence as p,
  comments as m,
  jobs as j,
  quotas as q,
} from "./schema.mjs";

const identity = { id: a.id, name: a.name, email: a.email };
const active = (tokens) =>
  and(
    inArray(s.token, tokens),
    or(
      isNull(a.email),
      like(s.token, "_____________:v2:%"),
      like(s.token, "v2:%"),
    ),
  );
const eventOffset = (db, board, offset) =>
  db
    .select({ seq: e.seq })
    .from(e)
    .where(eq(e.board, board))
    .orderBy(desc(e.seq))
    .limit(1)
    .offset(offset);
const cursor = sql`coalesce(max(${e.seq}),0)`.mapWith(Number);
const data = sql`json_object_agg(${c.field},${c.value}::json)::text`;
const membership = (db, board, fields) =>
  db
    .select(fields)
    .from(g)
    .innerJoin(a, eq(g.account, a.id))
    .where(eq(g.board, board));
const insertComment = (
  db,
  id,
  board,
  object,
  account,
  name,
  text,
  parent,
  created,
) =>
  db
    .insert(m)
    .values({ id, board, object, account, name, text, parent, created });
const checkpoint = (board, id) => and(eq(v.board, board), eq(v.id, id));

// Builders receive the current transaction so that batched reads share one snapshot.
export const operations = {
  sessionUser: (db, ...tokens) =>
    db
      .select(identity)
      .from(s)
      .innerJoin(a, eq(s.accountId, a.id))
      .where(active(tokens)),
  boardUser: (db, board, ...tokens) =>
    db
      .select({ ...identity, role: g.role })
      .from(s)
      .innerJoin(a, eq(s.accountId, a.id))
      .leftJoin(g, and(eq(g.account, a.id), eq(g.board, board)))
      .where(active(tokens)),
  expireSessions: (db, now) =>
    db
      .delete(s)
      .where(and(like(s.token, "_____________:v2:%"), lt(s.token, now))),
  addSession: (db, token, accountId) =>
    db.insert(s).values({ token, accountId }),
  ownedWorkspace: (db, id, owner) =>
    db
      .select({ id: w.id })
      .from(w)
      .where(and(eq(w.id, id), eq(w.owner, owner))),
  addWorkspace: (db, id, name, owner) =>
    db.insert(w).values({ id, name, owner }),
  addBoard: (db, id, workspace, name, created) =>
    db.insert(b).values({ id, workspace, name, created }),
  addGrant: (db, board, account, role) =>
    db.insert(g).values({ board, account, role }),
  groupedObjects: (db, board) =>
    db
      .select({ object: c.object, data })
      .from(c)
      .where(eq(c.board, board))
      .groupBy(c.object),
  compactionCheck: (db, board) => eventOffset(db, board, 2500),
  compactionCutoff: (db, board) => eventOffset(db, board, 2000),
  trimEvents: (db, board, seq) =>
    db.delete(e).where(and(eq(e.board, board), lte(e.seq, seq))),
  addVersion: (db, id, board, name, created, data) =>
    db.insert(v).values({ id, board, name, created, data }),
  eventBounds: (db, board) =>
    db
      .select({
        cursor,
        oldest: sql`coalesce(min(${e.seq}),0)`.mapWith(Number),
      })
      .from(e)
      .where(eq(e.board, board)),
  eventRange: (db, board, since) =>
    db
      .select({ seq: e.seq, payload: e.payload })
      .from(e)
      .where(and(eq(e.board, board), gt(e.seq, since)))
      .orderBy(e.seq)
      .limit(1500),
  cursor: (db, board) =>
    db.select({ cursor }).from(e).where(eq(e.board, board)),
  snapshot: (db, board) =>
    db
      .select({
        object: c.object,
        data,
        stamps: sql`json_object_agg(${c.field},${c.stamp})::text`,
      })
      .from(c)
      .where(eq(c.board, board))
      .groupBy(c.object),
  ready: (db) => db.select({ id: a.id }).from(a).limit(1),
  logout: (db, ...tokens) => db.delete(s).where(inArray(s.token, tokens)),
  addGuest: (db, id, name) => db.insert(a).values({ id, name }),
  emailOwner: (db, email) =>
    db.select({ id: a.id }).from(a).where(eq(a.email, email)),
  upgradeGuest: (db, name, email, password, id) =>
    db
      .update(a)
      .set({ name, email, password })
      .where(and(eq(a.id, id), isNull(a.email)))
      .returning({ id: a.id }),
  revokeSessions: (db, accountId) =>
    db.delete(s).where(eq(s.accountId, accountId)),
  register: (db, id, name, email, password) =>
    db
      .insert(a)
      .values({ id, name, email, password })
      .onConflictDoNothing({ target: a.email })
      .returning({ id: a.id }),
  password: (db, id) =>
    db.select({ password: a.password }).from(a).where(eq(a.id, id)),
  saveCode: (db, account, digest) =>
    db
      .insert(r)
      .values({ account, digest })
      .onConflictDoUpdate({ target: r.account, set: { digest } }),
  findCode: (db, digest) =>
    db.select({ account: r.account }).from(r).where(eq(r.digest, digest)),
  resetPassword: (db, password, id, account, digest) =>
    db
      .update(a)
      .set({ password })
      .where(
        and(
          eq(a.id, id),
          exists(
            db
              .select()
              .from(r)
              .where(and(eq(r.account, account), eq(r.digest, digest))),
          ),
        ),
      ),
  revokeAfterReset: (db, account, id, password) =>
    db.delete(s).where(
      and(
        eq(s.accountId, account),
        exists(
          db
            .select()
            .from(a)
            .where(and(eq(a.id, id), eq(a.password, password))),
        ),
      ),
    ),
  consumeCode: (db, account, digest) =>
    db.delete(r).where(and(eq(r.account, account), eq(r.digest, digest))),
  confirmReset: (db, id, password) =>
    db
      .select({ id: a.id })
      .from(a)
      .where(and(eq(a.id, id), eq(a.password, password))),
  accountByEmail: (db, email) => db.select().from(a).where(eq(a.email, email)),
  refreshPassword: (db, password, id, previous) =>
    db
      .update(a)
      .set({ password })
      .where(and(eq(a.id, id), eq(a.password, previous))),
  workspaces: (db, owner) => db.select().from(w).where(eq(w.owner, owner)),
  boards: (db, account) =>
    db
      .select({ ...getTableColumns(b), role: g.role, workspace_name: w.name })
      .from(b)
      .innerJoin(g, eq(b.id, g.board))
      .innerJoin(w, eq(w.id, b.workspace))
      .where(eq(g.account, account))
      .orderBy(desc(b.created)),
  invite: (db, code) => db.select().from(i).where(eq(i.code, code)),
  acceptInvite: (db, board, account, role) =>
    db.insert(g).values({ board, account, role }).onConflictDoNothing(),
  role: (db, board, account) =>
    db
      .select({ role: g.role })
      .from(g)
      .where(and(eq(g.board, board), eq(g.account, account))),
  markRead: (db, account) =>
    db.update(n).set({ read: 1 }).where(eq(n.account, account)),
  notifications: (db, account) =>
    db
      .select()
      .from(n)
      .where(eq(n.account, account))
      .orderBy(desc(n.created))
      .limit(100),
  renameBoard: (db, name, id) => db.update(b).set({ name }).where(eq(b.id, id)),
  board: (db, id) => db.select().from(b).where(eq(b.id, id)),
  objectExists: (db, board, object) =>
    db
      .select({ object: c.object })
      .from(c)
      .where(and(eq(c.board, board), eq(c.object, object)))
      .limit(1),
  setPresence: (db, board, client, account, name, color, x, y, seen) =>
    db
      .insert(p)
      .values({ board, client, account, name, color, x, y, seen })
      .onConflictDoUpdate({ target: [p.board, p.client], set: { x, y, seen } }),
  presence: (db, board, seen) =>
    db
      .select()
      .from(p)
      .where(and(eq(p.board, board), gt(p.seen, seen))),
  expireInvites: (db, time) =>
    db.delete(i).where(and(like(i.code, "_____________.%"), lt(i.code, time))),
  addInvite: (db, code, board, role) =>
    db.insert(i).values({ code, board, role }),
  members: (db, board) =>
    membership(db, board, { id: a.id, name: a.name, role: g.role }),
  mentionCandidates: (db, board) =>
    membership(db, board, { id: a.id, name: a.name }),
  comments: (db, board) =>
    db.select().from(m).where(eq(m.board, board)).orderBy(m.created),
  addComment: insertComment,
  addAiComment: (db, id, board, object, account, name, text, created) =>
    insertComment(db, id, board, object, account, name, text, null, created),
  notify: (db, id, account, board, text, created) =>
    db.insert(n).values({ id, account, board, text, created }),
  resolve: (db, resolved, board, id) =>
    db
      .update(m)
      .set({ resolved })
      .where(and(eq(m.board, board), eq(m.id, id))),
  versions: (db, board) =>
    db
      .select({ id: v.id, name: v.name, created: v.created })
      .from(v)
      .where(eq(v.board, board))
      .orderBy(desc(v.created)),
  version: (db, board, id) => db.select().from(v).where(checkpoint(board, id)),
  addJob: (db, id, board, account, kind, status, progress, result, created) =>
    db
      .insert(j)
      .values({ id, board, account, kind, status, progress, result, created }),
  startJob: (db, status, progress, id) =>
    db.update(j).set({ status, progress }).where(eq(j.id, id)),
  jobProgress: (db, id) =>
    db.update(j).set({ progress: 75 }).where(eq(j.id, id)),
  completeJob: (db, status, progress, result, id) =>
    db.update(j).set({ status, progress, result }).where(eq(j.id, id)),
  failJob: (db, status, result, id) =>
    db.update(j).set({ status, result }).where(eq(j.id, id)),
  job: (db, board, id) =>
    db
      .select()
      .from(j)
      .where(and(eq(j.board, board), eq(j.id, id))),
  expireJob: (db, result, id) =>
    db
      .update(j)
      .set({ status: "failed", result })
      .where(and(eq(j.id, id), inArray(j.status, ["running", "queued"]))),
  hitQuota: (db, bucket, period) =>
    db
      .insert(q)
      .values({ bucket, period, hits: 1 })
      .onConflictDoUpdate({
        target: q.bucket,
        set: {
          period,
          hits: sql`case when ${q.period}=excluded.period then ${q.hits}+1 else 1 end`,
        },
      })
      .returning({ hits: q.hits }),
  expireQuotas: (db, period) => db.delete(q).where(lt(q.period, period)),
};
