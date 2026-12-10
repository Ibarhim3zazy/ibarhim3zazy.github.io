/* Offline text understanding: Egyptian Arabic spoken amounts and bank SMS. Pure functions. */
(function (root) {
  const TASHKEEL = /[ً-ْٰـ]/g;

  function digits(s) {
    return String(s)
      .replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660)
      .replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6F0)
      .replace(/٫/g, '.').replace(/٬/g, ',');
  }

  function norm(s) {
    return digits(s).toLowerCase().replace(TASHKEEL, '')
      .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
  }

  /** "1,250.50" or "١٢٥٠" → 125050 (minor units); invalid → null. */
  function amountToMinor(text) {
    const s = digits(text).replace(/[,\s]/g, '');
    if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return null;
    const v = Math.round(parseFloat(s) * 100);
    return Number.isSafeInteger(v) ? v : null;
  }

  const W = {
    'واحد': 1, 'وحده': 1, 'اتنين': 2, 'اثنين': 2, 'تلاته': 3, 'تلات': 3, 'ثلاثه': 3, 'ثلاث': 3,
    'اربعه': 4, 'اربع': 4, 'خمسه': 5, 'خمس': 5, 'سته': 6, 'ست': 6, 'سبعه': 7, 'سبع': 7,
    'تمانيه': 8, 'ثمانيه': 8, 'تمن': 8, 'تمان': 8, 'تسعه': 9, 'تسع': 9, 'عشره': 10, 'عشر': 10,
    'حداشر': 11, 'اتناشر': 12, 'اطناشر': 12, 'تلتاشر': 13, 'اربعتاشر': 14, 'خمستاشر': 15,
    'ستاشر': 16, 'سبعتاشر': 17, 'تمنتاشر': 18, 'تسعتاشر': 19, 'عشرين': 20, 'تلاتين': 30, 'ثلاثين': 30,
    'اربعين': 40, 'خمسين': 50, 'ستين': 60, 'سبعين': 70, 'تمانين': 80, 'ثمانين': 80, 'تسعين': 90,
    'ميه': 100, 'مئه': 100, 'ميت': 100, 'ميتين': 200, 'مئتين': 200, 'متين': 200, 'مايتين': 200, 'تلتميه': 300, 'تلاتميه': 300, 'ثلاثمائه': 300, 'ربعميه': 400, 'اربعميه': 400, 'تمانميه': 800,
    'خمسميه': 500, 'ستميه': 600, 'سبعميه': 700, 'تمنميه': 800, 'تسعميه': 900,
    'الف': 'K', 'تلاف': 'K', 'الاف': 'K', 'الفين': 2000, 'مليون': 'M'
  };
  const CUR = new Set(['جنيه', 'جنيهات', 'ج', 'جم', 'ريال', 'درهم', 'دولار', 'دينار', 'يورو', 'egp', 'le']);
  const FILLER = new Set(['دفعت', 'صرفت', 'اشتريت', 'جبت', 'سددت', 'شريت', 'حطيت', 'عملت', 'جنيه', 'جنيهات', 'ج', 'جم',
    'ريال', 'درهم', 'دولار', 'دينار', 'يورو', 'ب', 'في', 'علي', 'عشان', 'علشان', 'قبضت', 'خدت', 'جالي', 'جاني', 'امبارح', 'النهارده', 'انهارده', 'اول', 'بقيمه', 'مبلغ']);

  function numOf(tok) {
    if (/^\d+(?:,\d{3})*(?:\.\d+)?$/.test(tok)) return parseFloat(tok.replace(/,/g, ''));
    if (W[tok] !== undefined) return W[tok];
    return undefined;
  }

  /** Reads one token as a number, allowing the و / ب prefixes attached to it. */
  function readNum(tok) {
    let v = numOf(tok);
    if (v !== undefined) return v;
    if (/^[وب]/.test(tok)) { v = numOf(tok.slice(1)); if (v !== undefined) return v; }
    return undefined;
  }

  function tokenize(text) {
    const spaced = digits(text).replace(/([\d])([؀-ۿ])/g, '$1 $2').replace(/([؀-ۿ])([\d])/g, '$1 $2');
    return spaced.split(/[\s،؛:]+/).map(t => t.replace(/^[.\-()"«»]+|[.\-()"«»!?؟]+$/g, '')).filter(Boolean);
  }

  /** Finds spoken/written number runs. Returns [{value, from, to}] (token indexes, to is exclusive). */
  function numberRuns(n) {
    const runs = [];
    let i = 0;
    while (i < n.length) {
      if (readNum(n[i]) === undefined || (n[i] !== 'الف' && readNum(n[i]) === 'K' && n[i] !== 'الف')) { i++; continue; }
      let total = 0, cur = 0, unit = 1, j = i;
      for (; j < n.length; j++) {
        const t = n[j];
        if (t === 'و' && j + 1 < n.length && (readNum(n[j + 1]) !== undefined)) continue;
        if (j > i && (t === 'ونص' || t === 'ونصف')) { cur += unit / 2; continue; }
        if (j > i && t === 'وربع') { cur += unit / 4; continue; }
        const v = readNum(t);
        if (v === undefined) break;
        if (j > i && /^ب/.test(t)) break;
        if (v === 'K') { total += (cur || 1) * 1000; cur = 0; unit = 1000; }
        else if (v === 'M') { total += (cur || 1) * 1000000; cur = 0; unit = 1000000; }
        else { cur += v; unit = v >= 1000 ? 1000 : v >= 100 ? 100 : 1; }
      }
      runs.push({ value: total + cur, from: i, to: j });
      i = Math.max(j, i + 1);
    }
    return runs;
  }

  const KEYWORDS = {
    fuel: ['بنزين', 'بنزينه', 'سولار', 'وقود', 'تفويل', 'بنزينة', 'محطه', 'fuel', 'petrol', 'gas station', 'توتال', 'موبيل', 'شل اوت', 'وطنيه'],
    transport: ['مواصلات', 'اوبر', 'كريم', 'تاكسي', 'ميكروباص', 'مكروباص', 'مترو', 'اتوبيس', 'توكتوك', 'تكتك', 'سويفل', 'قطر', 'قطار', 'تذكره', 'باركينج', 'جراج', 'كارته', 'اندرايف', 'uber', 'careem', 'indriver', 'didi'],
    groceries: ['سوبر', 'ماركت', 'سوبرماركت', 'بقاله', 'بقال', 'تموين', 'خضار', 'خضروات', 'فاكهه', 'لحمه', 'لحوم', 'فراخ', 'سمك', 'عيش', 'جبنه', 'لبن', 'بيض', 'رز', 'مكرونه', 'زيت', 'سكر', 'منظفات', 'كارفور', 'كازيون', 'سبينس', 'مترو ماركت', 'هايبر', 'خير زمان', 'اولاد رجب', 'جزار', 'carrefour', 'kazyon', 'spinneys', 'market', 'hyper'],
    food: ['اكل', 'غدا', 'غدي', 'عشا', 'فطار', 'مطعم', 'كشري', 'فول', 'طعميه', 'فلافل', 'فراخ مشويه', 'بيتزا', 'برجر', 'شاورما', 'كريب', 'ساندوتش', 'سندوتش', 'حلويات', 'قهوه', 'كافيه', 'كوفي', 'طلبات', 'دليفري', 'ديلفري', 'talabat', 'mcdonald', 'kfc', 'pizza', 'cafe', 'coffee', 'restaurant'],
    bills: ['كهربا', 'كهرباء', 'مياه', 'غاز', 'فاتوره', 'عداد', 'فاتوره الكهربا', 'فاتوره الغاز', 'فاتوره المياه'],
    phone: ['نت', 'انترنت', 'موبايل', 'رصيد', 'شحن', 'كارت شحن', 'باقه', 'فودافون', 'اورنج', 'اتصالات', 'وي', 'راوتر', 'فاتوره الموبايل', 'فاتوره النت', 'vodafone', 'orange', 'etisalat', 'internet'],
    home: ['سكن', 'ايجار', 'اجار', 'شقه', 'صيانه', 'سباك', 'سباكه', 'كهربائي', 'نقاش', 'نقاشه', 'زباله', 'بواب', 'عفش', 'اثاث', 'مفروشات', 'اجهزه', 'غساله', 'تلاجه', 'سخان', 'تكييف'],
    health: ['دكتور', 'دكتوره', 'دوا', 'دواء', 'صيدليه', 'تحاليل', 'اشعه', 'مستشفي', 'علاج', 'كشف', 'اسنان', 'نظاره', 'عمليه', 'pharmacy', 'hospital', 'clinic', 'العزبي', 'رشدي', 'seif'],
    education: ['مدرسه', 'مصاريف مدرسه', 'دروس', 'درس', 'كتب', 'كتاب', 'كشاكيل', 'جامعه', 'كورس', 'كليه', 'سنتر', 'school', 'course'],
    clothes: ['لبس', 'هدوم', 'جزمه', 'كوتشي', 'شوز', 'قميص', 'تيشيرت', 'بنطلون', 'جاكيت', 'فستان', 'عبايه', 'zara', 'lc waikiki', 'defacto'],
    outings: ['خروجه', 'خروجات', 'سينما', 'مصيف', 'رحله', 'فسحه', 'نادي', 'ملاهي', 'cinema'],
    gifts: ['هديه', 'هدايا', 'عيديه', 'عيديات', 'نقطه'],
    charity: ['صدقه', 'زكاه', 'تبرع', 'كفاره'],
    kids: ['حفاضات', 'بامبرز', 'لعب', 'حضانه', 'لبن اطفال'],
    salary: ['مرتب', 'مرتبي', 'راتب', 'قبضت', 'salary', 'payroll'],
    extra: ['شغل اضافي', 'بونص', 'حافز', 'فريلانس', 'عموله', 'ارباح', 'مكافاه', 'bonus']
  };
  const INCOME_WORDS = ['قبضت', 'مرتب', 'مرتبي', 'راتب', 'جالي', 'جاني', 'بونص', 'حافز', 'كسبت', 'دخل'];

  /* Arabic glues small words to the front: والسكن، بالسكن، للسكن، فالسكن. */
  const PREFIXES = ['', 'ال', 'و', 'ب', 'ل', 'ف', 'وال', 'بال', 'فال', 'كال', 'لل', 'ولل', 'وب', 'ول'];
  const NAME_SKIP = new Set(['تانيه', 'تاني', 'اخري', 'اخرى', 'عام', 'متنوع']);
  const bareWord = w => w.replace(/^ال(?=..)/, '');

  function stripPrefix(t) { return t.replace(/^(و|ب|ل|ف)?(ال)?/, ''); }

  /** Does a word from the sentence mean `k` once prefixes are allowed for? Long words also allow endings (السكنات). */
  function tokenHas(tok, k) {
    for (const p of PREFIXES) {
      if (tok === p + k) return true;
      if (k.length >= 4 && tok.startsWith(p + k) && tok.length - (p + k).length <= 2) return true;
    }
    return false;
  }

  /**
   * Best category for a sentence, from any word in it ("دفعت 500 ج سكن" → السكن).
   * Each category is matched by the words of its own name and by everyday words for it; the strongest match wins,
   * and categories the user made themselves win ties, since their names are what the user actually says.
   */
  function guessCategory(text, categories, kind) {
    const n = ' ' + norm(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
    const toks = n.trim().split(' ').filter(Boolean);
    /* Words that are amounts ("مية", "خمسين") never pick a category. */
    const words = toks.filter(t => readNum(t) === undefined);
    const score = k => {
      k = norm(k).trim();
      if (!k) return 0;
      if (k.includes(' ')) return n.includes(' ' + k + ' ') || PREFIXES.some(p => p && n.includes(' ' + p + k + ' ')) ? k.length + 10 : 0;
      return words.some(t => tokenHas(t, k)) ? k.length : 0;
    };
    let best = null;
    (categories || []).filter(c => !kind || c.kind === kind).forEach((c, order) => {
      if (c.id === 'other' || c.id === 'otherin') return;
      const nameWords = norm(c.name).split(/\s+/).map((w, i) => bareWord(i > 0 ? w.replace(/^و(?=...)/, '') : w))
        .filter(w => w.length >= 3 && !NAME_SKIP.has(w) && W[w] === undefined);
      const custom = !KEYWORDS[c.id];
      const s = Math.max(0, ...nameWords.map(score), ...(KEYWORDS[c.id] || []).map(score), score(c.name) ? score(c.name) + 5 : 0);
      if (!s) return;
      const total = s + (custom ? 3 : 0);
      if (!best || total > best.total) best = { id: c.id, total, order };
    });
    return best ? best.id : null;
  }

  function looksLikeSms(text) {
    const n = norm(text);
    const bank = /(egp|usd|sar|aed|debit|credit|card|purchase|account|acct|trx|transaction|withdraw|transfer|deduct|refund|payment|instapay|wallet|pos|atm|fawry|بطاقه|كارت|خصم|حساب|عمليه|سحب|ايداع|شراء|معامله|رصيد|تحويل|حواله|سداد|محفظه|انستاباي|فوري|مبلغ|استلام|اضافه|استرداد)/;
    return bank.test(n) && /\d/.test(n);
  }

  const SMS_CUR = '(?:egp|usd|sar|aed|kwd|qar|eur|l\\.e\\.?|le|جم|ج\\.م\\.?|جنيه(?:ا)?|جنيهات|ريال|درهم)';
  const SMS_NUM = '(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)';

  /**
   * The day written in a bank message. Egyptian banks write day/month/year (10/11/2026 is 10 November);
   * when the first number can't be a day's month (13 and up) and the second can't be a month, the order is swapped.
   */
  function smsDate(n) {
    const m = n.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})\b/) || n.match(/\b(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/);
    if (!m) return null;
    let y, mo, d;
    if (m[1].length === 4) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else { d = +m[1]; mo = +m[2]; y = +m[3]; if (y < 100) y += 2000; if (mo > 12 && d <= 12) { const t = d; d = mo; mo = t; } }
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
    const dt = new Date(y, mo - 1, d, 12);
    if (dt.getMonth() !== mo - 1) return null;
    return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }

  function parseSms(text) {
    const n = norm(text);
    const res = { amount: null, kind: 'expense', merchant: '', card: '', source: 'sms' };
    const candidates = [];
    const patterns = [
      new RegExp(SMS_CUR + '\\s*' + SMS_NUM, 'g'),
      new RegExp(SMS_NUM + '\\s*' + SMS_CUR + '(?![a-z])', 'g'),
      new RegExp('(?:مبلغ|بقيمه|قيمتها|قيمته|قدره|قدرها|amount(?: of)?|value(?: of)?)\\s*:?\\s*' + SMS_NUM, 'g')
    ];
    patterns.forEach(re => {
      let m;
      while ((m = re.exec(n))) {
        const before = n.slice(Math.max(0, m.index - 24), m.index);
        const isBalance = /(رصيد|balance|bal\b|avail|المتاح|متاح)[^.\n]*$/.test(before);
        const v = parseFloat(m[1].replace(/,/g, ''));
        if (isFinite(v) && v > 0) candidates.push({ v, index: m.index, isBalance });
      }
    });
    const good = candidates.filter(c => !c.isBalance).sort((a, b) => a.index - b.index);
    if (good.length) res.amount = Math.round(good[0].v * 100);

    const incoming = /(credited|deposit|received|refund|salary|payroll|ايداع|اضافه|استلام|استلمت|وصلك|وصلتك|جالك|تحويل وارد|وارد|استرداد|تم اضافه)/.test(n);
    const outgoing = /(debited|deducted|purchase|withdraw|spent|paid|payment|sent|خصم|شراء|سحب|دفع|تحويل صادر|سداد|ارسال)/.test(n);
    if (incoming && !outgoing) res.kind = 'income';

    res.date = smsDate(n);

    const card = n.match(/(?:\*{2,}|x{2,}|ending(?: in)?\s*|منتهي[ه]?(?:\s*ب)?\s*|بطاقه[^\d\n]{0,14})(\d{4})\b/);
    if (card) res.card = card[1];

    const merchantRe = /(?:\bat\b|@|لدي|عند|\bfrom\b|\bto\b|\bمن\b|\bفي\b)\s+([^\s.,:;،*\d][^.,:;،\n]{1,28})/g;
    const stop = /^(?:تاريخ|بتاريخ|حساب|حسابك|بطاقه|بطاقتك|كارت|your|acct|account|card|on|date|the|رصيد)/;
    let mm;
    while ((mm = merchantRe.exec(n))) {
      /* \b doesn't see Arabic letters, so the stop words are matched by the spaces around them. */
      const cand = mm[1].split(/\s+(?:on|بتاريخ|تاريخ|يوم|في|date|رصيد|avail|balance|بمبلغ|ref)(?=\s|$|\d)/)[0].trim();
      if (cand && !stop.test(cand)) { res.merchant = cand; break; }
    }
    return res;
  }

  /** Understands one free-form sentence or a pasted bank SMS. */
  function parseEntry(text, categories, today) {
    const out = { amount: null, kind: 'expense', catId: null, note: '', date: null, source: 'text' };
    const raw = String(text || '').trim();
    if (!raw) return out;

    if (looksLikeSms(raw) && (raw.length > 40 || /egp|جم|ج\.م/i.test(norm(raw)))) {
      const s = parseSms(raw);
      if (s.amount) {
        const noteBits = [s.merchant, s.card ? '•••• ' + s.card : ''].filter(Boolean);
        return {
          amount: s.amount, kind: s.kind, note: noteBits.join(' '), date: s.date && (!today || s.date <= today) ? s.date : null, source: 'sms',
          catId: guessCategory(raw, categories, s.kind)
        };
      }
    }

    /* Only what comes after the word ملاحظة becomes the note; everything before it is the expense itself. */
    const marker = /(?:^|\s)(?:ملاحظ[ةه]|ملحوظ[ةه]|نوت|note)(?=$|[\s:،,-])\s*[:،,-]?\s*/i.exec(raw);
    const main = marker ? raw.slice(0, marker.index).trim() : raw;
    out.note = marker ? raw.slice(marker.index + marker[0].length).trim() : '';

    const orig = tokenize(main);
    const n = orig.map(norm);
    const runs = numberRuns(n);
    let best = null;
    runs.forEach(r => {
      const nextIsCur = r.to < n.length && CUR.has(n[r.to]);
      const score = (nextIsCur ? 1e12 : 0) + r.value;
      if (!best || score > best.score) best = { ...r, score };
    });
    if (best && best.value > 0) out.amount = Math.round(best.value * 100);

    const nJoined = ' ' + n.join(' ') + ' ';
    if (INCOME_WORDS.some(w => nJoined.includes(' ' + w + ' '))) out.kind = 'income';
    if (nJoined.includes(' امبارح ')) {
      if (today) {
        const d = new Date(today + 'T12:00:00');
        d.setDate(d.getDate() - 1);
        out.date = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      }
    }
    out.catId = guessCategory(main, categories, out.kind);
    return out;
  }

  root.Parse = { norm, digits, amountToMinor, parseEntry, parseSms, guessCategory, tokenize, numberRuns };
})(typeof window !== 'undefined' ? window : globalThis);
