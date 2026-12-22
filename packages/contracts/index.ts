import { z } from "zod";

export const operation = z.object({
  id: z.string().min(1).max(120),
  patch: z.record(
    z.string(),
    z.union([z.string(), z.number(), z.boolean(), z.null()]),
  ),
  stamp: z.string().min(1),
  op: z.string().max(129),
});

export const generation = z.tuple([
  z.enum(["cluster", "diagram", "summary", "critique"]),
  z.array(z.record(z.string(), z.unknown())),
  z.string().max(2000),
  z.array(z.string().max(120)).nullish(),
]);
export const health = z.object({ ok: z.literal(true) });
