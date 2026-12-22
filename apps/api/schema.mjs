import {
  pgTable,
  integer,
  text,
  bigint,
  bigserial,
  real,
  primaryKey,
} from "drizzle-orm/pg-core";
export const accounts = pgTable("accounts", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().unique(),
  password: text(),
});
export const sessionsTable = pgTable("sessions", {
  token: text().primaryKey(),
  accountId: text("account_id").notNull(),
});
export const recovery = pgTable("recovery_codes", {
  account: text().primaryKey(),
  digest: text().unique().notNull(),
});
export const workspaces = pgTable("workspaces", {
  id: text().primaryKey(),
  name: text().notNull(),
  owner: text().notNull(),
});
export const boards = pgTable("boards", {
  id: text().primaryKey(),
  workspace: text().notNull(),
  name: text().notNull(),
  created: bigint({ mode: "number" }).notNull(),
});
export const grants = pgTable(
  "grants",
  {
    board: text().notNull(),
    account: text().notNull(),
    role: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.board, t.account] })],
);
export const invites = pgTable("invites", {
  code: text().primaryKey(),
  board: text().notNull(),
  role: text().notNull(),
});
export const cells = pgTable(
  "cells",
  {
    board: text().notNull(),
    object: text().notNull(),
    field: text().notNull(),
    value: text().notNull(),
    stamp: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.board, t.object, t.field] })],
);
export const events = pgTable("events", {
  seq: bigserial({ mode: "number" }).primaryKey(),
  board: text().notNull(),
  op: text().notNull().unique(),
  payload: text().notNull(),
  created: bigint({ mode: "number" }).notNull(),
});
export const versions = pgTable("versions", {
  id: text().primaryKey(),
  board: text().notNull(),
  name: text().notNull(),
  created: bigint({ mode: "number" }).notNull(),
  data: text().notNull(),
});
export const comments = pgTable("comments", {
  id: text().primaryKey(),
  board: text().notNull(),
  object: text().notNull(),
  account: text().notNull(),
  name: text().notNull(),
  text: text().notNull(),
  parent: text(),
  resolved: bigint({ mode: "number" }).default(0),
  created: bigint({ mode: "number" }).notNull(),
});
export const notifications = pgTable("notifications", {
  id: text().primaryKey(),
  account: text().notNull(),
  board: text().notNull(),
  text: text().notNull(),
  read: bigint({ mode: "number" }).default(0),
  created: bigint({ mode: "number" }).notNull(),
});
export const presence = pgTable(
  "presence",
  {
    board: text().notNull(),
    client: text().notNull(),
    account: text().notNull(),
    name: text().notNull(),
    color: text().notNull(),
    x: real().notNull(),
    y: real().notNull(),
    seen: bigint({ mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.board, t.client] })],
);
export const jobs = pgTable("jobs", {
  id: text().primaryKey(),
  board: text().notNull(),
  account: text().notNull(),
  kind: text().notNull(),
  status: text().notNull(),
  progress: bigint({ mode: "number" }).notNull(),
  result: text(),
  created: bigint({ mode: "number" }).notNull(),
});
export const quotas = pgTable("quotas", {
  bucket: text().primaryKey(),
  period: bigint({ mode: "number" }).notNull(),
  hits: integer().notNull(),
});
