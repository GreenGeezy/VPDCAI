// AI insight contract. Pure functions only (no Convex imports), so the HTTP action,
// the unit tests (node --test) and tools/ai-eval.mjs all share exactly the same rules.
//
// The phone computes every number. The model only picks which fact IDs matter and
// which enum best describes them. The phone writes the final sentence and the values.
// Keep this file in sync with OBT, FUP and fixInsight() in artifact/index.html.

export const TASKS = ["explain_pair", "recap_week"] as const;
export type Task = (typeof TASKS)[number];

export const OBSERVATION_TYPES: Record<Task, readonly string[]> = {
  explain_pair: ["largest_change", "held_steady", "moved_into_zone", "moved_out_of_zone", "insufficient_data"],
  recap_week: ["wide_range", "steady_week", "sparse_data", "insufficient_data"],
};
export const FOLLOW_UPS = ["same_time_next", "add_leaf_temp", "fill_gap", "check_after_change", "keep_steady"] as const;

type Shape = "pair" | "value" | "range" | "list";
interface FactRule { metric: readonly string[]; shape: Shape; min: number; max: number; required: boolean; int?: boolean }

const KPA = { min: -3, max: 9 };
const RULES: Record<Task, Record<string, FactRule>> = {
  explain_pair: {
    F1: { metric: ["rh_pct"], shape: "pair", min: 0, max: 100, required: true },
    F2: { metric: ["leaf_vpd_kpa", "air_vpd_kpa"], shape: "pair", ...KPA, required: true },
    F3: { metric: ["air_temp_c"], shape: "pair", min: -10, max: 60, required: true },
    F4: { metric: ["leaf_temp_c"], shape: "pair", min: -10, max: 60, required: false },
    F5: { metric: ["days_between"], shape: "value", min: 0, max: 3650, required: true },
    F6: { metric: ["target_zone_kpa"], shape: "range", min: 0, max: 5, required: true },
  },
  recap_week: {
    W1: { metric: ["observations"], shape: "value", min: 0, max: 5000, required: true, int: true },
    W2: { metric: ["days_with_readings"], shape: "value", min: 0, max: 7, required: true, int: true },
    W3: { metric: ["vpd_kpa_range"], shape: "range", ...KPA, required: true },
    W4: { metric: ["gap_day_offsets"], shape: "list", min: -6, max: 0, required: true, int: true },
    W5: { metric: ["target_zone_kpa"], shape: "range", min: 0, max: 5, required: true },
  },
};

export interface Fact { id: string; metric: string; before?: number | null; after?: number | null; value?: number | number[]; min?: number; max?: number; of?: number }
export interface Insight { factIds: string[]; observationType: string; followUpId: string; uncertaintyFlag: boolean }
export type Parsed =
  | { ok: true; task: Task; facts: Fact[]; appUserId: string; idem: string }
  | { ok: false; error: string };

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const inRange = (x: unknown, r: FactRule, nullable = false) =>
  (nullable && x === null) || (isNum(x) && x >= r.min && x <= r.max && (!r.int || Number.isInteger(x)));

