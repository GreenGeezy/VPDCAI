import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";

const DAY = 86_400_000;
const insight = v.object({
  factIds: v.array(v.string()),
  observationType: v.string(),
  followUpId: v.string(),
  uncertaintyFlag: v.boolean(),
});

/**
 * Atomically check the weekly limit, the global hourly limit and the monthly budget,
 * then reserve the worst-case cost. Convex mutations are serializable transactions,
 * so two requests can never both squeeze under the cap.
 */
export const reserve = internalMutation({
  args: {
    userKey: v.string(),
    idem: v.string(),
    task: v.string(),
    reserveUsd: v.number(),
    monthlyCapUsd: v.number(),
    weeklyLimit: v.number(),
    globalPerHour: v.number(),
    // Free photo readings before the plans screen: their own share of the month's budget and of each hour,
    // so strangers can never use up what subscribers paid for.
    free: v.optional(v.object({ capUsd: v.number(), perHour: v.number() })),
  },
  handler: async (ctx, a) => {
    const now = Date.now();
    const prior = await ctx.db.query("aiUsage").withIndex("by_idem", (q) => q.eq("idem", a.idem)).unique();
    if (prior) {
      if (prior.userKey !== a.userKey) return { ok: false as const, reason: "bad_request" };
      if (prior.status === "done" && prior.out) return { ok: false as const, reason: "cached", out: prior.out };
      return { ok: false as const, reason: "busy" };
    }
    const week = await ctx.db
      .query("aiUsage")
      .withIndex("by_user_at", (q) => q.eq("userKey", a.userKey).gt("at", now - 7 * DAY))
      .collect();
    // Only answered or in-flight requests count: a failure or timeout never uses up one of the 8.
    // Photo readings and insights have separate weekly limits.
    const photo = (task: string) => task.startsWith("read_photo");
    if (week.filter((r) => photo(r.task) === photo(a.task) && (r.status === "done" || r.status === "pending")).length >= a.weeklyLimit) return { ok: false as const, reason: "quota" };
    const hour = await ctx.db.query("aiUsage").withIndex("by_at", (q) => q.gt("at", now - 3_600_000)).take(a.globalPerHour);
    if (hour.length >= a.globalPerHour) return { ok: false as const, reason: "busy" };
    if (a.free && hour.filter((r) => r.task === a.task).length >= a.free.perHour) return { ok: false as const, reason: "busy" };

    const month = new Date(now).toISOString().slice(0, 7);
    let budget = await ctx.db.query("aiBudget").withIndex("by_month", (q) => q.eq("month", month)).unique();
    if (!budget) {
      const id = await ctx.db.insert("aiBudget", { month, reservedUsd: 0, spentUsd: 0, calls: 0, alertedUsd: 0 });
      budget = (await ctx.db.get(id))!;
    }
    const cap = a.free ? Math.min(a.free.capUsd, a.monthlyCapUsd) : a.monthlyCapUsd;
    if (budget.spentUsd + budget.reservedUsd + a.reserveUsd > cap) return { ok: false as const, reason: "budget" };
    await ctx.db.patch(budget._id, { reservedUsd: budget.reservedUsd + a.reserveUsd, calls: budget.calls + 1 });
    await ctx.db.insert("aiUsage", { userKey: a.userKey, idem: a.idem, at: now, month, task: a.task, status: "pending", reservedUsd: a.reserveUsd });
    return { ok: true as const };
  },
});

/**
 * Release the reserve and record the real charge. A timeout keeps the full reserve,
 * because the provider may still bill for it. Failed and timed-out requests don't count toward the
 * user's weekly limit. Returns a threshold in USD when this call crossed an alert level.
 */
export const settle = internalMutation({
  args: {
    idem: v.string(),
    status: v.union(v.literal("done"), v.literal("failed"), v.literal("timeout")),
    costUsd: v.optional(v.number()),
    model: v.optional(v.string()),
    out: v.optional(insight),
    alertsUsd: v.array(v.number()),
  },
  handler: async (ctx, a) => {
    const row = await ctx.db.query("aiUsage").withIndex("by_idem", (q) => q.eq("idem", a.idem)).unique();
    if (!row || row.status !== "pending") return { alertUsd: null, spentUsd: null };
    const charged =
      a.status === "timeout" ? row.reservedUsd : a.costUsd !== undefined ? Math.max(0, a.costUsd) : a.status === "done" ? row.reservedUsd : 0;
    await ctx.db.patch(row._id, { status: a.status, costUsd: charged, model: a.model, out: a.status === "done" ? a.out : undefined });
    const budget = await ctx.db.query("aiBudget").withIndex("by_month", (q) => q.eq("month", row.month)).unique();
    if (!budget) return { alertUsd: null, spentUsd: null };
    const spentUsd = budget.spentUsd + charged;
    const crossed = a.alertsUsd.filter((t) => t > budget.alertedUsd && spentUsd >= t);
    const alertUsd = crossed.length ? Math.max(...crossed) : null;
    await ctx.db.patch(budget._id, {
      spentUsd,
      reservedUsd: Math.max(0, budget.reservedUsd - row.reservedUsd),
      alertedUsd: alertUsd ?? budget.alertedUsd,
    });
    return { alertUsd, spentUsd };
  },
});

/** Store a user report: reason plus the model's enum choices only. Drops floods. */
export const report = internalMutation({
  args: { reason: v.string(), out: v.optional(insight) },
  handler: async (ctx, a) => {
    const now = Date.now();
    const recent = await ctx.db.query("aiReports").withIndex("by_at", (q) => q.gt("at", now - 3_600_000)).take(200);
    if (recent.length >= 200) return { stored: false };
    await ctx.db.insert("aiReports", { at: now, reason: a.reason, out: a.out });
    return { stored: true };
  },
});

/** Dashboard helper: this month's spend. Run it from the Convex dashboard's Functions tab. */
export const monthSummary = internalQuery({
  args: {},
  handler: async (ctx) => {
    const month = new Date().toISOString().slice(0, 7);
    return await ctx.db.query("aiBudget").withIndex("by_month", (q) => q.eq("month", month)).unique();
  },
});

/**
 * Hourly housekeeping (convex/crons.ts):
 * - a request still pending after 10 minutes crashed before settling, so it is closed as a timeout
 *   and its full reserve is counted as spent (the provider may have billed it);
 * - usage rows are deleted after 35 days and reports after 180 days.
 */
export const cleanup = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const stale = await ctx.db
      .query("aiUsage")
      .withIndex("by_status_at", (q) => q.eq("status", "pending").lt("at", now - 10 * 60_000))
      .take(500);
    for (const row of stale) {
      await ctx.db.patch(row._id, { status: "timeout", costUsd: row.reservedUsd });
      const budget = await ctx.db.query("aiBudget").withIndex("by_month", (q) => q.eq("month", row.month)).unique();
      if (budget) await ctx.db.patch(budget._id, { spentUsd: budget.spentUsd + row.reservedUsd, reservedUsd: Math.max(0, budget.reservedUsd - row.reservedUsd) });
    }
    const oldUsage = await ctx.db.query("aiUsage").withIndex("by_at", (q) => q.lt("at", now - 35 * DAY)).take(500);
    for (const row of oldUsage) await ctx.db.delete(row._id);
    const oldReports = await ctx.db.query("aiReports").withIndex("by_at", (q) => q.lt("at", now - 180 * DAY)).take(500);
    for (const row of oldReports) await ctx.db.delete(row._id);
    return { closed: stale.length, deleted: oldUsage.length + oldReports.length };
  },
});
