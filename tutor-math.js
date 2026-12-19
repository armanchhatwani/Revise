"use strict";
/* Revise Desk maths engine.
   A self-contained school-maths solver: exact fractions, a safe expression
   parser, polynomial and rational equations, linear systems, inequalities,
   algebra, calculus, counting, coordinate geometry, statistics, sequences
   and basic probability. It runs fully in the browser and returns null when
   it is not confident, so the tutor can fall back to its question bank, AI
   or web search. */
(function () {
  const PI = Math.PI;
  const E = Math.E;
  const MAX_DEGREE = 16;
  const FUNCTIONS = new Set([
    "sin", "cos", "tan", "cot", "sec", "csc",
    "asin", "acos", "atan", "atan2",
    "sinh", "cosh", "tanh",
    "sqrt", "cbrt", "abs", "exp", "ln", "log", "log2", "log10",
    "floor", "ceil", "round", "min", "max", "gcd", "lcm",
    "ncr", "npr", "fact", "root", "deg", "rad", "sign"
  ]);
  const CONSTANTS = { pi: PI, e: E, phi: (1 + Math.sqrt(5)) / 2 };

  function clean(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function stripPunct(s) { return clean(s).replace(/[?]+$/g, "").trim(); }
  function gcdNum(a, b) {
    a = Math.abs(a); b = Math.abs(b);
    while (b) { const t = a % b; a = b; b = t; }
    return a;
  }
  function lcmNum(a, b) { return Math.abs(a * b) / (gcdNum(a, b) || 1); }
  function isInt(n) { return Number.isInteger(n); }
  function factorial(n) {
    if (!isInt(n) || n < 0 || n > 170) return null;
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  }
  function nCr(n, r) {
    if (!isInt(n) || !isInt(r) || n < 0 || r < 0 || r > n) return null;
    r = Math.min(r, n - r);
    let out = 1;
    for (let i = 1; i <= r; i++) out = out * (n - r + i) / i;
    return Math.round(out);
  }
  function nPr(n, r) {
    if (!isInt(n) || !isInt(r) || n < 0 || r < 0 || r > n) return null;
    let out = 1;
    for (let i = 0; i < r; i++) out *= n - i;
    return out;
  }

  /* ---------- exact fractions ---------- */
  function normF(n, d) {
    if (!Number.isFinite(n) || !Number.isFinite(d) || d === 0) throw new Error("frac");
    if (d < 0) { n = -n; d = -d; }
    if (!Number.isInteger(n) || !Number.isInteger(d)) throw new Error("frac");
    const g = gcdNum(n, d) || 1;
    n /= g; d /= g;
    if (Math.abs(n) > 9e14 || Math.abs(d) > 9e14) throw new Error("frac-big");
    return { n: n, d: d };
  }
  function F(n, d) { return normF(Number(n), Number(d == null ? 1 : d)); }
  function fAdd(a, b) { return normF(a.n * b.d + b.n * a.d, a.d * b.d); }
  function fSub(a, b) { return normF(a.n * b.d - b.n * a.d, a.d * b.d); }
  function fMul(a, b) { return normF(a.n * b.n, a.d * b.d); }
  function fDiv(a, b) {
    if (!b.n) throw new Error("div0");
    return normF(a.n * b.d, a.d * b.n);
  }
  function fNeg(a) { return { n: -a.n, d: a.d }; }
  function fAbs(a) { return { n: Math.abs(a.n), d: a.d }; }
  function fPow(a, n) {
    if (!Number.isInteger(n)) throw new Error("pow");
    if (n === 0) return F(1);
    if (n < 0) return fDiv(F(1), fPow(a, -n));
    let out = F(1), base = a;
    while (n) {
      if (n & 1) out = fMul(out, base);
      base = fMul(base, base);
      n >>= 1;
    }
    return out;
  }
  function fIsZero(a) { return a.n === 0; }
  function fEq(a, b) { return a.n === b.n && a.d === b.d; }
  function fCmp(a, b) { return a.n * b.d - b.n * a.d; }
  function fNum(a) { return a.n / a.d; }
  function fracFromNumber(x) {
    if (!Number.isFinite(x)) throw new Error("frac");
    if (Number.isInteger(x)) return F(x);
    let s = String(x);
    if (/e/i.test(s)) {
      s = x.toFixed(12).replace(/0+$/, "").replace(/\.$/, "");
    }
    const neg = s.charAt(0) === "-";
    if (neg) s = s.slice(1);
    const parts = s.split(".");
    const whole = parts[0] || "0";
    let frac = parts[1] || "";
    if (frac.length > 9) frac = frac.slice(0, 9);
    const den = Math.pow(10, frac.length);
    let num = Number(whole + frac);
    if (neg) num = -num;
    return normF(num, den);
  }
  function fracText(f) {
    if (!f) return "";
    if (f.d === 1) return String(f.n);
    return f.n + "/" + f.d;
  }
  function fmt(x, dp) {
    if (x == null || !Number.isFinite(x)) return "not defined";
    const places = dp == null ? 6 : dp;
    const p = Math.pow(10, places);
    const r = Math.round(x * p) / p;
    if (Object.is(r, -0)) return "0";
    return String(Number(r.toFixed(places)));
  }
  function fmtF(f, dp) {
    if (!f) return "";
    if (f.d === 1) return String(f.n);
    if (dp == null) return fracText(f);
    return fmt(fNum(f), dp);
  }

  /* ---------- tokenizer ---------- */
  const FN_PREFIXES = Array.from(FUNCTIONS).sort((a, b) => b.length - a.length);
  function tokenize(src) {
    const s = String(src).replace(/\*\*/g, "^");
    const out = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c >= "0" && c <= "9" || c === ".") {
        const m = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(s.slice(i));
        if (!m) throw new Error("number");
        out.push({ t: "num", v: Number(m[0]) });
        i += m[0].length;
      } else if (/[a-zA-Z]/.test(c)) {
        const m = /^[a-zA-Z][a-zA-Z0-9_]*/.exec(s.slice(i));
        let word = m[0].toLowerCase();
        /* sin30, sqrt25, ln5 and 2x style input. Spaces are already
           boundaries, so this only kicks in for glued input. */
        if (/^log\d+$/.test(word) && word !== "log10" && word !== "log2") {
          out.push({ t: "id", v: "log" });
          i += 3;
          continue;
        }
        let split = "";
        if (!FUNCTIONS.has(word) && !CONSTANTS[word]) {
          for (const fn of FN_PREFIXES) {
            if (word.length > fn.length && word.startsWith(fn)) { split = fn; break; }
          }
        }
        if (split) {
          out.push({ t: "id", v: split });
          i += split.length;
          continue;
        }
        out.push({ t: "id", v: word });
        i += word.length;
      } else if ("+-*/^!%(),[]".includes(c)) {
        out.push({ t: c });
        i++;
      } else {
        throw new Error("bad-token:" + c);
      }
    }
    return out;
  }

  /* ---------- parser ---------- */
  function parseExpression(src) {
    const toks = tokenize(src);
    let p = 0;
    const peek = () => toks[p];
    const eat = t => { if (!toks[p] || toks[p].t !== t) return null; return toks[p++]; };
    function parseSum() {
      let left = parseProduct();
      for (;;) {
        const t = peek();
        if (!t || (t.t !== "+" && t.t !== "-")) break;
        p++;
        const right = parseProduct();
        left = { type: "binary", op: t.t, left: left, right: right };
      }
      return left;
    }
    function startsFactor() {
      const t = peek();
      if (!t) return false;
      return t.t === "num" || t.t === "id" || t.t === "(" || t.t === "[";
    }
    function parseProduct() {
      let left = parseUnary();
      for (;;) {
        const t = peek();
        if (!t) break;
        if (t.t === "*" || t.t === "/") {
          p++;
          const right = parseUnary();
          left = { type: "binary", op: t.t, left: left, right: right };
        } else if (startsFactor()) {
          const right = parseUnary();
          left = { type: "binary", op: "*", left: left, right: right };
        } else break;
      }
      return left;
    }
    function parseUnary() {
      const t = peek();
      if (t && t.t === "+") { p++; return parseUnary(); }
      if (t && t.t === "-") { p++; return { type: "unary", op: "-", arg: parseUnary() }; }
      return parsePower();
    }
    function parsePower() {
      let base = parsePostfix();
      const t = peek();
      if (t && t.t === "^") {
        p++;
        const exp = parseUnary();
        return { type: "binary", op: "^", left: base, right: exp };
      }
      return base;
    }
    function parsePostfix() {
      let node = parsePrimary();
      for (;;) {
        const t = peek();
        if (t && t.t === "!") { p++; node = { type: "fact", arg: node }; }
        else if (t && t.t === "%") { p++; node = { type: "pct", arg: node }; }
        else break;
      }
      return node;
    }
    function makeVariable(name) {
      if (CONSTANTS[name] != null) return { type: "const", name: name };
      if (name.length === 1 && /[a-z]/.test(name)) return { type: "var", name: name };
      /* In school algebra "xy" means x times y. Function words were handled
         before this point, so splitting the rest is safe. */
      let node = null;
      for (const ch of name.split("")) {
        let v;
        if (/\d/.test(ch)) v = { type: "num", value: Number(ch) };
        else if (CONSTANTS[ch] != null) v = { type: "const", name: ch };
        else v = { type: "var", name: ch };
        node = node ? { type: "binary", op: "*", left: node, right: v } : v;
      }
      return node;
    }
    function parsePrimary() {
      const t = peek();
      if (!t) throw new Error("unexpected-end");
      if (t.t === "num") { p++; return { type: "num", value: t.v }; }
      if (t.t === "(" || t.t === "[") {
        p++;
        const v = parseSum();
        if (!eat(t.t === "(" ? ")" : "]")) throw new Error("bracket");
        return v;
      }
      if (t.t === "id") {
        p++;
        const name = t.v;
        if (name === "pi" || name === "e" || name === "phi") return { type: "const", name: name };
        if (FUNCTIONS.has(name)) {
          if (peek() && peek().t === "(") {
            p++;
            const args = [];
            if (peek() && peek().t !== ")") {
              for (;;) {
                args.push(parseSum());
                if (peek() && peek().t === ",") { p++; continue; }
                break;
              }
            }
            if (!eat(")")) throw new Error("function-bracket");
            return { type: "call", name: name, args: args };
          }
          /* sin 30, sqrt 25 and ln 5 work without brackets. */
          return { type: "call", name: name, args: [parsePower()] };
        }
        return makeVariable(name);
      }
      throw new Error("primary");
    }
    const ast = parseSum();
    if (p !== toks.length) throw new Error("trailing");
    return ast;
  }

  /* ---------- AST helpers ---------- */
  function walk(ast, fn) {
    if (!ast || typeof ast !== "object") return;
    fn(ast);
    if (ast.arg) walk(ast.arg, fn);
    if (ast.left) walk(ast.left, fn);
    if (ast.right) walk(ast.right, fn);
    if (ast.args) for (const a of ast.args) walk(a, fn);
  }
  function hasVar(ast, name) {
    let yes = false;
    walk(ast, n => { if (n.type === "var" && n.name === name) yes = true; });
    return yes;
  }
  function hasCall(ast, name) {
    let yes = false;
    walk(ast, n => { if (n.type === "call" && n.name === name) yes = true; });
    return yes;
  }
  function varsIn(ast) {
    const set = new Set();
    walk(ast, n => { if (n.type === "var") set.add(n.name); });
    return set;
  }
  function usesRadians(ast) {
    let yes = false;
    walk(ast, n => {
      if (n.type === "var" && n.name === "pi") yes = true;
      if (n.type === "const" && n.name === "pi") yes = true;
      if (n.type === "call" && n.name === "rad") yes = true;
    });
    return yes;
  }

  /* ---------- evaluation ---------- */
  function evalAst(ast, scope, opts) {
    scope = scope || {}; opts = opts || {};
    function ev(n) {
      switch (n.type) {
        case "num": return n.value;
        case "const": return CONSTANTS[n.name];
        case "var":
          if (scope[n.name] != null) return scope[n.name];
          throw new Error("unknown:" + n.name);
        case "unary": return -ev(n.arg);
        case "binary": {
          const a = ev(n.left), b = ev(n.right);
          if (n.op === "+") return a + b;
          if (n.op === "-") return a - b;
          if (n.op === "*") return a * b;
          if (n.op === "/") return a / b;
          if (n.op === "^") return Math.pow(a, b);
          throw new Error("op");
        }
        case "fact": {
          const v = ev(n.arg);
          if (!isInt(v) || v < 0 || v > 170) throw new Error("fact");
          return factorial(v);
        }
        case "pct": return ev(n.arg) / 100;
        case "call": {
          const name = n.name, args = n.args.map(ev);
          const x = args[0];
          const rad = opts.rad || (n.args[0] && usesRadians(n.args[0]));
          const angle = v => rad ? v : v * PI / 180;
          const invAngle = v => opts.rad ? v : v * 180 / PI;
          switch (name) {
            case "sin": return Math.sin(angle(x));
            case "cos": return Math.cos(angle(x));
            case "tan": return Math.tan(angle(x));
            case "cot": return 1 / Math.tan(angle(x));
            case "sec": return 1 / Math.cos(angle(x));
            case "csc": return 1 / Math.sin(angle(x));
            case "asin": return invAngle(Math.asin(x));
            case "acos": return invAngle(Math.acos(x));
            case "atan": return invAngle(Math.atan(x));
            case "atan2": return invAngle(Math.atan2(args[0], args[1]));
            case "sinh": return Math.sinh(x);
            case "cosh": return Math.cosh(x);
            case "tanh": return Math.tanh(x);
            case "sqrt": return Math.sqrt(x);
            case "cbrt": return Math.cbrt(x);
            case "abs": return Math.abs(x);
            case "exp": return Math.exp(x);
            case "ln": return Math.log(x);
            case "log": case "log10": return Math.log(x) / Math.LN10;
            case "log2": return Math.log(x) / Math.LN2;
            case "floor": return Math.floor(x);
            case "ceil": return Math.ceil(x);
            case "round": return args.length > 1 ? Math.round(x * Math.pow(10, args[1])) / Math.pow(10, args[1]) : Math.round(x);
            case "min": return Math.min.apply(null, args);
            case "max": return Math.max.apply(null, args);
            case "gcd": {
              let g = Math.abs(args[0]);
              for (let i = 1; i < args.length; i++) g = gcdNum(g, args[i]);
              return g;
            }
            case "lcm": {
              let l = Math.abs(args[0]);
              for (let i = 1; i < args.length; i++) l = lcmNum(l, args[i]);
              return l;
            }
            case "ncr": return nCr(args[0], args[1]);
            case "npr": return nPr(args[0], args[1]);
            case "fact": return factorial(args[0]);
            case "root": return Math.pow(args[1], 1 / args[0]);
            case "deg": return x * 180 / PI;
            case "rad": return x * PI / 180;
            case "sign": return Math.sign(x);
            default: throw new Error("function:" + name);
          }
        }
        default: throw new Error("node:" + n.type);
      }
    }
    return ev(ast);
  }

  function evalExact(ast) {
    function ex(n) {
      switch (n.type) {
        case "num": return fracFromNumber(n.value);
        case "unary": return fNeg(ex(n.arg));
        case "binary": {
          const a = ex(n.left), b = ex(n.right);
          if (n.op === "+") return fAdd(a, b);
          if (n.op === "-") return fSub(a, b);
          if (n.op === "*") return fMul(a, b);
          if (n.op === "/") return fDiv(a, b);
          if (n.op === "^") {
            if (!isInt(fNum(b))) throw new Error("pow");
            return fPow(a, fNum(b));
          }
          throw new Error("op");
        }
        case "fact": {
          const v = fNum(ex(n.arg));
          const f = factorial(v);
          if (f == null) throw new Error("fact");
          return F(f);
        }
        case "pct": return fDiv(ex(n.arg), F(100));
        default: throw new Error("not-exact");
      }
    }
    try { return ex(ast); } catch (e) { return null; }
  }

  /* ---------- output formatting for expressions ---------- */
  function astText(n, parent, side) {
    parent = parent || "";
    function needParens(op, prec) {
      const pp = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 3 }[parent] || 0;
      const cp = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 3 }[op] || 9;
      if (cp < pp) return true;
      if (cp !== pp) return false;
      if (op === "+" || op === "-") return true;
      if (parent === "/" && (op === "*" || op === "/")) return true;
      if (parent === "*" && op === "/") return true;
      return false;
    }
    switch (n.type) {
      case "num": return fmt(n.value);
      case "const": return n.name;
      case "var": return n.name;
      case "unary": {
        const arg = n.arg;
        const t = astText(arg);
        const wrap = arg.type === "binary" && (arg.op === "+" || arg.op === "-" || parent === "*" || parent === "/" || parent === "^");
        return "-" + (wrap ? "(" + t + ")" : t);
      }
      case "fact": return astText(n.arg, "postfix") + "!";
      case "pct": return astText(n.arg, "postfix") + "%";
      case "binary": {
        if (n.op === "^") {
          return astText(n.left, "^", "left") + "^" + astText(n.right, "^", "right");
        }
        const left = astText(n.left, n.op, "left");
        const right = astText(n.right, n.op, "right");
        let out;
        if (n.op === "*") out = left + " × " + right;
        else if (n.op === "/") out = left + " / " + right;
        else out = left + " " + n.op + " " + right;
        return needParens(n.op) ? "(" + out + ")" : out;
      }
      case "call": return n.name + "(" + n.args.map(a => astText(a)).join(", ") + ")";
      default: return "";
    }
  }

  function simplify(ast) {
    if (!ast) return ast;
    if (ast.type === "unary") {
      const a = simplify(ast.arg);
      if (a.type === "num") return { type: "num", value: -a.value };
      if (a.type === "unary" && a.op === "-") return a.arg;
      return { type: "unary", op: "-", arg: a };
    }
    if (ast.type === "fact" || ast.type === "pct") {
      const a = simplify(ast.arg);
      if (ast.type === "pct" && a.type === "num") return { type: "num", value: a.value / 100 };
      if (ast.type === "fact" && a.type === "num") {
        const f = factorial(a.value);
        if (f != null) return { type: "num", value: f };
      }
      return { type: ast.type, arg: a };
    }
    if (ast.type === "call") {
      const args = ast.args.map(simplify);
      if (!args.some(a => a.type === "var")) {
        try { return { type: "num", value: evalAst({ type: "call", name: ast.name, args: args }) }; }
        catch (e) {}
      }
      return { type: "call", name: ast.name, args: args };
    }
    if (ast.type !== "binary") return ast;
    let l = simplify(ast.left), r = simplify(ast.right);
    const op = ast.op;
    if (l.type === "num" && r.type === "num") {
      const keepFraction = op === "/" && r.value !== 0 && !Number.isInteger(l.value / r.value);
      if (!keepFraction) {
        try {
          const v = evalAst({ type: "binary", op: op, left: l, right: r });
          if (Number.isFinite(v)) return { type: "num", value: v };
        } catch (e) {}
      }
    }
    if (op === "+") {
      if (l.type === "num" && l.value === 0) return r;
      if (r.type === "num" && r.value === 0) return l;
    } else if (op === "-") {
      if (r.type === "num" && r.value === 0) return l;
      if (l.type === "num" && l.value === 0) return { type: "unary", op: "-", arg: r };
    } else if (op === "*") {
      if (l.type === "num" && l.value === 0 || r.type === "num" && r.value === 0) return { type: "num", value: 0 };
      if (l.type === "num" && l.value === 1) return r;
      if (r.type === "num" && r.value === 1) return l;
      if (l.type === "num" && l.value === -1) return simplify({ type: "unary", op: "-", arg: r });
      if (r.type === "num" && r.value === -1) return simplify({ type: "unary", op: "-", arg: l });
    } else if (op === "/") {
      if (r.type === "num" && r.value === 1) return l;
      if (r.type === "num" && r.value === -1) return simplify({ type: "unary", op: "-", arg: l });
      if (l.type === "num" && l.value === 0) return { type: "num", value: 0 };
    } else if (op === "^") {
      if (r.type === "num" && r.value === 0) return { type: "num", value: 1 };
      if (r.type === "num" && r.value === 1) return l;
      if (l.type === "num" && l.value === 1) return { type: "num", value: 1 };
    }
    return { type: "binary", op: op, left: l, right: r };
  }

  /* ---------- polynomial arithmetic ---------- */
  function pTrim(a) {
    a = a.slice();
    while (a.length > 1 && fIsZero(a[a.length - 1])) a.pop();
    return a;
  }
  function pAdd(a, b) {
    const n = Math.max(a.length, b.length), out = [];
    for (let i = 0; i < n; i++) out.push(fAdd(a[i] || F(0), b[i] || F(0)));
    return pTrim(out);
  }
  function pSub(a, b) {
    const n = Math.max(a.length, b.length), out = [];
    for (let i = 0; i < n; i++) out.push(fSub(a[i] || F(0), b[i] || F(0)));
    return pTrim(out);
  }
  function pScale(a, k) { return pTrim(a.map(x => fMul(x, k))); }
  function pMul(a, b) {
    if (a.length + b.length - 2 > MAX_DEGREE) throw new Error("degree");
    const out = [];
    for (let i = 0; i < a.length + b.length - 1; i++) out.push(F(0));
    for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
      out[i + j] = fAdd(out[i + j], fMul(a[i], b[j]));
    }
    return pTrim(out);
  }
  function pPow(a, n) {
    if (n < 0 || !isInt(n)) throw new Error("pow");
    let out = [F(1)], base = a;
    while (n) {
      if (n & 1) out = pMul(out, base);
      n >>= 1;
      if (n) base = pMul(base, base);
    }
    return out;
  }
  function pDivConst(a, k) { return pTrim(a.map(x => fDiv(x, k))); }
  function pEval(a, x) {
    let out = F(0);
    for (let i = a.length - 1; i >= 0; i--) out = fAdd(fMul(out, x), a[i]);
    return out;
  }
  function pEvalNum(a, x) {
    let out = 0;
    for (let i = a.length - 1; i >= 0; i--) out = out * x + fNum(a[i]);
    return out;
  }
  function pDegree(a) { a = pTrim(a); return a.length - 1; }
  function pIsZero(a) { return pDegree(a) === 0 && fIsZero(a[0]); }
  function pText(a, v) {
    a = pTrim(a);
    let out = "";
    for (let i = a.length - 1; i >= 0; i--) {
      const c = a[i];
      if (fIsZero(c)) continue;
      const sign = c.n < 0 ? (out ? " - " : "-") : (out ? " + " : "");
      const abs = fAbs(c);
      let coef;
      if (i === 0) coef = fracText(abs);
      else if (abs.n === 1 && abs.d === 1) coef = "";
      else if (abs.d === 1) coef = String(abs.n);
      else if (abs.n === 1) coef = "(1/" + abs.d + ")";
      else coef = "(" + abs.n + "/" + abs.d + ")";
      const varPart = i === 0 ? "" : (v + (i === 1 ? "" : "^" + i));
      out += sign + coef + varPart;
    }
    return out || "0";
  }
  function polyFromAst(ast, v) {
    function P(n) {
      switch (n.type) {
        case "num": return [fracFromNumber(n.value)];
        case "var":
          if (n.name === v) return [F(0), F(1)];
          return null;
        case "unary": {
          const a = P(n.arg);
          return a ? a.map(fNeg) : null;
        }
        case "binary": {
          const a = P(n.left), b = P(n.right);
          if (!a || !b) return null;
          if (n.op === "+") return pAdd(a, b);
          if (n.op === "-") return pSub(a, b);
          if (n.op === "*") return pMul(a, b);
          if (n.op === "/") {
            if (pDegree(b) !== 0 || fIsZero(b[0])) return null;
            return pDivConst(a, b[0]);
          }
          if (n.op === "^") {
            if (pDegree(b) !== 0) return null;
            const e = b[0];
            if (e.d !== 1 || e.n < 0 || e.n > MAX_DEGREE) return null;
            return pPow(a, e.n);
          }
          return null;
        }
        default: return null;
      }
    }
    try {
      const out = P(ast);
      if (!out) return null;
      if (pDegree(out) > MAX_DEGREE) return null;
      return pTrim(out);
    } catch (e) { return null; }
  }
  /* ---------- multivariate polynomials ---------- */
  /* Terms are stored as a Map from a sorted "a^2*b" key to
     { c: exact fraction, p: { variable: exponent } }. This lets expand
     handle two or more variables, such as (a + b)^2, (a - b)^2 and
     (x + y)(x - y), without disturbing the single-variable engine. */
  function mvKey(p) {
    return Object.keys(p).sort().map(v => v + (p[v] === 1 ? "" : "^" + p[v])).join("*");
  }
  function mvClean(map) {
    for (const [k, t] of map) if (fIsZero(t.c)) map.delete(k);
    return map;
  }
  function mvConst(f) {
    const map = new Map();
    if (!fIsZero(f)) map.set("", { c: f, p: {} });
    return map;
  }
  function mvVar(v) {
    const p = {}; p[v] = 1;
    const map = new Map();
    map.set(v, { c: F(1), p: p });
    return map;
  }
  function mvAdd(a, b, subtract) {
    const out = new Map();
    for (const [k, t] of a) out.set(k, { c: t.c, p: t.p });
    for (const [k, t] of b) {
      const cur = out.get(k);
      const c = cur ? (subtract ? fSub(cur.c, t.c) : fAdd(cur.c, t.c)) : (subtract ? fNeg(t.c) : t.c);
      out.set(k, { c: c, p: cur ? cur.p : t.p });
    }
    return mvClean(out);
  }
  function mvMul(a, b) {
    const out = new Map();
    if (a.size * b.size > 512) throw new Error("too-many-terms");
    for (const ta of a.values()) for (const tb of b.values()) {
      const p = {};
      for (const v in ta.p) p[v] = ta.p[v];
      for (const v in tb.p) p[v] = (p[v] || 0) + tb.p[v];
      const k = mvKey(p);
      const c = fMul(ta.c, tb.c);
      const cur = out.get(k);
      if (cur) cur.c = fAdd(cur.c, c);
      else out.set(k, { c: c, p: p });
    }
    return mvClean(out);
  }
  function mvPow(a, n) {
    if (!isInt(n) || n < 0 || n > MAX_DEGREE) throw new Error("pow");
    let out = mvConst(F(1)), base = a;
    while (n) {
      if (n & 1) out = mvMul(out, base);
      n >>= 1;
      if (n) base = mvMul(base, base);
    }
    return out;
  }
  function mvConstExponent(node) {
    if (varsIn(node).size) return null;
    try {
      const ex = evalExact(node);
      if (ex && ex.d === 1 && ex.n >= 0 && ex.n <= MAX_DEGREE) return ex.n;
    } catch (e) {}
    return null;
  }
  function multiPolyFromAst(ast) {
    function P(n) {
      switch (n.type) {
        case "num": return mvConst(fracFromNumber(n.value));
        case "var": return mvVar(n.name);
        case "unary": {
          const a = P(n.arg);
          return a ? mvMul(mvConst(F(-1)), a) : null;
        }
        case "binary": {
          const a = P(n.left);
          if (!a) return null;
          if (n.op === "^") {
            const exp = mvConstExponent(n.right);
            if (exp == null) return null;
            return mvPow(a, exp);
          }
          const b = P(n.right);
          if (!b) return null;
          if (n.op === "+") return mvAdd(a, b, false);
          if (n.op === "-") return mvAdd(a, b, true);
          if (n.op === "*") return mvMul(a, b);
          if (n.op === "/") {
            if (b.size !== 1 || !b.has("")) return null;
            const c = b.get("").c;
            if (fIsZero(c)) return null;
            const out = new Map();
            for (const [k, t] of a) out.set(k, { c: fDiv(t.c, c), p: t.p });
            return mvClean(out);
          }
          return null;
        }
        default: return null;
      }
    }
    try {
      const out = P(ast);
      if (!out) return null;
      for (const t of out.values()) {
        let deg = 0;
        for (const v in t.p) deg += t.p[v];
        if (deg > MAX_DEGREE) return null;
      }
      return out;
    } catch (e) { return null; }
  }
  function multiPolyText(map) {
    const terms = Array.from(map.values()).map(t => ({ c: t.c, p: t.p, k: mvKey(t.p) }));
    if (!terms.length) return "0";
    terms.sort((a, b) => {
      const vars = Array.from(new Set(Object.keys(a.p).concat(Object.keys(b.p)))).sort();
      let da = 0, db = 0;
      for (const v of vars) {
        const ea = a.p[v] || 0, eb = b.p[v] || 0;
        da += ea; db += eb;
      }
      if (da !== db) return db - da;
      for (const v of vars) {
        const ea = a.p[v] || 0, eb = b.p[v] || 0;
        if (ea !== eb) return eb - ea;
      }
      return a.k < b.k ? -1 : a.k > b.k ? 1 : 0;
    });
    let out = "";
    for (const t of terms) {
      if (fIsZero(t.c)) continue;
      const sign = t.c.n < 0 ? (out ? " - " : "-") : (out ? " + " : "");
      const abs = fAbs(t.c);
      const names = Object.keys(t.p).sort();
      let coef;
      if (!names.length) coef = fracText(abs);
      else if (abs.d === 1) coef = abs.n === 1 ? "" : String(abs.n);
      else coef = abs.n === 1 ? "(1/" + abs.d + ")" : "(" + abs.n + "/" + abs.d + ")";
      let mono = "";
      for (const v of names) mono += v + (t.p[v] === 1 ? "" : "^" + t.p[v]);
      out += sign + coef + mono;
    }
    return out || "0";
  }
  function binomialSquareAst(ast) {
    if (!ast || ast.type !== "binary" || ast.op !== "^") return null;
    const exp = mvConstExponent(ast.right);
    if (exp !== 2) return null;
    const base = ast.left;
    if (!base || base.type !== "binary" || (base.op !== "+" && base.op !== "-")) return null;
    return base.op;
  }

  function ratFromAst(ast, v) {
    function R(n) {
      switch (n.type) {
        case "num": return { n: [fracFromNumber(n.value)], d: [F(1)] };
        case "var":
          if (n.name === v) return { n: [F(0), F(1)], d: [F(1)] };
          return null;
        case "unary": {
          const a = R(n.arg);
          return a ? { n: a.n.map(fNeg), d: a.d } : null;
        }
        case "binary": {
          const a = R(n.left), b = R(n.right);
          if (!a || !b) return null;
          if (n.op === "+" || n.op === "-") {
            const x = pMul(a.n, b.d), y = pMul(b.n, a.d);
            return { n: n.op === "+" ? pAdd(x, y) : pSub(x, y), d: pMul(a.d, b.d) };
          }
          if (n.op === "*") return { n: pMul(a.n, b.n), d: pMul(a.d, b.d) };
          if (n.op === "/") {
            if (pIsZero(b.n)) return null;
            return { n: pMul(a.n, b.d), d: pMul(a.d, b.n) };
          }
          if (n.op === "^") {
            if (pDegree(b.n) !== 0 || b.d.length !== 1) return null;
            const e = b.n[0];
            if (e.d !== 1 || e.n < 0 || e.n > MAX_DEGREE) return null;
            return { n: pPow(a.n, e.n), d: pPow(a.d, e.n) };
          }
          return null;
        }
        default: return null;
      }
    }
    try {
      const out = R(ast);
      if (!out) return null;
      if (pDegree(out.n) > MAX_DEGREE || pDegree(out.d) > MAX_DEGREE) return null;
      return out;
    } catch (e) { return null; }
  }

  /* ---------- numeric roots (Durand-Kerner) ---------- */
  function cAdd(a, b) { return { re: a.re + b.re, im: a.im + b.im }; }
  function cSub(a, b) { return { re: a.re - b.re, im: a.im - b.im }; }
  function cMul(a, b) { return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re }; }
  function cDiv(a, b) {
    const d = b.re * b.re + b.im * b.im;
    if (!d) return { re: 0, im: 0 };
    return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
  }
  function cAbs(a) { return Math.hypot(a.re, a.im); }
  function cEval(coeffs, z) {
    let out = { re: 0, im: 0 };
    for (let i = coeffs.length - 1; i >= 0; i--) {
      out = cAdd(cMul(out, z), { re: coeffs[i].re, im: coeffs[i].im });
    }
    return out;
  }
  function numericRoots(poly) {
    const lead = poly[poly.length - 1];
    if (fIsZero(lead)) return [];
    let a = poly.map(c => ({ re: fNum(c), im: 0 }));
    const l = fNum(lead);
    a = a.map(c => ({ re: c.re / l, im: 0 }));
    const n = a.length - 1;
    if (n < 1) return [];
    if (n > 8) return [];
    const roots = [];
    for (let k = 0; k < n; k++) {
      const ang = 2 * PI * k / n + 0.4;
      roots.push({ re: Math.cos(ang) * 0.9, im: Math.sin(ang) * 0.9 });
    }
    for (let it = 0; it < 800; it++) {
      let worst = 0;
      for (let i = 0; i < n; i++) {
        const num = cEval(a, roots[i]);
        let den = { re: 1, im: 0 };
        for (let j = 0; j < n; j++) if (j !== i) den = cMul(den, cSub(roots[i], roots[j]));
        const delta = cDiv(num, den);
        roots[i] = cSub(roots[i], delta);
        worst = Math.max(worst, cAbs(delta));
      }
      if (worst < 1e-13) break;
    }
    return roots.map(z => ({ re: Math.abs(z.re) < 1e-9 ? 0 : z.re, im: Math.abs(z.im) < 1e-8 ? 0 : z.im }));
  }
  function realNumericRoots(poly) {
    return numericRoots(poly)
      .filter(z => z.im === 0 && Math.abs(z.re) < 1e12)
      .map(z => z.re)
      .sort((a, b) => a - b)
      .filter((x, i, arr) => i === 0 || Math.abs(x - arr[i - 1]) > 1e-7);
  }
  function complexText(re, im) {
    if (Math.abs(im) < 1e-9) return fmt(re);
    const imAbs = Math.abs(im);
    const imTxt = (Math.abs(imAbs - 1) < 1e-9 ? "" : fmt(imAbs)) + "i";
    if (Math.abs(re) < 1e-9) return (im < 0 ? "-" : "") + imTxt;
    return fmt(re) + (im > 0 ? " + " : " - ") + imTxt;
  }

  /* ---------- equation helpers ---------- */
  function normalizeMath(s) {
    let out = clean(s).toLowerCase()
      .replace(/[’']/g, "")
      .replace(/×/g, "*").replace(/÷/g, "/")
      .replace(/[−–—]/g, "-")
      .replace(/²/g, "^2").replace(/³/g, "^3").replace(/⁴/g, "^4")
      .replace(/√/g, "sqrt")
      .replace(/π/g, "pi")
      .replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/≠/g, "!=")
      .replace(/\bto the power of\b/g, "^")
      .replace(/\bplus\b/g, "+").replace(/\bminus\b/g, "-")
      .replace(/\btimes\b|\bmultiplied by\b/g, "*")
      .replace(/\bdivided by\b/g, "/")
      .replace(/\bover\b/g, "/")
      .replace(/\bpercent\b/g, "%")
      .replace(/\bdegrees?\b/g, "")
      .replace(/°/g, "")
      .replace(/\s+/g, " ")
      .trim();
    /* Spoken square notation: "(a+b)square", "(a+b) whole square",
       "(a-b) squared" and "x squared" all mean a power of 2. Check
       parenthesised bases first so "a + b whole square" keeps the whole
       sum inside the brackets. */
    out = out.replace(/(\([^()]*\))\s*(?:whole\s+)?squared?\b(?!\s*root)/gi, "$1^2");
    if (/\bwhole\s+square\s*$/.test(out)) {
      const prefix = /^(what\s+is\s+|what's\s+|whats\s+|expand\s+|simplify\s+|calculate\s+|evaluate\s+)?([\s\S]+?)\s+whole\s+square\s*$/.exec(out);
      if (prefix) out = (prefix[1] || "") + "(" + prefix[2] + ")^2";
    }
    out = out.replace(/\b([a-z])\s+squared\b(?!\s*root)/gi, "$1^2");
    return out.replace(/\s+/g, " ").trim();
  }
  function splitRelation(s) {
    const m = /^(.*?)(<=|>=|=|<|>)(.*)$/.exec(s);
    if (!m) return null;
    const left = m[1].trim(), right = m[3].trim();
    if (!left || !right) return null;
    if (/[=<>]/.test(left) || /[=<>]/.test(right)) return null;
    return { left: left, right: right, rel: m[2] };
  }
  function stripLead(s) {
    return clean(s)
      .replace(/^(?:please\s+)?(?:solve|find|calculate|evaluate|compute|work out)\s+/i, "")
      .replace(/^(?:the\s+)?(?:system|equations?|equation)\s+(?:of\s+)?/i, "")
      .replace(/^for\s+[a-z]\s*[:=]\s*/i, "")
      .replace(/^(?:if|given|where)\s+/i, "")
      .replace(/^[,;:\s]+|[,;.\s]+$/g, "")
      .trim();
  }
  function eqLabel(left, right, rel) {
    return (left + " " + (rel || "=") + " " + right).replace(/\s+/g, " ").trim().replace(/\*/g, "×");
  }
  function rootsListText(roots, variable) {
    if (!roots.length) return "no real roots";
    return roots.map(r => variable + " = " + (typeof r === "string" ? r : fmt(r))).join(" or ");
  }
  function divisors(n) {
    n = Math.abs(Math.floor(n));
    if (!n) return [0];
    if (n > 1e9) return null;
    const out = [];
    for (let i = 1; i * i <= n; i++) {
      if (n % i === 0) { out.push(i); if (i !== n / i) out.push(n / i); }
    }
    return out.sort((a, b) => a - b);
  }
  function clearDenominators(coeffs) {
    let l = 1;
    for (const c of coeffs) l = lcmNum(l, c.d);
    if (l > 1e9) return null;
    return coeffs.map(c => c.n * (l / c.d));
  }
  function perfectSqrtF(f) {
    if (f.n < 0) return null;
    const n = Math.round(Math.sqrt(f.n)), d = Math.round(Math.sqrt(f.d));
    if (n * n === f.n && d * d === f.d) return F(n, d);
    return null;
  }
  function sqrtDecompose(n) {
    n = Math.abs(Math.floor(n));
    let k = 1, m = n;
    for (let i = 2; i * i <= m; i++) {
      while (m % (i * i) === 0) { m /= i * i; k *= i; }
    }
    return { k: k, m: m };
  }
  function polyDivideLinear(coeffs, root) {
    const n = coeffs.length - 1;
    if (n < 1) return null;
    const out = new Array(n);
    out[n - 1] = coeffs[n];
    for (let i = n - 2; i >= 0; i--) out[i] = fAdd(coeffs[i + 1], fMul(root, out[i + 1]));
    const rem = fAdd(coeffs[0], fMul(root, out[0]));
    return fIsZero(rem) ? pTrim(out) : null;
  }
  function rationalRoots(coeffs) {
    const ints = clearDenominators(coeffs);
    if (!ints) return [];
    const a0 = ints[0], an = ints[ints.length - 1];
    if (!an) return [];
    if (!a0) return [F(0)];
    const ps = divisors(a0), qs = divisors(an);
    if (!ps || !qs || ps.length * qs.length > 400) return [];
    const seen = new Set(), out = [];
    for (const p of ps) for (const q of qs) {
      for (const sign of [1, -1]) {
        const f = normF(sign * p, q);
        const k = f.n + "/" + f.d;
        if (seen.has(k)) continue;
        seen.add(k);
        if (fIsZero(pEval(coeffs, f))) out.push(f);
      }
    }
    return out;
  }
  function factorPolynomial(coeffs) {
    let work = pTrim(coeffs), roots = [];
    for (let guard = 0; guard < MAX_DEGREE && pDegree(work) > 2; guard++) {
      const cand = rationalRoots(work);
      let found = null;
      for (const r of cand) {
        if (fIsZero(pEval(work, r))) { found = r; break; }
      }
      if (!found) break;
      roots.push(found);
      const next = polyDivideLinear(work, found);
      if (!next) break;
      work = next;
    }
    return { roots: roots, rest: work };
  }
  function realRootsOfPoly(coeffs) {
    coeffs = pTrim(coeffs);
    const deg = pDegree(coeffs);
    if (deg <= 0) return [];
    if (deg === 1) return [fNum(fDiv(fNeg(coeffs[0]), coeffs[1]))];
    if (deg === 2) {
      const q = quadInfo(coeffs[2], coeffs[1], coeffs[0]);
      return q.complex ? [] : q.roots.slice();
    }
    const factored = factorPolynomial(coeffs);
    const out = factored.roots.map(fNum);
    let rest = factored.rest;
    while (pDegree(rest) === 1) {
      out.push(fNum(fDiv(fNeg(rest[0]), rest[1])));
      rest = [F(1)];
    }
    if (pDegree(rest) === 2) {
      const q = quadInfo(rest[2], rest[1], rest[0]);
      if (!q.complex) out.push.apply(out, q.roots);
    } else if (pDegree(rest) > 2) {
      out.push.apply(out, realNumericRoots(rest));
    }
    out.sort((a, b) => a - b);
    return out.filter((x, i, arr) => i === 0 || Math.abs(x - arr[i - 1]) > 1e-7);
  }
  function quadInfo(a, b, c) {
    const D = fSub(fMul(b, b), fMul(F(4), fMul(a, c)));
    const Dn = fNum(D);
    const A = fNum(a), B = fNum(b);
    const sq = Dn >= 0 ? Math.sqrt(Dn) : Math.sqrt(-Dn);
    return {
      D: D, Dn: Dn, A: A, B: B,
      complex: Dn < 0,
      re: Dn < 0 ? -B / (2 * A) : 0,
      im: Dn < 0 ? sq / (2 * A) : 0,
      roots: Dn >= 0 ? [(-B - sq) / (2 * A), (-B + sq) / (2 * A)].sort((x, y) => x - y) : [],
      exact: perfectSqrtF(D) ? [
        fDiv(fSub(fNeg(b), perfectSqrtF(D)), fMul(F(2), a)),
        fDiv(fAdd(fNeg(b), perfectSqrtF(D)), fMul(F(2), a))
      ].sort(fCmp) : null
    };
  }
  function quadraticText(a, b, c, v, original) {
    const q = quadInfo(a, b, c);
    const D = q.D;
    const head = "Equation: " + eqLabel(original.left, original.right, original.rel) + "\n\n" +
      "Write it as A" + v + "^2 + B" + v + " + C = 0, where A = " + fmtF(a) +
      ", B = " + fmtF(b) + ", C = " + fmtF(c) + ".\n";
    if (q.complex) {
      return {
        text: head + "Discriminant B^2 - 4AC = " + fmtF(D) + ", which is negative, so there are no real roots.\n" +
          "Complex roots: " + v + " = " + fmt(q.re) + " ± " + fmt(Math.abs(q.im)) + "i.",
        related: []
      };
    }
    if (q.exact) {
      const r1 = q.exact[0], r2 = q.exact[1];
      const oldPrefix = fEq(a, F(1)) ? "" : fmtF(a);
      if (fEq(r1, r2)) {
        const fac = formatFactorisation([r1, r1], [a], v) || (oldPrefix + factorText(v, r1) + "^2");
        return {
          text: head + "Discriminant B^2 - 4AC = " + fmtF(D) + ".\n" +
            "Because the discriminant is 0, there is one repeated (double) root.\n" +
            "Use " + v + " = -B / 2A.\n" +
            "Answer: " + v + " = " + fmtF(r1) + " (double root).\n" +
            "Factored form: " + fac + " = 0.\n" +
            "Check: it makes the equation 0.",
          related: []
        };
      }
      const fac = formatFactorisation([r1, r2], [a], v) || (oldPrefix + factorText(v, r1) + factorText(v, r2));
      return {
        text: head + "Discriminant B^2 - 4AC = " + fmtF(D) + ".\n" +
          "Because the discriminant is a perfect square, the roots are rational.\n" +
          "Use " + v + " = (-B ± √(B^2 - 4AC)) / 2A.\n" +
          "Answer: " + v + " = " + fmtF(r1) + " or " + v + " = " + fmtF(r2) + ".\n" +
          "Factored form: " + fac + " = 0.\n" +
          "Check: both values make the equation 0.",
        related: []
      };
    }
    const nums = [q.roots[0], q.roots[1]];
    let exactLine = "";
    const irr = irrationalQuadraticText(a, b, D, v);
    if (irr) exactLine = "Exact form: " + v + " = " + irr + ".\n";
    else if (D.d === 1) {
      const s = sqrtDecompose(D.n);
      exactLine = "Exact form: " + v + " = (" + fmtF(fNeg(b)) + " ± " + (s.k === 1 ? "" : s.k) + "√" + s.m + ") / " + fmtF(fMul(F(2), a)) + ".\n";
    } else {
      exactLine = "Exact form: " + v + " = (" + fmtF(fNeg(b)) + " ± √(" + fmtF(D) + ")) / " + fmtF(fMul(F(2), a)) + ".\n";
    }
    return {
      text: head + "Discriminant B^2 - 4AC = " + fmtF(D) + " (not a perfect square).\n" +
        "Use " + v + " = (-B ± √(B^2 - 4AC)) / 2A.\n" +
        exactLine + "Decimal answer: " + v + " ≈ " + fmt(nums[0]) + " or " + v + " ≈ " + fmt(nums[1]) + ".",
      related: []
    };
  }
  function factorText(v, r) {
    if (fIsZero(r)) return "(" + v + ")";
    if (r.d === 1) return r.n > 0 ? "(" + v + " - " + r.n + ")" : "(" + v + " + " + Math.abs(r.n) + ")";
    return r.n > 0 ? "(" + v + " - " + r.n + "/" + r.d + ")" : "(" + v + " + " + Math.abs(r.n) + "/" + r.d + ")";
  }
  function intLinearFactor(v, r) {
    if (fIsZero(r)) return v;
    const x = r.d === 1 ? v : r.d + v;
    if (r.n > 0) return "(" + x + " - " + r.n + ")";
    return "(" + x + " + " + Math.abs(r.n) + ")";
  }
  function formatFactorisation(roots, rest, v) {
    if (!roots || !roots.length) return null;
    try {
      const zeroFirst = (a, b) => (fIsZero(a) ? 0 : 1) - (fIsZero(b) ? 0 : 1);
      const sorted = roots.slice().sort((a, b) => zeroFirst(a, b) || (a.d - b.d) || (a.n * b.d - b.n * a.d));
      let d = 1;
      for (const r of sorted) d *= r.d;
      const scaled = pTrim(rest).map(c => fDiv(c, F(d)));
      if (scaled.some(c => c.d !== 1)) return null;
      let ints = scaled.map(c => c.n);
      while (ints.length > 1 && ints[ints.length - 1] === 0) ints.pop();
      let lead;
      if (ints.length === 1) {
        lead = ints[0];
        ints = [];
      } else {
        let g = 0;
        for (const c of ints) g = gcdNum(g, c);
        if (!g) g = 1;
        if (ints[ints.length - 1] < 0) g = -g;
        ints = ints.map(c => c / g);
        lead = g;
      }
      if (!lead) return null;
      let out = "";
      if (lead !== 1) out += lead === -1 ? "-" : String(lead);
      for (let i = 0; i < sorted.length;) {
        let j = i;
        while (j < sorted.length && fEq(sorted[j], sorted[i])) j++;
        out += intLinearFactor(v, sorted[i]) + (j - i > 1 ? "^" + (j - i) : "");
        i = j;
      }
      if (ints.length) {
        const restTxt = pText(ints.map(n => F(n)), v);
        out += out ? "(" + restTxt + ")" : restTxt;
      }
      return out || "1";
    } catch (e) { return null; }
  }
  function irrationalQuadraticText(a, b, D, v) {
    try {
      if (a.d !== 1 || b.d !== 1 || D.d !== 1 || D.n <= 0) return null;
      const s = sqrtDecompose(D.n);
      if (s.m === 1) return null;
      const A = a.n, B = -b.n, k = s.k;
      const g = gcdNum(gcdNum(Math.abs(B), k), Math.abs(2 * A)) || 1;
      let numB = B / g, numK = k / g, den = (2 * A) / g;
      if (den < 0) { den = -den; numB = -numB; }
      const rad = (numK === 1 ? "" : String(numK)) + "√" + s.m;
      if (den === 1) {
        if (numB === 0) return "±" + rad;
        return numB + " ± " + rad;
      }
      const left = numB === 0 ? "± " + rad : numB + " ± " + (numK === 1 ? "" : numK) + "√" + s.m;
      return "(" + left + ") / " + den;
    } catch (e) { return null; }
  }
  function solvePolynomial(coeffs, v, original) {
    coeffs = pTrim(coeffs);
    const deg = pDegree(coeffs);
    if (deg === 0) {
      return {
        text: "Equation: " + eqLabel(original.left, original.right) + "\n\n" +
          (fIsZero(coeffs[0]) ? "This is true for every value of " + v + ", so it has infinitely many solutions." :
            "This gives a false statement (" + fmtF(coeffs[0]) + " = 0), so it has no solution."),
        related: []
      };
    }
    if (deg === 1) {
      const a = coeffs[1], b = coeffs[0];
      const x = fDiv(fNeg(b), a);
      const rhs = fNeg(b);
      let text = "Equation: " + eqLabel(original.left, original.right) + "\n\n" +
        "Bring it to the form A" + v + " + B = 0: " + pText(coeffs, v) + " = 0.\n";
      const aTxt = a.d === 1 ? fmtF(a) : "(" + fmtF(a) + ")";
      const coefVar = fEq(a, F(1)) ? v : fEq(a, F(-1)) ? "-" + v : aTxt + v;
      if (fEq(a, F(1))) text += "Move the constant: " + v + " = " + fmtF(rhs) + ".\n";
      else {
        text += "Move the constant: " + coefVar + " = " + fmtF(rhs) + ".\n" +
          "Divide both sides by " + fmtF(a) + ": " + v + " = " + fmtF(rhs) + " / " + fmtF(a) + ".\n";
      }
      text += "Answer: " + v + " = " + fmtF(x) + "\n\n" +
        "Check: put " + v + " = " + fmtF(x) + " back into the original equation; both sides match.";
      return { text: text, related: [] };
    }
    if (deg === 2) return quadraticText(coeffs[2], coeffs[1], coeffs[0], v, original);
    let work = coeffs.slice(), exactRoots = [], approxRoots = [];
    let text = "Equation: " + eqLabel(original.left, original.right) + "\n\n" +
      "Standard form: " + pText(coeffs, v) + " = 0.\n";
    while (pDegree(work) > 2) {
      const cand = rationalRoots(work);
      let r = null;
      for (const c of cand) if (fIsZero(pEval(work, c))) { r = c; break; }
      if (!r) break;
      const next = polyDivideLinear(work, r);
      if (!next) break;
      exactRoots.push(r);
      if (exactRoots.length === 1) {
        text += "Using the rational root theorem, " + v + " = " + fmtF(r) + " is a root, so divide out " + factorText(v, r) + ".\n";
      } else {
        text += v + " = " + fmtF(r) + " is also a root, so divide out " + factorText(v, r) + ".\n";
      }
      text += "Quotient: " + pText(next, v) + " = 0.\n";
      work = next;
    }
    if (pDegree(work) === 2) {
      const q = quadInfo(work[2], work[1], work[0]);
      if (q.complex) {
        text += "The remaining quadratic " + pText(work, v) + " has no real roots.\n";
      } else if (q.exact) {
        exactRoots.push(q.exact[0], q.exact[1]);
        const fac = formatFactorisation([q.exact[0], q.exact[1]], [work[2]], v);
        text += "Factor the quadratic " + pText(work, v) + " = " + (fac || pText(work, v)) + ".\n";
      } else {
        approxRoots.push(q.roots[0], q.roots[1]);
        const irr = irrationalQuadraticText(work[2], work[1], q.D, v);
        text += irr ? "The remaining quadratic has exact roots " + v + " = " + irr + ".\n" :
          "Use the quadratic formula on the remaining quadratic " + pText(work, v) + ".\n";
      }
    } else if (pDegree(work) > 2) {
      const nr = realNumericRoots(work);
      if (nr.length) approxRoots.push.apply(approxRoots, nr);
      else text += "The remaining factor " + pText(work, v) + " has no real roots.\n";
    }
    const uniq = [];
    for (const r of exactRoots) if (!uniq.some(x => fEq(x, r))) uniq.push(r);
    uniq.sort((a, b) => fNum(a) - fNum(b));
    approxRoots.sort((a, b) => a - b);
    const approxUniq = approxRoots.filter((x, i, arr) =>
      (i === 0 || Math.abs(x - arr[i - 1]) > 1e-9) && !uniq.some(r => Math.abs(fNum(r) - x) < 1e-9));
    if (uniq.length) {
      text += "Answer: " + rootsListText(uniq.map(r => fmtF(r)), v) + ".";
      if (approxUniq.length) text += " Also " + approxUniq.map(x => v + " ≈ " + fmt(x)).join(" or ") + ".";
    } else if (approxUniq.length) {
      text += "Answer: " + approxUniq.map(x => v + " ≈ " + fmt(x)).join(" or ") + ".";
    } else {
      text += "Answer: no real roots.";
    }
    return { text: text, related: [] };
  }

  function linearForm(ast, vars) {
    function L(n) {
      switch (n.type) {
        case "num": return { c: fracFromNumber(n.value), a: {} };
        case "var":
          if (vars.indexOf(n.name) >= 0) { const a = {}; a[n.name] = F(1); return { c: F(0), a: a }; }
          return null;
        case "unary": {
          const u = L(n.arg);
          if (!u) return null;
          const a = {}; for (const k in u.a) a[k] = fNeg(u.a[k]);
          return { c: fNeg(u.c), a: a };
        }
        case "binary": {
          if (n.op === "^" && n.right.type === "num" && n.right.value === 1) return L(n.left);
          const p = L(n.left), q = L(n.right);
          if (!p || !q) return null;
          if (n.op === "+" || n.op === "-") {
            const a = {};
            const keys = new Set([...Object.keys(p.a), ...Object.keys(q.a)]);
            for (const k of keys) {
              a[k] = n.op === "+" ? fAdd(p.a[k] || F(0), q.a[k] || F(0)) : fSub(p.a[k] || F(0), q.a[k] || F(0));
            }
            return { c: n.op === "+" ? fAdd(p.c, q.c) : fSub(p.c, q.c), a: a };
          }
          if (n.op === "*") {
            const pv = Object.keys(p.a).length, qv = Object.keys(q.a).length;
            if (!pv && !qv) return { c: fMul(p.c, q.c), a: {} };
            if (!pv) {
              const a = {}; for (const k in q.a) a[k] = fMul(p.c, q.a[k]);
              return { c: fMul(p.c, q.c), a: a };
            }
            if (!qv) {
              const a = {}; for (const k in p.a) a[k] = fMul(q.c, p.a[k]);
              return { c: fMul(p.c, q.c), a: a };
            }
            return null;
          }
          if (n.op === "/") {
            if (Object.keys(q.a).length || fIsZero(q.c)) return null;
            const a = {}; for (const k in p.a) a[k] = fDiv(p.a[k], q.c);
            return { c: fDiv(p.c, q.c), a: a };
          }
          return null;
        }
        default: return null;
      }
    }
    try {
      const out = L(ast);
      if (!out) return null;
      for (const k in out.a) if (fIsZero(out.a[k])) delete out.a[k];
      return out;
    } catch (e) { return null; }
  }

  function solveSystem(parts, original) {
    const parsed = [];
    const vars = [];
    for (const part of parts) {
      const rel = splitRelation(part);
      if (!rel || rel.rel !== "=") return null;
      let L, R;
      try { L = parseExpression(rel.left); R = parseExpression(rel.right); }
      catch (e) { return null; }
      const set = new Set([...varsIn(L), ...varsIn(R)]);
      for (const x of set) if (vars.indexOf(x) < 0) vars.push(x);
      parsed.push({ L: L, R: R, left: rel.left, right: rel.right });
    }
    if (!vars.length || vars.length > 4 || parsed.length > 4) return null;
    if (parsed.length !== vars.length) return null;
    const lines = parsed.map(eq => "  " + eqLabel(eq.left, eq.right) + "");
    const rows = [];
    for (const eq of parsed) {
      const lf = linearForm(eq.L, vars), rf = linearForm(eq.R, vars);
      if (!lf || !rf) return null;
      const a = {};
      for (const k of vars) a[k] = fSub(lf.a[k] || F(0), rf.a[k] || F(0));
      rows.push({ a: a, c: fSub(lf.c, rf.c) });
    }
    const n = vars.length;
    const M = rows.map(r => vars.map(v => r.a[v] || F(0)).concat([fNeg(r.c)]));
    const steps = [];
    for (let col = 0; col < n; col++) {
      let pivot = col;
      while (pivot < n && fIsZero(M[pivot][col])) pivot++;
      if (pivot === n) {
        let inconsistent = false;
        for (let i = col; i < n; i++) {
          const allZero = M[i].slice(0, n).every(x => fIsZero(x));
          if (allZero && !fIsZero(M[i][n])) inconsistent = true;
        }
        const header = (original ? "System of equations:\n" : "") + lines.join("\n") + "\n\nUsing elimination (Gaussian elimination):\n";
        return {
          text: header + (inconsistent
            ? "The variables cancel out and leave 0 = a non-zero number, so the equations contradict each other.\n\nAnswer: no solution (inconsistent system)."
            : "One equation is a multiple/combination of the others, so the system has infinitely many solutions."),
          related: []
        };
      }
      if (pivot !== col) {
        const t = M[pivot]; M[pivot] = M[col]; M[col] = t;
        steps.push("Swap R" + (col + 1) + " and R" + (pivot + 1) + ".");
      }
      const pv = M[col][col];
      if (!fEq(pv, F(1))) {
        for (let j = col; j <= n; j++) M[col][j] = fDiv(M[col][j], pv);
        steps.push("Divide R" + (col + 1) + " by " + fmtF(pv) + ".");
      }
      for (let i = 0; i < n; i++) {
        if (i === col) continue;
        const factor = M[i][col];
        if (fIsZero(factor)) continue;
        for (let j = col; j <= n; j++) M[i][j] = fSub(M[i][j], fMul(factor, M[col][j]));
        steps.push("R" + (i + 1) + " ← R" + (i + 1) + " − (" + fmtF(factor) + ")R" + (col + 1) + ".");
      }
    }
    const solution = {};
    for (let i = 0; i < n; i++) solution[vars[i]] = M[i][n];
    const answer = vars.map(v => v + " = " + fmtF(solution[v])).join(", ");
    const checks = [];
    for (const eq of parsed) {
      try {
        const scope = {};
        for (const v of vars) scope[v] = fNum(solution[v]);
        const lv = evalAst(eq.L, scope), rv = evalAst(eq.R, scope);
        checks.push(eqLabel(eq.left, eq.right) + " → " + fmt(lv) + " = " + fmt(rv));
      } catch (e) {}
    }
    return {
      text: (original ? "System of equations:\n" : "") + lines.join("\n") +
        "\n\nUsing elimination (Gaussian elimination):\n" +
        (steps.length ? steps.join("\n") + "\n" : "The equations are already simplified.\n") +
        "Answer: " + answer + "." +
        (checks.length ? "\n\nCheck:\n" + checks.join("\n") : ""),
      related: []
    };
  }

  function intervalText(v, intervals) {
    if (!intervals.length) return "no solution";
    if (intervals.length === 1 && intervals[0].lo == null && intervals[0].hi == null) return "all real numbers";
    return intervals.map(it => {
      const lo = it.lo, hi = it.hi;
      if (lo == null && hi == null) return "all real numbers";
      if (lo != null && hi != null && Math.abs(lo - hi) < 1e-9) return v + " = " + fmt(lo);
      if (lo == null) return v + " " + (it.hiInc ? "≤ " : "< ") + fmt(hi);
      if (hi == null) return v + " " + (it.loInc ? "≥ " : "> ") + fmt(lo);
      return fmt(lo) + " " + (it.loInc ? "≤ " : "< ") + v + " " + (it.hiInc ? "≤ " : "< ") + fmt(hi);
    }).join(" or ");
  }
  function solveInequality(left, right, rel, v) {
    let L, R;
    try { L = parseExpression(left); R = parseExpression(right); } catch (e) { return null; }
    const diff = { type: "binary", op: "-", left: L, right: R };
    let coeffs = polyFromAst(diff, v);
    if (!coeffs) return null;
    coeffs = pTrim(coeffs);
    const deg = pDegree(coeffs);
    if (deg === 0) {
      const val = fNum(coeffs[0]);
      const ok = rel === "<" ? val < 0 : rel === "<=" ? val <= 0 : rel === ">" ? val > 0 : val >= 0;
      return { text: "Inequality: " + eqLabel(left, right, rel) + "\n\nThis is " + (ok ? "true" : "false") + " for every value of " + v + ", so the solution is " + (ok ? "all real numbers." : "empty (no solution)."), related: [] };
    }
    let roots = [], rootNums = [];
    if (deg === 1) {
      const r = fNum(fDiv(fNeg(coeffs[0]), coeffs[1]));
      roots = [fmt(r)]; rootNums = [r];
    } else if (deg === 2) {
      const q = quadInfo(coeffs[2], coeffs[1], coeffs[0]);
      if (!q.complex) {
        rootNums = q.roots.slice();
        roots = q.exact ? q.exact.map(r => fmtF(r)) : rootNums.map(x => fmt(x));
      }
    } else {
      rootNums = realNumericRoots(coeffs);
      roots = rootNums.map(x => fmt(x));
    }
    rootNums.sort((a, b) => a - b);
    const testPoints = [];
    if (!rootNums.length) testPoints.push(0);
    else {
      testPoints.push(rootNums[0] - 1);
      for (let i = 0; i < rootNums.length; i++) {
        testPoints.push(rootNums[i]);
        if (i + 1 < rootNums.length) testPoints.push((rootNums[i] + rootNums[i + 1]) / 2);
      }
      testPoints.push(rootNums[rootNums.length - 1] + 1);
    }
    const intervals = [];
    const ineqOk = val => rel === "<" ? val < -1e-10 : rel === "<=" ? val <= 1e-10 : rel === ">" ? val > 1e-10 : val >= -1e-10;
    function test(a, b) {
      const x = a == null && b == null ? 0 : a == null ? b - 1 : b == null ? a + 1 : (a + b) / 2;
      let val;
      try { val = evalAst(diff, { [v]: x }); } catch (e) { return false; }
      return ineqOk(val);
    }
    const eq = rel.includes("=");
    if (!rootNums.length) {
      if (test(null, null)) intervals.push({ lo: null, hi: null, loInc: false, hiInc: false });
    } else {
      if (test(null, rootNums[0])) intervals.push({ lo: null, hi: rootNums[0], loInc: false, hiInc: eq });
      for (let i = 0; i + 1 < rootNums.length; i++) {
        if (test(rootNums[i], rootNums[i + 1])) {
          intervals.push({ lo: rootNums[i], hi: rootNums[i + 1], loInc: eq, hiInc: eq });
        }
      }
      if (test(rootNums[rootNums.length - 1], null)) intervals.push({ lo: rootNums[rootNums.length - 1], hi: null, loInc: eq, hiInc: false });
      if (eq) {
        for (const r of rootNums) {
          const covered = intervals.some(it => {
            const loOk = it.lo == null ? true : (it.loInc ? r >= it.lo - 1e-9 : r > it.lo + 1e-9);
            const hiOk = it.hi == null ? true : (it.hiInc ? r <= it.hi + 1e-9 : r < it.hi - 1e-9);
            return loOk && hiOk;
          });
          if (!covered) intervals.push({ lo: r, hi: r, loInc: true, hiInc: true });
        }
      }
      intervals.sort((a, b) => (a.lo == null ? -Infinity : a.lo) - (b.lo == null ? -Infinity : b.lo));
    }
    let text = "Inequality: " + eqLabel(left, right, rel) + "\n\n";
    text += "Bring everything to one side: " + pText(coeffs, v) + " " + rel + " 0.\n";
    if (roots.length) text += "Critical points: " + roots.map(r => v + " = " + r).join(", ") + ".\n";
    text += "Test the sign on each interval.\n\nAnswer: " + intervalText(v, intervals) + ".";
    return { text: text, related: [] };
  }

  function solveOneEquation(rel, original) {
    let L, R;
    try { L = parseExpression(rel.left); R = parseExpression(rel.right); } catch (e) { return null; }
    const vars = new Set([...varsIn(L), ...varsIn(R)]);
    if (vars.size !== 1) return null;
    const v = Array.from(vars)[0];
    const polyL = polyFromAst(L, v), polyR = polyFromAst(R, v);
    if (polyL && polyR) {
      return solvePolynomial(pSub(polyL, polyR), v, original);
    }
    const ratL = ratFromAst(L, v), ratR = ratFromAst(R, v);
    if (!ratL || !ratR) return null;
    const num = pSub(pMul(ratL.n, ratR.d), pMul(ratR.n, ratL.d));
    const den = pMul(ratL.d, ratR.d);
    if (pIsZero(num)) return null;
    const solved = solvePolynomial(num, v, original);
    if (!den || pDegree(den) === 0) return solved;
    const bad = realRootsOfPoly(den);
    if (!bad.length) return solved;
    const badTxt = bad.map(x => v + " = " + fmt(x)).join(" and ");
    const good = realRootsOfPoly(num).filter(x => !bad.some(b => Math.abs(x - b) < 1e-7));
    if (good.length === realRootsOfPoly(num).length) {
      return { text: solved.text + "\n\nDomain: " + badTxt + " would make a denominator zero, so " + (bad.length === 1 ? "it is" : "they are") + " not allowed.", related: [] };
    }
    let text = "Equation: " + eqLabel(original.left, original.right) + "\n\n" +
      "Domain: " + badTxt + " would make a denominator zero, so " + (bad.length === 1 ? "it is" : "they are") + " not allowed.\n" +
      "Clear the denominators and solve the numerator:\n" + pText(num, v) + " = 0.\n";
    if (!good.length) text += "\nAnswer: no valid solution; every root is extraneous.";
    else text += "\nAnswer: " + good.map(x => v + " = " + fmt(x)).join(" or ") + " (rejecting the extraneous root" + (bad.length === 1 ? "" : "s") + ").";
    return { text: text, related: [] };
  }

  /* ---------- solve for a named variable ---------- */
  function linearInVarAst(ast, target) {
    function zero() { return { type: "num", value: 0 }; }
    function one() { return { type: "num", value: 1 }; }
    function mul(a, b) {
      if (a.type === "num" && a.value === 0 || b.type === "num" && b.value === 0) return zero();
      if (a.type === "num" && a.value === 1) return b;
      if (b.type === "num" && b.value === 1) return a;
      return { type: "binary", op: "*", left: a, right: b };
    }
    function add(a, b) { return { type: "binary", op: "+", left: a, right: b }; }
    function sub(a, b) { return { type: "binary", op: "-", left: a, right: b }; }
    function neg(a) { return { type: "unary", op: "-", arg: a }; }
    function V(n) {
      switch (n.type) {
        case "num": case "const": return { a: zero(), c: n };
        case "var":
          if (n.name === target) return { a: one(), c: zero() };
          return { a: zero(), c: n };
        case "unary": {
          const u = V(n.arg);
          return u ? { a: neg(u.a), c: neg(u.c) } : null;
        }
        case "binary": {
          if (n.op === "^" && n.right.type === "num" && n.right.value === 1) return V(n.left);
          if (n.op === "^" && n.right.type === "num" && n.right.value === 0) return { a: zero(), c: one() };
          const p = V(n.left), q = V(n.right);
          if (!p || !q) return null;
          if (n.op === "+" || n.op === "-") {
            return { a: n.op === "+" ? add(p.a, q.a) : sub(p.a, q.a), c: n.op === "+" ? add(p.c, q.c) : sub(p.c, q.c) };
          }
          if (n.op === "*") {
            if (hasVar(n.left, target) && hasVar(n.right, target)) return null;
            if (!hasVar(n.left, target)) return { a: mul(p.c, q.a), c: mul(p.c, q.c) };
            return { a: mul(q.c, p.a), c: mul(q.c, p.c) };
          }
          if (n.op === "/") {
            if (hasVar(n.right, target)) return null;
            return { a: { type: "binary", op: "/", left: p.a, right: q.c }, c: { type: "binary", op: "/", left: p.c, right: q.c } };
          }
          return null;
        }
        case "call": case "fact": case "pct":
          if (hasVar(n, target)) return null;
          return { a: zero(), c: n };
        default: return null;
      }
    }
    try {
      const out = V(ast);
      if (!out) return null;
      out.a = simplify(out.a);
      out.c = simplify(out.c);
      return out;
    } catch (e) { return null; }
  }
  function solveForVariable(L, R, target, original) {
    const diff = { type: "binary", op: "-", left: L, right: R };
    const lv = linearInVarAst(diff, target);
    if (!lv) return null;
    if (lv.a.type === "num" && lv.a.value === 0) {
      return {
        text: "Equation: " + eqLabel(original.left, original.right) + "\n\n" +
          (lv.c.type === "num" && lv.c.value === 0
            ? "This is true for every value of " + target + ", so " + target + " can be any number."
            : "This equation does not contain " + target + " after simplifying, so it cannot be solved for " + target + "."),
        related: []
      };
    }
    let numAst = simplify({ type: "unary", op: "-", arg: lv.c });
    let denAst = lv.a;
    if (denAst.type === "num" && denAst.value < 0) {
      denAst = { type: "num", value: -denAst.value };
      numAst = simplify(lv.c);
    } else if (denAst.type === "unary" && denAst.op === "-") {
      denAst = denAst.arg;
      numAst = simplify(lv.c);
    }
    if (numAst.type === "unary" && numAst.op === "-" && numAst.arg.type === "binary" && numAst.arg.op === "-") {
      const inner = numAst.arg;
      numAst = simplify({ type: "binary", op: "-", left: inner.right, right: inner.left });
    }
    let solution = simplify({ type: "binary", op: "/", left: numAst, right: denAst });
    if (denAst.type === "binary" && denAst.op === "/") {
      solution = simplify({
        type: "binary", op: "/",
        left: simplify({ type: "binary", op: "*", left: numAst, right: denAst.right }),
        right: denAst.left
      });
    }
    const otherVars = Array.from(new Set([...varsIn(lv.c), ...varsIn(lv.a)])).filter(v => v !== target);
    let check = "";
    if (!otherVars.length && solution.type !== "num") {
      try {
        const val = evalAst(solution);
        if (Number.isFinite(val)) check = "\n\nNumerically, " + target + " = " + fmt(val) + ".";
      } catch (e) {}
    }
    return {
      text: "Equation: " + eqLabel(original.left, original.right) + "\n\n" +
        "Solve for " + target + ":\n" +
        "Move every term without " + target + " to the other side, then divide by the coefficient of " + target + ".\n\n" +
        "Answer: " + target + " = " + astText(solution) + "." + check,
      related: []
    };
  }

  /* ---------- plain expressions ---------- */
  function displayExpr(ast) {
    return astText(ast).replace(/\bpi\b/g, "π");
  }
  function expansionResult(ast) {
    let poly;
    try { poly = multiPolyFromAst(ast); } catch (e) { poly = null; }
    if (!poly) return null;
    const out = multiPolyText(poly);
    const sign = binomialSquareAst(ast);
    if (sign) {
      return {
        text: "Use the identity (x " + sign + " y)^2 = x^2 " + sign + " 2xy + y^2.\n" +
          "Answer: " + out + ".",
        related: []
      };
    }
    return { text: "Expanded: " + out + ".", related: [] };
  }
  function tryExpression(s) {
    let t = s
      .replace(/^(?:what is|whats|what's|calculate|compute|evaluate|work out|how much is|the value of|find|answer|simplify|expand)\s+/i, "")
      .replace(/^(?:the\s+)?value\s+of\s+/i, "")
      .trim();
    if (!t || /[=<>]/.test(t)) return null;
    if (/[a-z]{2,}/.test(t.replace(/\b(?:sin|cos|tan|cot|sec|csc|asin|acos|atan|atan2|sinh|cosh|tanh|sqrt|cbrt|abs|exp|ln|log|log2|log10|floor|ceil|round|min|max|gcd|lcm|ncr|npr|fact|root|deg|rad|sign|pi|phi)\b/g, ""))) return null;
    let ast;
    try { ast = parseExpression(t); } catch (e) { return null; }
    const vars = varsIn(ast);
    if (vars.size) {
      if (vars.size === 1) {
        const v = Array.from(vars)[0];
        const poly = polyFromAst(ast, v);
        if (poly && /[+\-*/^()]|sqrt|sin|cos|tan/.test(t)) {
          return { text: "Simplified: " + pText(poly, v) + ".", related: [] };
        }
      }
      if (/[+\-*/^]/.test(t)) {
        const expanded = expansionResult(ast);
        if (expanded) return expanded;
      }
      return null;
    }
    let val;
    try { val = evalAst(ast); } catch (e) { return null; }
    if (!Number.isFinite(val)) return null;
    const exact = evalExact(ast);
    const shown = displayExpr(ast);
    if (exact && exact.d !== 1 && Math.abs(val) > 1e-12) {
      return { text: shown + " = " + fracText(exact) + " ≈ " + fmt(val) + ".", related: [] };
    }
    return { text: shown + " = " + fmt(val) + ".", related: [] };
  }

  /* ---------- simplify / expand / factor ---------- */
  function tryAlgebraCommand(s) {
    const m = /^(simplify|expand|factor(?:ise|ize)?)\s+(.+)$/i.exec(s);
    if (!m) return null;
    const verb = m[1].toLowerCase(), body = m[2].trim();
    if (/[=<>]/.test(body)) return null;
    let ast;
    try { ast = parseExpression(body); } catch (e) { return null; }
    const vars = Array.from(varsIn(ast));
    if (vars.length !== 1) {
      if (vars.length < 2 || /^factor/.test(verb)) return null;
      const expanded = expansionResult(ast);
      if (!expanded) return null;
      if (/^simplify/.test(verb)) return { text: "Simplified: " + multiPolyText(multiPolyFromAst(ast)) + ".", related: [] };
      return expanded;
    }
    const v = vars[0];
    const poly = polyFromAst(ast, v);
    if (!poly) return null;
    if (/^factor/.test(verb)) {
      const deg = pDegree(poly);
      if (deg === 1) return { text: "Factor: " + pText(poly, v) + " is already linear; it cannot be factorised further.", related: [] };
      if (deg === 2) {
        const q = quadInfo(poly[2], poly[1], poly[0]);
        if (q.exact) {
          const fac = formatFactorisation(q.exact, [poly[2]], v);
          if (fac) return { text: "Factorised: " + fac + ".", related: [] };
          const a = fmtF(poly[2]);
          return { text: "Factorised: " + (fEq(poly[2], F(1)) ? "" : a) +
            factorText(v, q.exact[0]) + factorText(v, q.exact[1]) + ".", related: [] };
        }
        if (q.complex) {
          return { text: "This quadratic does not factorise over the real numbers.\nComplex roots: " +
            v + " = " + complexText(q.re, q.im) + " or " + v + " = " + complexText(q.re, -q.im) + ".", related: [] };
        }
        const irr = irrationalQuadraticText(poly[2], poly[1], q.D, v);
        const rootsTxt = irr ? v + " = " + irr : q.roots.map((r, i) => v + " ≈ " + fmt(r)).join(" or ");
        return { text: "This quadratic does not factorise into rational factors.\nIts roots are " + rootsTxt + ".", related: [] };
      }
      const f = factorPolynomial(poly);
      let rest = f.rest;
      const roots = f.roots.slice();
      if (pDegree(rest) === 2) {
        const q = quadInfo(rest[2], rest[1], rest[0]);
        if (q.exact) {
          roots.push(q.exact[0], q.exact[1]);
          rest = [rest[2]];
        }
      }
      if (roots.length) {
        const fac = formatFactorisation(roots, rest, v);
        if (fac) return { text: "Factorised: " + fac + ".", related: [] };
      }
      return { text: "I could not find rational factors for " + pText(poly, v) + ".", related: [] };
    }
    return { text: (/^expand/.test(verb) ? "Expanded: " : "Simplified: ") + pText(poly, v) + ".", related: [] };
  }

  /* ---------- equations ---------- */
  function extractTarget(s) {
    let target = "";
    let text = s;
    /* "solve for m and n", "solve for x, y" and "solve for m & n": remove
       the whole list instead of leaving the other variables behind. */
    const multi = /\bsolve\s+for\s+([a-z](?:\s*(?:,|&|\band\b)\s*[a-z])+)\b\s*[,;:=]?\s*/i.exec(s);
    if (multi) {
      return { text: s.replace(multi[0], " ").replace(/\s+/g, " ").trim(), target: "" };
    }
    let m = /\bsolve\s+for\s+([a-z])\b/i.exec(s);
    let kind = "solvefor";
    if (!m) { m = /\bmake\s+([a-z])\s+(?:the\s+)?subject\b/i.exec(s); kind = "make"; }
    if (!m) { m = /^\s*rearrange\b[\s\S]*?\bfor\s+([a-z])\b\s*[:=]?\s*$/i.exec(s); kind = "rearrange-end"; }
    if (!m) { m = /\brearrange\s+(?:the\s+)?(?:formula|equation)?\s*for\s+([a-z])\b/i.exec(s); kind = "rearrange"; }
    if (!m) { m = /^\s*for\s+([a-z])\s*[:=]/i.exec(s); kind = "for"; }
    if (!m) { m = /\bexpress\s+([a-z])\b/i.exec(s); kind = "express"; }
    if (!m) { m = /\bsolve\b[\s\S]*\bfor\s+([a-z])\b\s*[?.]?\s*$/i.exec(s); kind = "solve-end"; }
    if (m) {
      target = m[1].toLowerCase();
      if (kind === "express") {
        text = s.replace(/\bexpress\s+[a-z]\b\s*(?:in\s+terms\s+of\s+[a-z]+(?:\s*(?:,|and)\s*[a-z]+)*|as\s+(?:the\s+|a\s+)?subject(?:\s+of)?(?:\s+the\s+(?:formula|equation))?)?\s*[:=]?\s*/i, " ");
      } else if (kind === "make") {
        text = s.replace(/\bmake\s+[a-z]\b\s+(?:the\s+)?subject(?:\s+of)?(?:\s+the\s+(?:formula|equation))?\s*[:=]?\s*/i, " ");
      } else if (kind === "rearrange-end") {
        text = s.replace(/^\s*rearrange\s+(?:the\s+)?(?:formula|equation)?\s*/i, " ").replace(/\bfor\s+[a-z]\b\s*[:=]?\s*$/i, " ");
      } else if (kind === "rearrange") {
        text = s.replace(/^\s*rearrange\s+(?:the\s+)?(?:formula|equation)?\s*for\s+[a-z]\b\s*[:=]?\s*/i, " ");
      } else if (kind === "for") {
        text = s.replace(/^\s*for\s+[a-z]\s*[:=]\s*/i, " ");
      } else if (kind === "solve-end") {
        text = s.replace(/^\s*solve\b\s*/i, " ").replace(/\bfor\s+[a-z]\b\s*[?.]?\s*$/i, " ");
      } else {
        text = s.replace(/\bsolve\s+for\s+[a-z]\b(?:\s+(?:as\s+)?the\s+subject(?:\s+of)?)?\s*[:=]?\s*/i, " ");
      }
      text = text.replace(/\s+/g, " ").trim();
    }
    return { text: text, target: target };
  }
  function tryEquation(s) {
    const extracted = extractTarget(s);
    let t = stripLead(extracted.text);
    if (!t || !/[=<>]/.test(t)) return null;
    const eqCount = (t.match(/=/g) || []).length;
    if (eqCount > 1) {
      let parts = t.split(/[;\n]|,/).map(x => stripLead(x)).filter(Boolean);
      if (parts.length < 2) parts = t.split(/\s+and\s+/).map(x => stripLead(x)).filter(Boolean);
      if (parts.length >= 2) {
        const sys = solveSystem(parts, true);
        if (sys) return sys;
        return {
          text: "This looks like a system of equations, but it is not linear in 2–4 variables. I can solve linear systems, for example:\n• x + y = 5; 2x - y = 1\n• x + y + z = 6; x - y = 2; 2x + z = 7",
          related: []
        };
      }
    }
    const rel = splitRelation(t);
    if (!rel) return null;
    let L, R;
    try { L = parseExpression(rel.left); R = parseExpression(rel.right); }
    catch (e) { return null; }
    const vars = new Set([...varsIn(L), ...varsIn(R)]);
    if (rel.rel !== "=") {
      if (vars.size !== 1) return null;
      return solveInequality(rel.left, rel.right, rel.rel, Array.from(vars)[0]);
    }
    if (extracted.target) {
      const solved = solveForVariable(L, R, extracted.target, { left: rel.left, right: rel.right });
      if (solved) return solved;
    }
    if (vars.size === 1) {
      const out = solveOneEquation(rel, { left: rel.left, right: rel.right, rel: rel.rel });
      if (out) return out;
    }
    if (vars.size > 1) {
      const vlist = Array.from(vars);
      return {
        text: "This equation has more than one variable (" + vlist.join(", ") + "). Tell me which one to solve for, for example:\n" +
          "• solve for " + vlist[vlist.length - 1] + ": " + eqLabel(rel.left, rel.right) + "\n" +
          "• solve for " + vlist[0] + ": " + eqLabel(rel.left, rel.right),
        related: []
      };
    }
    return null;
  }

  /* ---------- counting, probability-style phrases and calculus ---------- */
  function tryCounting(s) {
    let t = s.replace(/^(?:what is|find|evaluate|calculate|how many ways(?: are there)?(?: to)?)\s+/i, "").trim();
    let m = /^(\d+)\s*(?:choose|combination(?:s)?(?:\s+of)?)\s+(\d+)\s+from\s+(\d+)\s*$/.exec(t);
    if (m) {
      const r = Number(m[1]), n = Number(m[3]);
      const val = nCr(n, r);
      if (val == null) return null;
      return { text: "Number of ways to choose " + r + " from " + n + " = " + fmt(val) + ".\nFormula: nCr = n! / (r!(n − r)!) = " + n + "! / (" + r + "! × " + (n - r) + "!).", related: [] };
    }
    m = /^(\d+)\s*(?:choose|c)\s*(\d+)\s*[?.]?$/.exec(t);
    if (!m) m = /^c\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)\s*[?.]?$/.exec(t);
    if (m) {
      const n = Number(m[1]), r = Number(m[2]);
      const val = nCr(n, r);
      if (val == null) return null;
      return { text: n + " choose " + r + " = " + fmt(val) + ".\nFormula: nCr = n! / (r!(n − r)!) = " + n + "! / (" + r + "! × " + (n - r) + "!).", related: [] };
    }
    m = /^(\d+)\s*(?:permute|permutation(?:s)?(?:\s+of)?|p)\s*(\d+)\s*[?.]?$/.exec(t);
    if (!m) m = /^p\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)\s*[?.]?$/.exec(t);
    if (m) {
      const n = Number(m[1]), r = Number(m[2]);
      const val = nPr(n, r);
      if (val == null) return null;
      return { text: "Number of ordered arrangements of " + r + " from " + n + " = " + fmt(val) + ".\nFormula: nPr = n! / (n − r)!.", related: [] };
    }
    return null;
  }
  /* ---------- coordinate geometry, statistics, sequences, probability ---------- */
  function parseQuietNumber(t) {
    try {
      const ast = parseExpression(clean(t));
      const ex = evalExact(ast);
      if (ex) return ex;
    } catch (e) {}
    try {
      const v = evalAst(parseExpression(clean(t)));
      if (Number.isFinite(v)) return fracFromNumber(v);
    } catch (e) {}
    return null;
  }
  function pointsIn(s) {
    const out = [];
    const re = /\(\s*([^(),]+?)\s*,\s*([^(),]+?)\s*\)/g;
    let m;
    while ((m = re.exec(s))) {
      const x = parseQuietNumber(m[1]), y = parseQuietNumber(m[2]);
      if (x && y) out.push({ x: x, y: y });
    }
    return out;
  }
  function sqrtFraction(f) {
    if (f.n < 0) return null;
    const rn = Math.round(Math.sqrt(f.n)), rd = Math.round(Math.sqrt(f.d));
    if (rn * rn === f.n && rd * rd === f.d) return F(rn, rd);
    return null;
  }
  function tryCoordinate(s) {
    if (!/\b(distance|midpoint|slope|gradient|equation\s+of\s+(?:the\s+)?line|line\s+(?:through|passing|joining))\b/.test(s)) return null;
    const pts = pointsIn(s);
    if (pts.length < 2) return null;
    const A = pts[0], B = pts[1];
    const x1 = A.x, y1 = A.y, x2 = B.x, y2 = B.y;
    const dx = fSub(x2, x1), dy = fSub(y2, y1);
    const pt = p => "(" + fmtF(p.x) + ", " + fmtF(p.y) + ")";
    const head = "Given points A" + pt(A) + " and B" + pt(B) + ".\n";
    if (/\bmidpoint\b/.test(s)) {
      const mx = fDiv(fAdd(x1, x2), F(2)), my = fDiv(fAdd(y1, y2), F(2));
      const plus = (a, b) => fmtF(a) + (b.n < 0 ? " − " + fmtF(fAbs(b)) : " + " + fmtF(b));
      return {
        text: head + "Midpoint formula: M = ((x₁ + x₂)/2, (y₁ + y₂)/2).\n" +
          "= ((" + plus(x1, x2) + ")/2, (" + plus(y1, y2) + ")/2)\n" +
          "Answer: midpoint = (" + fmtF(mx) + ", " + fmtF(my) + ").",
        related: []
      };
    }
    if (/\bdistance\b/.test(s)) {
      const dx2 = fMul(dx, dx), dy2 = fMul(dy, dy), d2 = fAdd(dx2, dy2);
      const sq = t => (t.n < 0 ? "(" + fmtF(t) + ")" : fmtF(t)) + "^2";
      const exact = sqrtFraction(d2);
      const dec = Math.sqrt(fNum(d2));
      const d2Txt = d2.d === 1 ? String(d2.n) : "(" + fracText(d2) + ")";
      let tail;
      if (exact) tail = "= √" + d2Txt + " = " + fmtF(exact) + ".\nAnswer: distance = " + fmtF(exact) + ".";
      else if (d2.d === 1) {
        const sd = sqrtDecompose(d2.n);
        const surd = (sd.k === 1 ? "" : sd.k) + "√" + sd.m;
        tail = "= √" + d2.n + " = " + surd + " ≈ " + fmt(dec) + ".\nAnswer: distance = " + surd + " ≈ " + fmt(dec) + ".";
      } else tail = "≈ " + fmt(dec) + ".\nAnswer: distance ≈ " + fmt(dec) + ".";
      return {
        text: head + "Distance formula: AB = √((x₂ − x₁)^2 + (y₂ − y₁)^2).\n" +
          "= √((" + fmtF(x2) + " − " + fmtF(x1) + ")^2 + (" + fmtF(y2) + " − " + fmtF(y1) + ")^2)\n" +
          "= √(" + sq(dx) + " + " + sq(dy) + ") = √(" + fracText(dx2) + " + " + fracText(dy2) + ")\n" + tail,
        related: []
      };
    }
    const wantsLine = /\bequation\s+of\s+(?:the\s+|a\s+)?(?:straight\s+)?line\b/.test(s) ||
      /^(?:find\s+|what\s+is\s+)?(?:the\s+)?line\s+(?:through|passing|joining)\b/.test(s);
    if (fIsZero(dx)) {
      if (wantsLine) {
        return { text: head + "Both points have the same x-coordinate (" + fmtF(x1) + "), so the line is vertical.\nAnswer: equation of the line is x = " + fmtF(x1) + ".", related: [] };
      }
      return { text: head + "Slope formula: m = (y₂ − y₁)/(x₂ − x₁).\nThe x-coordinates are equal, so x₂ − x₁ = 0 and division by zero is undefined.\nAnswer: slope is undefined (vertical line).", related: [] };
    }
    const m = fDiv(dy, dx);
    if (wantsLine) {
      const b = fSub(y1, fMul(m, x1));
      return {
        text: head + "Slope m = (y₂ − y₁)/(x₂ − x₁) = (" + fmtF(y2) + " − " + fmtF(y1) + ")/(" + fmtF(x2) + " − " + fmtF(x1) + ") = " + fmtF(m) + ".\n" +
          "Use y = mx + c and substitute point A: c = y₁ − m·x₁ = " + fmtF(y1) + " − (" + fmtF(m) + ")(" + fmtF(x1) + ") = " + fmtF(b) + ".\n" +
          "Answer: equation of the line is y = " + pText([b, m], "x") + ".",
        related: []
      };
    }
    return {
      text: head + "Slope formula: m = (y₂ − y₁)/(x₂ − x₁).\n" +
        "= (" + fmtF(y2) + " − " + fmtF(y1) + ")/(" + fmtF(x2) + " − " + fmtF(x1) + ") = " + fracText(dy) + "/" + fracText(dx) + "\n" +
        "Answer: slope = " + fmtF(m) + ".",
      related: []
    };
  }
  function tryStats(s) {
    const m = /\b(median|mode|range)\b/.exec(s);
    if (!m) return null;
    if (/\bof\s+(?:a\s+)?(?:triangle|function|graph)\b/.test(s)) return null;
    const idx = m.index + m[0].length;
    const rest = s.slice(idx).replace(/^(?:\s+of)?\s*(?:the\s+)?(?:data|numbers|values|observations|set)?\s*[:=]?\s*/i, "");
    if (/[=<>]/.test(rest)) return null;
    const nums = (rest.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    if (!nums.length) return null;
    const kind = m[1];
    const listTxt = nums.map(n => fmt(n)).join(", ");
    if (kind === "median") {
      const sorted = nums.slice().sort((a, b) => a - b);
      const n = sorted.length, mid = Math.floor(n / 2);
      const sortedTxt = sorted.map(x => fmt(x)).join(", ");
      if (n % 2) {
        const val = fmt(sorted[mid]);
        return { text: "Sorted values: " + sortedTxt + ".\nThere are " + n + " values (odd), so the median is the middle value: " + val + ".\nAnswer: median = " + val + ".", related: [] };
      }
      const sum = sorted[mid - 1] + sorted[mid];
      const val = sum / 2;
      const f = fracFromNumber(val);
      const valTxt = f.d === 1 ? fmt(val) : fracText(f) + " = " + fmt(val);
      return { text: "Sorted values: " + sortedTxt + ".\nThere are " + n + " values (even), so the median is the average of the two middle values: (" + fmt(sorted[mid - 1]) + " + " + fmt(sorted[mid]) + ") / 2 = " + valTxt + ".\nAnswer: median = " + valTxt + ".", related: [] };
    }
    if (kind === "mode") {
      const counts = new Map();
      for (const n of nums) counts.set(n, (counts.get(n) || 0) + 1);
      let max = 0;
      counts.forEach(c => { if (c > max) max = c; });
      if (max === 1) return { text: "Values: " + listTxt + ".\nEvery value appears once.\nAnswer: no mode.", related: [] };
      const modes = [];
      counts.forEach((c, n) => { if (c === max) modes.push(n); });
      modes.sort((a, b) => a - b);
      return {
        text: "Values: " + listTxt + ".\nThe highest frequency is " + max + ", for " + modes.map(n => fmt(n)).join(" and ") + ".\n" +
          "Answer: mode = " + modes.map(n => fmt(n)).join(", ") + (modes.length > 1 ? " (multiple modes)." : " (appears " + max + " times)."),
        related: []
      };
    }
    if (nums.length < 2) return null;
    const max = Math.max.apply(null, nums), min = Math.min.apply(null, nums);
    return { text: "Values: " + listTxt + ".\nLargest = " + fmt(max) + ", smallest = " + fmt(min) + ".\nAnswer: range = " + fmt(max) + " − " + fmt(min) + " = " + fmt(max - min) + ".", related: [] };
  }
  function apInfo(nums) {
    if (nums.length < 2) return null;
    const d = nums[1] - nums[0];
    for (let i = 2; i < nums.length; i++) if (Math.abs((nums[i] - nums[i - 1]) - d) > 1e-9) return null;
    return { a: nums[0], d: d };
  }
  function gpInfo(nums) {
    if (nums.length < 2 || nums[0] === 0) return null;
    const r = nums[1] / nums[0];
    if (!Number.isFinite(r)) return null;
    for (let i = 2; i < nums.length; i++) if (Math.abs(nums[i] / nums[i - 1] - r) > 1e-9) return null;
    return { a: nums[0], r: r };
  }
  function nextSequenceTerm(nums) {
    const list = nums.map(x => fmt(x)).join(", ");
    const ap = apInfo(nums);
    if (ap) {
      const last = nums[nums.length - 1], next = last + ap.d;
      return {
        value: next,
        steps: "Sequence: " + list + ".\nThe difference between consecutive terms is constant: d = " + fmt(ap.d) + " (arithmetic sequence).\n" +
          "Next term = " + fmt(last) + (ap.d >= 0 ? " + " : " − ") + fmt(Math.abs(ap.d)) + " = " + fmt(next) + "."
      };
    }
    const gp = gpInfo(nums);
    if (gp) {
      const last = nums[nums.length - 1], next = last * gp.r;
      return {
        value: next,
        steps: "Sequence: " + list + ".\nEach term is multiplied by r = " + fmt(gp.r) + " (geometric sequence).\n" +
          "Next term = " + fmt(last) + " × " + fmt(gp.r) + " = " + fmt(next) + "."
      };
    }
    let fib = nums.length >= 3;
    for (let i = 2; i < nums.length && fib; i++) if (Math.abs(nums[i] - (nums[i - 1] + nums[i - 2])) > 1e-9) fib = false;
    if (fib) {
      const next = nums[nums.length - 1] + nums[nums.length - 2];
      return {
        value: next,
        steps: "Sequence: " + list + ".\nEach term is the sum of the previous two terms.\n" +
          "Next term = " + fmt(nums[nums.length - 2]) + " + " + fmt(nums[nums.length - 1]) + " = " + fmt(next) + "."
      };
    }
    if (nums.length >= 4) {
      const d1 = [], d2 = [];
      for (let i = 1; i < nums.length; i++) d1.push(nums[i] - nums[i - 1]);
      for (let i = 1; i < d1.length; i++) d2.push(d1[i] - d1[i - 1]);
      if (d2.every(x => Math.abs(x - d2[0]) < 1e-9)) {
        const nextDiff = d1[d1.length - 1] + d2[0];
        const next = nums[nums.length - 1] + nextDiff;
        return {
          value: next,
          steps: "Sequence: " + list + ".\nFirst differences: " + d1.map(x => fmt(x)).join(", ") + ".\n" +
            "Second differences are constant (" + fmt(d2[0]) + "), so the pattern is quadratic.\n" +
            "Next difference = " + fmt(d1[d1.length - 1]) + " + " + fmt(d2[0]) + " = " + fmt(nextDiff) + ".\n" +
            "Next term = " + fmt(nums[nums.length - 1]) + " + " + fmt(nextDiff) + " = " + fmt(next) + "."
        };
      }
    }
    return null;
  }
  function trySequences(s) {
    let m = /\bnext\s+(?:number|term)\b([\s\S]*)$/i.exec(s);
    if (m) {
      const raw = m[1].replace(/[?.]+$/g, "");
      const nums = (raw.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
      if (nums.length < 3) return null;
      const next = nextSequenceTerm(nums);
      if (!next) return null;
      return { text: next.steps + "\nAnswer: next term = " + fmt(next.value) + ".", related: [] };
    }
    m = /(?:find\s+|what\s+is\s+)?(?:the\s+)?(?:(\d+)(?:st|nd|rd|th)\s+term|(nth|general)\s+term)\b([\s\S]*)$/i.exec(s);
    if (m) {
      const pos = m[1] ? Number(m[1]) : null;
      const nums = (m[3].match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
      if (nums.length < 2) return null;
      const ap = apInfo(nums), gp = gpInfo(nums);
      if (ap) {
        const dTxt = fmt(ap.d);
        if (pos != null) {
          const val = ap.a + (pos - 1) * ap.d;
          return {
            text: "Arithmetic sequence: first term a = " + fmt(ap.a) + ", common difference d = " + dTxt + ".\n" +
              "Formula: aₙ = a + (n − 1)d.\n" + pos + "th term = " + fmt(ap.a) + " + (" + pos + " − 1)(" + dTxt + ") = " + fmt(val) + ".\n" +
              "Answer: " + pos + "th term = " + fmt(val) + ".",
            related: []
          };
        }
        const c = ap.a - ap.d;
        let formula;
        if (Math.abs(ap.d) === 1) formula = (ap.d === 1 ? "n" : "−n") + (c === 0 ? "" : c > 0 ? " + " + fmt(c) : " − " + fmt(Math.abs(c)));
        else formula = dTxt + "n" + (c === 0 ? "" : c > 0 ? " + " + fmt(c) : " − " + fmt(Math.abs(c)));
        return {
          text: "Arithmetic sequence: first term a = " + fmt(ap.a) + ", common difference d = " + dTxt + ".\n" +
            "Formula: aₙ = a + (n − 1)d = " + fmt(ap.a) + " + (n − 1)(" + dTxt + ").\nAnswer: nth term = " + formula + ".",
          related: []
        };
      }
      if (gp) {
        if (pos != null) {
          const val = gp.a * Math.pow(gp.r, pos - 1);
          return {
            text: "Geometric sequence: first term a = " + fmt(gp.a) + ", common ratio r = " + fmt(gp.r) + ".\n" +
              "Formula: aₙ = a·r^(n − 1).\n" + pos + "th term = " + fmt(gp.a) + " × (" + fmt(gp.r) + ")^" + (pos - 1) + " = " + fmt(val) + ".\n" +
              "Answer: " + pos + "th term = " + fmt(val) + ".",
            related: []
          };
        }
        return {
          text: "Geometric sequence: first term a = " + fmt(gp.a) + ", common ratio r = " + fmt(gp.r) + ".\n" +
            "Answer: nth term = " + fmt(gp.a) + " × (" + fmt(gp.r) + ")^(n − 1).",
          related: []
        };
      }
      return null;
    }
    return null;
  }
  function probResult(fav, total, label) {
    const f = F(fav, total);
    const pct = fmt(fav / total * 100, 2) + "%";
    const dec = fmt(fNum(f));
    const simplified = f.n !== fav || f.d !== total ? " = " + fracText(f) : "";
    const exactDec = [1, 2, 4, 5, 8, 10, 20, 25, 50, 100].indexOf(f.d) >= 0;
    return {
      text: "Total outcomes = " + total + ". Favourable outcomes = " + fav + ".\n" +
        "Probability = favourable / total = " + fav + "/" + total + simplified + (exactDec ? " = " : " ≈ ") + dec + " (" + pct + ").\n" +
        "Answer: " + label + " = " + fracText(f) + ".",
      related: []
    };
  }
  function tryProbability(s) {
    if (!/\b(?:probability|chance)\b/.test(s)) return null;
    if (!/\b(?:coins?|die|dice|cards?|deck|balls?|marbles?|bag|box|urn)\b/.test(s)) return null;
    if (/\b(?:bag|box|urn)\b/.test(s) && /\b(?:balls?|marbles?)\b/.test(s)) {
      const colors = "red|blue|green|yellow|black|white|orange|purple|pink|brown";
      const counts = {};
      let total = 0;
      const countsRe = new RegExp("(\\d+)\\s+(" + colors + ")\\b", "g");
      let cm;
      while ((cm = countsRe.exec(s))) {
        const n = Number(cm[1]), c = cm[2];
        counts[c] = (counts[c] || 0) + n;
        total += n;
      }
      if (!total) return null;
      let tm = new RegExp("(?:drawing|draw|drawn|picking|picked|choosing|chosen|getting)\\s+(?:a\\s+|an\\s+)?(" + colors + ")\\b").exec(s);
      if (!tm) tm = new RegExp("(?:\\bis|\\bbe)\\s+(?:a\\s+)?(" + colors + ")\\b").exec(s);
      if (!tm) return null;
      const target = tm[1];
      if (!counts[target]) return null;
      const r = probResult(counts[target], total, "P(" + target + ")");
      return {
        text: "The bag has " + Object.keys(counts).map(c => counts[c] + " " + c).join(", ") + " (total " + total + ").\n" + r.text,
        related: []
      };
    }
    if (/\bcoins?\b/.test(s)) {
      if (/\b(?:two|2)\s+coins?\b/.test(s) || /\b(?:three|four|five|3|4|5)\s+(?:coins?|tosses?)\b/.test(s) || /\bthree\s+coins?\b|\bthree\s+tosses?\b/.test(s)) {
        if (!/\b(?:two|2)\s+coins?\b/.test(s) && !/\b2\s+coins?\b/.test(s)) return null;
        let fav = null, label = "";
        if (/\btwo heads\b|\b2 heads\b|\bboth heads\b/.test(s)) { fav = 1; label = "P(two heads)"; }
        else if (/\btwo tails\b|\b2 tails\b|\bboth tails\b/.test(s)) { fav = 1; label = "P(two tails)"; }
        else if (/\bat least one head\b/.test(s)) { fav = 3; label = "P(at least one head)"; }
        else if (/\bat least one tail\b/.test(s)) { fav = 3; label = "P(at least one tail)"; }
        else if (/\bsame\b|\bidentical\b/.test(s)) { fav = 2; label = "P(same face)"; }
        else if (/\b(?:exactly\s+)?one head\b|\b1 head\b/.test(s)) { fav = 2; label = "P(one head)"; }
        if (fav != null) {
          return { text: "Two coins are tossed. Outcomes: HH, HT, TH, TT (4 in total).\n" + probResult(fav, 4, label).text, related: [] };
        }
        return null;
      }
      if (/\b(?:heads?|tails?)\b/.test(s)) {
        const isTail = /\btails?\b/.test(s) && !/\bheads?\b/.test(s);
        const label = isTail ? "P(tail)" : "P(head)";
        return { text: "One coin has 2 possible outcomes: head or tail.\n" + probResult(1, 2, label).text, related: [] };
      }
      return null;
    }
    if (/\b(?:die|dice)\b/.test(s)) {
      if (/\b(?:three|four|five|3|4|5)\s+(?:dice|die)\b/.test(s)) return null;
      if (/\b(?:two|2)\s+(?:dice|die)\b/.test(s)) {
        let sumM = /\b(?:sum|total)\s*(?:of|=|is)?\s*(\d+)/.exec(s);
        const total = 36;
        if (sumM) {
          const target = Number(sumM[1]);
          let fav = 0;
          for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b === target) fav++;
          return { text: "Two dice have 6 × 6 = 36 equally likely outcomes.\nNumber of ordered pairs with sum " + target + " = " + fav + ".\n" + probResult(fav, total, "P(sum = " + target + ")").text, related: [] };
        }
        if (/\b(?:same|doublet|double|equal)\b/.test(s)) {
          return { text: "Two dice have 36 equally likely outcomes, and 6 are doublets (1,1) to (6,6).\n" + probResult(6, total, "P(same number)").text, related: [] };
        }
        return null;
      }
      let fav = null, label = "";
      let mm = /\b(?:rolling|roll|getting|get)\s+(?:a\s+|an\s+)?([1-6])\b/.exec(s);
      if (!mm) mm = /\b(?:a|an)\s+([1-6])\s+on\s+(?:a\s+)?die\b/.exec(s);
      if (mm) { fav = 1; label = "P(" + mm[1] + ")"; }
      else if (/\beven\b/.test(s)) { fav = 3; label = "P(even)"; }
      else if (/\bodd\b/.test(s)) { fav = 3; label = "P(odd)"; }
      else if (/\bprime\b/.test(s)) { fav = 3; label = "P(prime)"; }
      else if (/\bcomposite\b/.test(s)) { fav = 2; label = "P(composite)"; }
      else if ((mm = /\bmultiple\s+of\s+(\d+)\b/.exec(s))) { fav = Math.floor(6 / Number(mm[1])); label = "P(multiple of " + mm[1] + ")"; }
      else if ((mm = /\b(?:greater|more)\s+than\s+(\d+)\b/.exec(s))) { fav = Math.max(0, 6 - Number(mm[1])); label = "P(greater than " + mm[1] + ")"; }
      else if ((mm = /\bless\s+than\s+(\d+)\b/.exec(s))) { fav = Math.max(0, Math.min(6, Number(mm[1]) - 1)); label = "P(less than " + mm[1] + ")"; }
      else if ((mm = /\bat\s+least\s+(\d+)\b/.exec(s))) { fav = Math.max(0, Math.min(6, 7 - Number(mm[1]))); label = "P(at least " + mm[1] + ")"; }
      else if ((mm = /\bat\s+most\s+(\d+)\b/.exec(s))) { fav = Math.max(0, Math.min(6, Number(mm[1]))); label = "P(at most " + mm[1] + ")"; }
      if (fav == null || !label) return null;
      return { text: "A fair die has 6 equally likely outcomes (1 to 6).\n" + probResult(fav, 6, label).text, related: [] };
    }
    if (/\b(?:deck|cards?)\b/.test(s)) {
      if (/\b(?:two|three|2|3)\s+cards?\b|\bwithout\s+replacement\b|\btwo\s+draws?\b/.test(s)) return null;
      const ranks = [["face card", 12], ["ace", 4], ["king", 4], ["queen", 4], ["jack", 4],
        ["heart", 13], ["diamond", 13], ["club", 13], ["spade", 13], ["red", 26], ["black", 26]];
      for (const r of ranks) {
        const re = new RegExp("\\b" + r[0] + "s?\\b");
        if (re.test(s)) {
          return { text: "A standard deck has 52 cards.\n" + probResult(r[1], 52, "P(" + r[0] + ")").text, related: [] };
        }
      }
      return null;
    }
    return null;
  }
  function numNode(v) { return { type: "num", value: v }; }
  function numNodeVal(n) { return n && n.type === "num" && Number.isFinite(n.value) ? n.value : null; }
  function isNumNode(n, v) { return numNodeVal(n) === v; }
  function negAst(a) {
    a = simplify(a);
    if (a.type === "num") return numNode(-a.value);
    if (a.type === "unary" && a.op === "-") return a.arg;
    return { type: "unary", op: "-", arg: a };
  }
  function addAst(a, b) {
    a = simplify(a); b = simplify(b);
    if (isNumNode(a, 0)) return b;
    if (isNumNode(b, 0)) return a;
    if (b.type === "unary" && b.op === "-") return subAst(a, b.arg);
    if (a.type === "unary" && a.op === "-" && b.type === "unary" && b.op === "-") {
      return negAst(addAst(a.arg, b.arg));
    }
    return simplify({ type: "binary", op: "+", left: a, right: b });
  }
  function subAst(a, b) {
    a = simplify(a); b = simplify(b);
    if (isNumNode(b, 0)) return a;
    if (isNumNode(a, 0)) return negAst(b);
    if (b.type === "unary" && b.op === "-") return addAst(a, b.arg);
    return simplify({ type: "binary", op: "-", left: a, right: b });
  }
  function mulAst(a, b) {
    a = simplify(a); b = simplify(b);
    if (a.type === "unary" && a.op === "-") return negAst(mulAst(a.arg, b));
    if (b.type === "unary" && b.op === "-") return negAst(mulAst(a, b.arg));
    const av = numNodeVal(a), bv = numNodeVal(b);
    if (av === 0 || bv === 0) return numNode(0);
    if (isNumNode(a, 1)) return b;
    if (isNumNode(b, 1)) return a;
    if (av != null && bv != null) return numNode(av * bv);
    if (av != null && b.type === "binary" && b.op === "*" && numNodeVal(b.left) != null) {
      return mulAst(numNode(av * numNodeVal(b.left)), b.right);
    }
    if (bv != null && a.type === "binary" && a.op === "*" && numNodeVal(a.left) != null) {
      return mulAst(numNode(bv * numNodeVal(a.left)), a.right);
    }
    if (av != null && b.type === "binary" && b.op === "/" && numNodeVal(b.left) != null) {
      let num = av * numNodeVal(b.left), den = b.right;
      if (den.type === "binary" && den.op === "*" && numNodeVal(den.left) != null) {
        const dnum = numNodeVal(den.left);
        if (dnum !== 0) {
          const g = gcdNum(Math.abs(num), Math.abs(dnum));
          num /= g;
          const d2 = dnum / g;
          den = d2 === 1 ? den.right : { type: "binary", op: "*", left: numNode(d2), right: den.right };
        }
      } else if (numNodeVal(den) != null) {
        const dnum = numNodeVal(den);
        if (dnum !== 0) {
          const g = gcdNum(Math.abs(num), Math.abs(dnum));
          num /= g;
          den = numNode(dnum / g);
        }
      }
      if (isNumNode(den, 1)) return numNode(num);
      return simplify({ type: "binary", op: "/", left: numNode(num), right: den });
    }
    if (av == null && bv != null) return mulAst(b, a);
    return simplify({ type: "binary", op: "*", left: a, right: b });
  }
  function divByNum(ast, k) {
    if (!Number.isFinite(k) || k === 0) return null;
    ast = simplify(ast);
    let f;
    try { f = fracFromNumber(k); } catch (e) { return null; }
    /* ast / k  =  ast × (f.d / f.n) */
    let num = f.d, den = f.n;
    if (den < 0) { num = -num; den = -den; }
    let rest = ast, c = 1;
    if (ast.type === "binary" && ast.op === "*" && numNodeVal(ast.left) != null) {
      c = ast.left.value;
      rest = ast.right;
    } else if (ast.type === "num") {
      c = ast.value;
      rest = null;
    }
    num *= c;
    if (num === 0) return numNode(0);
    let sign = 1;
    if (rest && rest.type === "unary" && rest.op === "-") {
      sign = -1;
      rest = rest.arg;
    }
    const g = gcdNum(Math.abs(num), Math.abs(den)) || 1;
    let a = Math.abs(num) / g, b = den / g;
    if (num < 0) sign = -sign;
    let core;
    if (!rest) {
      if (b !== 1) return sign < 0 ? negAst({ type: "binary", op: "/", left: numNode(a), right: numNode(b) }) :
        { type: "binary", op: "/", left: numNode(a), right: numNode(b) };
      core = numNode(a);
    } else if (a === 1) {
      core = rest;
    } else {
      core = mulAst(numNode(a), rest);
    }
    if (rest) {
      if (b !== 1) core = { type: "binary", op: "/", left: core, right: numNode(b) };
      if (sign < 0) core = negAst(core);
    } else if (sign < 0) {
      core = negAst(core);
    }
    return core;
  }
  function linearSlope(ast, v) {
    if (!hasVar(ast, v)) return null;
    const lf = linearForm(ast, [v]);
    if (!lf || !lf.a || !lf.a[v]) return null;
    return fNum(lf.a[v]);
  }
  function derivAst(n, v) {
    if (!n) return null;
    switch (n.type) {
      case "num": case "const": return numNode(0);
      case "var": return numNode(n.name === v ? 1 : 0);
      case "unary": {
        if (n.op !== "-") return null;
        const d = derivAst(n.arg, v);
        return d ? negAst(d) : null;
      }
      case "binary": {
        if (n.op === "+" || n.op === "-") {
          const dl = derivAst(n.left, v), dr = derivAst(n.right, v);
          if (!dl || !dr) return null;
          return n.op === "+" ? addAst(dl, dr) : subAst(dl, dr);
        }
        if (n.op === "*") {
          const dl = derivAst(n.left, v), dr = derivAst(n.right, v);
          if (!dl || !dr) return null;
          const t1 = mulAst(dl, n.right), t2 = mulAst(n.left, dr);
          if (numNodeVal(t1) === 0) return t2;
          if (numNodeVal(t2) === 0) return t1;
          return addAst(t1, t2);
        }
        if (n.op === "/") {
          const dl = derivAst(n.left, v), dr = derivAst(n.right, v);
          if (!dl || !dr) return null;
          const top = subAst(mulAst(dl, n.right), mulAst(n.left, dr));
          return simplify({ type: "binary", op: "/", left: top, right: { type: "binary", op: "^", left: n.right, right: numNode(2) } });
        }
        if (n.op === "^") {
          if (!hasVar(n.right, v)) {
            const dl = derivAst(n.left, v);
            if (!dl) return null;
            if (numNodeVal(dl) === 0) return numNode(0);
            const expMinus = n.right.type === "num" ? numNode(n.right.value - 1) :
              subAst(n.right, numNode(1));
            return mulAst(mulAst(n.right, { type: "binary", op: "^", left: n.left, right: expMinus }), dl);
          }
          if (!hasVar(n.left, v)) {
            const dr = derivAst(n.right, v);
            if (!dr) return null;
            return mulAst(mulAst({ type: "binary", op: "^", left: n.left, right: n.right }, { type: "call", name: "ln", args: [n.left] }), dr);
          }
          return null;
        }
        return null;
      }
      case "call": {
        if (!n.args || n.args.length !== 1) return null;
        const u = n.args[0];
        const du = derivAst(u, v);
        if (!du) return null;
        if (numNodeVal(du) === 0) return numNode(0);
        let outer;
        switch (n.name) {
          case "sin": outer = { type: "call", name: "cos", args: [u] }; break;
          case "cos": outer = negAst({ type: "call", name: "sin", args: [u] }); break;
          case "tan": outer = { type: "binary", op: "/", left: numNode(1), right: { type: "binary", op: "^", left: { type: "call", name: "cos", args: [u] }, right: numNode(2) } }; break;
          case "exp": outer = { type: "call", name: "exp", args: [u] }; break;
          case "ln": outer = { type: "binary", op: "/", left: numNode(1), right: u }; break;
          case "sqrt": outer = { type: "binary", op: "/", left: numNode(1), right: mulAst(numNode(2), { type: "call", name: "sqrt", args: [u] }) }; break;
          default: return null;
        }
        return mulAst(outer, du);
      }
      default: return null;
    }
  }
  function integrateAst(ast, v) {
    ast = simplify(ast);
    if (!hasVar(ast, v)) {
      let c;
      try { c = evalAst(ast); } catch (e) { return null; }
      if (!Number.isFinite(c)) return null;
      return { ast: mulAst(numNode(c), { type: "var", name: v }), rules: ["∫ constant dx = constant × x"] };
    }
    if (ast.type === "unary" && ast.op === "-") {
      const r = integrateAst(ast.arg, v);
      return r ? { ast: negAst(r.ast), rules: r.rules } : null;
    }
    if (ast.type === "binary" && (ast.op === "+" || ast.op === "-")) {
      const l = integrateAst(ast.left, v), r = integrateAst(ast.right, v);
      if (!l || !r) return null;
      const combined = ast.op === "+" ? addAst(l.ast, r.ast) : subAst(l.ast, r.ast);
      return { ast: combined, rules: l.rules.concat(r.rules) };
    }
    if (ast.type === "binary" && ast.op === "*") {
      if (!hasVar(ast.left, v)) {
        const r = integrateAst(ast.right, v);
        if (r) return { ast: mulAst(ast.left, r.ast), rules: r.rules };
      }
      if (!hasVar(ast.right, v)) {
        const r = integrateAst(ast.left, v);
        if (r) return { ast: mulAst(ast.right, r.ast), rules: r.rules };
      }
      return null;
    }
    if (ast.type === "binary" && ast.op === "/") {
      if (!hasVar(ast.left, v) && ast.right.type === "var" && ast.right.name === v) {
        const lnAbs = { type: "call", name: "ln", args: [{ type: "call", name: "abs", args: [{ type: "var", name: v }] }] };
        return { ast: mulAst(ast.left, lnAbs), rules: ["∫ (constant)/x dx = constant × ln|x|"] };
      }
      if (!hasVar(ast.left, v) && ast.right.type === "binary" && ast.right.op === "^" &&
          ast.right.left.type === "var" && ast.right.left.name === v && !hasVar(ast.right.right, v)) {
        let n;
        try { n = evalAst(ast.right.right); } catch (e) { n = null; }
        if (n != null && Number.isFinite(n)) {
          const lnAbs = { type: "call", name: "ln", args: [{ type: "call", name: "abs", args: [{ type: "var", name: v }] }] };
          if (Math.abs(n - 1) < 1e-12) {
            return { ast: mulAst(ast.left, lnAbs), rules: ["∫ (constant)/x dx = constant × ln|x|"] };
          }
          const newExp = numNode(1 - n);
          const res = divByNum(mulAst(ast.left, { type: "binary", op: "^", left: ast.right.left, right: newExp }), 1 - n);
          if (res) return { ast: res, rules: ["∫ x^(−n) dx = x^(1−n)/(1−n) (n ≠ 1); ∫ x^(−1) dx = ln|x|"] };
        }
      }
      return null;
    }
    if (ast.type === "binary" && ast.op === "^") {
      if (!hasVar(ast.right, v)) {
        const slope = linearSlope(ast.left, v);
        if (slope) {
          let expVal;
          try { expVal = evalAst(ast.right); } catch (e) { expVal = null; }
          if (expVal != null && Number.isFinite(expVal)) {
            if (Math.abs(expVal + 1) < 1e-12) {
              const lnAbs = { type: "call", name: "ln", args: [{ type: "call", name: "abs", args: [ast.left] }] };
              const res = divByNum(lnAbs, slope);
              if (res) return { ast: res, rules: ["∫ u^(−1) du = ln|u| (divide by du/dx)"] };
            } else {
              const powered = { type: "binary", op: "^", left: ast.left, right: numNode(expVal + 1) };
              const res = divByNum(powered, slope * (expVal + 1));
              if (res) return { ast: res, rules: ["∫ u^n du = u^(n+1)/(n+1) (n ≠ −1); divide by du/dx when u is linear"] };
            }
          }
        }
      }
      if (!hasVar(ast.left, v)) {
        const slope = linearSlope(ast.right, v);
        if (slope) {
          if (ast.left.type === "const" && ast.left.name === "e") {
            const res = divByNum(ast, slope);
            if (res) return { ast: res, rules: ["∫ e^(u) dx = e^(u) / (du/dx)"] };
          }
          let bval;
          try { bval = evalAst(ast.left); } catch (e) { bval = null; }
          if (bval != null && bval > 0 && Math.abs(bval - 1) > 1e-12) {
            const res = divByNum(ast, slope * Math.log(bval));
            if (res) return { ast: res, rules: ["∫ a^(u) dx = a^(u) / (ln(a) · du/dx)"] };
          }
        }
      }
      return null;
    }
    if (ast.type === "call" && ast.args.length === 1) {
      const u = ast.args[0];
      const slope = linearSlope(u, v);
      if (!slope) return null;
      if (ast.name === "sin") {
        const res = divByNum(negAst({ type: "call", name: "cos", args: [u] }), slope);
        if (res) return { ast: res, rules: ["∫ sin(u) dx = −cos(u) / (du/dx)"] };
      }
      if (ast.name === "cos") {
        const res = divByNum({ type: "call", name: "sin", args: [u] }, slope);
        if (res) return { ast: res, rules: ["∫ cos(u) dx = sin(u) / (du/dx)"] };
      }
      if (ast.name === "exp") {
        const res = divByNum({ type: "call", name: "exp", args: [u] }, slope);
        if (res) return { ast: res, rules: ["∫ e^(u) dx = e^(u) / (du/dx)"] };
      }
      if (ast.name === "sqrt" && u.type === "var" && u.name === v) {
        const threeHalves = {
          type: "binary", op: "/", left: numNode(3), right: numNode(2)
        };
        const res = {
          type: "binary", op: "*",
          left: { type: "binary", op: "/", left: numNode(2), right: numNode(3) },
          right: { type: "binary", op: "^", left: u, right: threeHalves }
        };
        return { ast: res, rules: ["∫ √x dx = (2/3)x^(3/2)"] };
      }
      return null;
    }
    return null;
  }
  function tryCalculus(s) {
    let m = /^(?:find\s+|calculate\s+|what is\s+)?(?:the\s+)?(?:derivative|differentiate|differentiation)(?:\s+of)?\s+(.+)$/.exec(s);
    let isIntegral = false;
    if (!m) {
      m = /^(?:find\s+|calculate\s+|what is\s+)?(?:the\s+)?(?:integral|integrate|antiderivative)(?:\s+of)?\s+(.+)$/.exec(s);
      isIntegral = !!m;
    }
    if (!m) {
      m = /^d\s*\/\s*d([a-z])\s+(.+)$/.exec(s);
      if (m) m = [m[0], m[2]];
    }
    if (!m) return null;
    let body = m[1].replace(/^(?:of|with respect to\s+[a-z])\s+/i, "").replace(/\s+d[a-z]\s*$/i, "").replace(/[?.]+$/g, "").trim();
    if (/^[a-z]\s*[:=]/.test(body)) body = body.replace(/^[a-z]\s*[:=]\s*/, "");
    let ast;
    try { ast = parseExpression(body); } catch (e) { return null; }
    const vars = Array.from(varsIn(ast));
    if (vars.length > 1) return null;
    const v = vars.length ? vars[0] : "x";
    const poly = polyFromAst(ast, v);
    if (poly) {
      if (!isIntegral) {
        if (pDegree(poly) === 0) return { text: "Derivative of a constant " + pText(poly, v) + " with respect to " + v + " is 0.", related: [] };
        const d = [];
        for (let i = 1; i < poly.length; i++) d.push(fMul(F(i), poly[i]));
        const out = pTrim(d);
        return { text: "Derivative of " + pText(poly, v) + " with respect to " + v + ":\n" +
          "Use the power rule d/d" + v + "(" + v + "^n) = n·" + v + "^(n−1).\n" +
          "Answer: " + pText(out, v) + ".", related: [] };
      }
      const out = [F(0)];
      for (let i = 0; i < poly.length; i++) out.push(fDiv(poly[i], F(i + 1)));
      const res = pTrim(out);
      return { text: "Integral of " + pText(poly, v) + " with respect to " + v + ":\n" +
        "Use the power rule ∫" + v + "^n d" + v + " = " + v + "^(n+1)/(n+1).\n" +
        "Answer: " + pText(res, v) + " + C.", related: [] };
    }
    const shown = astText(ast);
    if (!isIntegral) {
      const d = derivAst(ast, v);
      if (!d) return null;
      return {
        text: "Derivative of " + shown + " with respect to " + v + ":\n" +
          "Differentiate term by term using the power, product, quotient and chain rules.\n" +
          "Answer: " + astText(simplify(d)) + ".",
        related: []
      };
    }
    const integ = integrateAst(ast, v);
    if (!integ) return null;
    const rules = Array.from(new Set(integ.rules || []));
    return {
      text: "Integral of " + shown + " with respect to " + v + ":\n" +
        (rules.length ? rules.map(x => "• " + x).join("\n") + "\n" : "") +
        "Answer: " + astText(simplify(integ.ast)) + " + C.",
      related: []
    };
  }

  /* ---------- solve ---------- */
  function solve(input) {
    const raw = clean(input).replace(/[?!.]+$/g, "").trim();
    if (!raw) return null;
    const s = normalizeMath(raw);
    let r = tryEquation(s);
    if (r) return r;
    r = tryAlgebraCommand(s);
    if (r) return r;
    r = tryCalculus(s);
    if (r) return r;
    r = tryCounting(s);
    if (r) return r;
    r = tryCoordinate(s);
    if (r) return r;
    r = tryStats(s);
    if (r) return r;
    r = trySequences(s);
    if (r) return r;
    r = tryProbability(s);
    if (r) return r;
    r = tryExpression(s);
    if (r) return r;
    return null;
  }

  window.TUTOR_MATH = {
    solve: solve,
    _internal: {
      parseExpression: parseExpression, evalAst: evalAst, evalExact: evalExact,
      astText: astText, polyFromAst: polyFromAst, ratFromAst: ratFromAst,
      pText: pText, numericRoots: numericRoots, realNumericRoots: realNumericRoots,
      fracText: fracText, fmt: fmt, solvePolynomial: solvePolynomial,
      solveSystem: solveSystem, solveInequality: solveInequality, solveOneEquation: solveOneEquation,
      linearForm: linearForm, normalizeMath: normalizeMath, splitRelation: splitRelation,
      solveForVariable: solveForVariable, tryExpression: tryExpression, tryEquation: tryEquation,
      realRootsOfPoly: realRootsOfPoly, multiPolyFromAst: multiPolyFromAst, multiPolyText: multiPolyText
    }
  };
})();