/** Validate and rebuild the request so that only known fields with sane numbers survive. */
export function validateRequest(body: unknown): Parsed {
  if (!body || typeof body !== "object") return { ok: false, error: "bad_request" };
  const b = body as Record<string, unknown>;
  if (b.v !== 1 || !TASKS.includes(b.task as Task)) return { ok: false, error: "bad_request" };
  const task = b.task as Task;
  if (typeof b.appUserId !== "string" || !/^[A-Za-z0-9$:_.\-]{6,128}$/.test(b.appUserId)) return { ok: false, error: "bad_request" };
  if (typeof b.idem !== "string" || !/^[A-Za-z0-9\-]{8,64}$/.test(b.idem)) return { ok: false, error: "bad_request" };
  if (!Array.isArray(b.facts) || b.facts.length > 8) return { ok: false, error: "bad_request" };
  const rules = RULES[task], seen = new Set<string>(), facts: Fact[] = [];
  for (const raw of b.facts) {
    if (!raw || typeof raw !== "object") return { ok: false, error: "bad_request" };
    const f = raw as Record<string, unknown>, id = f.id as string, r = rules[id];
    if (!r || seen.has(id) || !r.metric.includes(f.metric as string)) return { ok: false, error: "bad_request" };
    seen.add(id);
    const out: Fact = { id, metric: f.metric as string };
    if (r.shape === "pair") {
      if (!inRange(f.before, r, true) || !inRange(f.after, r, true)) return { ok: false, error: "bad_request" };
      out.before = f.before as number | null; out.after = f.after as number | null;
    } else if (r.shape === "value") {
      if (!inRange(f.value, r)) return { ok: false, error: "bad_request" };
      out.value = f.value as number;
      if (id === "W2") out.of = 7;
    } else if (r.shape === "range") {
      if (!inRange(f.min, r) || !inRange(f.max, r) || (f.min as number) > (f.max as number)) return { ok: false, error: "bad_request" };
      out.min = f.min as number; out.max = f.max as number;
    } else {
      if (!Array.isArray(f.value) || f.value.length > 7 || !f.value.every((x) => inRange(x, r))) return { ok: false, error: "bad_request" };
      out.value = (f.value as number[]).slice();
    }
    facts.push(out);
  }
  for (const [id, r] of Object.entries(rules)) if (r.required && !seen.has(id)) return { ok: false, error: "bad_request" };
  return { ok: true, task, facts, appUserId: b.appUserId, idem: b.idem };
}

export const SYSTEM_PROMPT = [
  "You edit a short indoor-environment recap. Use only supplied fact IDs. Select at most two nonredundant observations relevant to the selected question.",
  "Return structured JSON with factIds, observationType, followUpId and uncertaintyFlag from the provided allowed enums. Prefer missing-data warnings when evidence is sparse.",
  "Never compute, invent readings, recommend equipment settings, diagnose or infer causation. Return insufficient_data if unsupported.",
  "Meanings:",
  "largest_change: put first the fact whose before and after differ the most for its kind (humidity in points, VPD in kPa, temperature in degrees C).",
  "held_steady: the first fact barely changed.",
  "moved_into_zone or moved_out_of_zone: the VPD fact crossed the target zone fact between before and after. Use only when that is true.",
  "wide_range: the week's VPD range spans more than about 0.3 kPa or leaves the target zone. steady_week: the range stayed narrow. sparse_data: few observations or few days with readings.",
  "Follow-ups: add_leaf_temp when leaf temperature is missing; fill_gap when there are missed days; check_after_change after a large change; same_time_next when readings were taken days apart; keep_steady when things look stable.",
  "uncertaintyFlag is true when there are few observations, leaf temperature is missing, or the readings are far apart in time.",
].join("\n");

const QUESTION: Record<Task, string> = {
  explain_pair: "What changed between the earlier and the later reading?",
  recap_week: "How did the last seven days go?",
};

export function responseSchema(task: Task, facts: Fact[]) {
  return {
    type: "object",
    properties: {
      factIds: { type: "array", items: { type: "string", enum: facts.map((f) => f.id) } },
      observationType: { type: "string", enum: [...OBSERVATION_TYPES[task]] },
      followUpId: { type: "string", enum: [...FOLLOW_UPS] },
      uncertaintyFlag: { type: "boolean" },
    },
    required: ["factIds", "observationType", "followUpId", "uncertaintyFlag"],
    additionalProperties: false,
  };
}

