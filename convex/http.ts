import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  buildBody, entitlementActive, parseContent, readSettings, validateOutput, validateRequest, REPORT_REASONS,
  type Insight, type ModelProfile, type Settings,
} from "./lib/insight";
import { buildScanBody, mergeReadings, SCAN_MAX_BODY, SCAN_TASK, validateReading, validateScan, type Reading } from "./lib/scan";

// POST /ai/insight  { v:1, task, facts, appUserId, idem }  ->  { ok:true, out } | { ok:false, error }
// POST /ai/scan     { v:1, image, unit, appUserId, idem }   ->  { ok:true, reading } | { ok:false, error }
// POST /ai/report   { v:1, reason, out }                    ->  { ok:true }
// Served at https://<deployment>.convex.site. Payloads are never logged: only error codes.

const http = httpRouter();

// Capacitor serves the app from these origins (iOS, Android). Browsers elsewhere get no CORS grant.
const ORIGINS = new Set(["capacitor://localhost", "https://localhost", "http://localhost", "ionic://localhost"]);
function cors(req: Request): Record<string, string> {
  const o = req.headers.get("Origin");
  return o && ORIGINS.has(o)
    ? { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400", Vary: "Origin" }
    : { Vary: "Origin" };
}
const reply = (req: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors(req) } });
const preflight = httpAction(async (_ctx, req) => new Response(null, { status: 204, headers: cors(req) }));

/** Run a fetch (body included) under a deadline, then clear the timer. Portable, unlike AbortSignal.timeout. */
async function timed<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try { return await run(c.signal); } finally { clearTimeout(t); }
}

async function readJson(req: Request, max: number): Promise<unknown> {
  const text = await req.text();
  if (text.length > max) return undefined;
  try { return JSON.parse(text); } catch { return undefined; }
}

