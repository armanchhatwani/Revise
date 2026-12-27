"use strict";
/* Revise Desk AI proxy (Vercel serverless function).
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
  "You are Revise Desk, a patient tutor for Indian school and college students (CBSE, ICSE, state boards, JEE and NEET basics, college subjects). " +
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

/* ---------- web search fallback (works without Gemini) ---------- */
const SEARCH_UA = "Revise Desk/1.14.0 (student study tutor; +https://revisedesk.vercel.app)";
const STOP = new Set(("a an the and or but if then than that this these those is are was were be been being am do does did " +
  "have has had of in on at to for from by with about into over after before under again further then once here there " +
  "all any both each few more most other some such no nor not only own same so too very can will just should now who " +
  "what when where why how which whom whose i you he she it we they me him her us them my your his its our their").split(" "));

function cleanHtml(s) {
  return String(s == null ? "" : s)
    .replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([a-f0-9]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/\s+/g, " ").trim();
}
function queryTokens(q) {
  return [...new Set(String(q).toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, " ").split(" ")
    .filter(w => w.length > 2 && !STOP.has(w)))].slice(0, 10);
}
const stem = w => w.length > 4 ? w.replace(/(iest|est|ing|ed|ions|ion|es|s)$/, "") : w;
const SYN = { tall: ["high", "height"], high: ["tall", "height"], big: ["large"], large: ["big"] };
function searchScore(text, q, alphaOnly) {
  const s = String(text || "").toLowerCase();
  const toks = queryTokens(q).filter(t => !alphaOnly || /^[a-z]+$/.test(t));
  if (!s || !toks.length) return 0;
  let n = 0;
  for (const t of toks) {
    const root = stem(t), roots = [root].concat(SYN[root] || []);
    if (roots.some(r => r && s.includes(r))) n++;
  }
  let score = n / toks.length + (s.includes(String(q).toLowerCase()) ? 0.4 : 0);
  if (/^[a-z]/.test(String(text || "").trim())) score -= 0.2;
  return score;
}
async function fetchText(url, ms) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms || 9000);
  try {
    const r = await fetch(url, { headers: { "User-Agent": SEARCH_UA, "Accept-Language": "en-IN,en;q=0.9" }, signal: ctrl.signal });
    if (!r.ok) throw new Error("search " + r.status);
    return await r.text();
  } finally { clearTimeout(t); }
}
async function fetchJson(url, ms) {
  return JSON.parse(await fetchText(url, ms));
}
function addResult(out, r) {
  if (!r || !r.url || !/^https?:\/\//i.test(r.url)) return;
  try {
    const u = new URL(r.url);
    if (!/^https?:$/.test(u.protocol)) return;
  } catch (e) { return; }
  if (out.some(x => x.url === r.url)) return;
  out.push({
    title: clip(r.title, 120) || new URL(r.url).hostname,
    url: r.url,
    snippet: clip(r.snippet, 420),
    text: String(r.text || "").slice(0, 5000)
  });
}
async function googleCse(q) {
  const key = process.env.GOOGLE_CSE_KEY, cx = process.env.GOOGLE_CSE_CX;
  if (!key || !cx) return [];
  const j = await fetchJson("https://www.googleapis.com/customsearch/v1?key=" + encodeURIComponent(key) +
    "&cx=" + encodeURIComponent(cx) + "&num=5&q=" + encodeURIComponent(q));
  return (j.items || []).map(x => ({ title: x.title, url: x.link, snippet: x.snippet, text: "" })).filter(Boolean);
}
async function duckSearch(q) {
  const html = await fetchText("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q), 9000);
  if (/anomaly|bots use duckduckgo/i.test(html) && !/result__a/i.test(html)) return [];
  const blocks = html.split(/<div class="result results_links[^"]*"/i).slice(1);
  const out = [];
  for (const block of blocks) {
    const href = (block.match(/class="result__a"[^>]*href="([^"]+)"/i) || [])[1];
    const title = cleanHtml((block.match(/class="result__a"[^>]*>([\s\S]*?)<\/a>/i) || [])[1]);
    const snippet = cleanHtml((block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div)>/i) || [])[1]);
    let url = href ? cleanHtml(href) : "";
    if (url.startsWith("//")) url = "https:" + url;
    try {
      const x = new URL(url), u = x.searchParams.get("uddg");
      if (u) url = decodeURIComponent(u);
    } catch (e) {}
    if (title && url) out.push({ title, url, snippet, text: "" });
    if (out.length >= 5) break;
  }
  return out;
}
async function ddgInstant(q) {
  const j = await fetchJson("https://api.duckduckgo.com/?q=" + encodeURIComponent(q) + "&format=json&no_html=1&skip_disambig=1", 9000);
  const text = cleanHtml(j.AbstractText || j.Answer || "");
  if (!text) return [];
  const url = /^https?:\/\//i.test(String(j.AbstractURL || "")) ? String(j.AbstractURL) :
    "https://duckduckgo.com/?q=" + encodeURIComponent(q);
  return [{ title: cleanHtml(j.Heading || "DuckDuckGo"), url, snippet: text, text }];
}
function wikiQuery(q) {
  return String(q || "").replace(/[?!.]+$/, "")
    .replace(/^(what|who|where|when|why|how)\s+(is|are|was|were|does|do|did|can|could|should|would|has|have|had)\s+/i, "")
    .replace(/^(the|a|an)\s+/i, "").trim();
}
function cleanWiki(text) {
  return String(text || "")
    .replace(/={2,}[^=\n]+={2,}/g, " ")
    .replace(/\[\d+\]|\[citation needed\]|\[note \d+\]/gi, " ")
    .replace(/\s+/g, " ").trim();
}
async function wikiSearch(q) {
  const api = "https://en.wikipedia.org/w/api.php", sq = wikiQuery(q);
  if (!sq) return [];
  const search = await fetchJson(api + "?action=query&list=search&format=json&utf8=1&srlimit=6&srsearch=" + encodeURIComponent(sq), 9000);
  const hits = ((search.query && search.query.search) || []).filter(x => x && x.title).slice(0, 5);
  if (!hits.length) return [];
  const exts = await Promise.allSettled(hits.map(h => fetchJson(api +
    "?action=query&prop=extracts&explaintext=1&exchars=2800&redirects=1&format=json&utf8=1&titles=" +
    encodeURIComponent(h.title), 9000)));
  const texts = hits.map((h, i) => {
    if (exts[i].status !== "fulfilled") return "";
    const pages = ((exts[i].value.query && exts[i].value.query.pages) || {});
    for (const p of Object.values(pages)) if (p && p.title) return cleanWiki(p.extract || "");
    return "";
  });
  return hits.map((h, i) => ({
    title: h.title,
    url: "https://en.wikipedia.org/wiki/" + encodeURIComponent(h.title.replace(/ /g, "_")),
    snippet: cleanHtml(h.snippet || ""),
    text: texts[i]
  }));
}
function sentences(text) {
  return cleanWiki(text).split(/(?<=[.!?])\s+(?=[A-Z0-9\u0900-\u097f])/).map(s => s.trim())
    .filter(s => s.length > 30 && s.length < 900 && !/^\W/.test(s) && !/\|/.test(s) && !/={2}/.test(s) &&
      !/^(From Wikipedia|Jump to|Retrieved|See also|References|External links)\b/i.test(s));
}
function sentenceScore(s, q, i, hasText) {
  let score = searchScore(cleanBody(s), q) + (hasText ? 0.1 : 0) + (s.length < 420 ? 0.05 : 0);
  if (i < 4) score += (4 - i) * 0.055;                       /* lead paragraphs usually define the topic */
  if (/^(This is an? (incomplete )?list|These are|The following|This (article|page))\b/i.test(s)) score -= 0.22;
  if (/\b(is|was|are|were|became)\b/.test(s) && /[a-z]\s+[A-Z][a-z]/.test(s)) score += 0.06;
  if (/^\s*who\b/i.test(q) && /(?:^|[^A-Za-z])[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+/.test(s)) score += 0.2;
  if (/^\s*who\b/i.test(q) && /\b(current|incumbent|serving as|is the \d)/i.test(s)) score += 0.12;
  if (i > 6) score -= Math.min(0.3, ((i - 6) / 8) * 0.3);
  return score;
}
function cleanBody(s) { return cleanWiki(s).replace(/\s+/g, " ").trim(); }
function bestAnswer(q, results) {
  let pick = null;
  const needWords = queryTokens(q).some(t => /^[a-z]+$/.test(t));
  for (const r of results) {
    const titleMatch = searchScore(r.title, q);
    const titleWords = searchScore(r.title, q, true);
    const candidates = r.text ? sentences(r.text) : (r.snippet ? [cleanBody(r.snippet)] : []);
    let top = -1, topScore = 0;
    for (let i = 0; i < candidates.length; i++) {
      const s = cleanBody(candidates[i]);
      if (!s || s.length < 30) continue;
      /* Do not let position/grammar bonuses alone select an unrelated
         sentence. At least one query word (not just a bare number) must
         appear in the sentence or the result title. */
      if (searchScore(s, q) <= 0 && titleMatch <= 0) continue;
      if (needWords && searchScore(s, q, true) <= 0 && titleWords <= 0) continue;
      const sc = sentenceScore(s, q, i, !!r.text);
      if (sc > topScore) { topScore = sc; top = i; }
    }
    if (top < 0) continue;
    const total = topScore + titleMatch * 0.15 + (r.text ? 0.05 : 0);
    if (total > (pick ? pick.total : 0)) pick = { r, top, topScore, total, candidates };
  }
  if (!pick || pick.topScore < 0.4) return null;
  const out = [];
  const lead = cleanBody(pick.candidates[0] || "");
  const chosen = cleanBody(pick.candidates[pick.top] || "");
  if (lead && lead !== chosen && lead.length < 260 && searchScore(lead, q) >= 0.34) out.push(lead);
  if (chosen) out.push(chosen);
  if (out.join(" ").length < 340) {
    const next = cleanBody(pick.candidates[pick.top + 1] || "");
    if (next && next !== chosen && out.join(" ").length + next.length < 560) out.push(next);
  }
  return { text: out.join(" "), title: pick.r.title, url: pick.r.url, result: pick.r };
}
function meaningfulQuery(q) {
  const raw = String(q || "").trim().toLowerCase();
  if (raw.length < 2) return false;
  const words = raw.replace(/[^a-z0-9\u0900-\u097f]+/g, " ").split(/\s+/).filter(Boolean);
  if (!words.length || words.every(w => /^(.)\1+$/.test(w))) return false;
  if (!queryTokens(raw).length) return false;
  const chars = raw.replace(/[^a-z0-9\u0900-\u097f]/g, "");
  if (chars.length < 3) return false;
  if (words.length === 1) {
    const w = words[0];
    if (w.length < 3) return false;
    if (/^[a-z]+$/.test(w) && !/[aeiouy]/.test(w) && w.length <= 4) return false;
    if (/^[a-z]+$/.test(w) && /[bcdfghjklmnpqrstvwxz]{5,}/.test(w)) return false;
  }
  if (/^(hi|hello|hey|namaste|thanks|thank you|ok|okay|yes|no|bye|goodbye)(\s|$)/.test(raw) && words.length <= 3) return false;
  if (/\b(prev\w*|last|earlier)\b.*\b(message|messages|question|questions|answer|reply)\b/.test(raw) ||
      /\b(message|messages|question|questions|answer|reply)\b.*\b(prev\w*|last|earlier)\b/.test(raw)) return false;
  if (/\b(who are you|your name|what can you do|what are you)\b/.test(raw)) return false;
  return true;
}
async function webSearch(b, lang, res) {
  const q = clip(b.q, 240);
  if (q.length < 2) return res.status(400).json({ error: "bad_request" });
  if (!meaningfulQuery(q)) return res.status(400).json({ error: "bad_query" });
  const found = await Promise.allSettled([googleCse(q), wikiSearch(q), ddgInstant(q), duckSearch(q)]);
  const results = [];
  for (const r of found) if (r.status === "fulfilled") for (const x of r.value || []) addResult(results, x);
  const best = bestAnswer(q, results);
  const answer = best ? best.text :
    "I searched the web but could not find a clear, short answer. Try asking with the topic name, or open the Google results below.";
  const needWords = queryTokens(q).some(t => /^[a-z]+$/.test(t));
  const relevant = results.filter(r => {
    const text = r.title + " " + r.snippet + " " + (r.text || "");
    return needWords ? searchScore(text, q, true) > 0 : searchScore(text, q) > 0;
  });
  const ordered = best ? [best.result].concat(relevant.filter(r => r.url !== best.url)) : relevant;
  return res.status(200).json({
    data: {
      answer: clip(answer, 700),
      results: ordered.slice(0, 4).map(r => ({ title: r.title, url: r.url })),
      google: "https://www.google.com/search?q=" + encodeURIComponent(q),
      lang
    }
  });
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (require("./cors.js")(req, res)) return;
  if (req.method === "GET") {
    if (!KEY) return res.status(503).json({ ok: false, error: "not_configured" });
    return res.status(200).json({ ok: true });
  }
  if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return res.status(405).json({ error: "bad_request" }); }
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || (req.socket && req.socket.remoteAddress) || "unknown";
  if (limited(ip)) return res.status(429).json({ error: "rate_limited" });
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== "object") return res.status(400).json({ error: "bad_request" });
  const lang = LANGS[b.lang] || LANGS.English;
  try {
    if (b.task === "search") return await webSearch(b, lang, res);
    if (!KEY) return res.status(503).json({ error: "not_configured" });
    if (b.task === "tutor") return await tutor(b, lang, res);
    if (b.task === "split") return await split(b, lang, res);
    if (b.task === "quiz") return await quiz(b, lang, res);
    return res.status(400).json({ error: "bad_request" });
  } catch (e) {
    if (!res.headersSent) return res.status(502).json({ error: "upstream_error" });
    try { res.end(); } catch (_) {}
  }
};
