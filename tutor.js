"use strict";
/* Revise Desk built-in tutor engine.
   Works fully in the browser: a searchable study bank of 12,000+ answers,
   plus a step-by-step maths solver. No API key required. */
(function () {
  const RAW = Array.isArray(window.TUTOR_KB) ? window.TUTOR_KB : [];
  const STOP = new Set((
    "a an the is are was were be been being am do does did doing done have has had having " +
    "i me my mine we us our you your he him his she her it its they them their this that these those " +
    "to of in on at by for from with about as into than then so such can could should would will shall " +
    "may might must not no yes please tell explain give show define definition meaning " +
    "what who whom whose which when where why how did does wikipedia " +
    "information info details detail example examples simple simply brief briefly " +
    "process difference between main role function list name names " +
    "please kindly help me know understand understand learn study " +
    "kind type types sort sorts work works working happen happens happening " +
    "used use uses using"
  ).split(/\s+/));
  const IRREGULAR = {
    wrote: "write", written: "write", writes: "write", writing: "write",
    went: "go", gone: "go", goes: "go", went: "go",
    found: "found", founded: "found", founder: "found", founders: "found",
    made: "make", makes: "make", making: "make",
    said: "say", says: "say", saying: "say",
    took: "take", taken: "take", takes: "take",
    gave: "give", given: "give", gives: "give",
    saw: "see", seen: "see", sees: "see",
    knew: "know", known: "know", knows: "know",
    thought: "think", thinks: "think",
    bought: "buy", buys: "buy",
    sold: "sell", sells: "sell",
    built: "build", builds: "build",
    taught: "teach", teaches: "teach",
    children: "child", mice: "mouse", men: "man", women: "woman",
    people: "person", feet: "foot", teeth: "tooth", leaves: "leaf",
    lives: "life", wives: "wife", knives: "knife",
    better: "good", best: "good", worse: "bad", worst: "bad",
    largest: "large", biggest: "big", smallest: "small", highest: "high",
    longest: "long", deepest: "deep", tallest: "tall", fastest: "fast",
    hottest: "hot", coldest: "cold", oldest: "old", youngest: "young"
  };
  const PHRASES = [
    ["capital city", "capital"],
    ["another word for", "synonym"],
    ["same meaning as", "synonym"],
    ["opposite word", "antonym"],
    ["full form of", "full form"],
    ["stand for", "full form"],
    ["how many", "how many"],
    ["what is the", "what is"],
    ["who is the", "who is"],
    ["tell me about", "what is"],
    ["information about", "what is"],
    ["explain the", "explain"],
    ["why does", "why do"],
    ["why is", "why is"],
    ["how does", "how do"],
    ["difference between", "difference"],
    ["what do you call", "what is"],
    ["in which year", "when"],
    ["on which date", "when"],
    ["where is", "where is"]
  ];

  function clean(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function cap(s) { s = String(s == null ? "" : s); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function norm(s) {
    let t = clean(s).toLowerCase()
      .replace(/[’']/g, "")
      .replace(/×/g, " x ")
      .replace(/÷/g, " divided by ")
      .replace(/[^a-z0-9\u0900-\u097F]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    for (const [a, b] of PHRASES) t = t.replace(a, b);
    return t.replace(/\s+/g, " ").trim();
  }
  function stem(w) {
    if (IRREGULAR[w]) return IRREGULAR[w];
    if (w.length > 5 && w.endsWith("ies")) return w.slice(0, -3) + "y";
    if (w.length > 6 && w.endsWith("ing")) return w.slice(0, -3);
    if (w.length > 5 && w.endsWith("ed")) return w.slice(0, -2);
    if (w.length > 5 && w.endsWith("est")) return w.slice(0, -3);
    if (w.length > 5 && w.endsWith("er")) return w.slice(0, -2);
    if (w.length > 5 && w.endsWith("es")) return w.slice(0, -2);
    if (w.length > 4 && w.endsWith("s") && !/(ss|us|is|sis|ics)$/.test(w)) return w.slice(0, -1);
    if (w.length > 4 && /([bdfglmnprt])\1$/.test(w)) return w.slice(0, -1);
    return w;
  }
  function tokens(s) {
    const out = [];
    for (const raw of norm(s).split(" ")) {
      if (!raw || raw.length < 2 || STOP.has(raw)) continue;
      const mapped = stem(raw);
      if (mapped && mapped.length > 1 && !STOP.has(mapped)) out.push(mapped);
    }
    return out;
  }

  /* ---------- search index ---------- */
  const QUALIFIERS = new Set([
    "first", "second", "third", "fourth", "fifth", "last", "final", "next", "previous",
    "large", "small", "long", "short", "high", "low", "old", "young",
    "national", "international", "current", "former", "present", "best", "worst",
    "female", "male", "only"
  ]);
  function intentOf(s) {
    const t = " " + norm(s) + " ";
    if (/\bhow many\b/.test(t)) return "count";
    if (/\b(who|whom|whose)\b/.test(t)) return "who";
    if (/\bwhere\b/.test(t)) return "where";
    if (/\bwhen\b/.test(t) || /\b(which|what) (year|date|day)\b/.test(t)) return "when";
    if (/\bwhy\b/.test(t)) return "why";
    if (/\b(opposite|antonym)\b/.test(t)) return "opposite";
    if (/\b(synonym|another word)\b/.test(t)) return "synonym";
    if (/\b(meaning|mean|idiom)\b/.test(t)) return "meaning";
    if (/\b(what is|what are|what was|what were|define|explain|which is|which are|full form|how does|how do|how is|how are)\b/.test(t)) return "define";
    return "";
  }
  const entries = RAW.map((e, i) => {
    const t = tokens(e.q + " " + (e.t || "")), qOnly = tokens(e.q);
    const priority = /concept/.test(e.t || "") ? 3 : /quiz fact/.test(e.t || "") ? 1 : 2;
    return { i, q: e.q, a: e.a, t: e.t || "", qn: norm(e.q), ts: new Set(t), qts: new Set(qOnly), tokens: t, intent: intentOf(e.q), priority };
  });
  const df = new Map(), post = new Map();
  for (const e of entries) {
    for (const t of new Set(e.tokens)) {
      df.set(t, (df.get(t) || 0) + 1);
      if (!post.has(t)) post.set(t, []);
      post.get(t).push(e.i);
    }
  }
  const idf = t => Math.log(1 + entries.length / (1 + (df.get(t) || entries.length)));

  function rank(query) {
    const qt = [...new Set(tokens(query))];
    if (!qt.length) return { qt, list: [] };
    const qset = new Set(qt);
    const cand = new Set();
    for (const t of qt) for (const id of (post.get(t) || [])) cand.add(id);
    const qn = norm(query), qIntent = intentOf(query);
    const scored = [];
    for (const id of cand) {
      const e = entries[id];
      let total = 0, matched = 0;
      for (const t of qt) { const w = idf(t); total += w; if (e.ts.has(t)) matched += w; }
      let score = total ? matched / total : 0;
      if (qn && qn === e.qn) score += 0.8;
      else if (qn.length >= 12 && e.qn.includes(qn)) score += 0.18;
      else if (e.qn.length >= 12 && qn.includes(e.qn)) score += 0.12;
      if (matched === total) score += 0.04;
      if (qIntent && e.intent && qIntent !== e.intent) score *= 0.5;
      let qualifierMismatch = false;
      for (const t of qset) if (QUALIFIERS.has(t) && !e.qts.has(t)) { qualifierMismatch = true; break; }
      if (!qualifierMismatch) for (const t of e.qts) if (QUALIFIERS.has(t) && !qset.has(t)) { qualifierMismatch = true; break; }
      if (qualifierMismatch && qn !== e.qn) score *= 0.35;
      score += e.priority * 0.01;
      if (score > 0.02) scored.push({ e, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return { qt, list: scored };
  }

  function uniqueQuestions(list, skip, max) {
    const out = [], have = new Set(skip || []);
    for (const x of list) {
      if (have.has(x.e.q)) continue;
      have.add(x.e.q);
      out.push(x.e.q);
      if (out.length >= (max || 3)) break;
    }
    return out;
  }

  /* ---------- helpers ---------- */
  function fmt(n, dp) {
    if (n == null || !isFinite(n)) return "not defined";
    const places = dp == null ? 6 : dp;
    const p = Math.pow(10, places);
    const r = Math.round(n * p) / p;
    if (Object.is(r, -0)) return "0";
    return String(Number(r.toFixed(places)));
  }
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a; }
  function lcm(a, b) { return Math.abs(a * b) / gcd(a, b); }
  function isInt(n) { return Number.isInteger(n); }
  function factorial(n) { if (!isInt(n) || n < 0 || n > 170) return null; let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; }
  function primeFactors(n) {
    n = Math.abs(Math.floor(n)); const out = [];
    for (let p = 2; p * p <= n; p++) while (n % p === 0) { out.push(p); n /= p; }
    if (n > 1) out.push(n);
    return out;
  }
  function isPrime(n) {
    n = Math.floor(n);
    if (n < 2) return false;
    if (n % 2 === 0) return n === 2;
    for (let i = 3; i * i <= n; i += 2) if (n % i === 0) return false;
    return true;
  }
  function numbersIn(s) { return (s.match(/\d+(?:\.\d+)?/g) || []).map(Number); }
  function isGeneric(qt) {
    if (qt.length !== 1) return false;
    const t = qt[0];
    return (df.get(t) || 0) > 8 || ["capital", "currency", "continent", "opposite", "synonym", "antonym", "formula", "president", "minister", "author", "inventor", "element"].includes(t);
  }
  const GENERIC_HINT = {
    capital: "Capital of which country or Indian state? Try \"capital of India\".",
    currency: "Currency of which country? Try \"currency of Japan\".",
    continent: "Continent of which country? Try \"continent of Australia\".",
    opposite: "Opposite of which word? Try \"opposite of happy\".",
    synonym: "Synonym of which word? Try \"synonym for big\".",
    antonym: "Antonym of which word? Try \"antonym of happy\".",
    president: "President of which country? Try \"Who is the President of India?\"",
    minister: "Prime Minister of which country, or Chief Minister of which state?",
    author: "Author of which book? Try \"Who wrote Hamlet?\"",
    inventor: "Invention of what? Try \"Who invented the telephone?\"",
    element: "Which element? Try \"chemical symbol of sodium\" or \"atomic number of carbon\".",
    formula: "Formula for what? Try \"formula for speed\"."
  };

  /* ---------- safe arithmetic ---------- */
  function evaluate(expr) {
    let i = 0;
    const s = expr.replace(/\s+/g, "");
    function skip() { while (s[i] === " ") i++; }
    function parseNumber() {
      skip(); let start = i, dot = false;
      while (i < s.length && ((s[i] >= "0" && s[i] <= "9") || s[i] === ".")) {
        if (s[i] === ".") { if (dot) break; dot = true; }
        i++;
      }
      if (start === i) throw new Error("number");
      const v = Number(s.slice(start, i));
      if (!isFinite(v)) throw new Error("number");
      return v;
    }
    function parsePrimary() {
      skip();
      if (s[i] === "(") { i++; const v = parseSum(); skip(); if (s[i] !== ")") throw new Error("bracket"); i++; return v; }
      return parseNumber();
    }
    function parsePower() {
      let v = parsePrimary();
      skip();
      if (s[i] === "^") { i++; v = Math.pow(v, parseUnary()); }
      return v;
    }
    function parseUnary() {
      skip();
      if (s[i] === "+") { i++; return parseUnary(); }
      if (s[i] === "-") { i++; return -parseUnary(); }
      return parsePower();
    }
    function parseProduct() {
      let v = parseUnary();
      for (;;) {
        skip(); const c = s[i];
        if (c === "*") { i++; v *= parseUnary(); }
        else if (c === "/") { i++; v /= parseUnary(); }
        else if (c === "%") { i++; v %= parseUnary(); }
        else if (c === "(") { v *= parsePrimary(); }
        else break;
      }
      return v;
    }
    function parseSum() {
      let v = parseProduct();
      for (;;) {
        skip(); const c = s[i];
        if (c === "+") { i++; v += parseProduct(); }
        else if (c === "-") { i++; v -= parseProduct(); }
        else break;
      }
      return v;
    }
    const v = parseSum();
    skip();
    if (i !== s.length) throw new Error("trailing");
    return v;
  }

  /* ---------- linear and quadratic equations ---------- */
  /* Polynomials are stored as [constant, x, x^2]. The parser supports +, -,
     *, brackets, implicit multiplication such as 2(x + 3), and division by
     a number. That covers the equations students type in school. */
  function pAdd(u, v) { return [u[0] + v[0], u[1] + v[1], u[2] + v[2]]; }
  function pMul(u, v) {
    return [
      u[0] * v[0],
      u[0] * v[1] + u[1] * v[0],
      u[0] * v[2] + u[1] * v[1] + u[2] * v[0]
    ];
  }
  function parsePolynomial(src, variable) {
    const s = src.replace(/\s+/g, "");
    let i = 0;
    const peek = () => s[i];
    function parseNumber() {
      const m = /^(?:\d+(?:\.\d+)?|\.\d+)/.exec(s.slice(i));
      if (!m) throw new Error("number");
      i += m[0].length;
      return Number(m[0]);
    }
    function parsePrimary() {
      if (peek() === "(") {
        i++;
        const v = parseSum();
        if (peek() !== ")") throw new Error("bracket");
        i++;
        return v;
      }
      if (peek() === variable) {
        i++;
        if (peek() === "^") {
          i++;
          const n = parseNumber();
          if (n === 0) return [1, 0, 0];
          if (n === 1) return [0, 1, 0];
          if (n === 2) return [0, 0, 1];
          throw new Error("degree");
        }
        return [0, 1, 0];
      }
      return [parseNumber(), 0, 0];
    }
    function parsePower() {
      const v = parsePrimary();
      if (peek() !== "^") return v;
      i++;
      const n = parseNumber();
      if (!v[1] && !v[2]) return [Math.pow(v[0], n), 0, 0];
      if (n === 0) return [1, 0, 0];
      if (n === 1) return v;
      if (n === 2) return pMul(v, v);
      throw new Error("degree");
    }
    function parseUnary() {
      if (peek() === "+") { i++; return parseUnary(); }
      if (peek() === "-") { i++; const v = parseUnary(); return [-v[0], -v[1], -v[2]]; }
      return parsePower();
    }
    function startsValue() {
      const c = peek();
      return c === "(" || c === variable || (c >= "0" && c <= "9") || c === ".";
    }
    function parseProduct() {
      let v = parseUnary();
      for (;;) {
        const c = peek();
        if (c === "*") { i++; v = pMul(v, parseUnary()); }
        else if (c === "/") {
          i++;
          const d = parseUnary();
          if (!d[0] || d[1] || d[2]) throw new Error("division");
          v = [v[0] / d[0], v[1] / d[0], v[2] / d[0]];
        }
        else if (startsValue()) { v = pMul(v, parseUnary()); }
        else break;
      }
      return v;
    }
    function parseSum() {
      let v = parseProduct();
      while (peek() === "+" || peek() === "-") {
        const op = s[i++];
        const r = parseProduct();
        v = op === "+" ? pAdd(v, r) : pAdd(v, [-r[0], -r[1], -r[2]]);
      }
      return v;
    }
    const v = parseSum();
    if (i !== s.length) throw new Error("trailing");
    return v;
  }
  function equationText(s) { return s.replace(/\s+/g, "").replace(/\*/g, "×"); }

  function solveEquation(L, R, original, v) {
    let A, B;
    try { A = parsePolynomial(L, v); B = parsePolynomial(R, v); } catch (e) { return null; }
    const a = A[2] - B[2], b = A[1] - B[1], c = A[0] - B[0];
    const head = "Equation: " + equationText(original) + "\n\n";
    if (Math.abs(a) < 1e-12) {
      if (Math.abs(b) < 1e-12) {
        return {
          text: head + "The " + v + " terms cancel out. " +
            (Math.abs(c) < 1e-12 ? "The equation is true for every value of " + v + ", so it has infinitely many solutions." : "This gives a false statement, so the equation has no solution."),
          related: []
        };
      }
      const rhs = -c, x = rhs / b;
      const xText = isInt(x) ? String(x) : fmt(x, 5);
      const left = b < 0 ? -b : b, right = b < 0 ? -rhs : rhs;
      return {
        text: head +
          "Step 1: Move the " + v + " terms to one side and the numbers to the other.\n" +
          "This gives " + fmt(left) + v + " = " + fmt(right) + ".\n" +
          "Step 2: Divide both sides by " + fmt(left) + ".\n" +
          "Answer: " + v + " = " + xText + "\n\n" +
          "Check: put " + v + " = " + xText + " back into the original equation and both sides match.",
        related: []
      };
    }
    const d = b * b - 4 * a * c;
    const qHead = head + "Rewrite it as A" + v + "^2 + B" + v + " + C = 0, where A = " + fmt(a) + ", B = " + fmt(b) + ", C = " + fmt(c) + ".\n";
    if (d < -1e-9) {
      return { text: qHead + "The discriminant B^2 - 4AC = " + fmt(d) + ", which is negative.\nAnswer: there are no real roots.", related: [] };
    }
    const sq = Math.sqrt(Math.max(0, d));
    const x1 = (-b + sq) / (2 * a), x2 = (-b - sq) / (2 * a);
    if (Math.abs(d) < 1e-9) {
      return { text: qHead + "The discriminant is 0, so there is one repeated root.\nAnswer: " + v + " = " + fmt(x1, 5) + ".", related: [] };
    }
    return {
      text: qHead + "Discriminant B^2 - 4AC = " + fmt(d) + ".\n" +
        "Use " + v + " = (-B ± √(B^2 - 4AC)) / 2A.\n" +
        "Answer: " + v + " = " + fmt(x1, 5) + " or " + v + " = " + fmt(x2, 5) + ".",
      related: []
    };
  }

  function tryEquation(s) {
    if (/\b\d+(?:\.\d+)?\s*(?:kg|mg|cm|mm|km|ml|kl|ft|inch|inches|metres?|meters?|kilometres?|kilometers?|grams?|litres?|liters?|seconds?|minutes?|hours?)\b/i.test(s)) return null;
    let t = s.replace(/\b(?:solve|find|calculate|evaluate|compute)\b/g, " ")
      .replace(/\bfor\s+[a-z]\b/g, " ")
      .replace(/\b(?:if|then|given|where|equation|eq)\b/g, " ")
      .replace(/[:;,]/g, " ")
      .replace(/[a-z]{2,}/g, " ")
      .replace(/\s+/g, " ").trim();
    t = t.replace(/\s+/g, "").replace(/[?.!]+$/g, "");
    if (!t.includes("=")) return null;
    const parts = t.split("=");
    if (parts.length !== 2) return null;
    const vars = [...new Set(t.replace(/[^a-z]/g, "").split(""))];
    if (vars.length !== 1) return null;
    const L = parts[0], R = parts[1];
    if (!L || !R) return null;
    return solveEquation(L, R, t, vars[0]);
  }

  /* ---------- units ---------- */
  const UNITS = {
    length: {
      mm: 0.001, millimetre: 0.001, millimetres: 0.001, millimeter: 0.001, millimeters: 0.001,
      cm: 0.01, centimetre: 0.01, centimetres: 0.01, centimeter: 0.01, centimeters: 0.01,
      m: 1, metre: 1, metres: 1, meter: 1, meters: 1, km: 1000, kilometre: 1000, kilometres: 1000, kilometer: 1000, kilometers: 1000,
      inch: 0.0254, inches: 0.0254, ft: 0.3048, foot: 0.3048, feet: 0.3048,
      mile: 1609.344, miles: 1609.344, yard: 0.9144, yards: 0.9144
    },
    mass: {
      mg: 0.001, milligram: 0.001, milligrams: 0.001, g: 1, gram: 1, grams: 1,
      kg: 1000, kilogram: 1000, kilograms: 1000, quintal: 100000, quintals: 100000,
      tonne: 1000000, tonnes: 1000000, ton: 1000000, tons: 1000000
    },
    volume: {
      ml: 0.001, millilitre: 0.001, millilitres: 0.001, milliliter: 0.001, milliliters: 0.001,
      l: 1, litre: 1, litres: 1, liter: 1, liters: 1,
      kl: 1000, kilolitre: 1000, kilolitres: 1000, kiloliter: 1000, kiloliters: 1000
    },
    time: {
      s: 1, sec: 1, second: 1, seconds: 1, min: 60, minute: 60, minutes: 60,
      hour: 3600, hours: 3600, hr: 3600, hrs: 3600, day: 86400, days: 86400
    },
    data: {
      bit: 0.125, bits: 0.125, byte: 1, bytes: 1, kb: 1024, kilobyte: 1024, kilobytes: 1024,
      mb: 1048576, megabyte: 1048576, megabytes: 1048576, gb: 1073741824, gigabyte: 1073741824, gigabytes: 1073741824
    }
  };
  function tryUnit(q) {
    const s = q.toLowerCase().replace(/,/g, " ");
    let n, from, to;
    const m = s.match(/(?:convert\s+)?(\d+(?:\.\d+)?)\s*([a-z]+)\s+(?:to|into|in)\s+([a-z]+)/);
    const mEq = !m && s.match(/^\s*(\d+(?:\.\d+)?)\s*([a-z]+)\s*=\s*(\d+(?:\.\d+)?)\s*([a-z]+)\s*[?.]?\s*$/);
    if (m) {
      n = Number(m[1]); from = m[2]; to = m[3];
    } else if (mEq) {
      n = Number(mEq[1]); from = mEq[2]; to = mEq[4];
    } else {
      const m2 = s.match(/how many\s+([a-z]+)\s+(?:are\s+)?(?:in|to)\s+(\d+(?:\.\d+)?)\s+([a-z]+)/);
      if (!m2) return null;
      n = Number(m2[2]); from = m2[3]; to = m2[1];
    }
    if ((from === "c" || from === "celsius" || from === "centigrade") && (to === "f" || to === "fahrenheit")) {
      return { text: n + " °C = " + fmt(n * 9 / 5 + 32) + " °F.\nFormula: F = (C × 9/5) + 32.", related: [] };
    }
    if ((from === "f" || from === "fahrenheit") && (to === "c" || to === "celsius" || to === "centigrade")) {
      return { text: n + " °F = " + fmt((n - 32) * 5 / 9) + " °C.\nFormula: C = (F - 32) × 5/9.", related: [] };
    }
    for (const family in UNITS) {
      const table = UNITS[family];
      if (table[from] != null && table[to] != null) {
        const base = n * table[from];
        const out = base / table[to];
        return { text: n + " " + from + " = " + fmt(out) + " " + to + ".\n" + (family === "length" ? "Length" : family === "mass" ? "Mass" : family === "volume" ? "Volume" : family === "time" ? "Time" : "Data") + " conversion.", related: [] };
      }
    }
    return null;
  }

  /* ---------- word problems and number checks ---------- */
  function tryMath(q) {
    /* The exact maths engine runs first: fractions, polynomials, equations,
       systems, inequalities, calculus, counting and step-by-step working.
       The older solver below remains as a fallback for word problems. */
    if (window.TUTOR_MATH && typeof window.TUTOR_MATH.solve === "function") {
      try {
        const solved = window.TUTOR_MATH.solve(q);
        if (solved && solved.text) return solved;
      } catch (e) {}
    }
    let s = q.toLowerCase()
      .replace(/[₹$]/g, " ")
      .replace(/,/g, " ")
      .replace(/×/g, "*")
      .replace(/÷/g, "/")
      .replace(/−/g, "-")
      .replace(/√/g, " sqrt ")
      .replace(/²/g, "^2")
      .replace(/³/g, "^3")
      .replace(/\s+/g, " ")
      .trim();

    const eq = tryEquation(s);
    if (eq) return eq;

    const unit = tryUnit(s);
    if (unit) return unit;

    const nums = numbersIn(s);

    let m = s.match(/^\s*(?:what is\s*)?(\d+(?:\.\d+)?)\s*(?:%|percent)\s*[?.]?\s*$/);
    if (m) {
      const n = Number(m[1]);
      return { text: fmt(n) + "% = " + fmt(n / 100) + " as a decimal.\nAs a fraction it is " + fmt(n) + "/100" + (isInt(n) ? ", which simplifies to " + (n / gcd(n, 100)) + "/" + (100 / gcd(n, 100)) : "") + ".", related: [] };
    }
    m = s.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(?:of|off)\s*(?:rs\.?|rupees?|₹)?\s*(\d+(?:\.\d+)?)/);
    if (m) {
      const p = Number(m[1]), n = Number(m[2]);
      if (/off/.test(m[0])) {
        const cut = p * n / 100;
        return { text: p + "% off " + fmt(n) + " is a discount of " + fmt(cut) + ", so the final price is " + fmt(n - cut) + ".\nWorking: " + p + "/100 × " + fmt(n) + " = " + fmt(cut) + ".", related: [] };
      }
      return { text: p + "% of " + fmt(n) + " = " + fmt(p * n / 100) + ".\nWorking: " + p + "/100 × " + fmt(n) + " = " + fmt(p * n / 100) + ".", related: [] };
    }
    m = s.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(?:increase|decrease)\s*(?:from|on)\s*(\d+(?:\.\d+)?)\s*(?:to|gives?|becomes?)\s*(\d+(?:\.\d+)?)/);
    if (m) {
      const p = Number(m[1]), a = Number(m[2]), b = Number(m[3]);
      return { text: "The change from " + fmt(a) + " to " + fmt(b) + " is " + fmt(Math.abs(b - a)) + ", which is " + fmt(Math.abs(b - a) / a * 100) + "% of the original value.\nThe statement \"" + p + "% " + (/decrease/.test(m[0]) ? "decrease" : "increase") + "\" is therefore " + (Math.abs(Math.abs(b - a) / a * 100 - p) < 0.01 ? "correct." : "not correct."), related: [] };
    }
    m = s.match(/(?:increase|decrease)\s*(\d+(?:\.\d+)?)\s*by\s*(\d+(?:\.\d+)?)\s*(?:%|percent)/);
    if (m) {
      const n = Number(m[1]), p = Number(m[2]), down = /decrease/.test(m[0]);
      const change = n * p / 100, out = down ? n - change : n + change;
      return { text: (down ? "Decrease " : "Increase ") + fmt(n) + " by " + fmt(p) + "%: " + fmt(n) + " × (" + (down ? "100 − " : "100 + ") + fmt(p) + ")/100 = " + fmt(out) + ".\nThe change is " + fmt(change) + ".", related: [] };
    }
    m = s.match(/(?:what|find)\s*(?:percent|percentage)\s*(?:of)?\s*(\d+(?:\.\d+)?)\s*is\s*(\d+(?:\.\d+)?)/);
    if (m) {
      const a = Number(m[1]), b = Number(m[2]);
      return { text: fmt(b) + " is " + fmt(b / a * 100) + "% of " + fmt(a) + ".\nWorking: (" + fmt(b) + " ÷ " + fmt(a) + ") × 100.", related: [] };
    }
    m = s.match(/(?:percent|percentage)\s*(?:increase|decrease)\s*(?:from)?\s*(\d+(?:\.\d+)?)\s*(?:to)?\s*(\d+(?:\.\d+)?)/);
    if (m) {
      const a = Number(m[1]), b = Number(m[2]);
      return { text: "Percentage change from " + fmt(a) + " to " + fmt(b) + " = " + fmt(Math.abs(b - a) / a * 100) + "% " + (b >= a ? "increase." : "decrease.") + "\nWorking: |" + fmt(b) + " − " + fmt(a) + "| ÷ " + fmt(a) + " × 100.", related: [] };
    }
    m = s.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*(?:of|×|times)\s*(\d+(?:\.\d+)?)/);
    if (m) {
      const a = Number(m[1]), b = Number(m[2]), n = Number(m[3]);
      const v = a / b * n;
      return { text: fmt(a) + "/" + fmt(b) + " of " + fmt(n) + " = " + fmt(v) + ".\nWorking: " + fmt(a) + " ÷ " + fmt(b) + " = " + fmt(a / b) + ", then × " + fmt(n) + " = " + fmt(v) + ".", related: [] };
    }
    m = s.match(/(?:square root|sqrt)\s*(?:of)?\s*(\d+(?:\.\d+)?)/);
    if (m) {
      const n = Number(m[1]), r = Math.sqrt(n);
      return { text: "The square root of " + fmt(n) + " is " + fmt(r, 6) + ".\n" + (isInt(r) ? fmt(n) + " is a perfect square because " + fmt(r) + " × " + fmt(r) + " = " + fmt(n) + "." : "This is not a perfect square, so the answer is approximate."), related: [] };
    }
    m = s.match(/(\d+(?:\.\d+)?)\s*squared|square\s*(?:of)?\s*(\d+(?:\.\d+)?)/);
    if (m) {
      const n = Number(m[1] || m[2]);
      return { text: fmt(n) + " squared = " + fmt(n * n) + ".\nWorking: " + fmt(n) + " × " + fmt(n) + " = " + fmt(n * n) + ".", related: [] };
    }
    m = s.match(/(\d+(?:\.\d+)?)\s*cubed|cube\s*(?:of)?\s*(\d+(?:\.\d+)?)/);
    if (m) {
      const n = Number(m[1] || m[2]);
      return { text: fmt(n) + " cubed = " + fmt(n * n * n) + ".\nWorking: " + fmt(n) + " × " + fmt(n) + " × " + fmt(n) + " = " + fmt(n * n * n) + ".", related: [] };
    }
    if (/\blcm\b|lowest common multiple|least common multiple/.test(s) && nums.length >= 2) {
      let v = nums[0];
      for (let i = 1; i < nums.length; i++) v = lcm(v, nums[i]);
      return { text: "LCM of " + nums.join(", ") + " = " + fmt(v) + ".\nThe LCM is the smallest number that each of the numbers divides exactly.", related: [] };
    }
    if (/\b(?:hcf|gcd|highest common factor|greatest common divisor)\b/.test(s) && nums.length >= 2) {
      let v = nums[0];
      for (let i = 1; i < nums.length; i++) v = gcd(v, nums[i]);
      return { text: "HCF of " + nums.join(", ") + " = " + fmt(v) + ".\nThe HCF is the largest number that divides each of the numbers exactly.", related: [] };
    }
    if (/\b(?:average|mean)\b/.test(s) && nums.length >= 2 && !/speed/.test(s)) {
      const sum = nums.reduce((a, b) => a + b, 0), avg = sum / nums.length;
      return { text: "Average of " + nums.join(", ") + " = " + fmt(avg) + ".\nWorking: sum = " + fmt(sum) + ", and " + fmt(sum) + " ÷ " + nums.length + " = " + fmt(avg) + ".", related: [] };
    }
    m = s.match(/\bis\s+(\d+)\s+(?:a\s+)?prime\b/);
    if (m) {
      const n = Number(m[1]), yes = isPrime(n);
      return { text: fmt(n) + (yes ? " is a prime number." : " is not a prime number.") + (yes ? "\nIt has exactly two factors: 1 and " + fmt(n) + "." : n > 1 ? "\nIts factors include " + primeFactors(n).join(" × ") + "." : "\nA prime must be greater than 1."), related: [] };
    }
    m = s.match(/\b(?:prime\s+)?factors?\s+of\s+(\d+)/);
    if (m) {
      const n = Number(m[1]), list = [];
      for (let i = 1; i * i <= n; i++) if (n % i === 0) { list.push(i); if (i !== n / i) list.push(n / i); }
      list.sort((a, b) => a - b);
      const pf = primeFactors(n);
      return { text: "Factors of " + fmt(n) + ": " + list.join(", ") + ".\nPrime factorisation: " + pf.join(" × ") + " = " + fmt(n) + ".", related: [] };
    }
    m = s.match(/\bis\s+(\d+)\s+(?:even|odd)\b/);
    if (m) {
      const n = Number(m[1]);
      return { text: fmt(n) + " is an " + (n % 2 === 0 ? "even" : "odd") + " number.\n" + (n % 2 === 0 ? "It is divisible by 2." : "It leaves a remainder of 1 when divided by 2."), related: [] };
    }
    if ((/\b(?:times table|multiplication table)\b/.test(s) || /\btable\s+of\s+\d+/.test(s)) && !/periodic table|table of elements/.test(s) && nums.length) {
      const n = nums[0], rows = [];
      for (let i = 1; i <= 10; i++) rows.push(n + " × " + i + " = " + (n * i));
      return { text: "Table of " + fmt(n) + ":\n" + rows.join("\n"), related: [] };
    }
    m = s.match(/(?:convert\s+)?(\d+)\s*\/\s*(\d+)\s+(?:to|as|into)\s+(?:a\s+)?(percent|percentage|decimal)/);
    if (m) {
      const a = Number(m[1]), b = Number(m[2]);
      if (!b) return { text: "The denominator cannot be zero.", related: [] };
      if (/decimal/.test(m[3])) return { text: fmt(a) + "/" + fmt(b) + " as a decimal is " + fmt(a / b, 6) + ".", related: [] };
      return { text: fmt(a) + "/" + fmt(b) + " as a percentage is " + fmt(a / b * 100) + "%.", related: [] };
    }
    m = s.match(/simplify\s+(?:the\s+)?(?:fraction\s+)?(\d+)\s*\/\s*(\d+)/) ||
      s.match(/(\d+)\s*\/\s*(\d+)\s+(?:in\s+)?(?:simplest|lowest)\s+(?:form|terms)/);
    if (m) {
      const a = Number(m[1]), b = Number(m[2]), g = gcd(a, b);
      return { text: fmt(a) + "/" + fmt(b) + " simplifies to " + fmt(a / g) + "/" + fmt(b / g) + ".\nDivide the top and bottom by the HCF " + fmt(g) + ".", related: [] };
    }
    m = s.match(/round\s+(-?\d+(?:\.\d+)?)\s+to\s+(?:the\s+)?(?:nearest\s+)?(\d+)\s+decimal/);
    if (m) {
      const n = Number(m[1]), d = Number(m[2]), p = Math.pow(10, d);
      return { text: fmt(n) + " rounded to " + d + " decimal places is " + (Math.round(n * p) / p).toFixed(d) + ".", related: [] };
    }
    if (/\bsimple interest\b/.test(s) && nums.length >= 3) {
      const p = nums[0], r = nums[1], t = nums[2];
      const si = p * r * t / 100;
      return { text: "Simple interest = P × R × T / 100\n= " + fmt(p) + " × " + fmt(r) + " × " + fmt(t) + " / 100\n= " + fmt(si) + ".\nTotal amount = " + fmt(p + si) + ".", related: [] };
    }
    if (/\bcompound interest\b/.test(s) && nums.length >= 3) {
      const p = nums[0], r = nums[1], t = nums[2];
      const amount = p * Math.pow(1 + r / 100, t), ci = amount - p;
      return { text: "Compound interest = P(1 + R/100)^T − P\n= " + fmt(p) + "(1 + " + fmt(r) + "/100)^" + fmt(t) + " − " + fmt(p) + "\n= " + fmt(ci) + ".\nTotal amount = " + fmt(amount) + ".", related: [] };
    }
    if (/\bprofit\b|\bloss\b|\bcp\b|\bsp\b|cost price|selling price|\bbuys?\b[\s\S]*\bsells?\b/.test(s) && nums.length >= 2) {
      const cpM = s.match(/(?:c\.?p\.?|cost(?:\s+price)?|bought(?:\s+for)?|buys?(?:\s+at)?)\s*(?:is|=|of|at|:)?\s*(?:rs\.?|rupees?|₹)?\s*(\d+(?:\.\d+)?)/);
      const spM = s.match(/(?:s\.?p\.?|selling(?:\s+price)?|sold(?:\s+for)?|sells?(?:\s+at)?)\s*(?:is|=|of|at|:)?\s*(?:rs\.?|rupees?|₹)?\s*(\d+(?:\.\d+)?)/);
      const pctM = s.match(/\b(profit|loss)\b\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:%|percent)/) ||
        s.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(profit|loss)\b/);
      let pct = null, pctWord = "";
      if (pctM) {
        if (/^(profit|loss)$/.test(pctM[1])) { pctWord = pctM[1]; pct = Number(pctM[2]); }
        else { pctWord = pctM[2]; pct = Number(pctM[1]); }
      }
      let cp = cpM ? Number(cpM[1]) : null;
      const sp = spM ? Number(spM[1]) : null;
      if (pct != null && isFinite(pct)) {
        const isLoss = pctWord === "loss";
        if (cp == null && sp != null) {
          cp = isLoss ? sp * 100 / (100 - pct) : sp * 100 / (100 + pct);
          const amount = sp - cp;
          return { text: "Selling price = " + fmt(sp) + ", " + pctWord + " = " + fmt(pct) + "%.\n" +
            "Cost price = " + fmt(sp) + " × 100 / (100 " + (isLoss ? "−" : "+") + " " + fmt(pct) + ") = " + fmt(cp) + ".\n" +
            (isLoss ? "Loss" : "Profit") + " = " + fmt(Math.abs(amount)) + ".", related: [] };
        }
        if (cp != null) {
          const amount = cp * pct / 100;
          const final = isLoss ? cp - amount : cp + amount;
          return { text: (isLoss ? "Loss" : "Profit") + " = " + fmt(pct) + "% of cost price " + fmt(cp) + "\n= " + fmt(pct) + "/100 × " + fmt(cp) + " = " + fmt(amount) + ".\n" +
            "Selling price = " + fmt(cp) + (isLoss ? " − " : " + ") + fmt(amount) + " = " + fmt(final) + ".", related: [] };
        }
      }
      if (cp != null && sp != null) {
        const diff = sp - cp, gain = Math.abs(diff) / cp * 100;
        return { text: (diff >= 0 ? "Profit" : "Loss") + " = " + fmt(Math.abs(diff)) + ".\n" + (diff >= 0 ? "Profit" : "Loss") + " percent = (" + fmt(Math.abs(diff)) + " ÷ " + fmt(cp) + ") × 100 = " + fmt(gain) + "%.", related: [] };
      }
      const cost = nums[0], sold = nums[1];
      const diff = sold - cost, gain = Math.abs(diff) / cost * 100;
      return { text: (diff >= 0 ? "Profit" : "Loss") + " = " + fmt(Math.abs(diff)) + ".\n" + (diff >= 0 ? "Profit" : "Loss") + " percent = (" + fmt(Math.abs(diff)) + " ÷ " + fmt(cost) + ") × 100 = " + fmt(gain) + "%.", related: [] };
    }
    const speedWords = /\bspeed\b|\bhow fast\b/.test(s);
    const distanceWords = /\bdistance\b|\bhow far\b/.test(s);
    const travelWords = /\b(?:travels?|travelled|traveled|covers?|covered|runs?|goes?)\b/.test(s);
    const timeWords = /\btime\b|\bhours?\b|\bhrs?\b|\bminutes?\b|\bmins?\b|\bseconds?\b|\bsecs?\b|km\/h|km per hour/.test(s);
    if ((speedWords || distanceWords || travelWords) && timeWords && nums.length >= 2) {
      const dist = nums[0], time = nums[1];
      if (distanceWords) {
        return { text: "Distance = speed × time\n= " + fmt(dist) + " × " + fmt(time) + "\n= " + fmt(dist * time) + " km.", related: [] };
      }
      if (/km\/h|km per hour|kilometre|kilometer|hours?|hrs?/.test(s)) {
        return { text: "Speed = distance ÷ time\n= " + fmt(dist) + " ÷ " + fmt(time) + "\n= " + fmt(dist / time) + " km/h.", related: [] };
      }
      return { text: "Speed = distance ÷ time = " + fmt(dist) + " ÷ " + fmt(time) + " = " + fmt(dist / time) + " units per unit time.", related: [] };
    }
    if (/\barea\b|\bperimeter\b|\bcircumference\b|\bvolume\b/.test(s) && nums.length) {
      if (/rectangle|rectangular/.test(s) && nums.length >= 2) {
        const a = nums[0], b = nums[1];
        if (/perimeter/.test(s)) return { text: "Perimeter of a rectangle = 2(l + w)\n= 2(" + fmt(a) + " + " + fmt(b) + ")\n= " + fmt(2 * (a + b)) + ".", related: [] };
        return { text: "Area of a rectangle = length × width\n= " + fmt(a) + " × " + fmt(b) + "\n= " + fmt(a * b) + ".", related: [] };
      }
      if (/square/.test(s)) {
        const a = nums[0];
        if (/perimeter/.test(s)) return { text: "Perimeter of a square = 4 × side = 4 × " + fmt(a) + " = " + fmt(4 * a) + ".", related: [] };
        if (/volume/.test(s)) return { text: "Volume of a cube = side^3 = " + fmt(a) + "^3 = " + fmt(a * a * a) + ".", related: [] };
        return { text: "Area of a square = side^2 = " + fmt(a) + "^2 = " + fmt(a * a) + ".", related: [] };
      }
      if (/cube/.test(s)) {
        const a = nums[0];
        return { text: "Volume of a cube = side^3 = " + fmt(a) + "^3 = " + fmt(a * a * a) + ".", related: [] };
      }
      if (/circle|circumference/.test(s)) {
        const r = nums[0];
        if (/circumference/.test(s)) return { text: "Circumference = 2πr = 2 × π × " + fmt(r) + " ≈ " + fmt(2 * Math.PI * r) + ".", related: [] };
        return { text: "Area of a circle = πr^2 = π × " + fmt(r) + "^2 ≈ " + fmt(Math.PI * r * r) + ".", related: [] };
      }
      if (/triangle/.test(s) && nums.length >= 2) {
        return { text: "Area of a triangle = 1/2 × base × height\n= 1/2 × " + fmt(nums[0]) + " × " + fmt(nums[1]) + "\n= " + fmt(nums[0] * nums[1] / 2) + ".", related: [] };
      }
    }
    if (/hypotenuse|right triangle|pythagoras|pythagorean/.test(s) && nums.length >= 2) {
      const a = nums[0], b = nums[1], c = Math.sqrt(a * a + b * b);
      return { text: "Using Pythagoras: hypotenuse^2 = " + fmt(a) + "^2 + " + fmt(b) + "^2.\n= " + fmt(a * a) + " + " + fmt(b * b) + " = " + fmt(a * a + b * b) + ".\nHypotenuse = √" + fmt(a * a + b * b) + " = " + fmt(c, 5) + ".", related: [] };
    }
    m = s.match(/^\s*(\d+)\s*!\s*[?.]?\s*$/);
    if (m) {
      const n = Number(m[1]), f = factorial(n);
      if (f == null) return { text: "Factorial is defined for whole numbers from 0 to 170.", related: [] };
      return { text: fmt(n) + "! = " + fmt(f) + ".\nFactorial means multiplying all whole numbers from 1 up to " + fmt(n) + ".", related: [] };
    }
    if (/sum of first\s+(\d+)\s+(?:natural numbers?|numbers?)/.test(s)) {
      const n = Number(s.match(/sum of first\s+(\d+)/)[1]);
      const sum = n * (n + 1) / 2;
      return { text: "Sum of the first " + fmt(n) + " natural numbers = n(n + 1)/2 = " + fmt(n) + " × " + fmt(n + 1) + " / 2 = " + fmt(sum) + ".", related: [] };
    }

    let t = s
      .replace(/\b(?:what is|whats|calculate|compute|evaluate|work out|how much is|the value of|find|answer)\b/g, " ")
      .replace(/\bplus\b/g, "+").replace(/\bminus\b/g, "-")
      .replace(/\btimes\b|\bmultiplied by\b/g, "*")
      .replace(/\bdivided by\b|\bdivide\b/g, "/")
      .replace(/\bto the power of\b/g, "^")
      .replace(/[?.]+$/g, "")
      .trim();
    if (t && /^[\d\s+\-*/^().%!]+$/.test(t) && /\d/.test(t) && /[+\-*/^%!]/.test(t)) {
      t = t.replace(/(\d+(?:\.\d+)?)!/g, (all, n) => {
        const f = factorial(Number(n));
        return f == null ? all : String(f);
      });
      try {
        const v = evaluate(t);
        if (!isFinite(v)) return { text: "That expression is not defined. Check for division by zero.", related: [] };
        return { text: t.replace(/\s+/g, " ") + " = " + fmt(v) + ".", related: [] };
      } catch (e) {
        return null;
      }
    }
    return null;
  }

  /* ---------- conversation ---------- */
  function helpText() {
    return "I am Revise Desk, your built-in study tutor. I can:\n" +
      "• Solve maths with steps: 2x + 5 = 17, x^2 - 5x + 6 = 0, x + y = 5; 2x - y = 1, x^2 - 5x + 6 < 0\n" +
      "• Work with fractions, powers, roots, trigonometry, logs, LCM/HCF, percentages and word problems\n" +
      "• Factorise, expand, rearrange formulas, differentiate and integrate (polynomials, trig, exponential and log functions), and count combinations\n" +
      "• Coordinate geometry, statistics, sequences and probability: distance, midpoint, slope, median, mode, next terms, coins/dice/cards\n" +
      "• Answer " + entries.length.toLocaleString("en-IN") + " school questions: what is photosynthesis, capital of Australia, what is a noun\n" +
      "• Explain science, history, computers, English and general knowledge\n" +
      "• Remember earlier messages in this chat and answer follow-ups about them\n" +
      "Ask a full question, for example: Why is the sky blue? Or solve 3x - 4 = 11.";
  }
  function historyOf(history) {
    if (!Array.isArray(history)) return [];
    const out = [];
    for (const m of history) {
      if (!m || (m.role !== "user" && m.role !== "assistant")) continue;
      const content = clean(m.content);
      if (!content || /^(Thinking…|Searching the web…)$/i.test(content)) continue;
      out.push({ role: m.role, content });
    }
    return out;
  }
  /* Understand common follow-up questions about this chat. The typo-tolerant
     prev\w* match catches spellings such as "preveious" and "previos". */
  function recallIntent(s) {
    /* Count and topic questions do not always include words like "message"
       or "question" ("what were we talking about?"). Check them first. */
    const countCue = /\b(how many|how much)\b/.test(s) &&
      /\b(question|questions|message|messages)\b/.test(s) &&
      /\b(i|my|you|your|we|our)\b/.test(s) &&
      (/\b(asked|answered|sent|received|wrote|written)\b/.test(s) || /\b(have|has|had|did)\b/.test(s));
    const countCmd = /^count\b/.test(s) && /\b(question|questions|message|messages)\b/.test(s) &&
      /\b(my|your|our)\b/.test(s);
    if (countCue || countCmd) return { kind: "count" };

    const askingWhere =
      /\b(what|which)\b.*\b(we|you|i)\b.*\b(talk\w*|speak\w*|discuss\w*)\b/.test(s) ||
      /^what (was|is) (our|the) (topic|subject|conversation)(?: in this chat| here)?$/.test(s);
    if (askingWhere) return { kind: "topic" };

    const msgWords = /\b(message|messages|question|questions|answer|answers|reply|replies|said|say|ask|asked|wrote|written|typed|sent|text|prompt|responded|response|explained|thing)\b/.test(s);
    const repeatCue = /^(repeat|explain (that|it) again)\b/.test(s) ||
      /^what was that\s*[?.!]*$/.test(s) ||
      /\b(repeat (that|it|your answer|your reply)|say (that|it) again|explain (that|it) again)\b/.test(s);
    if (!msgWords) {
      if (repeatCue) return { kind: "recall", target: "assistant", ord: -1 };
      return null;
    }
    /* Require a first-person/chat reference so school questions such as
       "previous year question paper" or "first question of the chapter" are
       not mistaken for questions about this conversation. */
    const chatCue = /\b(i|me|my|mine|you|your|we|us|our)\b/.test(s) || /\b(asked|answered|said|told|sent|wrote|typed|responded)\b/.test(s);
    const prev = /\b(prev\w*|last|earlier|prior|former|above|before)\b/.test(s);
    const hasOrd = /\b(first|second|third|1st|2nd|3rd)\b/.test(s);
    const ordCue = hasOrd && chatCue &&
      /\b(message|messages|question|questions|answer|answers|reply|replies|thing)\b/.test(s);
    const didCue = /\bwhat (did|do|have|had) (i|you|we) (just )?(ask|say|write|type|send|text|answer|reply|tell me|explain)\b/.test(s);
    /* Anchor the "what was ..." form: "what was the answer to 2 + 2?" is a
       real question, while "what was my previous answer?" is chat recall. */
    const wasCue = /\bwhat (was|were|is|are) (my|your|the) (?:prev\w*|last|first|second|third|earlier|prior)?\s*(?:message|messages|question|questions|answer|answers|reply|replies|prompt)(?: in this chat| in the chat| here)?$/.test(s);
    const justDid = /\b(what|which)\b.*\b(did|was|were|have|had)\b.*\b(just|above|before)\b/.test(s);
    if (!chatCue) return null;
    if (!prev && !ordCue && !didCue && !wasCue && !justDid && !repeatCue) return null;
    const saysYou = /\byour\b|\byou\b/.test(s);
    const saysMe = /\bmy\b|\bi\b|\bme\b|\bmine\b/.test(s);
    const assistantCue = /\b(answer|answers|reply|replies|said|say|wrote|written|responded|response|explain|explained)\b/.test(s);
    const userCue = /\b(message|messages|question|questions|asked|ask|said|say|wrote|written|typed|sent|text|prompt)\b/.test(s);
    let target = "user";
    if (saysYou && assistantCue && !saysMe) target = "assistant";
    else if (saysYou && assistantCue && !/\b(my|i)\b/.test(s)) target = "assistant";
    else if (saysYou && /\b(say|said|answer|answered|reply|replied|explain|explained)\b/.test(s) && !/\b(my|i)\b/.test(s)) target = "assistant";
    if (!userCue && !saysMe && target !== "assistant") target = "assistant";
    let ord = -1;
    if (/\bfirst\b|\b1st\b/.test(s)) ord = 0;
    else if (/\bsecond\b|\b2nd\b/.test(s)) ord = 1;
    else if (/\bthird\b|\b3rd\b/.test(s)) ord = 2;
    return { kind: "recall", target, ord };
  }
  function recallAnswer(q, history) {
    const s = norm(q);
    const intent = recallIntent(s);
    if (!intent) return null;
    const hist = historyOf(history);
    const users = hist.filter(m => m.role === "user");
    const bots = hist.filter(m => m.role === "assistant");
    if (intent.kind === "count") {
      const askingYou = /\byou\b|\byour\b/.test(s) && !/\bmy\b|\bi\b/.test(s);
      if (askingYou) {
        return { text: "I have answered " + bots.length + " question" + (bots.length === 1 ? "" : "s") + " in this chat so far.", related: [] };
      }
      return { text: "You have asked " + users.length + " question" + (users.length === 1 ? "" : "s") + " in this chat so far.", related: [] };
    }
    if (intent.kind === "topic") {
      if (!users.length) return { text: "We have not discussed a topic in this chat yet. Ask me a question to get started.", related: [] };
      const last = users[users.length - 1].content;
      let text = "We were talking about:\n“" + last + "”";
      if (bots.length) {
        const lastReply = bots[bots.length - 1].content;
        if (lastReply && lastReply !== last) text += "\n\nMy last reply began:\n“" + (lastReply.length > 260 ? lastReply.slice(0, 260).trim() + "…" : lastReply) + "”";
      }
      return { text, related: [] };
    }
    const list = intent.target === "assistant" ? bots : users;
    if (!list.length) {
      return {
        text: intent.target === "assistant"
          ? "I have not answered an earlier question in this chat yet."
          : "You have not sent an earlier message in this chat yet. This is your first one here.",
        related: []
      };
    }
    let item;
    if (intent.ord >= 0) {
      if (!list[intent.ord]) {
        return { text: "There " + (list.length === 1 ? "is only 1" : "are only " + list.length) + " " + (intent.target === "assistant" ? "reply" : "question") + " from " + (intent.target === "assistant" ? "me" : "you") + " in this chat so far.", related: [] };
      }
      item = list[intent.ord];
    } else {
      item = list[list.length - 1];
    }
    const limits = 900;
    const body = item.content.length > limits ? item.content.slice(0, limits).trim() + "…" : item.content;
    const ordinal = intent.ord === 0 ? "first" : intent.ord === 1 ? "second" : intent.ord === 2 ? "third" : "previous";
    const label = intent.target === "assistant"
      ? (intent.ord >= 0 ? "My " + ordinal + " reply was:" : "My previous reply was:")
      : (intent.ord >= 0 ? "Your " + ordinal + " question was:" : "Your previous message was:");
    return { text: label + "\n“" + body + "”", related: [] };
  }
  function isLikelyGibberish(q) {
    const t = norm(q);
    if (!t) return true;
    const parts = t.split(" ").filter(Boolean);
    if (!parts.length) return true;
    if (parts.length === 1) {
      const w = parts[0];
      if (w.length < 3) return true;
      if (/^([a-z])\1+$/.test(w)) return true;                 /* uuu, aaaa */
      if (/^[a-z]+$/.test(w) && !/[aeiouy]/.test(w) && w.length <= 4) return true; /* xyz, asdf */
      if (/^[a-z]+$/.test(w) && /[bcdfghjklmnpqrstvwxz]{5,}/.test(w)) return true;
    }
    return parts.every(w => /^([a-z])\1+$/.test(w) || (/^[a-z]+$/.test(w) && !/[aeiouy]/.test(w) && w.length <= 4));
  }
  function gibberishReply(q) {
    const shown = clean(q).slice(0, 60);
    return {
      text: "I’m not sure what “" + shown + "” means, so I don’t want to guess with a random web result. Could you type the full question or topic? For example:\n• What is photosynthesis?\n• What is the capital of Australia?\n• Solve 2x + 5 = 17",
      related: ["What is photosynthesis?", "What is the capital of Australia?", "Solve 2x + 5 = 17"]
    };
  }
  /* Vague follow-ups such as "what does it tell?" or "what does that mean?"
     refer to the previous turn. Detect only short pronoun questions so normal
     school questions that happen to contain "it" are left to the bank. */
  function isVagueFollowUp(q) {
    const t = clean(q).toLowerCase().replace(/[’']/g, "").replace(/[?.!]+$/g, "").trim();
    if (!t) return false;
    const lead = "(?:(?:so|and|ok(?:ay)?|then|but)\\s+)?";
    const pronoun = "(?:it|that|this|they|those|these)";
    return new RegExp("^" + lead + "(?:" +
      "what\\s+(?:does|do|did)\\s+" + pronoun + "(?:\\s+(?:mean|tell(?:\\s+(?:us|me|you))?|say|show|imply|suggest|indicate|prove))?(?:\\s+by\\s+" + pronoun + ")?" +
      "|what\\s+(?:is|was)\\s+" + pronoun + "(?:\\s+about)?" +
      "|(?:explain|describe|clarify|summari[sz]e)\\s+" + pronoun + "(?:\\s+again)?" +
      "|tell\\s+me\\s+(?:more\\s+)?about\\s+" + pronoun +
      "|why\\s+(?:does|did|is|was)\\s+" + pronoun + "\\s+so" +
      ")$").test(t);
  }
  function isWeakReply(text) {
    return /^(?:i could not find that|i am not sure about that exact|i could not answer|i.m not sure what|i could not solve)/i.test(clean(text));
  }
  function followUpAnswer(q, history) {
    if (!isVagueFollowUp(q)) return null;
    const hist = historyOf(history);
    const users = hist.filter(m => m.role === "user");
    const bots = hist.filter(m => m.role === "assistant");
    let prev = users.length ? users[users.length - 1].content : "";
    if (prev && norm(prev) === norm(q) && users.length > 1) prev = users[users.length - 2].content;
    if (!prev) {
      return {
        text: "I need a little context for “" + clean(q).slice(0, 60) + "”. What formula, answer or topic are you referring to? Ask the full question and I will explain it.",
        related: ["(a+b)square", "What is photosynthesis?"]
      };
    }
    if (!isVagueFollowUp(prev)) {
      const earlier = hist.slice(0, Math.max(0, hist.length - 1));
      let resolved = null;
      try { resolved = answer(prev, { history: earlier, _followDepth: 1 }); } catch (e) { resolved = null; }
      if (resolved && resolved.text && !isWeakReply(resolved.text)) {
        const shortQ = prev.length > 160 ? prev.slice(0, 160).trim() + "…" : prev;
        return {
          text: "You are asking about your previous question, “" + shortQ + "”:\n" + resolved.text,
          related: resolved.related || []
        };
      }
    }
    if (bots.length) {
      const last = bots[bots.length - 1].content;
      if (last && !isWeakReply(last)) {
        const body = last.length > 700 ? last.slice(0, 700).trim() + "…" : last;
        return { text: "You are asking about my previous reply:\n“" + body + "”", related: [] };
      }
    }
    return {
      text: "I am not sure what “it” refers to. Please type the topic or formula again and I will explain it.",
      related: []
    };
  }
  function conversation(q, qt, history) {
    const s = norm(q);
    if (!s) return null;
    const memory = recallAnswer(q, history);
    if (memory) return memory;
    const follow = followUpAnswer(q, history);
    if (follow) return follow;
    if (/^(hi|hello|hey|yo|namaste|good morning|good afternoon|good evening)\b/.test(s) || /\bhow are you\b/.test(s)) {
      return { text: "Hello! I am Revise Desk, your study tutor. Ask me a question, or try:\n• What is photosynthesis?\n• Solve 2x + 5 = 17\n• What is the capital of Australia?", related: ["What is photosynthesis?", "Solve 2x + 5 = 17", "What is the capital of Australia?"] };
    }
    if (/\b(thank you|thanks|thx)\b/.test(s)) return { text: "You are welcome. Keep going, one small step at a time.", related: [] };
    if (/^(ok|okay|k|alright|got it|fine|cool|nice|great|yes|no|yeah|nope)\b/.test(s)) {
      return { text: "Got it. Ask me another question whenever you are ready.", related: [] };
    }
    if (/^(bye|goodbye|see you)\b/.test(s)) return { text: "Goodbye. Come back whenever you want to revise.", related: [] };
    if (/\b(who are you|your name|what are you)\b/.test(s)) return { text: "I am Revise Desk, a built-in study tutor. I answer from a bank of school questions, remember this chat, and can solve maths step by step. The AI tutor gives longer answers when the site owner switches it on.", related: ["What can you do?", "What is photosynthesis?"] };
    if (/\bchief minister\b|\bcm of\b|\bwho is the cm\b/.test(s)) {
      if (/\brole|what does|work|powers?|functions?|duties|responsib/.test(s)) {
        return {
          text: "The Chief Minister is the elected head of a state government in India. The CM leads the state Council of Ministers, sets state policy, presents the state budget and is answerable to the state Legislative Assembly. The Governor appoints the CM, normally the leader of the majority party.",
          related: ["What is the role of the Prime Minister of India?", "What is the role of the President of India?", "What is the capital of India?"]
        };
      }
      return {
        text: "I do not keep a live list of Chief Ministers, because the answer changes after elections. For the current Chief Minister of a state, check the state government website or a recent newspaper.\n\nI can still explain how the government works and answer civics questions.",
        related: ["What is the role of the Chief Minister?", "What is the role of the Prime Minister of India?", "How many states are there in India?"],
        search: googleSearch(q)
      };
    }
    if (/\b(what can you do|how do you work|help)\b/.test(s) && qt.length < 5) return { text: helpText(), related: ["What is photosynthesis?", "Solve 2x + 5 = 17", "What is a noun?"] };
    if (/\b(quiz me|test me|practice questions|start a quiz)\b/.test(s)) return { text: "Open the Quiz tab to practise by subject. Maths there makes fresh problems every time, and the other subjects shuffle the question bank. You can also ask me to explain any topic first.", related: ["What is photosynthesis?", "What is a noun?", "What is the capital of Australia?"] };
    if (/\b(motivate|motivation|inspire|feeling lazy|give up)\b/.test(s)) return { text: "Small steps count. Start a 15-minute focus session, put your phone away, and do just the first question. When you finish, mark the task done and take a short break. You do not need to feel ready; starting makes the motivation come.", related: [] };
    return null;
  }

  /* ---------- answer ---------- */
  function googleSearch(q) {
    return "https://www.google.com/search?q=" + encodeURIComponent(q);
  }
  function looksLikeEquation(s) {
    return /[=]/.test(s) && /[0-9a-z]/i.test(s) && /[+\-*/^]|(?:^|[^a-z])[a-z](?:[^a-z]|$)/i.test(s);
  }
  function answer(q, opts) {
    const text = clean(q);
    if (!text) return { text: "Type a question and I will try to answer it.", related: [] };
    const qt = [...new Set(tokens(text))];
    const chat = conversation(text, qt, opts && opts.history);
    if (chat) return chat;

    const math = tryMath(text);
    if (math) return math;
    if (looksLikeEquation(text)) {
      return {
        text: "I could not solve that equation. I can handle linear, quadratic, cubic, rational equations, inequalities and systems, for example:\n• 2x + 5 = 17\n• solve for m: m + 98*5 = 12m - 9\n• x^2 - 5x + 6 = 0\n• x + y = 5; 2x - y = 1\n\nCheck the variable names and use +, -, *, /, ^ or brackets.",
        related: ["Solve 2x + 5 = 17", "Solve x^2 - 5x + 6 = 0"]
      };
    }

    const ranked = rank(text);
    const list = ranked.list;
    if (!list.length) {
      if (isLikelyGibberish(text)) return gibberishReply(text);
      return {
        text: "I could not find that in my built-in bank yet. Try a shorter question with the topic, for example:\n• What is photosynthesis?\n• What is the capital of Australia?\n• Solve 2x + 5 = 17",
        related: ["What is photosynthesis?", "What is the capital of Australia?", "Solve 2x + 5 = 17"],
        search: googleSearch(text)
      };
    }
    const best = list[0];
    const threshold = ranked.qt.length <= 2 ? 0.72 : 0.55;
    const exact = best && norm(text) === best.e.qn;
    if (best && best.score >= threshold && (exact || !isGeneric(ranked.qt))) {
      return { text: cap(best.e.a), related: uniqueQuestions(list.slice(1), [best.e.q], 3) };
    }
    if (isGeneric(ranked.qt)) {
      const topic = ranked.qt[0];
      return {
        text: (GENERIC_HINT[topic] || "There are many " + topic + " questions. Add the place or thing, for example: \"capital of India\", \"currency of Japan\" or \"opposite of happy\".") + "\nHere are some questions I can answer:",
        related: uniqueQuestions(list, [], 3)
      };
    }
    const related = uniqueQuestions(list, [], 3);
    if (isLikelyGibberish(text)) return gibberishReply(text);
    const suggestion = related.length ? "\n\nClosest questions I can answer:\n• " + related.join("\n• ") : "";
    return {
      text: "I am not sure about that exact question yet. Try rephrasing it with the topic name, or ask a related question." + suggestion,
      related,
      search: googleSearch(text)
    };
  }

  const EXAMPLES = [
    "What is photosynthesis?",
    "Solve 2x + 5 = 17",
    "What is the capital of Australia?",
    "What is a noun?"
  ];
  window.TUTOR = {
    answer,
    count: () => entries.length,
    examples: EXAMPLES
  };
})();
