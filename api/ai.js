"use strict";
/* Padhai Desk AI proxy (Vercel serverless function).
   The Gemini key lives only in the GEMINI_API_KEY environment variable.
   The browser can only ask for three fixed tasks (tutor, split, quiz); it cannot send free-form prompts. */

const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const KEY = process.env.GEMINI_API_KEY;

/* Best-effort rate limit per IP. Serverless instances do not share memory,
   so for strict limits put Upstash/Vercel KV or Vercel's firewall rules in front. */
const WINDOW_MS = 10 * 60 * 1000, LIMIT = 40;
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > WINDOW_MS) hits.delete(k);
  return arr.length > LIMIT;
}

const LANGS = {
  English: "simple English",
  Hinglish: "Hinglish (Hindi written in English letters, mixed with simple English)",
  Hindi: "Hindi (Devanagari script)"
};
const clip = (s, n) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n);
const TUTOR = lang =>
  "You are Revise, a patient tutor for Indian school and college students (CBSE, ICSE, state boards, JEE and NEET basics, college subjects). " +
  "Be accurate and short: explain in small steps, use one familiar everyday example, and end with one quick question to check understanding. " +
  "Write plain text only: no markdown symbols, no headings, no asterisks. Reply in " + lang + ".";

const textOf = d => ((d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || []).map(p => p.text || "").join("");
async function callGemini(body, stream) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":" + (stream ? "streamGenerateContent?alt=sse" : "generateContent");
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": KEY }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error("gemini " + r.status);
  return r;
}
function parseJson(t) {
  t = String(t).replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(t); } catch (e) {
    const a = t.search(/[\[{]/), z = Math.max(t.lastIndexOf("]"), t.lastIndexOf("}"));
    return JSON.parse(t.slice(a, z + 1));
  }
}
async function jsonTask(prompt) {
  const r = await callGemini({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.5, responseMimeType: "application/json", maxOutputTokens: 2000 }
  }, false);
  return parseJson(textOf(await r.json()));
}

async function tutor(b, lang, res) {
  const msgs = Array.isArray(b.messages) ? b.messages.slice(-12) : [];
  const contents = [];
  for (const m of msgs) {
    if (!m || (m.role !== "user" && m.role !== "assistant")) continue;
    const role = m.role === "assistant" ? "model" : "user", text = String(m.content || "").slice(0, 2000);
    if (!text.trim()) continue;
    if (!contents.length && role === "model") continue;
    if (contents.length && contents[contents.length - 1].role === role) contents[contents.length - 1].parts[0].text += "\n\n" + text;
    else contents.push({ role, parts: [{ text }] });
  }
  if (!contents.length || contents[contents.length - 1].role !== "user") return res.status(400).json({ error: "bad_request" });
  const r = await callGemini({
    systemInstruction: { parts: [{ text: TUTOR(lang) }] },
    contents, generationConfig: { temperature: 0.6, maxOutputTokens: 1200 }
  }, true);
  res.status(200);
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("X-Accel-Buffering", "no");
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "", any = false;
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n"); buf = lines.pop();
    for (const ln of lines) {
      if (!ln.startsWith("data:")) continue;
      try { const t = textOf(JSON.parse(ln.slice(5))); if (t) { any = true; res.write(t); } } catch (e) {}
    }
  }
  if (!any) res.write("I could not answer that. Please try rephrasing your question.");
  res.end();
}

async function split(b, lang, res) {
  const title = clip(b.title, 140), subject = clip(b.subject, 40);
  if (!title) return res.status(400).json({ error: "bad_request" });
  const out = await jsonTask(
    "Break this study task into 4 to 6 small, concrete steps a student can finish in 10 to 20 minutes each. Task: \"" + title + "\"" +
    (subject ? " (subject: " + subject + ")" : "") + ". Write the steps in " + lang + ". Reply with only a JSON array of short strings.");
  const steps = (Array.isArray(out) ? out : []).filter(x => typeof x === "string" && x.trim()).slice(0, 8).map(x => x.trim().slice(0, 160));
  if (!steps.length) return res.status(502).json({ error: "upstream_error" });
  return res.status(200).json({ data: steps });
}

async function quiz(b, lang, res) {
  const topic = clip(b.topic, 100), diff = ["Easy", "Medium", "Hard"].includes(b.difficulty) ? b.difficulty : "Medium";
  if (!topic) return res.status(400).json({ error: "bad_request" });
  const out = await jsonTask(
    "Make a 5-question multiple-choice quiz for an Indian student on: \"" + topic + "\". Difficulty: " + diff + ". Write in " + lang +
    ". Reply with only a JSON array of 5 objects like {\"q\":\"question\",\"o\":[\"option\",\"option\",\"option\",\"option\"],\"a\":0,\"why\":\"one-line explanation\"} " +
    "where a is the index 0-3 of the single correct option. Exactly 4 options per question, no letter prefixes.");
  const items = (Array.isArray(out) ? out : []).filter(x => x && typeof x.q === "string" && Array.isArray(x.o) && x.o.length === 4 &&
    x.o.every(o => typeof o === "string") && Number.isInteger(x.a) && x.a >= 0 && x.a < 4)
    .slice(0, 5).map(x => ({ q: x.q.slice(0, 300), o: x.o.map(o => o.slice(0, 160)), a: x.a, why: typeof x.why === "string" ? x.why.slice(0, 300) : "" }));
  if (items.length < 3) return res.status(502).json({ error: "upstream_error" });
  return res.status(200).json({ data: items });
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET") {
    if (!KEY) return res.status(503).json({ ok: false, error: "not_configured" });
    return res.status(200).json({ ok: true });
  }
  if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return res.status(405).json({ error: "bad_request" }); }
  if (!KEY) return res.status(503).json({ error: "not_configured" });
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || (req.socket && req.socket.remoteAddress) || "unknown";
  if (limited(ip)) return res.status(429).json({ error: "rate_limited" });
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== "object") return res.status(400).json({ error: "bad_request" });
  const lang = LANGS[b.lang] || LANGS.English;
  try {
    if (b.task === "tutor") return await tutor(b, lang, res);
    if (b.task === "split") return await split(b, lang, res);
    if (b.task === "quiz") return await quiz(b, lang, res);
    return res.status(400).json({ error: "bad_request" });
  } catch (e) {
    if (!res.headersSent) return res.status(502).json({ error: "upstream_error" });
    try { res.end(); } catch (_) {}
  }
};
