/* Understanding an outing told by voice, offline: who went, what they had and for how much, who paid the bill,
   from which account, and who owes whom. Pure functions; anything it can't tell is left null so the app asks. */
(function (root) {
  const P = root.Parse;
  const N = s => P.norm(s);

  const STOP = new Set(['انا', 'احنا', 'عدد', 'وعدد', 'للشله', 'الشله', 'افراد', 'اشخاص', 'نفر', 'الباقي', 'نصه', 'ربعه', 'تلته', 'دفعنا', 'حاسبنا', 'حق', 'حقه', 'تمن', 'بالتساوي', 'بالنص', 'عني', 'بالليل', 'بس', 'كله', 'كلها', 'هو', 'هي', 'هم', 'هما', 'همه', 'اللي', 'الي', 'كان', 'كانت', 'كنا', 'كانوا', 'مع', 'و', 'في', 'من', 'على', 'علي', 'عند',
    'ل', 'ب', 'عشان', 'علشان', 'بعد', 'بعدين', 'وبعدين', 'قبل', 'كل', 'واحد', 'واحده', 'الواحده', 'للواحده', 'لكل', 'بتاع', 'بتاعه', 'بتاعت', 'كمان',
    'وكمان', 'برضه', 'بردو', 'بس', 'خالص', 'يعني', 'ده', 'دي', 'دا', 'دول', 'النهارده', 'امبارح', 'خرجنا', 'خرجت', 'خلقت', 'خلقنا', 'طلعنا', 'طلعت', 'روحنا', 'رحنا', 'قعدنا',
    'اتعشينا', 'اتغدينا', 'فطرنا', 'الحساب', 'والحساب', 'حساب', 'الفاتوره', 'فاتوره', 'الشيك', 'كله', 'كلها', 'كلهم', 'الكل', 'جه', 'طلع', 'جنيه',
    'جنيهات', 'ج', 'جم', 'الخدمه', 'خدمه', 'الضريبه', 'ضريبه', 'عليه', 'عليهم', 'عليا', 'ليا', 'ليه', 'نصيبه', 'نصيبي', 'نصيبهم', 'بالتساوي',
    'ماعدا', 'غير', 'الا', 'الشله', 'صحابي', 'اصحابي', 'معانا', 'ومعانا', 'معايا', 'ومعايا', 'ونص', 'وربع', 'كاش', 'الكاش', 'فيزا', 'البنك',
    'المحفظه', 'حاجه', 'حاجات', 'تاني', 'تانيه', 'فلوس', 'فلوسه', 'حقه', 'حقي', 'اول', 'لسه', 'دين', 'ديون', 'مفيش', 'محدش', 'الميه', 'لوحدي',
    'سعر', 'بسعر', 'تمن', 'تمنها', 'تمنه', 'سعرها', 'سعره', 'بقيمه', 'مرات', 'مره', 'مثلا', 'تقريبا', 'حوالي', 'نفسه', 'لنفسه', 'منه',
    'الفلوس', 'لا', 'مش', 'اقصد', 'قصدي', 'غلط', 'بص', 'يا', 'سيدي', 'اسمه', 'اسمها', 'مطعم', 'محل', 'احنا', 'وروحنا', 'روحنا', 'قسمهم', 'قسمها', 'قسم', 'علينا', 'بينا', 'بيننا', 'تمام', 'ماشي', 'وكان', 'التاني', 'التالت', 'الرابع', 'برا', 'بره', 'بالخارج', 'اتعشيت', 'اتغديت', 'فطرت', 'اتعشوا', 'اتغدوا', 'دليفري', 'ديليفري', 'اونلاين', 'انستاباي', 'انستا', 'كارت', 'الكارت', 'بالكارت', 'بالفيزا', 'نص', 'ونص', 'الشباب', 'الجماعه', 'بكره', 'بكرا', 'النهارده', 'الصبح', 'بليل', 'وهو', 'وهي', 'قسمنا', 'قسمناه', 'قسمناها', 'قسموها', 'قسمناهم', 'وقسمنا', 'نقسم', 'هنقسم', 'اقسم', 'اقسمها', 'دعوه', 'بقي', 'بقى', 'بقول', 'لك', 'ليك', 'بقولك', 'اللي', 'اصل', 'عرف', 'وعرف', 'كام', 'الحسبه', 'حسبه', 'نفسه']);
  /* Food, drinks and outing things: never a person's name («مروان فول» is Marwan and beans), always fine as an item. */
  const FOOD = new Set(('بيتزا برجر برجرات بيرجر شاورما شاورمه كريب كريبات فول طعميه فلافل كشري مكرونه بشاميل سجق كبده حواوشي فطير فطيره ' +
    'مشويات مشوي كباب كفته كفتة ريش فراخ فرخه دجاج بانيه استربس سمك جمبري كاليماري سوشي رز سلطه سلطات بطاطس شيبسي عيش سندوتش ' +
    'سندوتشات ساندوتش ساندوتشات طاجن طواجن محشي ممبار حمام بط لحمه موزه نيفه شيش طاووق تشكن شكن ناجتس ستيك باستا لازانيا هوت دوج ' +
    'شوربه عدس فته تورته كيك جاتوه بسبوسه كنافه قطايف ايسكريم جيلاتي وافل دونات بان كيك بانكيك كوكيز شوكولاته حلويات حلو ' +
    'رز بلبن امعلي مهلبيه قهوه نسكافيه كابتشينو لاتيه اسبرسو موكا شاي عصير عصاير مانجا فراوله برتقال ليمون جوافه موز قصب سوبيا ' +
    'كركديه سحلب حلبه ينسون نعناع ميلك شيك سموزي موهيتو بيبسي كولا سفن سبرايت ميرندا مياه ميه صودا شيشه معسل تفاح فحم ' +
    'تذكره تذاكر تيكت تيكتس دخول اشتراك فشار كورن بوب كورن بولينج بلياردو بلايستيشن جيم ركنه ركن باركينج جراج تاكسي اوبر بنزين ' +
    'طبق اطباق وجبه وجبات جبنه جبن زبادي لبن بيض عيش فينو حلاوه طحينه علبه علب كوبايه كوبايات فنجان كاس ساندويتش حته حتت صنيه صواني').split(/\s+/));
  /* Names that are also everyday words: a name when they come in a list of people. */
  const NAME_WORDS = new Set(["علي", "منه", "امل", "هدي", "فرح", "نور", "رحمه", "هبه", "عزه", "ايه"]);
  const bareWord = t => String(t || '').replace(/^[وف](?=..)/, '').replace(/^(ال|بال|وال|لل)(?=..)/, '');
  const isFood = t => FOOD.has(t) || FOOD.has(bareWord(t)) || FOOD.has(bareWord(t).replace(/(ات|ين)$/, ''));
  /* Paid per head: «التذكرة بـ150» with three people is three tickets. */
  const PER_HEAD = new Set(['تذكره', 'تيكت', 'دخول', 'اشتراك']);
  /* «X ماكانش معانا»: X wasn't there after all. */
  const NOT_THERE = /^(مكانش|ماكانش|مكنش|ماكنش|مجاش|ماجاش|ماجتش|مجتش|مكانتش|ماكانتش)$/;
  /* «انا وصاحبي محمود» / «مع البنات منة وهاجر»: the word before the name isn't part of it. */
  const REL = /^[و]?(صاحبي|صاحبتي|صحبتي|اخويا|اختي|البنات|الشباب|الولاد|الجماعه|صحابي|اصحابي|اخواتي|زميلي|زميلتي|خطيبتي|خطيبي|مراتي|جوزي|المدام|عمي|خالي|عمتي|خالتي)$/;
  /* The ones named right after these are the outing's group, not «the ones who ate this». */
  const GROUP_START = /^[وف]?(خرجت|خرجنا|خلقت|خلقنا|طلعت|طلعنا|روحنا|رحنا|كنا|قعدنا|اتقابلنا|اتجمعنا|نزلنا|مع|معايا|معانا|كان|وكان)$/;
  /* «سامي ماكلش بيتزا», «انا ماشربتش»: not on that item. */
  const NEG_EAT = /^[وف]?(مااكلش|ماكالش|مكالش|ماجابش|مجابش|ماجبتش|مجبتش|ماشتراش|مشتراش|ماشتريتش|مشتريتش|ماطلبوش|مالوش|ملوش|مالهاش|ملهاش|ماكلش|مكلش|ماكلتش|مكلتش|ماكلوش|مكلوش|ماكلتهاش|ماشربش|مشربش|ماشربتش|مشربتش|ماشربوش|ماخدش|مخدش|ماخدتش|مخدتش|ماخدوش|ماطلبش|ماطلبتش|مطلبتش|مكانش ليه)$/;
  const DROP = /^[و]?(شيل|امسح|الغي|احذف|شيلي|امسحي|شيله|شيلها|امسحه|امسحها|الغيه|الغيها|متحسبش|ماتحسبش|متحطش|ماتحطش|بلاش|طلع|طلعه|طلعها|اشطب|شطب)$/;
  /* «تاني/تالت/رابع…» and «واحد» mean another one, not a correction of the last. */
  const ORD = /^[و]?(تاني|تانيه|تالت|تالته|رابع|رابعه|خامس|خامسه|سادس|سادسه|التاني|التالت|الرابع)$/;
  const BACK = /^(دي|ده|دى|هي|هو|دول|كانت|كان|كده|كدا|قصدي|اقصد|مش|لا)$/;
  const SELF = /^(لنفسه|لنفسها|نفسه|نفسها|نصيبه|نصيبها|حقه|حقها)$/;
  /* «دفع لنفسه لوحده / حسابه لوحده / حساب تاني»: a separate bill, so he's out of the shared things. */
  const APART = /^(لوحده|لوحدها|منفصل|تاني|تانيه|لواحده)$/;
  const NEG_PAY = /^[وف]?(مادفعش|مدفعش|ماحاسبش|محاسبش|مادفعتش|مدفعتش|ماحاسبتش)$/;
  const GROUP_N = { 'الاتنين': 2, 'الاثنين': 2, 'التلاته': 3, 'الثلاثه': 3, 'الاربعه': 4, 'الخمسه': 5, 'السته': 6 };
  /* Words that really start with «و», so it isn't taken for «and». */
  const WAW_WORD = /^(وجبه|وجبات|وافل|ورق|ورد|وشاح|ولاعه)$/;
  const EAT = /^[وف]?(اكل|اكلت|اكلنا|اكلوا|كلنا|طلب|طلبت|طلبنا|طلبوا|شرب|شربت|شربنا|شربوا|اخد|اخدت|اخدنا|اخدوا|خد|خدت|خدنا|خدوا|جاب|جابت|جابه|جابها|جبت|جبنا|جابوا|اشترت|اشتري|اشتريت|اشترينا|اشتروا|اتعشينا|اتغدينا|فطرنا|اتسحرنا|اتعشيت|اتغديت|فطرت|اتعشوا|اتغدوا)$/;
  const PAY3 = /^[وف]?(دفع|حاسب|دفعها|دفعه|دفعلنا|حاسبلنا|عزمنا|عزمني|عزمنى|عزمهم|عزمتنا|عزمتني)$/;
  const PAY1 = /^[وف]?(دفعت|حاسبت|دفعتها|دفعته|دفعتهم|حاسبتها|عزمتهم|عزمت|عزمته|عزمتها)$/;
  const TREAT = /^[وف]?(عزمنا|عزمني|عزمنى|عزمهم|عزمتنا|عزمتني)$/;
  const CASH_CUE = /^[وف]?(دفعلي|دفعهولي|دفعهالي|اداني|ادالي|اداهولي|ادهالي|ادهولي|اديني|حاسبني|رجعلي|رجعهولي|حولي|حوللي|دفعوا|حاسبوني|ادوني|دفعولي|ادتني|ادتلي|ادتهولي|ادتهالي|دفعتلي|حولتلي|حوللتلي|حاسبتني|رجعتلي|ادتنى)$/;
  const DEBT_CUE = /^[وف]?(عليه|عليهم|عليها|هيدفع|هيدفعلي|هيدفعوا|هيحاسبني|هيحاسبوني|هيديني|هيدوني|هيرجعلي|بعدين|دين|ديون|لسه|مادفعش|مادفعوش|ماادانيش|ماداش|هيسدد|هيسددوا|هيحول|هيحولي|هيحولولي|هيدفعولي|هيدفعولنا|هيدفعوها|هيبعتلي|هيبعتولي|هيدوهولي|هيرجعوا|هيرجعولي|هتدفع|هتدفعلي|هتحولي|هتحوللي|هتديني|هترجعلي|هتسدد|هتحاسبني|مادفعتش|لسه)$/;
  const MY_CASH = /^[وف]?(اديته|اديتله|اديتهاله|دفعتله|دفعتلها|حاسبته|حاسبتها|حولتله|حولتلها|اديتها|اديتلها|اديتهوله|بعتله|بعتلها|بعتلهم|حولتلهم|اديتهم|ادتله|ادتلها|اديتهاله)$/;
  const MY_DEBT = /^[وف]?(هدفعله|هدفعلها|هديله|هديلها|هحاسبه|هحاسبها|هسدده|هسددها|هحوله|هحولها|هحولله|هرجعله|هرجعلها|هديها|هديه|هديهوله|هديهالها|هبعتله|هبعتلها|هحولهاله|هدفعهوله|ماديتهوش|ماديتهاش|ماديتوش|مديتهوش|مديتهاش|محولتلوش|ماحولتلوش|محولتلهاش|ماحولتلهاش|مادفعتلوش|مادفعتلهاش|مدفعتلوش|مدفعتلهاش|هنحوله|هنحولها|هنديله|هنديها|هنديلها|هندفعله|هندفعلها|هنرجعله|هنرجعلها|هنحاسبه|هنحاسبها|هنسدده|هنسددها)$/;
  const PRICE_PRE = new Set(['ب', 'بسعر', 'سعر', 'سعرها', 'سعره', 'سعرهم', 'تمن', 'تمنها', 'تمنه', 'تمنهم', 'بقيمه', 'حقها', 'حقه', 'حقهم']);
  const TOTAL_W = new Set(['حساب', 'الحساب', 'والحساب', 'فاتوره', 'الفاتوره', 'والفاتوره', 'الشيك', 'المجموع', 'الاجمالي', 'الكل', 'التوتال']);
  const SVC_W = new Set(['خدمه', 'الخدمه', 'والخدمه', 'سيرفس', 'السيرفس', 'service']);
  const TAX_W = new Set(['ضريبه', 'الضريبه', 'والضريبه', 'vat', 'القيمه']);
  const UNIT_W = new Set(['واحده', 'الواحده', 'للواحده', 'واحد', 'الواحد', 'للواحد']);
  const CUR = new Set(['جنيه', 'جنيهات', 'ج', 'جم', 'ريال', 'درهم', 'دولار']);
  const CLAUSE_W = new Set(['وبعدين', 'كمان', 'وكمان', 'والحساب', 'الحساب', 'وبالنسبه', 'بالنسبه', 'اما', 'واما']);
  const MEALS = { 'عشا': 'عشا', 'العشا': 'عشا', 'اتعشينا': 'عشا', 'غدا': 'غدا', 'الغدا': 'غدا', 'اتغدينا': 'غدا', 'فطار': 'فطار', 'الفطار': 'فطار',
    'فطرنا': 'فطار', 'اتعشيت': 'عشا', 'اتغديت': 'غدا', 'فطرت': 'فطار', 'سحور': 'سحور', 'اتسحرنا': 'سحور', 'قهوه': 'قعدة قهوة', 'كافيه': 'قعدة كافيه', 'الكافيه': 'قعدة كافيه', 'سينما': 'سينما',
    'السينما': 'سينما', 'رحله': 'رحلة', 'مصيف': 'مصيف', 'فسحه': 'فسحة', 'بولينج': 'بولينج', 'ماتش': 'ماتش', 'الماتش': 'ماتش' };

  /* Names that really start with «و» («وليد»): the «و» isn't "and". */
  const WAW_NAMES = new Set(['وليد', 'وائل', 'وفاء', 'وجيه', 'وسام', 'وعد', 'وحيد', 'ورده', 'وداد', 'وفيق', 'وهبه', 'ولاء', 'وئام']);
  const dropWaw = t => WAW_NAMES.has(t) ? t : t.replace(/^و(?=..)/, '');
  const numberish = t => /^\d/.test(t) || /^[وب]?\d/.test(t);
  const unPrefix = t => WAW_NAMES.has(t) ? t : /^و/.test(t) && WAW_NAMES.has(t.slice(1)) ? t.slice(1) : t.replace(/^(ومع|مع|ول|وب|و|ل|ب)(?=..)/, '');
  const word = t => /^[\p{L}]+$/u.test(t);

  /* Splits what was said into clauses: at punctuation, at «بعدين/كمان», and where a new «و…» starts something new
     (a name, «انا» or a verb) right after something that isn't a name, so «احمد وسامي» stays one list. */
  function clauses(text) {
    const out = [];
    String(text || '').replace(/(\d)\s*[%٪]/g, '$1 في المية').replace(/(^|\s)(و?)ب(ال|أل|ال)ف(?=\s|$)/g, '$1$2ب الف').split(/[.,،؛!?؟\n]+/).forEach(sentence => {
      const orig = P.tokenize(sentence);
      if (!orig.length) return;
      const n = orig.map(N);
      for (let i = n.length - 2; i >= 0; i--) {
        /* «ما دفعش», «ما كلش»: one negative word. */
        if (/^و?ما$/.test(n[i]) && /..ش$/.test(n[i + 1])) { n.splice(i, 2, n[i] + n[i + 1]); orig.splice(i, 2, orig[i] + orig[i + 1]); }
      }
      for (let i = 0; i < n.length; i++) {
        /* «خرجت عن احمد»: the phone heard «مع» as «عن». */
        if (n[i] === 'عن' && i > 0 && /^[وف]?(خرجت|خرجنا|خلقت|خلقنا|طلعت|طلعنا|روحنا|رحنا|نزلت|نزلنا)$/.test(n[i - 1])) { n[i] = 'مع'; orig[i] = 'مع'; }
        /* «جبنا اكل بـ920»: «اكل» there is the food, not the verb. */
        if (/^و?(اكل|الاكل)$/.test(n[i]) && i > 0 && EAT.test(n[i - 1])) { n[i] = 'الاكل'; orig[i] = 'الأكل'; }
      }
      /* The phone sometimes writes a bit twice («بـ920 بـ920», «جبنا اكل جبنا اكل»): keep it once. */
      for (let len = 4; len >= 1; len--) for (let i = 0; i + 2 * len <= n.length; i++) {
        const a = n.slice(i, i + len).join(' '), b = n.slice(i + len, i + 2 * len).join(' ');
        if (a === b && (len > 1 || /\d/.test(a))) { n.splice(i + len, len); orig.splice(i + len, len); i--; }
      }
      for (let i = n.length - 1; i >= 0; i--) {
        /* «تمن بيتزا» is "the price of pizza", not the number eight. */
        if (/^[و]?تمن$/.test(n[i]) && n[i + 1] && !P.numberRuns([n[i + 1]]).length) { n[i] = 'حق'; orig[i] = 'حق'; continue; }
        /* «برجرين», «عصيرين», «كوبايتين شاي»: two of them. */
        if (!P.numberRuns([n[i]]).length && !FOOD.has(n[i]) && !FOOD.has(bareWord(n[i]))) {
          for (const pre of ['', 'و', 'ب', 'وب', 'ال', 'وال', 'بال']) {
            if (pre && !n[i].startsWith(pre)) continue;
            const m = /^(.{2,}?)(تين|ين)$/.exec(n[i].slice(pre.length));
            const base = m && (m[2] === 'تين' ? m[1] + 'ه' : m[1]);
            if (!base || !FOOD.has(base)) continue;
            /* «عدد» keeps «بـ240 وعصيرين» from reading as 242. */
            n.splice(i, 1, pre + 'عدد', '2', base);
            orig.splice(i, 1, pre + 'عدد', '2', orig[i].slice(pre.length).replace(/(تين|ين)$/, m[2] === 'تين' ? 'ة' : ''));
            break;
          }
        }
      }
      out.push({ orig, n });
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
      for (const cand of [tok, tok.replace(/^[وف](?=..)/, ''), unPrefix(tok)]) {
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
        && !NOT_THERE.test(t) && !NEG_EAT.test(tok) && !DROP.test(tok) && P.numberRuns([tok]).length === 0;
    };
    /* A person: name-like and not food. An item name: name-like, or food, or a meal word («قهوة»). */
    /* Names don't start with «ال» («مع الشغل», «التذاكر»), unless the app already knows one that does. */
    const personLike = tok => nameLike(tok) && !isFood(tok) && !(/^ال../.test(unPrefix(tok)) && !known.has(unPrefix(tok)));
    const itemLike = tok => (nameLike(tok) && !MEALS[bareWord(tok)]) || (word(unPrefix(tok)) && isFood(tok));
    const cleanOrig = (o, n) => (unPrefix(n) !== n ? o.slice(n.length - unPrefix(n).length) : o);

    const sentences = clauses(text);
    sentences.forEach(sn => {
      for (let i = sn.n.length - 2; i >= 0; i--) {
        if (!REL.test(sn.n[i]) || /^و/.test(sn.n[i + 1]) || REL.test(sn.n[i + 1]) || !(personLike(sn.n[i + 1]) || NAME_WORDS.has(sn.n[i + 1]))) continue;
        const w = /^و/.test(sn.n[i]) ? 'و' : '';
        sn.n.splice(i, 2, w + sn.n[i + 1]);
        sn.orig.splice(i, 2, w + sn.orig[i + 1]);
        if (i > 0 && /^و?(ابن|بنت|ولاد)$/.test(sn.n[i - 1])) {
          const w2 = /^و/.test(sn.n[i - 1]) ? 'و' : '';
          sn.n.splice(i - 1, 2, w2 + sn.n[i].replace(/^و/, ''));
          sn.orig.splice(i - 1, 2, w2 + sn.orig[i].replace(/^و/, ''));
        }
      }
    });
    /* Pass 1: names, from known people, «مع X وY», «انا وX», and «X دفع». */
    sentences.forEach(({ orig, n }) => {
      n.forEach((t, i) => {
        who(t);
        const startsList = /^[و]?(مع|معايا|معانا)$/.test(t) || (/^[وف]?انا$/.test(t) && /^و/.test(n[i + 1] || ''))
          || /^[وف]?(عزمت|عزمنا)$/.test(t);
        if (/^وانا$/.test(t) && i > 0) {
          const back = [];
          for (let j = i - 1; j >= 0; j--) {
            const tj = n[j];
            if (!(personLike(tj) || NAME_WORDS.has(unPrefix(tj))) || who(tj) === 'me') break;
            back.unshift(j);
            if (dropWaw(tj) === tj) break;
          }
          if (back.length && dropWaw(n[back[0]]) === n[back[0]] && (back[0] === 0 || GROUP_START.test(n[back[0] - 1]) || REL.test(n[back[0] - 1]))) back.forEach(j => { const d = dropWaw(n[j]); addPerson(d !== n[j] ? orig[j].slice(1) : orig[j], d); });
        }
        if (startsList) {
          let last = null;
          for (let j = i + 1; j < n.length; j++) {
            const tj = n[j];
            if (tj === 'و' || /^و?(هو|هي)$/.test(tj)) continue;
            if (/^[وف]?انا$/.test(tj) || /^(صحابي|اصحابي|الشله|صحابنا)$/.test(tj)) { last = null; continue; }
            if (j > i + 1 && !/^و/.test(tj) && n[j - 1] !== 'و') {
              /* A second word right after a name is its family name: «احمد فتوح». */
              if (last && !last.full && personLike(tj) && !known.has(tj) && !people.some(p => p.key === tj) && !PAY3.test(n[j + 1] || '') && !PAY1.test(n[j + 1] || '')) {
                last.key = last.key + ' ' + tj; last.name = last.name + ' ' + orig[j]; last.full = true;
                continue;
              }
              break;
            }
            if (!personLike(tj) && !NAME_WORDS.has(unPrefix(tj))) break;
            /* «عزمنا على العشا»: «على» there is the word, not Ali. */
            if (unPrefix(tj) === 'علي' && !/^و/.test(tj) && (/^ال/.test(n[j + 1] || '') || MEALS[bareWord(n[j + 1] || '')] || j === i + 1 && /عزم/.test(t))) break;
            /* In a list only the «و» comes off: «وباسم» is Basem, not «اسم». */
            const bare = dropWaw(tj);
            last = addPerson(bare !== tj ? orig[j].slice(1) : orig[j], bare);
          }
        }
        if (EAT.test(t) && i > 0 && !/(نا|ت)$/.test(unPrefix(t).replace(/^[وف]/, '')) || /^[وف]?(جابت|اكلت|شربت|اخدت|خدت|اشترت|طلبت)$/.test(t) && i > 0) {
          const pj = n[i - 1];
          if (!who(pj) && personLike(pj) && (i === 1 || !EAT.test(n[i - 2]))) addPerson(cleanOrig(orig[i - 1], pj), unPrefix(pj));
        }
        if (PAY3.test(t) || CASH_CUE.test(t) || DEBT_CUE.test(t) && /^(عليه|هيدفع|هيدفعلي)$/.test(t)) {
          let j = i - 1;
          while (j >= 0 && /^(هو|هي|اللي|الي|كان|بقي|بقى)$/.test(n[j])) j--;
          if (j >= 0 && !who(n[j]) && personLike(n[j]) && (j === 0 || !EAT.test(n[j - 1]))) addPerson(cleanOrig(orig[j], n[j]), unPrefix(n[j]));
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
        /* «انا واحمد وسامي واحمد اكل…»: a name said again starts something new about that person. */
        const again = /^و../.test(t) && who(t) && who(t) !== 'me' && cur.n.some(x => who(x) === who(t));
        const newStart = cur.n.length && (CLAUSE_W.has(t) || again
          || (/^و../.test(t) && !prevMention && (who(t) || EAT.test(t) || PAY3.test(t) || PAY1.test(t) || MY_CASH.test(t) || MY_DEBT.test(t))));
        if (newStart) { cl.push(cur); cur = { orig: [], n: [] }; }
        cur.orig.push(orig[i]); cur.n.push(t);
      });
      if (cur.n.length) cl.push(cur);
    });

    /* Which clause said what about a person: a later correction wins («محمود دفع لنفسه … لا محمود مادفعش هو عليه»). */
    const ownAt = {}, statusAt = {};
    const res = { title: '', people, items: [], payer: null, accountId: null, svc: null, tax: null, status: {}, allStatus: null, myShare: null, total: null, treat: false, self: [], ownPaid: [] };
    const all = cl.flatMap(c => c.n).join(' ');

    /* Title: the meal or what you did, and where. */
    let meal = '', place = '';
    cl.forEach(({ orig, n }) => n.forEach((t, i) => {
      const b = unPrefix(t);
      if (!meal && (MEALS[t] || MEALS[b])) meal = MEALS[t] || MEALS[b];
      /* «مطعم اسمه البرنس». */
      if (!place && /^(اسمه|اسمها)$/.test(t) && n[i + 1] && word(n[i + 1])) place = orig[i + 1];
      if (!place && (t === 'في' || t === 'فى') && n[i + 1] && nameLike(n[i + 1]) && !who(n[i + 1])) place = orig[i + 1] + (n[i + 2] && nameLike(n[i + 2]) && !who(n[i + 2]) && !EAT.test(n[i + 2]) ? ' ' + orig[i + 2] : '');
    }));
    res.title = meal ? meal + (place ? ' في ' + place : '') : place ? 'خروجة في ' + place : '';

    /* Payer. */
    const PRON = /^و?(هو|هي|اللي|الي|كان|بقي|بقى)$/;
    let lastP = null;
    const subjectAt = (n, i) => { let j = i - 1, pron = false; while (j >= 0 && PRON.test(n[j])) { if (/^و?(هو|هي)$/.test(n[j])) pron = true; j--; } const p = j >= 0 ? who(n[j]) : null; return p || (pron ? lastP : null); };
    cl.forEach(({ n }, ci) => n.forEach((t, i) => {
      if (i > 0) { const q = who(n[i - 1]); if (q && q !== 'me') lastP = q; }
      /* «سامح دفعلي تمن العشا»: he paid for me. */
      if (/^[وف]?(دفعلي|دفعتلي|حاسبلي|حاسبتلي|دفعهولي)$/.test(t) && /^(حق|تمن)$/.test(n[i + 1] || '')) { const p = subjectAt(n, i); if (p && p !== 'me') { res.payer = p; return; } }
      /* «سارة دفعت» is Sara paying (she), not «I paid». */
      /* «وهي دفعت»: the last woman/person named before. */
      const lastNamed = () => { for (let k = i - 2; k >= 0; k--) { const p = who(n[k]); if (p && p !== 'me') return p; } return people.length ? people[people.length - 1].key : null; };
      const she = PAY1.test(t) && i > 0 ? (/^و?هي$/.test(n[i - 1]) ? lastNamed() : subjectAt(n, i)) : null;
      if (she && she !== 'me') { res.payer = she; return; }
      if (PAY1.test(t) && !/^(نصيبي|حقي)$/.test(n[i + 1] || '')) { res.payer = 'me'; if (TREAT.test(t) || /عزمت/.test(t)) res.treat = false; }
      if (PAY3.test(t)) {
        let p = subjectAt(n, i);
        if (!p) for (let k = i + 1; k <= i + 3 && k < n.length; k++) { if (n[k] === 'الحساب') continue; p = who(n[k]); if (p) break; }
        if (p && p !== 'me' && /^(حسابه|حسابها|اللي عليه|اكله|حاجته|حاجتها)$/.test(n[i + 1] || '') && n.slice(i + 2, i + 5).some(x => APART.test(x))) { res.self.push(p); return; }
        if (p && p !== 'me' && n.slice(i + 1, i + 3).some(x => SELF.test(x))) {
          const tail = n.slice(i + 1, i + 7);
          if (tail.some(x => APART.test(x)) || /^(حسابه|حسابها)$/.test(n[i + 1] || '') && APART.test(n[i + 2] || '')) res.self.push(p);
          else { res.ownPaid.push(p); ownAt[p] = ci; }
          return;
        }
        if (p && !(p !== 'me' && /^(نصيبه|حقه)$/.test(n[i + 1] || ''))) { res.payer = p; if (TREAT.test(t)) res.treat = p !== 'me'; }
      }
      if ((t === 'الحساب' || t === 'والحساب') && /^(علي|على)$/.test(n[i + 1] || '')) { const p = who(n[i + 2]); if (p) res.payer = p; }
      if (/^(علي|على)$/.test(t) && n[i + 1] === 'حسابي') res.payer = 'me';
    }));
    cl.forEach(({ n }) => n.forEach((t, i) => {
      if (!NEG_PAY.test(t) || !SELF.test(n[i + 1] || '')) return;
      const p = subjectAt(n, i);
      if (!p || p === 'me') return;
      res.self = res.self.filter(x => x !== p);
      if (!res.ownPaid.includes(p)) res.ownPaid.push(p);
    }));
    if (/الحساب عليا|عزمتهم|انا اللي عزمت/.test(all)) res.payer = 'me';
    /* «كل واحد دفع لنفسه / حسابه»: nobody owes anybody; I record only my part. */
    if (/كل واحد (دفع|حاسب|دفع حسابه|حاسب علي|حاسب على) ?(لنفسه|حسابه|بتاعه|نفسه|علي نفسه|على نفسه)?/.test(all) && /كل واحد (دفع|حاسب)/.test(all)) { if (!res.payer) res.payer = 'me'; res.allStatus = 'cash'; res.eachOwn = true; }

    /* Numbers: percentages, the whole bill, quantities and prices. */
    const runs = [];
    const hasTotal = cl.some(c => P.numberRuns(c.n).some(r => [c.n[r.from - 1], c.n[r.from - 2], c.n[r.from - 3]].some(x => TOTAL_W.has(x || ''))));
    const payNums = cl.reduce((k, c) => k + P.numberRuns(c.n).filter(r => PAY1.test(c.n[r.from - 1] || '') || PAY3.test(c.n[r.from - 1] || '')).length, 0);
    cl.forEach((c, ci) => P.numberRuns(c.n).forEach(r => {
      const prev = c.n[r.from - 1] || '', prev2 = c.n[r.from - 2] || '', next = c.n[r.to] || '';
      const first = c.n[r.from];
      let kind;
      const said = runs.some(q => q.value === r.value && (q.kind === 'price' || q.kind === 'total'));
      if (prev === 'مش' || (prev === 'لا' && prev2 === 'مش') || prev === 'بدل' || (prev === 'مش' && prev2 === 'لا')) kind = 'ref';
      else if (said && (prev === 'من' || prev === 'ال' || /^(من|اصل)$/.test(prev2) || [prev, prev2, c.n[r.from - 3] || ''].some(x => SELF.test(x) || PAY3.test(x) || PAY1.test(x) || NEG_PAY.test(x)))) kind = 'ref';
      else if (SVC_W.has(prev) || SVC_W.has(prev2)) kind = 'svc';
      else if (TAX_W.has(prev) || TAX_W.has(prev2)) kind = 'tax';
      else if (/^ب/.test(first) && P.numberRuns([first.slice(1)]).length || PRICE_PRE.has(prev)) kind = 'price';
      /* «كنا خمسة»: how many we were, not money. */
      else if (/^[و]?(كنا|احنا|كل|لكل)$/.test(prev) || /^(افراد|اشخاص|انفار|نفر|افرد)$/.test(next)) kind = 'count';
      /* «احمد اداني 150», «انا دفعت 200 وفادي دفع 200»: money handed over, not something bought. */
      else if ((CASH_CUE.test(prev) || MY_CASH.test(prev) || MY_DEBT.test(prev) || DEBT_CUE.test(prev) || /^[وف]?(عليه|عليها|عليهم|عليا)$/.test(prev) || ((payNums > 1 || hasTotal) && (PAY1.test(prev) || PAY3.test(prev)))) && !/^(حق|حقه)$/.test(next)) kind = 'paid';
      else if ([prev, prev2, c.n[r.from - 3] || ''].some(x => TOTAL_W.has(x))) kind = runs.some(q => q.kind === 'price') && c.n.some(x => BACK.test(x) || /^(غلط|قصدي|اقصد|لا)$/.test(x)) ? 'price' : 'total';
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
      let stop = '';
      for (let j = v - 1; j >= start; j--) {
        const p = who(c.n[j]);
        if (p) subj.push(p); else if (!/^(و|هو|هي|هما|هم|همه|اللي|الي|كمان|وكمان|برضه)$/.test(c.n[j]) && !GROUP_N[c.n[j]]) { stop = c.n[j]; break; }
      }
      const verb = unPrefix(c.n[v]).replace(/^[وف]/, '');
      if (subj.length && GROUP_START.test(stop)) return /وا$/.test(verb) ? allPeople().filter(x => x !== 'me') : /نا$/.test(verb) ? 'all' : null;
      if (/وا$/.test(verb) && subj.length) return subj.filter(x => x !== 'me');
      if (subj.length && /ت$/.test(verb) && subj.includes('me')) return ['me'];
      if (subj.length) return [...new Set(/نا$/.test(verb) ? ['me', ...subj] : subj)];
      if (/نا$/.test(verb)) return 'all';
      if (/ت$/.test(verb) && /^[وف]?انا$/.test(c.n[v + 1] || '') && /^و/.test(c.n[v + 2] || '')) {
        const after = [];
        for (let k = v + 1; k < c.n.length; k++) { const p = who(c.n[k]); if (p) after.push(p); else break; }
        if (after.length > 1) return after;
      }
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
        if (itemLike(c.n[k]) && !who(c.n[k]) && !ORD.test(c.n[k])) {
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
        let stop = '';
        for (let j = v - 1; j >= start; j--) {
          const p = who(c.n[j]);
          if (p) subj.push(p); else if (!/^(و|هو|هي|هما|هم|همه|اللي|الي|كمان|وكمان|برضه)$/.test(c.n[j])) { stop = c.n[j]; break; }
        }
        const verb = unPrefix(c.n[v]).replace(/^[وف]/, '');
        /* «خرجت انا وعلي، اكلنا…»: those names are the group, so «we» is everyone; «هما اكلوا» is everyone but me. */
        const group = subj.length && GROUP_START.test(stop);
        if (group) subj.length = 0;
        if (/وا$/.test(verb)) { const s = (subj.length ? subj : allPeople()).filter(x => x !== 'me'); if (s.length) subj.splice(0, subj.length, ...s); }
        /* «we ate» includes me even when only the others were named. */
        /* «انا واحمد وسامي اشتريت…»: «اشتريت» is only me, whoever was named before it. */
        if (subj.length && /ت$/.test(verb) && subj.includes('me')) eaters = ['me'];
        else if (subj.length) eaters = [...new Set(/نا$/.test(verb) ? ['me', ...subj] : subj)];
        /* «اخدت انا وعمرو…»: the people right after the verb are who had it. */
        else if (/ت$/.test(verb) && /^[وف]?انا$/.test(c.n[v + 1] || '') && /^و/.test(c.n[v + 2] || '')) {
          const after = [];
          for (let k = v + 1; k < c.n.length; k++) { const p = who(c.n[k]); if (p) after.push(p); else break; }
          if (after.length > 1) eaters = after;
        }
        else if (/نا$/.test(verb)) eaters = 'all';
        else if (/(ت)$/.test(verb)) eaters = seg.some(i => i > v && /^و?(مع|معا|معاهم|معاه|معاها)$/.test(c.n[i])) ? 'all' : ['me'];
        if (/وا$/.test(verb) && subj.length) eaters = [...subj];
        /* «عمر عزمنا، انا وخالد اكلنا…»: whoever treated ate too. */
        if (res.treat && res.payer && Array.isArray(eaters) && /نا$/.test(verb) && !eaters.includes(res.payer)) eaters = 'all';
      }
      const body = seg.filter(i => i > v);
      const payVerb = t => PAY1.test(t) || PAY3.test(t) || CASH_CUE.test(t) || DEBT_CUE.test(t) || MY_CASH.test(t) || MY_DEBT.test(t);
      const subjOfPay = i => { if (/^(علي|على)$/.test(c.n[i - 1] || '') && TOTAL_W.has(c.n[i - 2] || '')) return true; let k = i + 1; while (k < c.n.length && PRON.test(c.n[k])) k++; return payVerb(c.n[k] || ''); };
      /* «محمد مالوش دعوه بالحلو»: a name before «didn't have» is the opposite of who had it. */
      const mentioned = body.filter(i => !subjOfPay(i) && !NEG_EAT.test(c.n[i + 1] || '') && !NOT_THERE.test(c.n[i + 1] || '')).map(i => who(c.n[i])).filter(Boolean);
      if (!eaters && seg.some(i => /عزم/.test(c.n[i]))) eaters = 'all';
      /* Names after «مع / عزمت» are who came, not who had this. */
      if (!eaters && mentioned.length && !seg.some(i => /^[وف]?(عزمت|عزمنا|مع|معايا|معانا)$/.test(c.n[i]) || GROUP_START.test(c.n[i]))) eaters = mentioned;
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
      /* Said after the price: «قهوة بـ40 لعمر» (whose), «دفعت 300 تمن بيتزا» (what). */
      let tailName = '';
      if (c.n[after] && /^ل../.test(c.n[after]) && who(c.n[after]) && who(c.n[after]) !== 'me') { eaters = [who(c.n[after])]; after++; }
      else if (/^(حق|حقه)$/.test(c.n[after] || '')) {
        const k = after + 1;
        if (c.n[k] && itemLike(c.n[k]) && !who(c.n[k])) { tailName = c.orig[k]; after = k + 1; } else after = k;
      }
      else if (c.n[after] && isFood(c.n[after]) && !who(c.n[after]) && !seg.some(i => i > v && isFood(c.n[i]))) { tailName = /^و../.test(c.n[after]) ? '' : c.orig[after]; if (tailName) after++; }
      lastEnd = { ci: r.ci, i: after };
      if (excl.length) eaters = (eaters === 'all' ? allPeople() : eaters).filter(p => !excl.includes(p));
      const qtyRun = runs.find(q => q.ci === r.ci && q.kind === 'qty' && q.from >= (v >= 0 ? v + 1 : start) && q.to <= r.from);
      const qty = qtyRun ? Math.max(1, Math.round(qtyRun.value)) : 1;
      const nameToks0 = body.filter(i => !(qtyRun && i >= qtyRun.from && i < qtyRun.to) && !who(c.n[i]) && itemLike(c.n[i]) && !PRICE_PRE.has(c.n[i]) && !ORD.test(c.n[i]) && !/^(لوحده|لوحدها|لوحدي|لوحدنا|بس|كمان)$/.test(c.n[i]));
      /* «بالحلو … والحلو»: the same word said twice is one name. */
      const seenW = new Set();
      const nameToks = nameToks0.filter(i => { const k = bareWord(c.n[i]).replace(/^(بال|ب)(?=..)/, ''); if (seenW.has(k) || (i > 0 && NEG_EAT.test(c.n[i - 1]) || /^(دعوه)$/.test(c.n[i - 1] || ''))) return false; seenW.add(k); return true; });
      const segWords = seg.map(i => c.n[i]);
      /* «تاني/تالت/كمان» = another one. «واحد» too, but only with no name: «بيتزا واحدة بـ…» just describes the pizza. */
      const another = !segWords.some(t => BACK.test(t)) && (segWords.some(t => ORD.test(t) || /^[و]?(كمان|وكمان)$/.test(t)) || (!nameToks.length && segWords.some(t => /^[و]?(واحد|واحده)$/.test(t))));
      const near = nameToks.filter((i, k) => nameToks.slice(k).every((j, kk) => kk === 0 || j - nameToks[k + kk - 1] <= 2));
      let name = (near.length ? near : nameToks).slice(0, 3).map(i => /^و../.test(c.n[i]) && !WAW_WORD.test(c.n[i]) ? c.orig[i].slice(1) : c.orig[i]).join(' ');
      /* «واحد تاني بـ500» after «اشترى تيشرتين»: another one of the same thing. */
      if (!name && another) name = (cctx[r.ci] && cctx[r.ci].noun && (!lastItem || cctx[r.ci].ci > lastItem.ci) ? cctx[r.ci].noun : lastItem ? lastItem.name : '') || '';
      if (!name && tailName) name = tailName;
      if (!name && said && said.noun && !runs.some(q => q.ci === said.ci && q.kind === 'price') && !res.items.some(it => it.ci === said.ci || it.name === said.noun)) { name = said.noun; if (!eaters || eaters === 'all') eaters = said.eaters || 'all'; }
      if (!name) name = 'بند';
      const value = Math.round(r.value * 100);
      const price = unit || qty === 1 ? value : Math.round(value / qty);
      /* «كل واحد اخد طبق بـ60» or a ticket: one each, for everyone it's on. */
      const perHead = !qtyRun && ((v >= 2 && /^(كل|لكل)$/.test(c.n[v - 2]) && UNIT_W.has(c.n[v - 1])) || nameToks.some(i => PER_HEAD.has(bareWord(c.n[i])))
        || /^(للواحد|للواحده|للفرد|للشخص)$/.test(CUR.has(c.n[r.to] || '') ? c.n[r.to + 1] || '' : c.n[r.to] || ''));
      lastItem = { name, qty, price: perHead ? value : price, eaters, ci: r.ci, another, perHead, listed: v < 0 && eaters === 'all' && !excl.length };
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
    /* A price list and then who took what: «القميص بـ300 والبنطلون بـ500، محمد جاب قميصين وبنطلون، وندى جابت شراب».
       Each line becomes that person's, at the listed price; a price only listed (no one bought it) is dropped. */
    {
      /* Listed prices only: a line with no «ate/bought» verb in it. */
      const cat = merged.filter(m => m.name !== 'بند' && m.price > 0 && m.listed);
      const PLURAL = { 'قمصان': 'قميص', 'بناطيل': 'بنطلون', 'بنطلونات': 'بنطلون', 'جزم': 'جزمه', 'شرابات': 'شراب', 'فساتين': 'فستان', 'جواكت': 'جاكت', 'جاكيتات': 'جاكت', 'شنط': 'شنطه', 'كتب': 'كتاب', 'اقلام': 'قلم', 'كراسات': 'كراسه', 'كشاكيل': 'كشكول', 'طرح': 'طرحه', 'بلوزات': 'بلوزه', 'تيشيرتات': 'تيشيرت', 'تيشرتات': 'تيشرت', 'كوتشيات': 'كوتشي', 'كاسات': 'كاس', 'اطباق': 'طبق', 'تذاكر': 'تذكره', 'علب': 'علبه', 'كوبايات': 'كوبايه', 'ساعات': 'ساعه', 'نضارات': 'نضاره', 'ازايز': 'ازازه', 'بيتزات': 'بيتزا', 'سندوتشات': 'سندوتش', 'وجبات': 'وجبه' };
      const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (x, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
      const stem = w => bareWord(dropWaw(w)).replace(/^(ال|بال|وال)(?=..)/, '');
      /* Which listed thing a spoken word is, and how many it says («قميصين» is two). */
      const match = w => {
        const b = stem(w);
        const forms = [[b, 0]];
        if (/^ب../.test(b)) forms.push([b.slice(1), 0]);
        const du = /^(.{2,}?)(تين|ين)$/.exec(b);
        if (du) forms.push([du[1], 2], [du[1] + 'ه', 2]);
        if (PLURAL[b]) forms.push([PLURAL[b], 0]);
        if (/ات$/.test(b)) forms.push([b.slice(0, -2), 0], [b.slice(0, -2) + 'ه', 0]);
        for (const [x, q] of forms) for (const m of cat) { const k = stem(N(m.name).split(' ')[0]); if (k === x || (x.length >= 4 && k.length >= 4 && lev(k, x) <= 1)) return { m, q }; }
        return null;
      };
      const bought = [], used = new Set();
      cl.forEach((c, ci) => {
        const v = c.n.findIndex(t => EAT.test(t));
        if (v < 0 || runs.some(q => q.ci === ci && q.kind === 'price' && q.from > v)) return;
        const eaters = subjOf(c, v, 0);
        if (!eaters || eaters === 'all') return;
        let qty = 0;
        for (let k = v + 1; k < c.n.length; k++) {
          const t = c.n[k];
          if (who(t) || EAT.test(t) || PAY1.test(t) || PAY3.test(t)) break;
          const num = P.numberRuns([t.replace(/^و(?=\d)/, '')]);
          if (num.length && !match(t)) { qty = Math.round(num[0].value); continue; }
          const hit = match(t);
          if (!hit) continue;
          /* «قميص واحد» / «بنطلون كمان». */
          const after = c.n[k + 1] || '';
          const n1 = /^(واحد|واحده)$/.test(after) ? 1 : 0;
          bought.push({ name: hit.m.name, qty: qty || hit.q || n1 || 1, price: hit.m.price, eaters: [...eaters], ci, another: true });
          used.add(hit.m);
          qty = 0;
        }
      });
      if (bought.length) {
        for (let k = merged.length - 1; k >= 0; k--) if (used.has(merged[k])) merged.splice(k, 1);
        merged.push(...bought);
      }
    }
    /* Someone who paid for himself («محمود دفع لنفسه») isn't in the shared things, and owes nothing. */
    const selfP = [...new Set(res.self)];
    if (selfP.length) merged.forEach(it => { if (it.eaters === 'all') it.eaters = allPeople().filter(p => !selfP.includes(p)); });
    selfP.forEach(p => { res.status[p] = 'cash'; });
    /* Corrections said in words: «سامي ماكلش بيتزا» takes him off it, «شيل العصير» drops it, «شيل احمد» drops him. */
    const dropPeople = new Set();
    cl.forEach((c, ci) => c.n.forEach((t, i) => {
      const like = (m, noun) => { const a = ikey(m.name), b = ikey(noun); return a && b && (a.includes(b) || b.includes(a)); };
      /* «ماكلش غير…» is "only ate…", the opposite; left alone. */
      if (NEG_EAT.test(t) && c.n[i + 1] !== 'غير' && c.n[i + 1] !== 'الا') {
        let p = null;
        for (let j = i - 1; j >= Math.max(0, i - 2) && !p; j--) p = who(c.n[j]);
        if (!p && /(تش|تهاش)$/.test(t)) p = 'me';
        if (!p) return;
        let ni = i + 1;
        while (/^(دعوه|في|فى|ب|من|خالص)$/.test(c.n[ni] || '')) ni++;
        const nt = (c.n[ni] || '').replace(/^(بال|ب|وال)(?=..)/, '');
        const noun = nt && itemLike(nt) ? nt : '';
        const targets = noun ? merged.filter(m => like(m, noun)) : merged.filter(m => m.ci <= ci).slice(-1);
        targets.forEach(m => { m.eaters = (m.eaters === 'all' ? allPeople() : m.eaters).filter(x => x !== p); if (!m.eaters.length) m.eaters = 'all'; });
      }
      if (DROP.test(t) && c.n[i + 1]) {
        const p = who(c.n[i + 1]);
        if (p && p !== 'me') { dropPeople.add(p); return; }
        for (let k = merged.length - 1; k >= 0; k--) if (like(merged[k], c.n[i + 1])) merged.splice(k, 1);
      }
    }));
    res.items = merged.map(({ ci, another, listed, ...it }) => it);
    if (!res.items.length && res.total) res.items.push({ name: 'الحساب', qty: 1, price: res.total, eaters: 'all' });

    /* Account: one of the user's accounts by name, or cash / card / wallet words. */
    const accs = ctx.accounts || [];
    const bare = s => N(s).replace(/(^|\s)ال/g, '$1').trim();
    const said = ' ' + bare(all) + ' ';
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const byName = accs.filter(a => bare(a.name).length >= 2 && new RegExp(' (و|ب|وب|من )?' + esc(bare(a.name)) + ' ').test(said)).sort((a, b) => b.name.length - a.name.length)[0];
    const byKind = k => accs.find(a => a.kind === k);
    if (byName) res.accountId = byName.id;
    else if (/(محفظه|فودافون كاش|اتصالات كاش|اورنج كاش|وي باي|والت)/.test(all) && byKind('wallet')) res.accountId = byKind('wallet').id;
    else if (/(^| )(من |ب)?(ال)?(كاش|نقدي|نقدا|جيبي)( |$)/.test(all) && byKind('cash')) res.accountId = byKind('cash').id;
    else if (/(فيزا|كارت|بطاقه|البنك|انستاباي|بنكي)/.test(all) && byKind('debit')) res.accountId = byKind('debit').id;
    else if (/(محفظه|فودافون كاش|اتصالات كاش|اورنج كاش|والت)/.test(all) && byKind('wallet')) res.accountId = byKind('wallet').id;

    /* Who still owes, who paid on the spot. */
    if (/(كلهم|الكل|كله) (دفع|دفعوا|حاسب|حاسبوا|ادوني|اداني)|محدش عليه|مفيش ديون|من غير ديون|ماتسجلش ديون|كله خالص|كلهم خالصين/.test(all)) res.allStatus = 'cash';
    if (/(كلهم|الكل|كله) (عليهم|عليه|هيدفعوا|هيحاسبوني|لسه)|سجلهم ديون|سجلها ديون|كلهم ديون|(كلهم|الكل) (هيحولولي|هيحولوا|هيدفعولي|هيبعتولي|هيرجعولي|هيدوني|هيدفعوها)|(محدش|ماحدش|محدش فيهم) (اداني|ادالي|دفعلي|حولي|حوللي|رجعلي|دفع)|(^| )و?(هما|هم|همه) (عليهم|هيحولولي|هيحولوا|هيدفعوا|هيدفعولي|لسه)/.test(all)) res.allStatus = 'debt';
    /* «والباقيين هيحولولي»: everyone not named otherwise. */
    if (/(^| )و?الباقي(ين|ن|ه)? (دفعوا|دفع|ادوني|حاسبوا|حولوا|دفعولي)/.test(all)) res.allStatus = 'cash';
    if (/(^| )و?الباقي(ين|ن|ه)? (عليهم|هيحولولي|هيحولوا|هيدفعوا|هيدفعولي|هيحاسبوني|لسه|هيدوني)/.test(all)) res.allStatus = 'debt';
    cl.forEach((c, ci) => {
      const ment = [];
      c.n.forEach((t, i) => { const p = who(t); if (p && p !== 'me') ment.push({ p, i }); });
      if (!ment.length) return;
      const kindAt = i => (PAY1.test(c.n[i]) && (/^(له|لهم|ليه|ليهم|عنه|عنهم|لها|عن|عنها)$/.test(c.n[i + 1] || '') || /^ل../.test(c.n[i + 1] || '') && who(c.n[i + 1]) && who(c.n[i + 1]) !== 'me')) || /^[وف]?(دفعتلهم|دفعتله|دفعتلها|دفعتهم)$/.test(c.n[i]) && res.payer === 'me' ? 'debt' : CASH_CUE.test(c.n[i]) || (/^[وف]?(دفع|حاسب)$/.test(c.n[i]) && /^(نصيبه|حقه|اللي|فلوسه|لنفسه|لنفسها|نصيبها|حقها)$/.test(c.n[i + 1] || '')) ? 'cash' : NEG_PAY.test(c.n[i]) && SELF.test(c.n[i + 1] || '') ? null : DEBT_CUE.test(c.n[i]) ? 'debt' : null;
      const kinds = new Set(c.n.map((t, i) => kindAt(i)).filter(Boolean));
      if (kinds.size === 1) {
        const k = [...kinds][0];
        ment.forEach(m => { if (m.p !== res.payer && !res.self.includes(m.p) && !(res.ownPaid.includes(m.p) && ownAt[m.p] >= ci)) { res.status[m.p] = k; statusAt[m.p] = ci; } });
      } else if (kinds.size > 1) {
        ment.forEach((m, idx) => {
          const end = idx + 1 < ment.length ? ment[idx + 1].i : c.n.length;
          let got = null;
          for (let i = m.i + 1; i < end && !got; i++) got = kindAt(i);
          for (let i = m.i - 1; i >= 0 && !got; i--) got = kindAt(i);
          if (got && m.p !== res.payer && !(res.ownPaid.includes(m.p) && ownAt[m.p] >= ci) && !res.self.includes(m.p)) { res.status[m.p] = got; statusAt[m.p] = ci; }
        });
      }
    });
    res.ownPaid = [...new Set(res.ownPaid)].filter(p => !res.self.includes(p) && !(statusAt[p] > ownAt[p] && res.status[p] === 'debt'));
    res.ownPaid.forEach(p => { if (p !== res.payer) res.status[p] = 'cash'; });
    if (!res.payer && Object.values(res.status).length && !res.eachOwn) res.payer = 'me';
    if (res.payer && res.payer !== 'me') {
      const toks = cl.flatMap(c => c.n);
      if (res.treat) res.myShare = 'treat';
      else if (toks.some(t => MY_CASH.test(t))) res.myShare = 'cash';
      else if (toks.some(t => MY_DEBT.test(t)) || /عليا (له|ليه|لها|ليها|ليهم|لهم)|انا عليا|انا لسه|لسه ما?(اديت|حولت|دفعت)/.test(all)) res.myShare = 'debt';
    }
    /* «لا محمود ماكانش معانا»: he's taken out of everything. */
    const gone = new Set(dropPeople);
    cl.forEach(c => c.n.forEach((t, i) => {
      if (!(NOT_THERE.test(t) || (t === 'مش' && /^(معانا|معايا|موجود|جه)$/.test(c.n[i + 1] || '')))) return;
      const p = who(c.n[i - 1] || '');
      if (p && p !== 'me') gone.add(p);
    }));
    if (gone.size) {
      res.people = people.filter(p => !gone.has(p.key));
      res.items.forEach(it => { if (it.eaters !== 'all') { it.eaters = it.eaters.filter(k => !gone.has(k)); if (!it.eaters.length) it.eaters = 'all'; } });
      if (gone.has(res.payer)) res.payer = null;
      gone.forEach(k => { delete res.status[k]; });
    }
    res.items.forEach(it => {
      if (it.perHead) it.qty = it.eaters === 'all' ? 1 + res.people.length : it.eaters.length;
      delete it.perHead;
    });
    return res;
  }

  root.OutVoice = { parseOuting };
})(typeof window !== 'undefined' ? window : globalThis);
