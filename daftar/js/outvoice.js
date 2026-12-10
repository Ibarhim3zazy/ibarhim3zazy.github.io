/* Understanding an outing told by voice, offline: who went, what they had and for how much, who paid the bill,
   from which account, and who owes whom. Pure functions; anything it can't tell is left null so the app asks. */
(function (root) {
  const P = root.Parse;
  const N = s => P.norm(s);

  const STOP = new Set(['انا', 'احنا', 'هو', 'هي', 'هم', 'اللي', 'الي', 'كان', 'كانت', 'كنا', 'كانوا', 'مع', 'و', 'في', 'من', 'على', 'علي', 'عند',
    'ل', 'ب', 'عشان', 'علشان', 'بعد', 'بعدين', 'وبعدين', 'قبل', 'كل', 'واحد', 'واحده', 'الواحده', 'للواحده', 'لكل', 'بتاع', 'بتاعه', 'بتاعت', 'كمان',
    'وكمان', 'برضه', 'بردو', 'بس', 'خالص', 'يعني', 'ده', 'دي', 'دا', 'دول', 'النهارده', 'امبارح', 'خرجنا', 'خرجت', 'روحنا', 'رحنا', 'قعدنا',
    'اتعشينا', 'اتغدينا', 'فطرنا', 'الحساب', 'والحساب', 'حساب', 'الفاتوره', 'فاتوره', 'الشيك', 'كله', 'كلها', 'كلهم', 'الكل', 'جه', 'طلع', 'جنيه',
    'جنيهات', 'ج', 'جم', 'الخدمه', 'خدمه', 'الضريبه', 'ضريبه', 'عليه', 'عليهم', 'عليا', 'ليا', 'ليه', 'نصيبه', 'نصيبي', 'نصيبهم', 'بالتساوي',
    'ماعدا', 'غير', 'الا', 'الشله', 'صحابي', 'اصحابي', 'معانا', 'ومعانا', 'معايا', 'ومعايا', 'ونص', 'وربع', 'كاش', 'الكاش', 'فيزا', 'البنك',
    'المحفظه', 'حاجه', 'حاجات', 'تاني', 'تانيه', 'فلوس', 'فلوسه', 'حقه', 'حقي', 'اول', 'لسه', 'دين', 'ديون', 'مفيش', 'محدش', 'الميه', 'لوحدي',
    'سعر', 'بسعر', 'تمن', 'تمنها', 'تمنه', 'سعرها', 'سعره', 'بقيمه', 'مرات', 'مره', 'مثلا', 'تقريبا', 'حوالي', 'نفسه', 'لنفسه', 'منه',
    'الفلوس', 'قسمهم', 'قسمها', 'قسم', 'علينا', 'بينا', 'بيننا', 'تمام', 'ماشي', 'وكان', 'التاني', 'التالت', 'الرابع']);
  /* «تاني/تالت/رابع…» and «واحد» mean another one, not a correction of the last. */
  const ORD = /^[و]?(تاني|تانيه|تالت|تالته|رابع|رابعه|خامس|خامسه|سادس|سادسه|التاني|التالت|الرابع)$/;
  const BACK = /^(دي|ده|دى|هي|هو|دول|كانت|كان|كده|كدا)$/;
  const SELF = /^(لنفسه|لنفسها|نفسه|نفسها)$/;
  const GROUP_N = { 'الاتنين': 2, 'الاثنين': 2, 'التلاته': 3, 'الثلاثه': 3, 'الاربعه': 4, 'الخمسه': 5, 'السته': 6 };
  /* Words that really start with «و», so it isn't taken for «and». */
  const WAW_WORD = /^(وجبه|وجبات|وافل|ورق|ورد|وشاح|ولاعه)$/;
  const EAT = /^[وف]?(اكل|اكلت|اكلنا|اكلوا|كلنا|طلب|طلبت|طلبنا|طلبوا|شرب|شربت|شربنا|شربوا|اخد|اخدت|اخدنا|اخدوا|خد|خدت|خدنا|خدوا|جاب|جبت|جبنا|جابوا|اشتري|اشتريت|اشترينا|اشتروا)$/;
  const PAY3 = /^[وف]?(دفع|حاسب|دفعها|دفعه|دفعلنا|حاسبلنا|عزمنا|عزمني|عزمنى|عزمهم)$/;
  const PAY1 = /^[وف]?(دفعت|حاسبت|دفعتها|حاسبتها|عزمتهم|عزمتهم|عزمت)$/;
  const TREAT = /^[وف]?(عزمنا|عزمني|عزمنى|عزمهم)$/;
  const CASH_CUE = /^[وف]?(دفعلي|دفعهولي|دفعهالي|اداني|ادالي|اداهولي|ادهالي|ادهولي|اديني|حاسبني|رجعلي|رجعهولي|حولي|حوللي|دفعوا|حاسبوني|ادوني|دفعولي)$/;
  const DEBT_CUE = /^[وف]?(عليه|عليهم|عليها|هيدفع|هيدفعلي|هيدفعوا|هيحاسبني|هيحاسبوني|هيديني|هيدوني|هيرجعلي|بعدين|دين|ديون|لسه|مادفعش|مادفعوش|ماادانيش|ماداش|هيسدد|هيسددوا|هيحول|هيحولي|هيحولولي|هيدفعولي|هيدفعولنا|هيدفعوها|هيبعتلي|هيبعتولي|هيدوهولي|هيرجعوا|هيرجعولي)$/;
  const MY_CASH = /^[وف]?(اديته|اديتله|اديتهاله|دفعتله|دفعتلها|حاسبته|حاسبتها|حولتله|حولتلها|اديتها|اديتلها|اديتهوله)$/;
  const MY_DEBT = /^[وف]?(هدفعله|هدفعلها|هديله|هديلها|هحاسبه|هحاسبها|هسدده|هسددها|هحوله|هحولها|هحولله|هرجعله|هرجعلها)$/;
  const PRICE_PRE = new Set(['ب', 'بسعر', 'سعر', 'سعرها', 'سعره', 'سعرهم', 'تمن', 'تمنها', 'تمنه', 'تمنهم', 'بقيمه', 'حقها', 'حقه', 'حقهم']);
  const TOTAL_W = new Set(['حساب', 'الحساب', 'والحساب', 'فاتوره', 'الفاتوره', 'والفاتوره', 'الشيك', 'المجموع', 'الاجمالي', 'الكل', 'التوتال']);
  const SVC_W = new Set(['خدمه', 'الخدمه', 'والخدمه', 'سيرفس', 'السيرفس', 'service']);
  const TAX_W = new Set(['ضريبه', 'الضريبه', 'والضريبه', 'vat', 'القيمه']);
  const UNIT_W = new Set(['واحده', 'الواحده', 'للواحده', 'واحد', 'الواحد', 'للواحد']);
  const CUR = new Set(['جنيه', 'جنيهات', 'ج', 'جم', 'ريال', 'درهم', 'دولار']);
  const CLAUSE_W = new Set(['وبعدين', 'كمان', 'وكمان', 'والحساب', 'الحساب', 'وبالنسبه', 'بالنسبه', 'اما', 'واما']);
  const MEALS = { 'عشا': 'عشا', 'العشا': 'عشا', 'اتعشينا': 'عشا', 'غدا': 'غدا', 'الغدا': 'غدا', 'اتغدينا': 'غدا', 'فطار': 'فطار', 'الفطار': 'فطار',
    'فطرنا': 'فطار', 'سحور': 'سحور', 'اتسحرنا': 'سحور', 'قهوه': 'قعدة قهوة', 'كافيه': 'قعدة كافيه', 'الكافيه': 'قعدة كافيه', 'سينما': 'سينما',
    'السينما': 'سينما', 'رحله': 'رحلة', 'مصيف': 'مصيف', 'فسحه': 'فسحة', 'بولينج': 'بولينج', 'ماتش': 'ماتش', 'الماتش': 'ماتش' };

  const numberish = t => /^\d/.test(t) || /^[وب]?\d/.test(t);
  const unPrefix = t => t.replace(/^(ومع|مع|ول|وب|و|ل|ب)(?=..)/, '');
  const word = t => /^[\p{L}]+$/u.test(t);

  /* Splits what was said into clauses: at punctuation, at «بعدين/كمان», and where a new «و…» starts something new
     (a name, «انا» or a verb) right after something that isn't a name, so «احمد وسامي» stays one list. */
  function clauses(text) {
    const out = [];
    String(text || '').split(/[.,،؛!?؟\n]+/).forEach(sentence => {
      const orig = P.tokenize(sentence);
      if (!orig.length) return;
      out.push({ orig, n: orig.map(N) });
    });
    return out;
  }

  function parseOuting(text, ctx) {
    ctx = ctx || {};
    const known = new Map();
    (ctx.people || []).forEach(name => { const k = N(name).replace(/\s+/g, ' ').trim(); if (k && k !== 'انا') known.set(k, name); });
    const people = [];
    const keyOf = name => N(name).trim();
    const addPerson = (orig, key) => {
      key = key || keyOf(orig);
      if (!key || key === 'انا') return null;
      const had = people.find(p => p.key === key);
      if (had) return had;
      const p = { name: known.get(key) || orig, key };
      people.push(p);
      return p;
    };
    /* Is this token one of the people (or me)? Returns 'me', a person key, or null. */
    const who = tok => {
      if (!tok) return null;
      if (/^[وف]?(انا|وانا)$/.test(tok)) return 'me';
      for (const cand of [tok, unPrefix(tok)]) {
        /* «احمد» alone when the story has «احمد فتوح» and «احمد صلاح»: not a person by itself. */
        if (people.some(p => p.key.startsWith(cand + ' '))) return null;
        if (known.has(cand)) { addPerson(known.get(cand), cand); return cand; }
        if (people.some(p => p.key === cand)) return cand;
      }
      return null;
    };
    const nameLike = tok => {
      const t = unPrefix(tok);
      return t.length >= 2 && word(t) && !STOP.has(t) && !STOP.has(tok) && !EAT.test(tok) && !PAY3.test(tok) && !PAY1.test(tok)
        && !CASH_CUE.test(tok) && !DEBT_CUE.test(tok) && !MY_CASH.test(tok) && !MY_DEBT.test(tok) && !CUR.has(t) && !MEALS[t]
        && P.numberRuns([tok]).length === 0;
    };
    const cleanOrig = (o, n) => (unPrefix(n) !== n ? o.slice(n.length - unPrefix(n).length) : o);

    const sentences = clauses(text);
    /* Pass 1: names, from known people, «مع X وY», «انا وX», and «X دفع». */
    sentences.forEach(({ orig, n }) => {
      n.forEach((t, i) => {
        who(t);
        const startsList = /^[و]?(مع|معايا|معانا)$/.test(t) || (/^[وف]?انا$/.test(t) && /^و/.test(n[i + 1] || ''));
        if (startsList) {
          let last = null;
          for (let j = i + 1; j < n.length; j++) {
            const tj = n[j];
            if (tj === 'و') continue;
            if (/^[وف]?انا$/.test(tj) || /^(صحابي|اصحابي|الشله|صحابنا)$/.test(tj)) { last = null; continue; }
            if (j > i + 1 && !/^و/.test(tj) && n[j - 1] !== 'و') {
              /* A second word right after a name is its family name: «احمد فتوح». */
              if (last && !last.full && nameLike(tj) && !known.has(tj)) {
                last.key = last.key + ' ' + tj; last.name = last.name + ' ' + orig[j]; last.full = true;
                continue;
              }
              break;
            }
            if (!nameLike(tj) && unPrefix(tj) !== 'علي') break;
            last = addPerson(cleanOrig(orig[j], tj), unPrefix(tj));
          }
        }
        if (PAY3.test(t) || CASH_CUE.test(t) || DEBT_CUE.test(t) && /^(عليه|هيدفع|هيدفعلي)$/.test(t)) {
          let j = i - 1;
          while (j >= 0 && /^(هو|هي|اللي|الي|كان|بقي|بقى)$/.test(n[j])) j--;
          if (j >= 0 && !who(n[j]) && nameLike(n[j]) && (j === 0 || !EAT.test(n[j - 1]))) addPerson(cleanOrig(orig[j], n[j]), unPrefix(n[j]));
        }
      });
    });

    people.forEach(p => { delete p.full; });
    /* «بـ500 وواحد تاني بـ500»: that «وواحد» is "and another one", not 501. */
    sentences.forEach(sn => sn.n.forEach((t, i) => {
      if (/^و(واحد|واحده)$/.test(t) && sn.n[i + 1] && !P.numberRuns([sn.n[i + 1]]).length && (ORD.test(sn.n[i + 1]) || PRICE_PRE.has(sn.n[i + 1]) || /^ب\d/.test(sn.n[i + 1]))) sn.n[i] = 'وكمان';
    }));
    const multi = new Set([...people.map(p => p.key), ...known.keys()].filter(k => k.includes(' ')));
    if (multi.size) sentences.forEach(sn => {
      for (let i = 0; i < sn.n.length - 1; i++) {
        if (multi.has(unPrefix(sn.n[i]) + ' ' + sn.n[i + 1]) || multi.has(sn.n[i] + ' ' + sn.n[i + 1])) {
          sn.n.splice(i, 2, sn.n[i] + ' ' + sn.n[i + 1]);
          sn.orig.splice(i, 2, sn.orig[i] + ' ' + sn.orig[i + 1]);
        }
      }
    });
    /* Pass 2: split into clauses now that names are known. */
    const cl = [];
    sentences.forEach(({ orig, n }) => {
      let cur = { orig: [], n: [] };
      n.forEach((t, i) => {
        const prevMention = i > 0 && (who(n[i - 1]) || /^(و|هو|هي|هما|هم)$/.test(n[i - 1]));
        const newStart = cur.n.length && (CLAUSE_W.has(t)
          || (/^و../.test(t) && !prevMention && (who(t) || EAT.test(t) || PAY3.test(t) || PAY1.test(t) || MY_CASH.test(t) || MY_DEBT.test(t))));
        if (newStart) { cl.push(cur); cur = { orig: [], n: [] }; }
        cur.orig.push(orig[i]); cur.n.push(t);
      });
      if (cur.n.length) cl.push(cur);
    });

    const res = { title: '', people, items: [], payer: null, accountId: null, svc: null, tax: null, status: {}, allStatus: null, myShare: null, total: null, treat: false, self: [] };
    const all = cl.flatMap(c => c.n).join(' ');

    /* Title: the meal or what you did, and where. */
    let meal = '', place = '';
    cl.forEach(({ orig, n }) => n.forEach((t, i) => {
      const b = unPrefix(t);
      if (!meal && (MEALS[t] || MEALS[b])) meal = MEALS[t] || MEALS[b];
      if (!place && (t === 'في' || t === 'فى') && n[i + 1] && nameLike(n[i + 1]) && !who(n[i + 1])) place = orig[i + 1] + (n[i + 2] && nameLike(n[i + 2]) && !who(n[i + 2]) && !EAT.test(n[i + 2]) ? ' ' + orig[i + 2] : '');
    }));
    res.title = meal ? meal + (place ? ' في ' + place : '') : place ? 'خروجة في ' + place : '';

    /* Payer. */
    cl.forEach(({ n }) => n.forEach((t, i) => {
      if (PAY1.test(t) && !/^(نصيبي|حقي)$/.test(n[i + 1] || '')) { res.payer = 'me'; if (TREAT.test(t) || /عزمت/.test(t)) res.treat = false; }
      if (PAY3.test(t)) {
        let j = i - 1;
        while (j >= 0 && /^(هو|هي|اللي|الي|كان|بقي|بقى)$/.test(n[j])) j--;
        let p = j >= 0 ? who(n[j]) : null;
        if (!p) for (let k = i + 1; k <= i + 3 && k < n.length; k++) { if (n[k] === 'الحساب') continue; p = who(n[k]); if (p) break; }
        if (p && p !== 'me' && n.slice(i + 1, i + 5).some(x => SELF.test(x))) { res.self.push(p); return; }
        if (p && !(p !== 'me' && /^(نصيبه|حقه)$/.test(n[i + 1] || ''))) { res.payer = p; if (TREAT.test(t)) res.treat = p !== 'me'; }
      }
      if ((t === 'الحساب' || t === 'والحساب') && /^(علي|على)$/.test(n[i + 1] || '')) { const p = who(n[i + 2]); if (p) res.payer = p; }
      if (/^(علي|على)$/.test(t) && n[i + 1] === 'حسابي') res.payer = 'me';
    }));
    if (/الحساب عليا|عزمتهم|انا اللي عزمت/.test(all)) res.payer = 'me';
    /* «كل واحد دفع لنفسه / حسابه»: nobody owes anybody; I record only my part. */
    if (/كل واحد (دفع|حاسب|دفع حسابه|حاسب علي|حاسب على) ?(لنفسه|حسابه|بتاعه|نفسه|علي نفسه|على نفسه)?/.test(all) && /كل واحد (دفع|حاسب)/.test(all)) { if (!res.payer) res.payer = 'me'; res.allStatus = 'cash'; res.eachOwn = true; }

    /* Numbers: percentages, the whole bill, quantities and prices. */
    const runs = [];
    cl.forEach((c, ci) => P.numberRuns(c.n).forEach(r => {
      const prev = c.n[r.from - 1] || '', prev2 = c.n[r.from - 2] || '', next = c.n[r.to] || '';
      const first = c.n[r.from];
      let kind;
      if (SVC_W.has(prev) || SVC_W.has(prev2)) kind = 'svc';
      else if (TAX_W.has(prev) || TAX_W.has(prev2)) kind = 'tax';
      else if (/^ب/.test(first) && P.numberRuns([first.slice(1)]).length || PRICE_PRE.has(prev)) kind = 'price';
      else if ([prev, prev2, c.n[r.from - 3] || ''].some(x => TOTAL_W.has(x))) kind = 'total';
      else if (next && word(next) && !CUR.has(next) && !STOP.has(next) && r.value <= 30 && Number.isInteger(r.value)) kind = 'qty';
      else kind = r.value >= 5 ? 'price' : 'qty';
      runs.push({ ...r, ci, kind });
    }));
    runs.filter(r => r.kind === 'svc').forEach(r => { res.svc = r.value; });
    runs.filter(r => r.kind === 'tax').forEach(r => { res.tax = r.value; });
    runs.filter(r => r.kind === 'total').forEach(r => { res.total = Math.round(r.value * 100); });

    const allPeople = () => ['me', ...people.map(p => p.key)];
    const subjOf = (c, v, start) => {
      const subj = [];
      for (let j = v - 1; j >= start; j--) {
        const p = who(c.n[j]);
        if (p) subj.push(p); else if (!/^(و|هو|هي|اللي|الي|كمان|وكمان|برضه)$/.test(c.n[j]) && !GROUP_N[c.n[j]]) break;
      }
      const verb = unPrefix(c.n[v]).replace(/^[وف]/, '');
      if (subj.length && /ت$/.test(verb) && subj.includes('me')) return ['me'];
      if (subj.length) return [...new Set(/نا$/.test(verb) ? ['me', ...subj] : subj)];
      if (/نا$/.test(verb)) return 'all';
      if (/(ت)$/.test(verb)) return ['me'];
      return null;
    };
    const cctx = [];
    cl.forEach((c, ci) => {
      const v = c.n.findIndex(t => EAT.test(t));
      if (v < 0) { cctx[ci] = cctx[ci - 1] || null; return; }
      let noun = '';
      for (let k = v + 1; k < c.n.length; k++) {
        if (P.numberRuns([c.n[k]]).length || PRICE_PRE.has(c.n[k])) break;
        if (nameLike(c.n[k]) && !who(c.n[k]) && !ORD.test(c.n[k])) {
          noun = /^و../.test(c.n[k]) && !WAW_WORD.test(c.n[k]) ? c.orig[k].slice(1) : c.orig[k];
          if (noun.length >= 6 && /ين$/.test(noun)) noun = noun.slice(0, -2);
          break;
        }
      }
      cctx[ci] = { ci, eaters: subjOf(c, v, 0), noun };
    });
    let lastItem = null;
    let lastEnd = { ci: -1, i: 0 };
    runs.filter(r => r.kind === 'price').forEach(r => {
      const c = cl[r.ci];
      const start = lastEnd.ci === r.ci ? lastEnd.i : 0;
      const seg = [];
      for (let i = start; i < r.from; i++) seg.push(i);
      /* «كل واحدة بـ…» means the price is for one. */
      let unit = false, after = r.to;
      for (let k = r.to; k < Math.min(c.n.length, r.to + 3); k++) if (UNIT_W.has(c.n[k])) { unit = true; after = k + 1; }
      if (seg.some(i => c.n[i] === 'كل' || c.n[i] === 'لكل') && seg.some(i => UNIT_W.has(c.n[i]))) unit = true;
      let v = -1;
      seg.forEach(i => { if (EAT.test(c.n[i])) v = i; });
      let eaters = null;
      const subj = [];
      if (v >= 0) {
        for (let j = v - 1; j >= start; j--) {
          const p = who(c.n[j]);
          if (p) subj.push(p); else if (!/^(و|هو|هي|اللي|الي|كمان|وكمان|برضه)$/.test(c.n[j])) break;
        }
        const verb = unPrefix(c.n[v]).replace(/^[وف]/, '');
        /* «we ate» includes me even when only the others were named. */
        /* «انا واحمد وسامي اشتريت…»: «اشتريت» is only me, whoever was named before it. */
        if (subj.length && /ت$/.test(verb) && subj.includes('me')) eaters = ['me'];
        else if (subj.length) eaters = [...new Set(/نا$/.test(verb) ? ['me', ...subj] : subj)];
        else if (/نا$/.test(verb)) eaters = 'all';
        else if (/(ت)$/.test(verb)) eaters = ['me'];
      }
      const body = seg.filter(i => i > v);
      const mentioned = body.map(i => who(c.n[i])).filter(Boolean);
      if (!eaters && mentioned.length) eaters = mentioned;
      /* Nothing said here: it's still the last one who was buying/eating (« تيشيرت تاني بـ…»). */
      const said = cctx[r.ci] && (cctx[r.ci].ci === r.ci ? null : cctx[r.ci]);
      if (!eaters && said && said.eaters) eaters = said.eaters;
      if (!eaters && lastItem && lastItem.ci < r.ci && lastItem.eaters !== 'all') eaters = lastItem.eaters;
      if (!eaters) eaters = 'all';
      /* «ماعدا X» / «من غير X» / «الا X». */
      const excl = [];
      /* Only after this item's verb, or right after its price; what follows the price is skipped by the next item. */
      c.n.forEach((t, i) => {
        if (!((i > v && i >= start && i < r.from) || (i >= after && i < after + 3)) || !/^(ماعدا|غير|الا|عدا)$/.test(t)) return;
        for (let k = i + 1; k < c.n.length; k++) { const p = who(c.n[k]); if (p && k > i + 1 && (EAT.test(c.n[k + 1] || "") || PAY3.test(c.n[k + 1] || ""))) break; if (p) { excl.push(p); if (i >= after) after = Math.max(after, k + 1); } else if (c.n[k] !== 'و') break; }
      });
      lastEnd = { ci: r.ci, i: after };
      if (excl.length) eaters = (eaters === 'all' ? allPeople() : eaters).filter(p => !excl.includes(p));
      const qtyRun = runs.find(q => q.ci === r.ci && q.kind === 'qty' && q.from >= (v >= 0 ? v + 1 : start) && q.to <= r.from);
      const qty = qtyRun ? Math.max(1, Math.round(qtyRun.value)) : 1;
      const nameToks = body.filter(i => !(qtyRun && i >= qtyRun.from && i < qtyRun.to) && !who(c.n[i]) && nameLike(c.n[i]) && !PRICE_PRE.has(c.n[i]) && !ORD.test(c.n[i]) && !/^(لوحده|لوحدها|لوحدي|لوحدنا|بس|كمان)$/.test(c.n[i]));
      const segWords = seg.map(i => c.n[i]);
      /* «تاني/تالت/كمان» = another one. «واحد» too, but only with no name: «بيتزا واحدة بـ…» just describes the pizza. */
      const another = !segWords.some(t => BACK.test(t)) && (segWords.some(t => ORD.test(t) || /^[و]?(كمان|وكمان)$/.test(t)) || (!nameToks.length && segWords.some(t => /^[و]?(واحد|واحده)$/.test(t))));
      let name = nameToks.slice(0, 3).map(i => /^و../.test(c.n[i]) && !WAW_WORD.test(c.n[i]) ? c.orig[i].slice(1) : c.orig[i]).join(' ');
      /* «واحد تاني بـ500» after «اشترى تيشرتين»: another one of the same thing. */
      if (!name && another) name = (cctx[r.ci] && cctx[r.ci].noun && (!lastItem || cctx[r.ci].ci > lastItem.ci) ? cctx[r.ci].noun : lastItem ? lastItem.name : '') || '';
      if (!name) name = 'بند';
      const value = Math.round(r.value * 100);
      const price = unit || qty === 1 ? value : Math.round(value / qty);
      lastItem = { name, qty, price, eaters, ci: r.ci, another };
      res.items.push(lastItem);
    });
    /* Saying something again isn't a new item: the later mention corrects the earlier one (same name, and not a
       different group eating it). An amount with no name that points back («دي حاجة واحدة بـ…», «هي بـ…»), or that
       just repeats the last price, corrects the item before it. */
    const ikey = s => N(s).replace(/(^|\s)ال/g, '$1').replace(/\s+/g, ' ').trim();
    const sameEaters = (a, b) => a === 'all' || b === 'all' || (a.length === b.length && a.every(x => b.includes(x)));
    const merged = [];
    res.items.forEach(it => {
      const words = cl[it.ci] ? cl[it.ci].n : [];
      const last = merged[merged.length - 1];
      const pointsBack = it.name === 'بند' && last && (words.some(t => BACK.test(t)) || it.price * it.qty === last.price * last.qty);
      if (it.another && !pointsBack) { merged.push(it); return; }
      const same = pointsBack ? last : merged.find(m => ikey(m.name) === ikey(it.name) && (it.eaters === 'all' || (m.eaters !== 'all' && sameEaters(m.eaters, it.eaters))));
      if (!same) { merged.push(it); return; }
      same.qty = it.qty; same.price = it.price;
      if (it.eaters !== 'all') same.eaters = it.eaters;
    });
    /* Someone who paid for himself («محمود دفع لنفسه») isn't in the shared things, and owes nothing. */
    const selfP = [...new Set(res.self)];
    if (selfP.length) merged.forEach(it => { if (it.eaters === 'all') it.eaters = allPeople().filter(p => !selfP.includes(p)); });
    selfP.forEach(p => { res.status[p] = 'cash'; });
    res.items = merged.map(({ ci, another, ...it }) => it);
    if (!res.items.length && res.total) res.items.push({ name: 'الحساب', qty: 1, price: res.total, eaters: 'all' });

    /* Account: one of the user's accounts by name, or cash / card / wallet words. */
    const accs = ctx.accounts || [];
    const bare = s => N(s).replace(/(^|\s)ال/g, '$1').trim();
    const said = ' ' + bare(all) + ' ';
    const byName = accs.filter(a => bare(a.name).length >= 2 && said.includes(' ' + bare(a.name) + ' ')).sort((a, b) => b.name.length - a.name.length)[0];
    const byKind = k => accs.find(a => a.kind === k);
    if (byName) res.accountId = byName.id;
    else if (/(^| )(من |ب)?(ال)?(كاش|نقدي|نقدا|جيبي)( |$)/.test(all) && byKind('cash')) res.accountId = byKind('cash').id;
    else if (/(فيزا|كارت|بطاقه|البنك|انستاباي|بنكي)/.test(all) && byKind('debit')) res.accountId = byKind('debit').id;
    else if (/(محفظه|فودافون كاش|اتصالات كاش|اورنج كاش|والت)/.test(all) && byKind('wallet')) res.accountId = byKind('wallet').id;

    /* Who still owes, who paid on the spot. */
    if (/(كلهم|الكل|كله) (دفع|دفعوا|حاسب|حاسبوا|ادوني|اداني)|محدش عليه|مفيش ديون|من غير ديون|ماتسجلش ديون|كله خالص|كلهم خالصين/.test(all)) res.allStatus = 'cash';
    if (/(كلهم|الكل|كله) (عليهم|عليه|هيدفعوا|هيحاسبوني|لسه)|سجلهم ديون|سجلها ديون|كلهم ديون/.test(all)) res.allStatus = 'debt';
    cl.forEach(c => {
      const ment = [];
      c.n.forEach((t, i) => { const p = who(t); if (p && p !== 'me') ment.push({ p, i }); });
      if (!ment.length) return;
      const kindAt = i => (PAY1.test(c.n[i]) && /^(له|لهم|ليه|ليهم|عنه|عنهم|لها)$/.test(c.n[i + 1] || '')) || /^[وف]?(دفعتلهم|دفعتله|دفعتلها|دفعتهم)$/.test(c.n[i]) && res.payer === 'me' ? 'debt' : CASH_CUE.test(c.n[i]) || (/^[وف]?(دفع|حاسب)$/.test(c.n[i]) && /^(نصيبه|حقه|اللي|فلوسه)$/.test(c.n[i + 1] || '')) ? 'cash' : DEBT_CUE.test(c.n[i]) ? 'debt' : null;
      const kinds = new Set(c.n.map((t, i) => kindAt(i)).filter(Boolean));
      if (kinds.size === 1) {
        const k = [...kinds][0];
        ment.forEach(m => { if (m.p !== res.payer && !res.self.includes(m.p)) res.status[m.p] = k; });
      } else if (kinds.size > 1) {
        ment.forEach((m, idx) => {
          const end = idx + 1 < ment.length ? ment[idx + 1].i : c.n.length;
          for (let i = m.i + 1; i < end; i++) { const k = kindAt(i); if (k) { res.status[m.p] = k; break; } }
        });
      }
    });
    if (res.payer && res.payer !== 'me') {
      const toks = cl.flatMap(c => c.n);
      if (res.treat) res.myShare = 'treat';
      else if (toks.some(t => MY_CASH.test(t))) res.myShare = 'cash';
      else if (toks.some(t => MY_DEBT.test(t)) || /عليا (له|ليه|لها)|انا عليا/.test(all)) res.myShare = 'debt';
    }
    return res;
  }

  root.OutVoice = { parseOuting };
})(typeof window !== 'undefined' ? window : globalThis);