async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Ask RevenueCat (server to server, secret key) whether this customer has Pro right now. */
async function hasPro(appUserId: string, s: Settings): Promise<boolean | null> {
  const key = process.env.REVENUECAT_SECRET_KEY;
  if (!key) return null;
  try {
    return await timed(5000, async (signal) => {
      const r = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`, {
        headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
        signal,
      });
      if (!r.ok) return r.status === 404 ? false : null;
      return entitlementActive(await r.json(), s.entitlement, Date.now());
    });
  } catch {
    return null;
  }
}

type Attempt<T> = { out: T | null; cost?: number; model?: string; timedOut: boolean };

/** One OpenRouter call for one model. Returns the checked reply or null. */
async function callModel<T>(m: ModelProfile, s: Settings, body: Record<string, unknown>, check: (content: unknown) => T | null): Promise<Attempt<T>> {
  const key = process.env.OPENROUTER_API_KEY!;
  try {
    type Reply = { model?: string; choices?: { message?: { content?: unknown } }[]; usage?: { cost?: number } };
    const data = await timed(s.perModelTimeoutMs, async (signal): Promise<Reply | null> => {
      const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "VPD Calculator AI" },
        body: JSON.stringify(body),
        signal,
      });
      if (!r.ok) { console.warn("openrouter_status", m.id, r.status); return null; }
      return (await r.json()) as Reply;
    });
    if (!data) return { out: null, timedOut: false };
    const out = check(parseContent(data.choices?.[0]?.message?.content));
    if (!out) console.warn("invalid_output", m.id);
    return { out, cost: typeof data.usage?.cost === "number" ? data.usage.cost : undefined, model: data.model ?? m.id, timedOut: false };
  } catch (e) {
    const timedOut = (e as { name?: string } | null)?.name === "AbortError";
    console.warn(timedOut ? "openrouter_timeout" : "openrouter_error", m.id);
    return { out: null, timedOut };
  }
}

/** Try each model in turn. Costs add up across attempts; a timeout keeps the full reserve. */
async function askModels<T>(s: Settings, body: (m: ModelProfile) => Record<string, unknown>, check: (content: unknown) => T | null) {
  let cost = 0, costKnown = true, timedOut = false, used: string | undefined, out: T | null = null;
  for (const m of s.models) {
    const a = await callModel(m, s, body(m), check);
    if (a.cost !== undefined) cost += a.cost; else if (!a.timedOut && a.model) costKnown = false;
    timedOut = timedOut || a.timedOut;
    if (a.out) { out = a.out; used = a.model; break; }
  }
  const status = out ? "done" as const : timedOut ? "timeout" as const : "failed" as const;
  return { out, used, timedOut, status, costUsd: costKnown && !timedOut ? cost : undefined };
}

async function alert(thresholdUsd: number, spentUsd: number) {
  console.warn("ai_budget_alert", thresholdUsd, spentUsd.toFixed(4));
  const url = process.env.ALERT_WEBHOOK_URL;
  if (!url) return;
  try {
    await timed(4000, (signal) => fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: `VPD Calculator AI: OpenRouter spend passed ${thresholdUsd} this month (${spentUsd.toFixed(2)}).` }),
      signal,
    }));
  } catch { /* alerts are best effort */ }
}

http.route({ path: "/ai/insight", method: "OPTIONS", handler: preflight });
http.route({
  path: "/ai/insight",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const s = readSettings(process.env);
    const parsed = validateRequest(await readJson(req, 6000));
    if (!parsed.ok) return reply(req, 400, { ok: false, error: "bad_request" });
    if (!s.enabled) return reply(req, 503, { ok: false, error: "disabled" }); // kill switch: AI_ENABLED
    if (!process.env.OPENROUTER_API_KEY || !process.env.REVENUECAT_SECRET_KEY) return reply(req, 503, { ok: false, error: "not_configured" });

    const pro = await hasPro(parsed.appUserId, s);
    if (pro === null) return reply(req, 503, { ok: false, error: "unavailable" });
    if (!pro) return reply(req, 403, { ok: false, error: "not_pro" });

    const userKey = await sha256(`vpd:${parsed.appUserId}`);
    const res = await ctx.runMutation(internal.ai.reserve, {
      userKey, idem: parsed.idem, task: parsed.task, reserveUsd: s.reservePerCallUsd * s.models.length,
      monthlyCapUsd: s.monthlyCapUsd, weeklyLimit: s.weeklyLimit, globalPerHour: s.globalPerHour,
    });
    if (!res.ok) {
      if (res.reason === "cached" && "out" in res) return reply(req, 200, { ok: true, out: res.out });
      if (res.reason === "quota") return reply(req, 429, { ok: false, error: "quota" });
      if (res.reason === "bad_request") return reply(req, 400, { ok: false, error: "bad_request" });
      return reply(req, 503, { ok: false, error: res.reason === "budget" ? "unavailable" : "busy" });
    }

    const { out, used, timedOut, status, costUsd } = await askModels<Insight>(s, (m) => buildBody(parsed.task, parsed.facts, m, s.limits), (c) => validateOutput(c, parsed.task, parsed.facts));
    const settled = await ctx.runMutation(internal.ai.settle, { idem: parsed.idem, status, costUsd, model: used, out: out ?? undefined, alertsUsd: s.alertsUsd });
    if (settled.alertUsd != null && settled.spentUsd != null) await alert(settled.alertUsd, settled.spentUsd);
    return out ? reply(req, 200, { ok: true, out }) : reply(req, 502, { ok: false, error: timedOut ? "timeout" : "provider" });
  }),
});

// Read a thermometer photo. The first few are free, so a new grower sees it work before the plans screen.
// Nothing about the photo or the numbers is stored or logged: only that a reading happened and what it cost.
http.route({ path: "/ai/scan", method: "OPTIONS", handler: preflight });
http.route({
  path: "/ai/scan",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const s = readSettings(process.env);
    const p = validateScan(await readJson(req, SCAN_MAX_BODY));
    if (!p.ok) return reply(req, 400, { ok: false, error: "bad_request" });
    if (!s.enabled) return reply(req, 503, { ok: false, error: "disabled" }); // kill switch: AI_ENABLED
    if (!process.env.OPENROUTER_API_KEY || !process.env.REVENUECAT_SECRET_KEY) return reply(req, 503, { ok: false, error: "not_configured" });

    // If RevenueCat can't answer, treat the grower as new: the free allowance still limits the cost.
    const pro = (await hasPro(p.appUserId, s)) === true;
    const res = await ctx.runMutation(internal.ai.reserve, {
      userKey: await sha256(`vpd:${p.appUserId}`), idem: p.idem, task: pro ? SCAN_TASK : `${SCAN_TASK}_free`,
      reserveUsd: s.reservePerCallUsd * s.models.length, monthlyCapUsd: s.monthlyCapUsd, globalPerHour: s.globalPerHour,
      weeklyLimit: pro ? s.scan.proPerWeek : s.scan.freePerWeek,
      ...(pro ? {} : { free: { capUsd: s.scan.freeCapUsd, perHour: s.scan.freePerHour } }),
    });
    if (!res.ok) {
      if (res.reason === "quota") return pro ? reply(req, 429, { ok: false, error: "quota" }) : reply(req, 403, { ok: false, error: "not_pro" });
      if (res.reason === "bad_request") return reply(req, 400, { ok: false, error: "bad_request" });
      return reply(req, 503, { ok: false, error: res.reason === "budget" ? "unavailable" : "busy" });
    }
    // Two models read the photo at the same time; mergeReadings marks whatever they don't agree on.
    const got = await Promise.all(s.models.slice(0, 2).map((m) => callModel<Reading>(m, s, buildScanBody(p.image, m, s.limits), (c) => validateReading(c, p.unit))));
    const out = mergeReadings(got[0]?.out ?? null, got[1]?.out ?? null);
    const timedOut = got.some((a) => a.timedOut), used = got.filter((a) => a.out).map((a) => a.model).join(" + ") || undefined;
    const known = !timedOut && got.every((a) => a.cost !== undefined || !a.model);
    const costUsd = known ? got.reduce((n, a) => n + (a.cost ?? 0), 0) : undefined;
    const status = out ? "done" : timedOut ? "timeout" : "failed";
    const settled = await ctx.runMutation(internal.ai.settle, { idem: p.idem, status, costUsd, model: used, alertsUsd: s.alertsUsd });
    if (settled.alertUsd != null && settled.spentUsd != null) await alert(settled.alertUsd, settled.spentUsd);
    return out ? reply(req, 200, { ok: true, reading: out }) : reply(req, 502, { ok: false, error: timedOut ? "timeout" : "provider" });
  }),
});

http.route({ path: "/ai/report", method: "OPTIONS", handler: preflight });
http.route({
  path: "/ai/report",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const b = (await readJson(req, 2000)) as { v?: number; reason?: string; out?: unknown } | undefined;
    if (!b || b.v !== 1 || !REPORT_REASONS.includes(b.reason as (typeof REPORT_REASONS)[number])) return reply(req, 400, { ok: false, error: "bad_request" });
    // Keep only the enum choices, never free text or numbers.
    const o = b.out as Partial<Insight> | null | undefined;
    const out = o && Array.isArray(o.factIds) && typeof o.observationType === "string" && typeof o.followUpId === "string" && typeof o.uncertaintyFlag === "boolean"
      ? { factIds: o.factIds.filter((x): x is string => typeof x === "string" && /^[FW]\d$/.test(x)).slice(0, 2), observationType: o.observationType.slice(0, 32), followUpId: o.followUpId.slice(0, 32), uncertaintyFlag: o.uncertaintyFlag }
      : undefined;
    await ctx.runMutation(internal.ai.report, { reason: b.reason!, out });
    return reply(req, 200, { ok: true });
  }),
});

export default http;
