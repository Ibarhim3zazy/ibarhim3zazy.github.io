/* Calculator arithmetic without eval. Percent works like a pocket calculator: 200+10% = 220, 200×10% = 20. */
(function (root) {
  const OPS = '+-×÷';

  /** Strips a trailing operator so the live preview works while the user is typing. */
  function clean(expr) {
    return String(expr || '').replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[,\s]/g, '')
      .replace(/−/g, '-').replace(/\*/g, '×').replace(/\//g, '÷').replace(/[+\-×÷.]+$/, '');
  }

  /** Returns a number, or null when the expression is invalid or divides by zero. */
  function evaluate(expr) {
    const s = clean(expr);
    if (!s) return null;
    let i = 0;

    function factor() {
      let sign = 1;
      while (s[i] === '-') { sign = -sign; i++; }
      const m = /^(?:\d+\.?\d*|\.\d+)/.exec(s.slice(i));
      if (!m) throw 0;
      i += m[0].length;
      const raw = sign * parseFloat(m[0]);
      if (s[i] === '%') { i++; return { v: raw / 100, pct: raw }; }
      return { v: raw, pct: null };
    }
    function term() {
      const first = factor();
      let v = first.v, single = true;
      while (s[i] === '×' || s[i] === '÷') {
        const op = s[i++];
        const f = factor();
        single = false;
        if (op === '×') v *= f.v;
        else { if (f.v === 0) throw 0; v /= f.v; }
      }
      return { v, pct: single ? first.pct : null };
    }
    try {
      let acc = term().v;
      while (s[i] === '+' || s[i] === '-') {
        const op = s[i++];
        const t = term();
        const delta = t.pct !== null ? acc * t.pct / 100 : t.v;
        acc = op === '+' ? acc + delta : acc - delta;
      }
      if (i !== s.length || !isFinite(acc)) return null;
      return Math.round(acc * 1e6) / 1e6;
    } catch (e) {
      return null;
    }
  }

  /** Applies one key press to the expression, refusing input that can't become valid. */
  function press(expr, key) {
    const e = String(expr || '');
    const last = e.slice(-1);
    if (key === '⌫') return e.slice(0, -1);
    if (OPS.includes(key)) {
      if (!e) return key === '-' ? '-' : '';
      if (e === '-') return e;
      return (OPS.includes(last) ? e.slice(0, -1) : e) + key;
    }
    if (e.length >= 40) return e;
    if (key === '%') return /[\d.]$/.test(e) ? e + '%' : e;
    if (last === '%') return e;
    if (key === '.') {
      const cur = e.split(/[+\-×÷]/).pop();
      if (cur.includes('.')) return e;
      return e + (cur ? '.' : '0.');
    }
    return e + key;
  }

  root.Calc = { evaluate, press, isExpression: s => /[+×÷*/%]|\d\s*[-−]/.test(String(s || '')) };
})(typeof window !== 'undefined' ? window : globalThis);
