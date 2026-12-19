/* Money and date rules. Amounts are integers in minor units (piastres). Dates are 'YYYY-MM-DD' local strings. */
(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const ymd = (y, m, d) => {
    const dt = new Date(y, m - 1, d, 12);
    return dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
  };
  const parts = s => s.split('-').map(Number);
  const today = () => { const d = new Date(); return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
  const addDays = (s, n) => { const [y, m, d] = parts(s); return ymd(y, m, d + n); };
  const daysBetween = (a, b) => {
    const [y1, m1, d1] = parts(a), [y2, m2, d2] = parts(b);
    return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 864e5);
  };
  const monthKey = s => s.slice(0, 7);
  const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); return ymd(y, m + n, 1).slice(0, 7); };
  const dayInMonth = (ym, day) => {
    const [y, m] = ym.split('-').map(Number);
    return ymd(y, m, Math.min(Number(day) || 1, new Date(y, m, 0).getDate()));
  };
  const monthsApart = (a, b) => {
    const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number);
    return (y2 - y1) * 12 + m2 - m1;
  };
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  /** The financial month containing `date`; a month starts on `startDay` (1–28). */
  function periodOf(date, startDay) {
    const sd = Math.min(Math.max(startDay || 1, 1), 28);
    let [y, m, d] = parts(date);
    if (d < sd) { m -= 1; if (m < 1) { m = 12; y -= 1; } }
    return { start: ymd(y, m, sd), end: ymd(y, m + 1, sd), startDay: sd };
  }
  const shiftPeriod = (p, n) => {
    const [y, m] = parts(p.start);
    return { start: ymd(y, m + n, p.startDay), end: ymd(y, m + n + 1, p.startDay), startDay: p.startDay };
  };
  const inPeriod = (date, p) => date >= p.start && date < p.end;

  function periodLabel(p) {
    const [y, m] = parts(p.start);
    if (p.startDay === 1) return MONTHS[m - 1] + ' ' + y;
    const [, m2, d2] = parts(addDays(p.end, -1));
    return p.startDay + ' ' + MONTHS[m - 1] + ' – ' + d2 + ' ' + MONTHS[m2 - 1];
  }
  const shortMonth = p => MONTHS[parts(addDays(p.end, -1))[1] - 1];

  function dateLabel(s, t) {
    t = t || today();
    if (s === t) return 'النهارده';
    if (s === addDays(t, -1)) return 'امبارح';
    const [y, m, d] = parts(s);
    return d + ' ' + MONTHS[m - 1] + (y !== parts(t)[0] ? ' ' + y : '');
  }

  const sum = (arr, f) => arr.reduce((a, x) => a + (Number(f ? f(x) : x) || 0), 0);

  function accountBalance(acc, txs, fundMoves) {
    let b = Number(acc.opening) || 0;
    for (const t of txs) {
      if (t.kind === 'income' && t.accountId === acc.id) b += t.amount;
      else if (t.kind === 'expense' && t.accountId === acc.id) b -= t.amount;
      else if ((t.kind === 'debt' || t.kind === 'amana') && t.accountId === acc.id) b += t.flow === 'in' ? t.amount : -t.amount;
      else if (t.kind === 'transfer') {
        if (t.accountId === acc.id) b -= t.amount;
        if (t.toAccountId === acc.id) b += t.amount;
      }
    }
    for (const f of fundMoves || []) if (f.accountId === acc.id) b -= f.amount;
    return b;
  }

  /**
   * How often something repeats. Monthly is the default and the old form: { day } on every month.
   *   month: { every: N months, day, anchor: a date in the first month }
   *   week:  { wdays: [0..6] (0 = Sunday), every: N weeks, anchor: the week it starts }
   *   days:  { every: N days, anchor: the first day }
   */
  function schedOf(x) {
    const freq = x.freq === 'week' || x.freq === 'days' ? x.freq : 'month';
    const every = Math.max(1, Number(x.every) || 1);
    const wdays = (x.wdays || []).map(Number).filter(d => d >= 0 && d <= 6);
    return { freq, every, day: Number(x.day || x.dueDay) || 1, wdays: freq === 'week' && !wdays.length ? [0] : wdays, anchor: x.anchor || null };
  }
  /* Plain monthly (every month, no other rule) keeps the original month-based bookkeeping. */
  const isPlainMonthly = x => { const s = schedOf(x); return s.freq === 'month' && s.every === 1; };
  const weekday = s => { const [y, m, d] = parts(s); return new Date(y, m - 1, d, 12).getDay(); };

  /** Does the schedule fall on this date? */
  function onSchedule(s, date) {
    if (s.freq === 'days') return !!s.anchor && date >= s.anchor && daysBetween(s.anchor, date) % s.every === 0;
    if (s.freq === 'week') {
      if (!s.wdays.includes(weekday(date))) return false;
      if (s.every === 1 || !s.anchor) return !s.anchor || date >= s.anchor;
      if (date < s.anchor) return false;
      const weekStart = addDays(s.anchor, -weekday(s.anchor));
      return Math.floor(daysBetween(weekStart, date) / 7) % s.every === 0;
    }
    if (dayInMonth(monthKey(date), s.day) !== date) return false;
    if (!s.anchor) return true;
    const gap = monthsApart(monthKey(s.anchor), monthKey(date));
    return gap >= 0 && gap % s.every === 0;
  }
  /** First date on the schedule on or after `date`. */
  function nextOn(s, date) {
    if (s.freq === 'month') {
      let m = monthKey(date);
      for (let g = 0; g < 1300; g++, m = shiftMonth(m, 1)) {
        const d = dayInMonth(m, s.day);
        if (d >= date && onSchedule(s, d)) return d;
      }
      return null;
    }
    if (s.freq === 'days' && s.anchor) {
      if (date <= s.anchor) return s.anchor;
      const k = Math.ceil(daysBetween(s.anchor, date) / s.every);
      return addDays(s.anchor, k * s.every);
    }
    let d = date;
    for (let g = 0; g < 7 * 60; g++, d = addDays(d, 1)) if (onSchedule(s, d)) return d;
    return null;
  }
  const afterOn = (s, date) => nextOn(s, addDays(date, 1));

  /** Earliest unpaid instalment of a commitment, or null when finished. */
  function commitmentNext(c, t) {
    t = t || today();
    if (!isPlainMonthly(c)) return commitmentNextSched(c, t);
    const start = c.startMonth || monthKey(t);
    const total = Number(c.totalCount) || 0;
    /* prePaid only exists on commitments saved by older versions. */
    const end = total ? shiftMonth(start, total - (Number(c.prePaid) || 0) - 1) : null;
    /* Months before the commitment was added to the app count as already settled. */
    let month = c.fromMonth && c.fromMonth > start ? c.fromMonth : start;
    const paid = new Set((c.paidLog || []).map(x => x.month));
    for (let guard = 0; guard < 1200 && paid.has(month); guard++) month = shiftMonth(month, 1);
    if (end && month > end) return null;
    const date = dayInMonth(month, c.dueDay);
    const days = daysBetween(t, date);
    const left = end ? monthsApart(month, end) + 1 - [...paid].filter(p => p > month && p <= end).length : null;
    return { month, date, days, left, status: days < 0 ? 'overdue' : days <= 3 ? 'soon' : 'later' };
  }

  /* Where a non-monthly commitment's schedule starts: its start date, or the first of its start month. */
  const commitAnchor = c => c.startDate || (c.startMonth ? c.startMonth + '-01' : null);
  const commitSched = c => schedOf({ ...c, day: c.dueDay, anchor: commitAnchor(c) });

  /* The same answer as commitmentNext, for weekly, every-few-days and every-few-months commitments.
     Each instalment is keyed by its date; ones before the commitment was added count as settled. */
  function commitmentNextSched(c, t) {
    const s = commitSched(c);
    const total = Number(c.totalCount) || 0;
    const paid = new Set((c.paidLog || []).map(x => x.month));
    const from = c.fromDate || null;
    let d = nextOn(s, s.anchor || from || t), k = 0;
    for (let g = 0; g < 5000; g++) {
      if (!d || (total && k >= total)) return null;
      if ((from && d < from) || paid.has(d)) { d = afterOn(s, d); k++; continue; }
      break;
    }
    const days = daysBetween(t, d);
    const left = total ? total - k - [...paid].filter(p => p > d).length : null;
    return { month: d, date: d, days, left, status: days < 0 ? 'overdue' : days <= 3 ? 'soon' : 'later' };
  }

  /** Every unpaid instalment due on or before `until` (a weekly one can have several in a month). */
  function commitmentDueUntil(c, until, t) {
    const n = commitmentNext(c, t);
    if (!n || n.date > until) return [];
    if (isPlainMonthly(c)) return [n.date];
    const s = commitSched(c), paid = new Set((c.paidLog || []).map(x => x.month));
    const out = [];
    let d = n.date, left = n.left;
    for (let g = 0; g < 400 && d && d <= until && (left === null || left > 0); g++) {
      if (!paid.has(d)) { out.push(d); if (left !== null) left--; }
      d = afterOn(s, d);
    }
    return out;
  }

  /** About how much a schedule costs per month, to add commitments of different rhythms together. */
  function perMonth(x, amount) {
    const s = schedOf(x);
    const times = s.freq === 'week' ? s.wdays.length * 52 / 12 / s.every : s.freq === 'days' ? 30.44 / s.every : 1 / s.every;
    /* Rounded to whole pounds: it is an estimate for weekly and every-few-days ones. */
    return Math.round((Number(amount) || 0) * times / 100) * 100;
  }

  /** A gameya's turns to receive the pot: one per share, sorted. Older records keep a single `turn`. */
  function gameyaTurns(c) {
    const total = Number(c.totalCount) || 0;
    const raw = Array.isArray(c.turns) && c.turns.length ? c.turns : [c.turn];
    const parts = Array.isArray(c.parts) ? c.parts : [];
    const seen = new Set(), out = [];
    /* Each turn can be a whole share or part of one: half, a quarter, three quarters. */
    raw.forEach((t, i) => { const n = Number(t); if (n >= 1 && n <= total && !seen.has(n)) { seen.add(n); out.push({ turn: n, part: Number(parts[i]) > 0 ? Number(parts[i]) : 1 }); } });
    return out.sort((a, b) => a.turn - b.turn);
  }
  /** The pot of a gameya (rotating savings group). With more than one share there's one pot per turn: this returns the
      next one still to receive (or the last one), with every turn in `all`. Money received fills the turns in order. */
  function gameyaPayout(c, t) {
    t = t || today();
    const total = Number(c.totalCount) || 0;
    if (c.kind !== 'gameya' || !total || !c.startMonth) return null;
    const turns = gameyaTurns(c);
    if (!turns.length) return null;
    const shares = sum(turns, x => x.part);
    const per = Number(c.share) || Math.round((Number(c.amount) || 0) / shares);
    let pool = c.payoutTx ? per * total * shares : sum(c.payouts || [], p => p.amount);
    const all = turns.map(({ turn, part }, i) => {
      const pot = Math.round(per * total * part);
      const month = shiftMonth(c.startMonth, turn - 1);
      const date = dayInMonth(month, c.dueDay);
      const days = daysBetween(t, date);
      /* Turns before the gameya was added to the app were received before; they don't take any recorded money. */
      const past = !!(c.fromMonth && month < c.fromMonth);
      const got = past ? 0 : Math.min(pot, pool);
      pool -= got;
      const left = past ? 0 : pot - got;
      let status = days < 0 ? 'overdue' : days <= 3 ? 'soon' : 'later';
      if (past) status = 'past';
      else if (got && !left) status = 'received';
      else if (got) status = 'partial';
      return { turn, part, index: i + 1, month, date, days, amount: pot, got, left, status };
    });
    const live = all.filter(x => x.status !== 'past');
    const cur = live.find(x => x.left > 0) || live[live.length - 1] || all[all.length - 1];
    return { ...cur, count: turns.length, shares, per, all, totalLeft: sum(live, x => x.left) };
  }

  const monthLabel = ym => { const [y, m] = ym.split('-').map(Number); return MONTHS[m - 1] + ' ' + y; };

  /** Splits a restaurant bill. Service applies to the subtotal, tax to subtotal + service (the Egyptian bill format). */
  function computeOuting(o) {
    const people = o.people || [];
    const raw = Object.fromEntries(people.map(p => [p.id, 0]));
    let sub = 0;
    for (const it of o.items || []) {
      const line = (Number(it.price) || 0) * (Number(it.qty) || 1);
      sub += line;
      const on = (it.people && it.people.length ? it.people : people.map(p => p.id)).filter(id => id in raw);
      if (!on.length) continue;
      for (const id of on) raw[id] += line / on.length;
    }
    const svc = (Number(o.servicePct) || 0) / 100, tax = (Number(o.taxPct) || 0) / 100;
    const factor = (1 + svc) * (1 + tax);
    const service = Math.round(sub * svc);
    const taxAmt = Math.round((sub + service) * tax);
    const total = sub + service + taxAmt;

    const exact = people.map(p => ({ id: p.id, v: raw[p.id] * factor }));
    const shares = Object.fromEntries(exact.map(e => [e.id, Math.floor(e.v)]));
    let left = total - sum(Object.values(shares));
    const byFrac = [...exact].sort((a, b) => (b.v % 1) - (a.v % 1));
    for (let i = 0; left > 0 && byFrac.length; i = (i + 1) % byFrac.length, left--) shares[byFrac[i].id]++;
    return { sub, service, tax: taxAmt, total, shares };
  }

  /** Dates a recurring transaction still has to post up to today, and the month to continue from afterwards. */
  function recurringDue(r, t) {
    t = t || today();
    /* Rules with their own schedule (or a stored next date) walk the schedule; plain monthly ones walk months. */
    if (r.nextDate || !isPlainMonthly(r)) {
      const s = schedOf(r);
      let d = r.nextDate || nextOn(s, r.nextMonth ? r.nextMonth + '-01' : (s.anchor || t));
      const dates = [];
      for (let g = 0; g < 400 && d && d <= t; g++) { dates.push(d); d = afterOn(s, d); }
      return { dates, nextDate: d, nextMonth: d ? d.slice(0, 7) : null };
    }
    const dates = [];
    let month = r.nextMonth || monthKey(t);
    for (let guard = 0; guard < 24; guard++) {
      const d = dayInMonth(month, r.day);
      if (d > t) break;
      dates.push(d);
      month = shiftMonth(month, 1);
    }
    return { dates, nextMonth: month, nextDate: dayInMonth(month, r.day) };
  }

  /** What is still unpaid on a loan, optionally as it stood at the end of `date`. */
  function debtRemaining(d, date) {
    const pays = (d.payments || []).filter(p => !date || p.date <= date);
    return (Number(d.amount) || 0) - sum(pays, p => p.amount);
  }

  /** How much of a debt or an amana one move carried. Moves from 5.16 (no amt) took everything left at the time. */
  function moveAmt(m, r) {
    if (m.amt !== undefined) return m.amt;
    const had = new Set(m.paid || []);
    return Math.max(0, (Number(r.amount) || 0) - sum((r.payments || r.returns || []).filter(p => had.has(p.id || p.date + ':' + p.amount)), p => p.amount));
  }
  /** Where the money of one or more debts/amanat of the same person sits: [[accountId or null, amount], ...] adding up to what's
      left. What was repaid comes off the account it was paid from; paid from elsewhere, it frees the money where it was. */
  function placesOf(recs, date) {
    const d = new Map(), add = (id, n) => d.set(id || '', (d.get(id || '') || 0) + n), till = x => !date || x.date <= date;
    const list = [].concat(recs);
    list.forEach(r => add(r.accountId, Number(r.amount) || 0));
    list.forEach(r => (r.moves || []).filter(till).forEach(m => { const n = moveAmt(m, r); add(m.from, -n); add(m.to, n); }));
    list.forEach(r => (r.payments || r.returns || []).filter(till).forEach(p => add(p.at || p.accountId, -p.amount)));
    let short = 0;
    d.forEach((n, id) => { if (n < 0) { short -= n; d.set(id, 0); } });
    d.forEach((n, id) => { const t = Math.min(n, short); short -= t; d.set(id, n - t); });
    return [...d].filter(x => x[1] > 0).map(([id, n]) => [id || null, n]);
  }
  /** The same places shared out over the records (given oldest first): each keeps its own place as far as the money is really
      still there, so a return counted on one amana but paid from another's account doesn't leave the two disagreeing. */
  function partsOf(recs, date) {
    const room = new Map(placesOf(recs, date).map(([id, n]) => [id, n]));
    const out = new Map(recs.map(r => [r, new Map()])), need = new Map();
    const give = (r, id, n) => { if (n <= 0) return; out.get(r).set(id, (out.get(r).get(id) || 0) + n); room.set(id, room.get(id) - n); need.set(r, need.get(r) - n); };
    recs.forEach(r => {
      const own = placesOf(r, date);
      need.set(r, sum(own, x => x[1]));
      own.forEach(([id, n]) => give(r, id, Math.min(n, room.get(id) || 0)));
    });
    recs.forEach(r => [...room.keys()].forEach(id => give(r, id, Math.min(need.get(r), room.get(id)))));
    return new Map([...out].map(([r, m]) => [r, [...m]]));
  }
  /** The account holding most of it. */
  const placeOf = (r, date) => placesOf(r, date).reduce((a, b) => (b[1] > a[1] ? b : a), [null, 0])[0];

  /** Everything owned at the end of `date`: accounts, money in savings funds, and loans given minus loans taken. */
  function netWorth(accounts, txs, moves, date, debts, amanat) {
    const tx = txs.filter(x => x.date <= date), mv = (moves || []).filter(x => !x.date || x.date <= date);
    /* A loan from your own savings fund moves money between your own pockets, so it doesn't change what you own. */
    const loans = sum((debts || []).filter(d => d.date <= date && !d.fundId), d => (d.dir === 'lent' ? 1 : -1) * debtRemaining(d, date));
    /* Money held for someone else (amana) sits in the account but is theirs. */
    const ids = new Set(accounts.map(a => a.id));
    /* Mine left with someone else (dir 'given') left the account but is still mine. */
    const leftOf = a => Math.max(0, a.amount - sum((a.returns || []).filter(r => r.date <= date), r => r.amount));
    const then = (amanat || []).filter(a => a.date <= date), by = new Map();
    then.filter(a => a.dir !== 'given').forEach(a => { const k = a.person || ''; if (!by.has(k)) by.set(k, []); by.get(k).push(a); });
    const held = sum([...by.values()], l => sum(placesOf(l, date).filter(x => ids.has(x[0])), x => x[1]));
    const given = sum(then.filter(a => a.dir === 'given' && ids.has(a.accountId)), leftOf);
    return sum(accounts, a => accountBalance(a, tx, mv)) + sum(mv, m => m.amount) + loans - held + given;
  }

  const tagsIn = note => (String(note || '').match(/#[\p{L}\p{N}_]+/gu) || []);

  root.Logic = {
    ymd, today, addDays, daysBetween, monthKey, shiftMonth, MONTHS, periodOf, shiftPeriod, inPeriod,
    periodLabel, shortMonth, dateLabel, sum, accountBalance, commitmentNext, computeOuting,
    dayInMonth, recurringDue, netWorth, tagsIn, gameyaPayout, gameyaTurns, monthLabel, debtRemaining, placeOf, placesOf, partsOf, moveAmt,
    schedOf, isPlainMonthly, onSchedule, nextOn, afterOn, commitmentDueUntil, perMonth, weekday
  };
})(typeof window !== 'undefined' ? window : globalThis);
