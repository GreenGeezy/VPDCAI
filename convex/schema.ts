import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// Nothing here holds readings. aiUsage keeps a hashed RevenueCat ID, timing, cost and the
// model's enum choices (no numbers), so limits, budgets and duplicate requests can be enforced.
// convex/crons.ts deletes usage rows after 35 days and reports after 180 days.
const insight = v.object({
  factIds: v.array(v.string()),
  observationType: v.string(),
  followUpId: v.string(),
  uncertaintyFlag: v.boolean(),
});

export default defineSchema({
  aiUsage: defineTable({
    userKey: v.string(),
    idem: v.string(),
    at: v.number(),
    month: v.string(),
    task: v.string(),
    status: v.union(v.literal("pending"), v.literal("done"), v.literal("failed"), v.literal("timeout")),
    reservedUsd: v.number(),
    costUsd: v.optional(v.number()),
    model: v.optional(v.string()),
    out: v.optional(insight),
  })
    .index("by_user_at", ["userKey", "at"])
    .index("by_idem", ["idem"])
    .index("by_at", ["at"])
    .index("by_status_at", ["status", "at"]),

  aiBudget: defineTable({
    month: v.string(), // UTC, YYYY-MM
    reservedUsd: v.number(),
    spentUsd: v.number(),
    calls: v.number(),
    alertedUsd: v.number(),
  }).index("by_month", ["month"]),

  aiReports: defineTable({
    at: v.number(),
    reason: v.string(),
    out: v.optional(insight),
  }).index("by_at", ["at"]),
});
