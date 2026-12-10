"use strict";
/* Padhai Desk offline question bank.
   - Maths and Aptitude: generators that make a new problem with new numbers every time (effectively unlimited).
   - Other subjects: hand-written fact questions, added in the FACTS section below. */
(function () {
  const ri = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
  const pick = a => a[ri(0, a.length - 1)];
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  const shuf = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = ri(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fmt = n => String(Math.round(n * 100) / 100);

  /* Build a 4-option question; numeric wrong answers are drawn near the right one */
  function num(q, ans, why, spread, suffix) {
    const sx = suffix || "", set = new Set([ans]); let guard = 0;
    const s = spread || Math.max(2, Math.round(Math.abs(ans) * 0.2));
    while (set.size < 4 && guard++ < 80) {
      const d = ri(1, s) * (Math.random() < 0.5 ? -1 : 1);
      const w = Number.isInteger(ans) ? ans + d : Math.round((ans + d / 2) * 100) / 100;
      if (w !== ans) set.add(w);
    }
    const opts = shuf([...set]).map(v => fmt(v) + sx);
    return { q, o: opts, a: opts.indexOf(fmt(ans) + sx), why };
  }
  function txt(q, ans, wrong, why) {
    const opts = shuf([ans, ...wrong.slice(0, 3)]);
    return { q, o: opts, a: opts.indexOf(ans), why };
  }

  const MATHS = [
    () => { const a = ri(120, 899), b = ri(120, 899); return num("What is " + a + " + " + b + "?", a + b, a + " + " + b + " = " + (a + b) + ".", 20); },
    () => { const a = ri(300, 990), b = ri(100, a - 50); return num("What is " + a + " − " + b + "?", a - b, a + " − " + b + " = " + (a - b) + ".", 20); },
    () => { const a = ri(12, 49), b = ri(6, 19); return num("What is " + a + " × " + b + "?", a * b, a + " × " + b + " = " + (a * b) + ".", 15); },
    () => { const b = ri(3, 15), c = ri(4, 30); return num("What is " + (b * c) + " ÷ " + b + "?", c, b + " × " + c + " = " + (b * c) + ", so the answer is " + c + ".", 6); },
    () => { const p = pick([5, 10, 12, 15, 20, 25, 30, 40, 50]), n = pick([40, 60, 80, 120, 150, 200, 240, 300, 400, 500]); const r = p * n / 100; return num("What is " + p + "% of " + n + "?", r, p + "/100 × " + n + " = " + fmt(r) + ".", 10); },
    () => { const n = ri(6, 29); return num("What is " + n + "² (" + n + " squared)?", n * n, n + " × " + n + " = " + (n * n) + ".", 14); },
    () => { const n = ri(5, 25); return num("What is the square root of " + (n * n) + "?", n, n + " × " + n + " = " + (n * n) + ".", 4); },
    () => { const n = ri(2, 9); return num("What is " + n + "³ (" + n + " cubed)?", n * n * n, n + " × " + n + " × " + n + " = " + (n * n * n) + ".", 20); },
    () => { const g = pick([2, 3, 4, 5, 6, 7]), x = ri(2, 9), y = ri(2, 9); if (x === y || gcd(x, y) > 1) return MATHS[8](); const A = g * x, B = g * y; return num("What is the HCF of " + A + " and " + B + "?", g, "Both numbers are " + g + " times " + x + " and " + y + ", which share no common factor, so the HCF is " + g + ".", 4); },
    () => { const x = ri(2, 9), y = ri(2, 9); if (x === y || gcd(x, y) > 1) return MATHS[9](); return num("What is the LCM of " + x + " and " + y + "?", x * y, x + " and " + y + " share no common factor, so LCM = " + x + " × " + y + " = " + (x * y) + ".", 8); },
    () => { const a = ri(2, 9), x = ri(2, 15), b = ri(1, 20); return num("Solve for x: " + a + "x + " + b + " = " + (a * x + b), x, "Subtract " + b + " from both sides: " + a + "x = " + (a * x) + ", so x = " + x + ".", 4); },
    () => { const r = ri(1, 9), s = ri(1, 9); if (r === s) return MATHS[11](); const b = r + s, c = r * s; return txt("What are the roots of x² − " + b + "x + " + c + " = 0?", r + " and " + s, [(r + 1) + " and " + s, "−" + r + " and −" + s, r + " and " + (s + 2)], "It factors as (x − " + r + ")(x − " + s + ") = 0."); },
    () => { const P = pick([1000, 2000, 5000, 8000]), R = pick([4, 5, 6, 8, 10]), T = ri(2, 5); const si = P * R * T / 100; return num("Find the simple interest on ₹" + P + " at " + R + "% per year for " + T + " years (in ₹).", si, "SI = P × R × T / 100 = " + P + " × " + R + " × " + T + " / 100 = " + si + ".", Math.round(si * 0.2)); },
    () => { const a = ri(4, 30), b = ri(4, 30), c = ri(4, 30); const sum = a + b + c; const t = sum + (3 - sum % 3) % 3; const nums = [a, b, c + (t - sum)]; return num("Find the average of " + nums.join(", ") + ".", t / 3, "Sum = " + t + ", and " + t + " ÷ 3 = " + (t / 3) + ".", 5); },
    () => { const s = ri(30, 90), t = ri(2, 6); return num("A car moves at " + s + " km/h for " + t + " hours. How far does it go (km)?", s * t, "Distance = speed × time = " + s + " × " + t + " = " + (s * t) + " km.", 30); },
    () => { const l = ri(5, 25), b = ri(3, 18); return num("A rectangle is " + l + " cm long and " + b + " cm wide. What is its area (cm²)?", l * b, "Area = length × width = " + l + " × " + b + " = " + (l * b) + ".", 20); },
    () => { const l = ri(5, 25), b = ri(3, 18); return num("A rectangle is " + l + " cm long and " + b + " cm wide. What is its perimeter (cm)?", 2 * (l + b), "Perimeter = 2 × (" + l + " + " + b + ") = " + (2 * (l + b)) + ".", 10); },
    () => { const r = pick([7, 14, 21, 28]); return num("Using π = 22/7, what is the circumference of a circle of radius " + r + " cm (cm)?", 2 * 22 / 7 * r, "C = 2πr = 2 × 22/7 × " + r + " = " + (2 * 22 / 7 * r) + ".", 12); },
    () => { const cp = pick([200, 400, 500, 800, 1000]), pr = pick([10, 20, 25, 30]); return num("An item bought for ₹" + cp + " is sold at " + pr + "% profit. What is the selling price (₹)?", cp * (100 + pr) / 100, "SP = " + cp + " × (100 + " + pr + ")/100 = " + (cp * (100 + pr) / 100) + ".", Math.round(cp * 0.1)); },
    () => { const A = ri(30, 80), B = ri(30, 80); const C = 180 - A - B; if (C < 20) return MATHS[19](); return num("Two angles of a triangle are " + A + "° and " + B + "°. What is the third angle (degrees)?", C, "Angles of a triangle add to 180°: 180 − " + A + " − " + B + " = " + C + ".", 12); },
    () => { const n = pick([2, 3, 4, 5, 6]), a = pick([3, 5, 7, 9]); const k = ri(2, 6); return num("What is the next number: " + [a, a + n, a + 2 * n, a + 3 * n].join(", ") + ", ?", a + 4 * n, "Each term adds " + n + ", so the next is " + (a + 3 * n) + " + " + n + " = " + (a + 4 * n) + ".", 6); },
    () => { const x = ri(2, 12), y = ri(2, 12); return num("If " + x + " pens cost ₹" + (x * y * 2) + ", what do " + (x + 3) + " pens cost (₹)?", (x + 3) * y * 2, "One pen costs ₹" + (y * 2) + ", so " + (x + 3) + " pens cost " + (x + 3) + " × " + (y * 2) + " = " + ((x + 3) * y * 2) + ".", 20); },
    () => { const n = ri(2, 6), a = ri(2, 9); const b = ri(a + 1, a + 6); const g = gcd(a * n, b * n); return txt("Simplify the fraction " + (a * n) + "/" + (b * n) + ".", (a * n / g) + "/" + (b * n / g), [(a * n / g + 1) + "/" + (b * n / g), (a * n / g) + "/" + (b * n / g + 1), (b * n / g) + "/" + (a * n / g)], "Divide top and bottom by " + g + "."); }
  ];

  const FACTS = {};      // subject name -> array of [question, right, wrong, wrong, wrong, why]
  function fromFact(f) {
    const opts = shuf([f[1], f[2], f[3], f[4]]);
    return { q: f[0], o: opts, a: opts.indexOf(f[1]), why: f[5] };
  }
  function allFacts() { return [].concat(...Object.values(FACTS)); }
  function names() { return ["Mixed", "Maths", ...Object.keys(FACTS)]; }
  function make(subject, n) {
    const out = [], seen = new Set();
    const add = it => { if (!seen.has(it.q)) { seen.add(it.q); out.push(it); } };
    let tries = 0;
    if (subject === "Maths") { while (out.length < n && tries++ < n * 30) add(pick(MATHS)()); return out; }
    const pool = shuf(subject === "Mixed" ? allFacts() : (FACTS[subject] || []));
    if (subject === "Mixed") {
      while (out.length < n && tries++ < n * 30) { if (Math.random() < 0.35) add(pick(MATHS)()); else if (pool.length) add(fromFact(pool.pop())); }
    } else for (const f of pool) { if (out.length >= n) break; add(fromFact(f)); }
    return out;
  }
  function count() { return allFacts().length; }
  window.QBANK = { MATHS, FACTS, make, names, count, ri, pick, shuf };
})();