/** Per-model request options. Reasoning models reject temperature, so it is only sent where supported. */
// Model choice (December 2026, OpenRouter catalog + Artificial Analysis):
// - Claude Haiku 5.5 is primary: highest intelligence index of the small models (43 vs Gemini 3.8 Flash 41,
//   GPT-6 Luna 38), the lowest hallucination rate of the three, $0.10 / $0.50 per million tokens, and its
//   zero-retention endpoints (Amazon Bedrock, Google Vertex) also have provider safety retention off.
// - GPT-6 Luna on Azure is the fallback: same price, a different vendor, safety retention off on Azure only.
// - Gemini Flash models are not used: every zero-retention Gemini endpoint keeps prompts for safety review,
//   which the privacy promise rules out, and Gemini 3.8 Flash costs about 8x more per insight.
// `only` pins each model to providers whose endpoints are ZDR with safety retention off.
export interface ModelProfile { id: string; temperature?: number; reasoning?: Record<string, unknown>; only?: string[] }
const KNOWN: Record<string, Omit<ModelProfile, "id">> = {
  "anthropic/claude-haiku-5.5": { only: ["amazon-bedrock", "google-vertex"] },
  "openai/gpt-6-luna": { only: ["azure"], reasoning: { effort: "low", exclude: true } },
  "openai/gpt-6.1-terra": { only: ["azure"], reasoning: { effort: "none", exclude: true } },
  "mistralai/mistral-small-3.2-24b-instruct": { temperature: 0 },
};
export const DEFAULT_MODELS = ["anthropic/claude-haiku-5.5", "openai/gpt-6-luna"];
// Photo reading needs better eyes. On 28 real thermometer photos (December 2026) GPT-6.1 Terra misread no number in
// about 2 seconds for $2.35 per 1,000 photos. Claude Haiku 5.5 misread 5 and GPT-6 Luna 10, at $0.39 and $0.29.
// GPT-6.2 Sol and Claude Sonnet 5.6 also misread none, but cost about twice as much. Haiku is the backup.
export const DEFAULT_SCAN_MODELS = ["openai/gpt-6.1-terra", "anthropic/claude-haiku-5.5"];
export const profileFor = (id: string): ModelProfile => ({ id, ...(KNOWN[id] ?? {}) });

export interface Limits { maxTokens: number; maxPriceIn: number; maxPriceOut: number }

/** The OpenRouter chat-completions body for one model attempt. */
export function buildBody(task: Task, facts: Fact[], model: ModelProfile, lim: Limits) {
  const body: Record<string, unknown> = {
    model: model.id,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: JSON.stringify({ task, question: QUESTION[task], facts }) },
    ],
    response_format: { type: "json_schema", json_schema: { name: "vpd_insight", strict: true, schema: responseSchema(task, facts) } },
    max_tokens: lim.maxTokens,
    // Zero data retention only, no training on prompts, only providers that honor every parameter,
    // and fail closed if a provider's price rises above the ceiling (USD per million tokens).
    provider: {
      zdr: true, data_collection: "deny", require_parameters: true,
      max_price: { prompt: lim.maxPriceIn, completion: lim.maxPriceOut },
      ...(model.only ? { only: model.only } : {}),
    },
    usage: { include: true },
    stream: false,
  };
  if (model.temperature !== undefined) body.temperature = model.temperature;
  if (model.reasoning) body.reasoning = model.reasoning;
  return body;
}

/** Pull the JSON object out of a model reply, tolerating code fences. */
export function parseContent(content: unknown): unknown {
  if (content && typeof content === "object") return content;
  if (typeof content !== "string") return null;
  const s = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(s); } catch { return null; }
}

/**
 * Accept only enum values and supplied IDs, then correct claims the facts don't support.
 * Mirrors fixInsight() in the app, which runs the same checks again before rendering.
 */
export function validateOutput(out: unknown, task: Task, facts: Fact[]): Insight | null {
  if (!out || typeof out !== "object") return null;
  const o = out as Record<string, unknown>, ids = new Map(facts.map((f) => [f.id, f]));
  const list = Array.isArray(o.factIds) ? (o.factIds as unknown[]).filter((x, i, a) => typeof x === "string" && ids.has(x) && a.indexOf(x) === i).slice(0, 2) as string[] : [];
  if (!list.length || !OBSERVATION_TYPES[task].includes(o.observationType as string)) return null;
  if (!FOLLOW_UPS.includes(o.followUpId as (typeof FOLLOW_UPS)[number]) || typeof o.uncertaintyFlag !== "boolean") return null;
  let ot = o.observationType as string;
  const f1 = ids.get(list[0])!;
  if (task === "explain_pair") {
    const vp = facts.find((f) => /_vpd_kpa$/.test(f.metric)), z = ids.get("F6");
    const inz = (x: number | null | undefined) => x != null && z != null && x >= z.min! && x <= z.max!;
    if (ot === "moved_into_zone" && !(vp && !inz(vp.before) && inz(vp.after))) ot = "largest_change";
    if (ot === "moved_out_of_zone" && !(vp && inz(vp.before) && !inz(vp.after))) ot = "largest_change";
    if ((ot === "largest_change" || ot === "held_steady") && !(f1.before != null && f1.after != null)) return null;
    if (ot === "held_steady" && Math.abs(f1.after! - f1.before!) > Math.max(0.05 * Math.abs(f1.before!), 0.05)) ot = "largest_change";
  } else {
    const w1 = ids.get("W1"), w3 = ids.get("W3");
    if (ot === "sparse_data" && w1 && (w1.value as number) >= 5) ot = "wide_range";
    if (ot === "steady_week" && w3 && w3.max! - w3.min! > 0.3) ot = "wide_range";
    if (ot === "wide_range" && !w3) return null;
  }
  return { factIds: list, observationType: ot, followUpId: o.followUpId as string, uncertaintyFlag: o.uncertaintyFlag as boolean };
}

/** RevenueCat v1 subscriber JSON → is the entitlement active now (grace period included)? */
export function entitlementActive(subscriber: unknown, entitlement: string, now: number): boolean {
  const e = (subscriber as { subscriber?: { entitlements?: Record<string, { expires_date?: string | null; grace_period_expires_date?: string | null }> } })
    ?.subscriber?.entitlements?.[entitlement];
  if (!e) return false;
  if (e.expires_date == null) return true; // lifetime or non-expiring grant
  const end = Math.max(Date.parse(e.expires_date) || 0, Date.parse(e.grace_period_expires_date ?? "") || 0);
  return end > now;
}

export interface Settings {
  enabled: boolean; models: ModelProfile[]; monthlyCapUsd: number; reservePerCallUsd: number; weeklyLimit: number;
  globalPerHour: number; scan: { models: ModelProfile[]; limits: Limits; proPerWeek: number; freePerWeek: number; freePerHour: number; freeCapUsd: number }; alertsUsd: number[]; entitlement: string; limits: Limits; perModelTimeoutMs: number;
}
const num = (s: string | undefined, d: number) => { const n = Number(s); return s != null && s !== "" && Number.isFinite(n) ? n : d; };

/** Read tunables from Convex environment variables. Missing values fall back to safe defaults. */
export function readSettings(env: Record<string, string | undefined>): Settings {
  const list = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const ids = list(env.OPENROUTER_MODELS), scanIds = list(env.OPENROUTER_SCAN_MODELS);
  return {
    enabled: env.AI_ENABLED === "true",
    models: (ids.length ? ids : DEFAULT_MODELS).slice(0, 3).map(profileFor),
    monthlyCapUsd: num(env.AI_MONTHLY_CAP_USD, 3.5),
    reservePerCallUsd: num(env.AI_MAX_COST_PER_CALL_USD, 0.004),
    weeklyLimit: num(env.AI_WEEKLY_LIMIT, 8),
    globalPerHour: num(env.AI_GLOBAL_PER_HOUR, 300),
    // Photo readings: a grower's first ones are free, then they are part of Pro.
    scan: {
      models: (scanIds.length ? scanIds : DEFAULT_SCAN_MODELS).slice(0, 2).map(profileFor),
      limits: { maxTokens: 1500, maxPriceIn: num(env.AI_SCAN_MAX_PRICE_IN, 1.25), maxPriceOut: num(env.AI_SCAN_MAX_PRICE_OUT, 6) },
      proPerWeek: num(env.AI_SCAN_WEEKLY_PRO, 70), freePerWeek: num(env.AI_SCAN_FREE, 3),
      freePerHour: num(env.AI_SCAN_FREE_PER_HOUR, 60), freeCapUsd: num(env.AI_SCAN_FREE_CAP_USD, 1.5),
    },
    alertsUsd: (env.AI_ALERT_USD ?? "2,3").split(",").map(Number).filter((n) => Number.isFinite(n) && n > 0),
    entitlement: env.PRO_ENTITLEMENT || "vpd_pro",
    limits: { maxTokens: num(env.AI_MAX_TOKENS, 600), maxPriceIn: num(env.AI_MAX_PRICE_IN, 1), maxPriceOut: num(env.AI_MAX_PRICE_OUT, 4) },
    perModelTimeoutMs: num(env.AI_TIMEOUT_MS, 8000),
  };
}

export const REPORT_REASONS = ["wrong", "mislead", "other"] as const;
