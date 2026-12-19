/* UI layer. All user text goes through esc(), including restored backups. */
(function () {
  const { today, addDays, periodOf, shiftPeriod, inPeriod, periodLabel, shortMonth, dateLabel, sum, accountBalance, commitmentNext, computeOuting, monthKey, shiftMonth, daysBetween, dayInMonth, recurringDue, netWorth, tagsIn, gameyaPayout, monthLabel, debtRemaining, partsOf, moveAmt } = Logic;
  const Native = window.AndroidApp || null;
  const app = document.getElementById('app'), nav = document.getElementById('nav'), sheetRoot = document.getElementById('sheet-root'), toastEl = document.getElementById('toast');

  const CURRENCIES = { EGP: 'ج.م', SAR: 'ر.س', AED: 'د.إ', KWD: 'د.ك', QAR: 'ر.ق', BHD: 'د.ب', OMR: 'ر.ع', JOD: 'د.أ', USD: '$', EUR: '€' };
  const ACC_KINDS = { cash: ['💵', 'كاش'], debit: ['🏦', 'حساب بنك'], wallet: ['📲', 'محفظة إلكترونية'], asset: ['🏠', 'أصول (عقار، دهب، عربية)'] };
  /* No longer offered. Accounts of these kinds saved by older versions still display until the user deletes or changes them. */
  const OLD_KINDS = { credit: ['💳', 'كريدت كارد (قديم)'], loan: ['📉', 'قرض (قديم)'], savings: ['💰', 'توفير وشهادات (قديم)'], qard: ['🤝', 'قرض حسن (قديم، سجّله في الديون)'] };
  /* Kinds the user added themselves are stored as "u:<name>" and behave like ordinary money accounts. */
  const kindInfo = k => ACC_KINDS[k] || OLD_KINDS[k] || (String(k).startsWith('u:') ? ['💼', String(k).slice(2)] : ACC_KINDS.cash);
  /* Debt types: plain, qard hasan, and any the user adds. */
  const debtTypeName = t => !t ? '' : t === 'qard' ? 'قرض حسن' : t;
  const debtTypeTag = t => t ? `<span class="tag">${esc(debtTypeName(t))}</span>` : '';
  const isLiability = k => k === 'qard' || k === 'credit' || k === 'loan';
  const COM_KINDS = { subscription: 'اشتراك', installment: 'قسط', gameya: 'جمعية' };
  const KIND_PLURAL = { subscription: 'اشتراكات', installment: 'أقساط', gameya: 'جمعيات' };
  /* An instalment's name: monthly ones by month, others by their date. */
  const instName = (c, key) => String(key).length === 7 ? `شهر ${Logic.monthLabel(key)}` : `دفعة ${Logic.dateLabel(key)}`;
  /* The open commitments tab: the one last chosen, else the first kind with something due this month, else the first with anything. */
  function comKindTab(tabs) {
    if (S.comKindTab && tabs.includes(S.comKindTab)) return S.comKindTab;
    const all = Store.all('commitment'), kindOf = c => c.kind || 'subscription';
    const monthEnd = Logic.addDays(Logic.shiftMonth(Logic.monthKey(Logic.today()), 1) + '-01', -1);
    const pick = tabs.find(k => all.some(c => kindOf(c) === k && (n => n && n.date <= monthEnd)(Logic.commitmentNext(c))))
      || tabs.find(k => all.some(c => kindOf(c) === k)) || tabs[0];
    S.comKindTab = pick;
    return pick;
  }
  const DEFAULT_CATS = [
    ['groceries', 'سوبر ماركت', '🛒'], ['food', 'أكل ومطاعم', '🍔'], ['fuel', 'بنزين', '⛽'], ['transport', 'مواصلات', '🚌'],
    ['bills', 'كهربا وغاز ومية', '💡'], ['phone', 'موبايل ونت', '📱'], ['home', 'السكن', '🏠'], ['health', 'صحة وعلاج', '💊'],
    ['education', 'تعليم', '📚'], ['clothes', 'لبس', '👕'], ['kids', 'الأولاد', '🧒'], ['outings', 'خروجات', '🎉'],
    ['gifts', 'هدايا وعيديات', '🎁'], ['charity', 'صدقة وزكاة', '🤲'], ['other', 'تانية', '📌']
  ].map(([id, name, emoji], i) => ({ id, type: 'category', kind: 'expense', name, emoji, order: i }));
  const INCOME_CATS = [['salary', 'مرتب', '💼'], ['extra', 'دخل إضافي', '💵'], ['otherin', 'دخل تاني', '🪙']]
    .map(([id, name, emoji], i) => ({ id, type: 'category', kind: 'income', name, emoji, order: 100 + i }));

  const S = { route: 'home', param: '', offset: 0, txCat: '', txQuery: '', txTag: '', txView: 'list', calDay: null, filter: { kind: '', account: '', min: 0, max: 0, all: false }, nwSel: 0, selC: new Set(), lastRoute: null, pausedAt: 0 };

  const ICON = {
    back: '<path d="M15 5l7 7-7 7M22 12H3"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    filter: '<path d="M4 5h16l-6 8v6l-4-2v-4z"/>'
  };
  const svg = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hh = () => Store.household() || {};
  const sym = () => CURRENCIES[hh().currency] || hh().currency || '';
  function fmt(minor) {
    const v = (Number(minor) || 0) / 100;
    const abs = Math.abs(v);
    const txt = abs.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(abs) ? 0 : 2, maximumFractionDigits: 2 });
    return (v < 0 ? '−' : '') + txt;
  }
  /* The number and its sign live in one left-to-right island, so "+200" and "−200" read right inside Arabic text. */
  const money = (m, sign) => `<span class="num">${sign || ''}${fmt(m)}</span> ${esc(sym())}`;
  /* Plain-text version (toasts, lists, shared messages): the invisible isolate marks keep a minus sign in front of the digits. */
  const moneyText = m => '\u2066' + fmt(m) + '\u2069 ' + sym();
  /* Amounts shown in fields carry thousands separators too (12,500), and every reader strips them. */
  const inputAmount = m => m ? (Number(m) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '';
  /* Re-groups a plain number while it's typed, keeping the cursor after the same digit. Sums like 100+50 are left alone. */
  function groupDigits(input) {
    const v = Parse.digits(input.value);
    if (!v || !/^[\d,]*(\.\d*)?$/.test(v)) return;
    const caret = input.selectionStart == null ? v.length : input.selectionStart;
    const before = v.slice(0, caret).replace(/,/g, '').length;
    const [int, dec] = v.replace(/,/g, '').split('.');
    const out = (int ? Number(int).toLocaleString('en-US') : (dec !== undefined ? '0' : '')) + (dec !== undefined ? '.' + dec : '');
    if (out === input.value) return;
    input.value = out;
    let pos = 0, seen = 0;
    while (pos < out.length && seen < before) { if (out[pos] !== ',') seen++; pos++; }
    try { input.setSelectionRange(pos, pos); } catch (e) { /* not every input type allows it */ }
  }

  const accounts = () => Store.all('account').sort((a, b) => (a.order || 0) - (b.order || 0));
  const cats = kind => Store.all('category').filter(c => !kind || c.kind === kind).sort((a, b) => (a.order || 0) - (b.order || 0));
  const allTx = () => Store.all('tx');
  /* Paid commitments can be left out of spending (a setting); the money still leaves its account. */
  const commitHidden = t => !!hh().commitOut && (t.commitmentId || t.source === 'commitment') && t.kind === 'expense';
  const isSpend = t => t.kind === 'expense' && !commitHidden(t);
  const curP = () => shiftPeriod(periodOf(today(), hh().startDay), S.offset);
  const catOf = id => Store.get(id) || { name: 'تانية', emoji: '📌' };

  /* Balance of an account, optionally ignoring one transaction (the one being edited). */
  const balanceOf = (id, exceptTx) => {
    const a = Store.get(id);
    return a ? accountBalance(a, allTx().filter(t => t.id !== exceptTx), Store.all('fundmove')) : 0;
  };
  /* Most that can leave an account. Null means no limit: no account chosen, or a debt account. */
  const spendable = (id, exceptTx) => {
    const a = id && Store.get(id);
    return !a || isLiability(a.kind) ? null : Math.max(0, balanceOf(id, exceptTx));
  };
  /* Arabic message when the account can't cover the amount, otherwise null. */
  const noFunds = (id, amount, exceptTx) => {
    const max = spendable(id, exceptTx);
    if (max === null || amount <= max) return null;
    const name = Store.get(id).name;
    return max === 0 ? `مفيش فلوس في ${name}` : `مفيش فلوس كفاية في ${name}: رصيده ${moneyText(max)} بس`;
  };
  /* Accounts (not cards or loans) that would drop below zero if transaction `oldId` became `rec` (null = deleted). */
  const wouldGoNegative = (oldId, rec) => {
    const old = oldId ? Store.get(oldId) : null;
    const ids = new Set([old && old.accountId, old && old.toAccountId, rec && rec.accountId, rec && rec.toAccountId].filter(Boolean));
    const moves = Store.all('fundmove');
    const after = allTx().filter(t => t.id !== oldId).concat(rec ? [rec] : []);
    return [...ids].map(id => Store.get(id)).filter(a => a && !isLiability(a.kind))
      .filter(a => accountBalance(a, after, moves) < 0 && accountBalance(a, after, moves) < balanceOf(a.id))
      .map(a => `${a.name} (${moneyText(accountBalance(a, after, moves))})`);
  };
  const accLabel = a => `${a.name} (${moneyText(balanceOf(a.id))})`;
  /* Accounts money can really move through when lending or repaying. */
  const debtAccOpts = sel => accounts().filter(a => ['cash', 'debit', 'wallet'].includes(a.kind) || a.id === sel)
    .map(a => `<option value="${esc(a.id)}" ${sel === a.id ? 'selected' : ''}>${esc(accLabel(a))}</option>`).join('');

  let toastTimer;
  function toast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms || 2600);
  }
  function confirmBox(msg, yes, danger) {
    return new Promise(res => {
      const o = document.createElement('div');
      o.className = 'overlay dialog';
      o.innerHTML = `<div class="box" role="alertdialog" aria-modal="true"><p>${esc(msg)}</p><div class="btnrow"><button class="btn ghost" data-r="0">رجوع</button><button class="btn ${danger ? 'danger' : ''}" data-r="1">${esc(yes || 'تمام')}</button></div></div>`;
      o.addEventListener('click', e => {
        const b = e.target.closest('[data-r]');
        if (b) { o.remove(); res(b.dataset.r === '1'); }
      });
      document.body.appendChild(o);
    });
  }

  /* ---------- sheets (tied to history so the Android back button closes them) ---------- */
  let sheetOpen = false, ignorePop = 0;
  function openSheet(title, body, mount) {
    if (!sheetOpen) { history.pushState({ sheet: 1 }, ''); sheetOpen = true; }
    sheetRoot.innerHTML = `<div class="overlay" data-a="overlayClose"><section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="grip"></div><div class="sheet-head"><h2>${esc(title)}</h2><button type="button" data-a="closeSheet" aria-label="إغلاق">${svg('close').replace('<svg', '<svg width="18" height="18"')}</button></div>${body}</section></div>`;
    decorateCalc(sheetRoot);
    if (mount) mount(sheetRoot.querySelector('.sheet'));
  }
  let afterClose = null;
  /* history.back() finishes later, so navigating right after it gets undone. Pass `then` to navigate once it lands. */
  function closeSheet(then) {
    if (!sheetOpen) return;
    sheetRoot.innerHTML = '';
    sheetOpen = false;
    if (typeof then === 'function') afterClose = then;
    ignorePop++;
    history.back();
  }
  /* On a computer, Esc closes the open sheet like the phone's back button. */
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && (sheetOpen || pickerEl || calcEl || tilesHeld) && !e.defaultPrevented) { e.preventDefault(); history.back(); } });
  window.addEventListener('popstate', () => {
    /* Changes that came from another device while a sheet was open show once it closes. */
    setTimeout(() => { if (S.renderLater && !sheetOpen && !calcEl && !pickerEl) { S.renderLater = false; render(); } }, 0);
    if (ignorePop) {
      ignorePop--;
      if (!ignorePop && afterClose) { const run = afterClose; afterClose = null; run(); }
      return;
    }
    if (pickerEl) { pickerEl.remove(); pickerEl = null; return; }
    if (calcEl) { calcEl.remove(); calcEl = null; return; }
    if (sheetOpen) { sheetRoot.innerHTML = ''; sheetOpen = false; return; }
    /* Back while arranging the home icons: everything is already saved, so it just closes the group, then leaves editing. */
    if (tilesHeld) {
      tilesHeld = false;
      flushGroupName();
      if (S.homeFolder) { S.homeFolder = null; if (S.homeEdit) tilesHold(); } else S.homeEdit = false;
      render();
    }
  });
  let tilesHeld = false;
  function tilesHold() { if (!tilesHeld) { history.pushState({ tiles: 1 }, ''); tilesHeld = true; } }
  function tilesRelease() { if (tilesHeld) { tilesHeld = false; ignorePop++; history.back(); } }
  function flushGroupName() { const n = document.querySelector('.folder-name'); if (n && C.renameGroup) C.renameGroup(n); }

  /* ---------- pickers: the <select> stays in the form for its value; people tap a styled button and choose from a sheet ---------- */
  let pickerEl = null;
  const CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  function syncPicker(sel) {
    const b = sel.nextElementSibling;
    if (!b || !b.classList.contains('picker')) return;
    const o = sel.options[sel.selectedIndex];
    b.innerHTML = `<span class="grow">${esc(o ? o.textContent : '')}</span>${CHEVRON}`;
    b.disabled = sel.disabled;
  }
  function enhanceSelects(root) {
    root.querySelectorAll('select').forEach(sel => {
      if (sel.dataset.enh) return;
      sel.dataset.enh = '1';
      sel.classList.add('native-select');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'picker';
      b.dataset.a = 'openPicker';
      sel.insertAdjacentElement('afterend', b);
      syncPicker(sel);
    });
  }
  document.addEventListener('change', e => { if (e.target.tagName === 'SELECT') syncPicker(e.target); }, true);
  function openPicker(sel) {
    if (pickerEl || !sel) return;
    const label = sel.closest('label');
    const title = label ? [...label.childNodes].filter(n => n.nodeType === 3 || (n.dataset && n.dataset.accLabel !== undefined)).map(n => n.textContent).join(' ').trim() : '';
    const o = document.createElement('div');
    o.className = 'overlay picker-layer';
    const adder = ADDERS[sel.dataset.add];
    o.innerHTML = `<section class="sheet picker-sheet" role="dialog" aria-modal="true" aria-label="${esc(title || 'اختار')}"><div class="grip"></div>${title ? `<h2 class="picker-title">${esc(title)}</h2>` : ''}<div class="opt-list" role="listbox">${[...sel.options].map((op, i) => `<button type="button" class="opt ${i === sel.selectedIndex ? 'on' : ''}" role="option" aria-selected="${i === sel.selectedIndex}" data-i="${i}" ${op.disabled ? 'disabled' : ''}><span class="grow">${esc(op.textContent)}</span>${i === sel.selectedIndex ? '<span class="opt-check">✓</span>' : ''}</button>`).join('')}
      ${adder ? `<button type="button" class="opt opt-add" data-newopt>＋ ${esc(adder.label)}</button><form class="opt-new" hidden><input class="input" name="n" placeholder="${esc(adder.placeholder)}" autocomplete="off" required><button class="btn sm">زوّد</button></form>` : ''}</div></section>`;
    /* Adding a new option right here, so the user never has to leave the form they're filling. */
    o.addEventListener('submit', e => {
      e.preventDefault();
      const name = e.target.elements.n.value.trim();
      if (!name) return;
      const same = [...sel.options].findIndex(op => personKey(op.textContent.replace(/^\S+\s/, '')) === personKey(name) || personKey(op.textContent) === personKey(name));
      if (same >= 0) sel.selectedIndex = same;
      else {
        const made = adder.add(name, sel);
        sel.add(new Option(made.label, made.value));
        sel.value = made.value;
        toast('اتضاف ✓');
      }
      sel.dispatchEvent(new Event('input', { bubbles: true }));
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      closePicker();
    });
    o.addEventListener('click', e => {
      if (e.target === o) return closePicker();
      if (e.target.closest('[data-newopt]')) {
        const f = o.querySelector('.opt-new');
        f.hidden = false;
        e.target.closest('[data-newopt]').hidden = true;
        f.elements.n.focus();
        f.scrollIntoView({ block: 'nearest' });
        return;
      }
      const b = e.target.closest('[data-i]');
      if (!b) return;
      sel.selectedIndex = Number(b.dataset.i);
      sel.dispatchEvent(new Event('input', { bubbles: true }));
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      closePicker();
    });
    document.body.appendChild(o);
    pickerEl = o;
    history.pushState({ picker: 1 }, '');
    const on = o.querySelector('.opt.on');
    if (on) on.scrollIntoView({ block: 'center' });
  }
  const addToList = (key, name) => { const h = hh(), list = h[key] || []; if (!list.includes(name)) Store.put({ ...h, [key]: [...list, name] }); };
  /* What "＋ add new" creates for each kind of list. Each returns the new option's value and label. */
  const ADDERS = {
    account: { label: 'حساب جديد', placeholder: 'اسم الحساب', add: name => { const a = Store.put({ type: 'account', kind: 'cash', name, opening: 0, order: accounts().length }); return { value: a.id, label: accLabel(a) }; } },
    cat: { label: 'بند جديد', placeholder: 'اسم البند', add: (name, sel) => { const kind = sel.form && sel.form.elements.kind && sel.form.elements.kind.value === 'income' ? 'income' : 'expense'; const c = Store.put({ type: 'category', kind, name, emoji: '📌', order: Date.now() % 100000 }); return { value: c.id, label: '📌 ' + name }; } },
    debtType: { label: 'نوع جديد', placeholder: 'اسم النوع', add: name => { addToList('debtTypes', name); return { value: name, label: name }; } },
    commitKind: { label: 'نوع جديد', placeholder: 'اسم النوع', add: name => { addToList('commitKinds', name); return { value: name, label: name }; } },
    accKind: { label: 'نوع جديد', placeholder: 'اسم النوع', add: name => { addToList('accKinds', name); return { value: 'u:' + name, label: '💼 ' + name }; } }
  };
  function closePicker() {
    if (!pickerEl) return;
    pickerEl.remove();
    pickerEl = null;
    ignorePop++;
    history.back();
  }

  /* ---------- calculator: a button on every number field ---------- */
  let calcEl = null;
  /* The phone's date field follows its own language and can show month/day/year. A label on top always
     shows day/month/year; the real field stays underneath, so tapping it still opens the phone's calendar. */
  const valueProp = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  function enhanceDates(root) {
    root.querySelectorAll('input[type="date"]').forEach(input => {
      if (input.dataset.dmy) return;
      input.dataset.dmy = '1';
      const wrap = document.createElement('span');
      wrap.className = 'date-wrap';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      input.classList.add('date-native');
      const face = document.createElement('span');
      face.className = 'date-face';
      face.setAttribute('aria-hidden', 'true');
      wrap.appendChild(face);
      const paint = () => {
        const v = valueProp.get.call(input);
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
        face.textContent = m ? `${m[3]}/${m[2]}/${m[1]}` : 'يوم/شهر/سنة';
        face.classList.toggle('empty', !m);
      };
      /* Code that sets the value directly updates the label too. */
      Object.defineProperty(input, 'value', { configurable: true, get() { return valueProp.get.call(this); }, set(v) { valueProp.set.call(this, v); paint(); } });
      input.addEventListener('input', paint);
      input.addEventListener('change', paint);
      paint();
    });
  }
  function decorateCalc(root) {
    enhanceSelects(root);
    enhanceDates(root);
    enhanceNotes(root);
    root.querySelectorAll('input[inputmode="decimal"]').forEach(input => {
      if (input.dataset.grouped) return;
      input.dataset.grouped = '1';
      input.addEventListener('input', () => groupDigits(input));
    });
    root.querySelectorAll('input[inputmode="decimal"], input[inputmode="numeric"]').forEach(input => {
      if (input.dataset.nocalc !== undefined || input.parentElement.classList.contains('calc-wrap')) return;
      const wrap = document.createElement('span');
      wrap.className = 'calc-wrap';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'calc-btn';
      b.dataset.a = 'calc';
      b.setAttribute('aria-label', 'آلة حاسبة');
      b.innerHTML = '🧮';
      wrap.appendChild(b);
    });
  }
  function openCalc(input) {
    if (calcEl) return;
    input.blur();
    const whole = input.inputMode === 'numeric';
    let expr = Parse.digits(input.value || '').replace(/,/g, '');
    let fresh = true;
    const keys = ['C', '⌫', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', '='];
    const o = document.createElement('div');
    o.className = 'overlay calc-layer';
    o.innerHTML = `<section class="calc" role="dialog" aria-modal="true" aria-label="آلة حاسبة" dir="ltr">
      <div class="calc-screen"><div class="calc-expr" aria-live="off"></div><div class="calc-result" role="status"></div></div>
      <div class="calc-keys">${keys.map(k => `<button type="button" class="calc-key ${/[÷×+\-%=]/.test(k) ? 'op' : ''} ${k === 'C' || k === '⌫' ? 'fn' : ''} ${k === '=' ? 'eq' : ''}" data-k="${k}" aria-label="${{ '⌫': 'امسح رقم', 'C': 'امسح الكل', '÷': 'قسمة', '×': 'ضرب', '-': 'طرح', '+': 'جمع', '%': 'نسبة', '=': 'يساوي' }[k] || k}">${k === '-' ? '−' : k}</button>`).join('')}</div>
      <div class="calc-actions" dir="rtl"><button type="button" class="btn ghost" data-k="cancel">إلغاء</button><button type="button" class="btn" data-k="done">استخدم الناتج</button></div>
    </section>`;
    const exprEl = o.querySelector('.calc-expr'), resEl = o.querySelector('.calc-result'), doneBtn = o.querySelector('[data-k="done"]');
    const show = v => v.toLocaleString('en-US', { maximumFractionDigits: 2 });
    const paint = () => {
      exprEl.textContent = expr.replace(/-/g, '−') || '0';
      const v = Calc.evaluate(expr);
      const bad = !!expr && expr !== '-' && v === null && /÷0(?:\.0*)?(?:[+\-×÷%]|$)/.test(expr);
      resEl.textContent = bad ? 'مينفعش القسمة على صفر' : v === null ? '' : '= ' + show(v);
      resEl.classList.toggle('err', bad);
      const max = input.dataset.max === undefined || input.dataset.max === '' ? null : Number(input.dataset.max);
      const over = v !== null && max !== null && Math.round(v * 100) > max;
      doneBtn.disabled = v === null || v < 0 || over;
      doneBtn.textContent = v !== null && v < 0 ? 'الناتج لازم يكون موجب' : over ? `أقصى مبلغ ${moneyText(max)}` : 'استخدم الناتج';
    };
    const close = () => {
      if (!calcEl) return;
      calcEl.remove();
      calcEl = null;
      ignorePop++;
      history.back();
    };
    o.addEventListener('click', e => {
      if (e.target === o) return close();
      const b = e.target.closest('[data-k]');
      if (!b) return;
      const k = b.dataset.k;
      if (k === 'cancel') return close();
      if (k === 'done') {
        const v = Calc.evaluate(expr);
        if (v === null || v < 0 || doneBtn.disabled) return;
        input.value = String(whole ? Math.round(v) : Math.round(v * 100) / 100);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return close();
      }
      if (k === 'C') { expr = ''; fresh = false; }
      else if (k === '=') {
        const v = Calc.evaluate(expr);
        if (v !== null) { expr = String(Math.round(v * 100) / 100); fresh = true; }
      } else if (/[\d.]/.test(k) && fresh) { expr = Calc.press('', k); fresh = false; }
      else { expr = Calc.press(expr, k); fresh = false; }
      paint();
    });
    paint();
    document.body.appendChild(o);
    calcEl = o;
    history.pushState({ calc: 1 }, '');
  }

  /* ---------- shared bits ---------- */
  const periodBar = () => `<div class="period"><button data-a="periodShift" data-n="-1" aria-label="الشهر اللي فات">›</button><b>${esc(periodLabel(curP()))}</b><button data-a="periodShift" data-n="1" aria-label="الشهر الجاي" ${S.offset >= 0 ? 'disabled' : ''}>‹</button></div>`;
  /* Text the user typed: shown as is, never run through the English translation. */
  const raw = s => `<bdi data-raw>${esc(s)}</bdi>`;
  const topbar = (title, back, extra) => `<header class="topbar">${back ? `<button class="iconbtn back" data-a="goBack" aria-label="رجوع">${svg('back')}</button>` : ''}<h1>${title && title.html ? title.html : esc(title)}</h1>${extra || ''}</header>`;

  /* One repayment (or amana return) can be spread over several debts or amanat, each keeping its own part.
     Everywhere it's shown it's one line again: same person, side, account and kind, saved in the same moment. */
  const paysOf = r => (r.type === 'debt' ? r.payments : r.returns) || [];
  function payBatches(recs) {
    const out = [], last = new Map();
    recs.flatMap(r => paysOf(r).map(p => ({ r, p, at: Store.createdOf(p) }))).sort((a, b) => a.at - b.at).forEach(x => {
      const k = [x.r.type, x.r.type === 'debt' ? x.r.dir : amanaDir(x.r), x.p.accountId || '', x.p.settle ? 1 : 0, x.p.used ? 1 : 0, x.p.via || ''].join('|'), g = last.get(k);
      if (g && x.at && x.at - g.end < 1500) { g.parts.push(x); g.end = x.at; } else { const n = { parts: [x], at: x.at, end: x.at }; last.set(k, n); out.push(n); }
    });
    return out.map(g => ({ ...g, amount: sum(g.parts, x => x.p.amount), date: g.parts.map(x => x.p.date).sort().pop(), note: (g.parts.find(x => x.p.note) || { p: {} }).p.note || '' }));
  }
  const payIdOf = p => p.id || p.date + ':' + p.amount;
  const batchOf = (r, pid) => payBatches(r.type === 'amana' ? amanat().filter(a => personKey(a.person) === personKey(r.person)) : r.fundId ? [r] : personDebts(personKey(r.person))).find(g => g.parts.some(x => x.r.id === r.id && payIdOf(x.p) === pid));
  const partsText = (type, n) => type === 'debt' ? (n === 2 ? 'من دينين' : `من ${n} ديون`) : (n === 2 ? 'من أمانتين' : `من ${n} أمانات`);
  /* The same for the money moves it made in an account. */
  function joinTx(list) {
    const out = [], last = new Map();
    list.slice().sort((a, b) => Store.createdOf(a) - Store.createdOf(b)).forEach(t => {
      if (t.source === 'move' && t.batch) { const g = last.get(t.batch); if (g) g.t.amount += t.amount; else { const c = { ...t }; last.set(t.batch, { t: c }); out.push(c); } return; }
      const back = (t.kind === 'debt' && t.role === 'pay') || (t.kind === 'amana' && t.role === 'return');
      if (!back) return out.push(t);
      const at = Store.createdOf(t), k = [t.kind, t.flow, t.accountId, t.date, personKey(t.note)].join('|'), g = last.get(k);
      if (g && at - g.end < 1500) { g.t.amount += t.amount; g.end = at; } else { const c = { ...t }; last.set(k, { t: c, end: at }); out.push(c); }
    });
    return out;
  }
  const payOfTx = t => { const r = Store.get(t.amanaId || t.debtId); return r ? paysOf(r).find(p => p.txId === t.id) : null; };
  const txNote = t => { const r = Store.get(t.amanaId || t.debtId), n = r && (t.role === 'open' ? r.note : (payOfTx(t) || {}).note); return n ? ' · ' + raw(n) : ''; };
  const noteOf = v => { const note = String(v.note || '').trim(); return note ? { note } : {}; };
  const payNoteField = '<label class="f">ملاحظة (اختياري)<input name="note" autocomplete="off"></label>';

  function txItem(t) {
    const held = (t.kind === 'transfer' || t.role === 'move') && Store.get(t.amanaId || t.debtId);
    if (held) {
      const m = movesOf(held).find(x => x.txId === t.id) || { from: t.accountId, to: t.toAccountId };
      return `<button class="item" data-a="editTx" data-id="${esc(t.id)}"><span class="ico">🔁</span><span class="grow"><span class="t" style="display:block">${held.type === 'debt' ? 'نقل دين' : 'نقل أمانة'} ${raw(held.person)}</span><span class="s" style="display:block">${placeHtml(held, m.from)} ← ${placeHtml(held, m.to)}${m.note ? ' · ' + raw(m.note) : ''}</span></span><span class="amt">${money(t.amount)}</span></button>`;
    }
    if (t.kind === 'amana') {
      const a = Store.get(t.amanaId), who = a ? a.person : t.note || '', given = a && amanaDir(a) === 'given';
      const title = given ? (t.role === 'return' ? `أمانتي رجعتلي من ${who}` : `سبت أمانة مع ${who}`) : (t.role === 'return' ? `رجّعت أمانة لـ ${who}` : `أمانة من ${who}`);
      return `<button class="item" data-a="editTx" data-id="${esc(t.id)}"><span class="ico">${given ? '📤' : '🔐'}</span><span class="grow"><span class="t" style="display:block">${esc(title)}</span><span class="s" style="display:block">${given ? 'فلوسك، بس مش معاك' : 'ملكه، مش محسوبة معاك'}${txNote(t)}</span></span><span class="amt ${t.flow === 'in' ? 'in' : ''}">${money(t.amount, t.flow === 'in' ? '+' : '−')}</span></button>`;
    }
    if (t.kind === 'debt') {
      const d = Store.get(t.debtId), who = d ? d.person : t.note || '';
      const label = t.role === 'pay'
        ? (t.flow === 'in' ? `استلمت من ${who}` : `دفعت لـ ${who}`)
        : (t.flow === 'in' ? `عليا لـ ${who}` : `ليا عند ${who}`);
      return `<button class="item" data-a="editTx" data-id="${esc(t.id)}"><span class="ico">🤝</span><span class="grow"><span class="t" style="display:block">${esc(label)}</span><span class="s" style="display:block">${esc((Store.get(t.accountId) || {}).name || '') || '&nbsp;'}${txNote(t)}</span></span><span class="amt ${t.flow === 'in' ? 'in' : ''}">${money(t.amount, t.flow === 'in' ? '+' : '−')}</span></button>`;
    }
    const isT = t.kind === 'transfer';
    const c = isT ? { name: 'تحويل', emoji: '🔁' } : catOf(t.catId);
    const bits = [];
    if (isT) bits.push(esc((Store.get(t.accountId) || {}).name || '') + ' ← ' + esc((Store.get(t.toAccountId) || {}).name || ''));    if (t.note) bits.push(raw(t.note));
    const srcTag = { voice: '🎙️ بالصوت', sms: '🏦 من البنك', outing: '🍕 خروجة', commitment: '🔔 التزام', recurring: '🔁 متكرر' }[t.source];
    return `<button class="item" data-a="editTx" data-id="${esc(t.id)}"><span class="ico">${esc(c.emoji)}</span><span class="grow"><span class="t" style="display:block">${esc(c.name)} ${srcTag ? `<span class="tag">${srcTag}</span>` : ''}${t.photoId ? ' <span class="tag">📎</span>' : ''}</span><span class="s" style="display:block">${bits.join(' · ') || '&nbsp;'}</span></span><span class="amt ${t.kind === 'income' ? 'in' : ''}">${money(t.amount, t.kind === 'income' ? '+' : '')}</span></button>`;
  }
  function groupedTx(list) {
    const groups = new Map();
    list.sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : Store.createdOf(b) - Store.createdOf(a))).forEach(t => {
      if (!groups.has(t.date)) groups.set(t.date, []);
      groups.get(t.date).push(t);
    });
    return [...groups].map(([d, l]) => {
      const dayTotal = sum(l.filter(isSpend), x => x.amount);
      return `<div class="section"><div class="section-head"><h2>${esc(dateLabel(d))}</h2>${dayTotal ? `<span class="muted small">${money(dayTotal)}</span>` : ''}</div><div class="list">${joinTx(l).sort((a, b) => Store.createdOf(b) - Store.createdOf(a)).map(txItem).join('')}</div></div>`;
    }).join('');
  }

  /* ---------- views ---------- */
  const V = {};

  /* At most two alerts show on the home page, the urgent ones first; the rest fold under one line. */
  function homeNotices(list) {
    const ranked = list.map((h, i) => ({ h, i, w: /notice bad/.test(h) ? 0 : /💾/.test(h) ? 2 : 1 })).sort((a, b) => a.w - b.w || a.i - b.i).map(x => x.h);
    /* Only the most important one stays on the home screen; all of them are behind 🔔 at the top. */
    S.noticeList = ranked;
    return ranked[0] || '';
  }
  /* ---------- home tiles: arranged like a phone's home screen. Hold one to move it; drop it on another to make a group. ---------- */
  const TILE_DEF = {
    shopping: ['🛒', 'المشتريات'], commitments: ['🔔', 'الالتزامات'], debts: ['🤝', 'الديون'], accounts: ['💳', 'حساباتي'],
    outings: ['🍕', 'قسّم خروجة'], funds: ['🏦', 'التحويش'], amanat: ['🔐', 'الأمانات'], sms: ['✉️', 'الرسايل'],
    budget: ['💰', 'الميزانية'], recurring: ['🔁', 'المتكررة'], templates: ['⭐', 'المفضلة'], categories: ['🗂️', 'البنود'], settings: ['⚙️', 'الإعدادات']
  };
  /* Bank SMS only exists in the Android app; the iPhone (web) version can't read messages at all. */
  if (!Native) delete TILE_DEF.sms;
  /* Extras you can put on the home screen from the empty ＋ slot; they don't show up by themselves. */
  const TILE_EXTRA = new Set(['budget', 'recurring', 'templates', 'categories', 'settings']);
  /* Tiles that can't be taken off because there's no other way to reach them (none today: everything is also on «المزيد»). */
  const TILE_FIXED = new Set();
  const isGroup = x => typeof x !== 'string';
  /* The saved arrangement, cleaned up. Anything new in the app (not placed yet) lands in the first group, else at the end. */
  function homeLayout() {
    const saved = hh().homeTiles;
    /* Left to right: الديون، الالتزامات، المشتريات / حساباتي، قسّم خروجة، المزيد. Layouts saved before icons ran left to right start over from this. */
    const def = { v: 2, items: ['debts', 'commitments', 'shopping', 'accounts', 'outings', { g: 'more', name: 'المزيد', items: ['funds', 'amanat', 'sms'] }] };
    const L = saved && saved.v === 2 ? JSON.parse(JSON.stringify(saved)) : { ...def, hidden: (saved && saved.hidden) || [] };
    L.hidden = (L.hidden || []).filter(k => TILE_DEF[k] && !TILE_FIXED.has(k));
    L.items = L.items.map(x => isGroup(x) ? { ...x, items: x.items.filter(i => TILE_DEF[i]) } : (TILE_DEF[x] ? x : null)).filter(x => x && (!isGroup(x) || x.items.length));
    const used = new Set(L.items.flatMap(x => isGroup(x) ? x.items : [x]));
    const fresh = Object.keys(TILE_DEF).filter(k => !used.has(k) && !L.hidden.includes(k) && !TILE_EXTRA.has(k));
    if (fresh.length) { const g = L.items.find(isGroup); if (g) g.items.push(...fresh); else L.items.push(...fresh); }
    return L;
  }
  const saveLayout = L => Store.put({ ...hh(), homeTiles: { ...L, v: 2 } });
  function homeTiles(badges) {
    const L = homeLayout();
    const one = id => `<button class="tile" data-a="tileTap" data-tile="${id}"><span class="e">${TILE_DEF[id][0]}</span>${TILE_DEF[id][1]}${badges[id] && !S.homeEdit ? `<span class="badge">${badges[id]}</span>` : ''}${S.homeEdit && !TILE_FIXED.has(id) ? `<span class="tile-x" data-a="tileRemove" data-tile-x="${id}" role="button" aria-label="شيل ${TILE_DEF[id][1]} من الرئيسية">✕</span>` : ''}</button>`;
    const addSlot = S.homeEdit ? `<button class="tile tile-add" data-a="tileAdd" aria-label="ضيف أيقونة"><span class="e">＋</span>ضيف</button>` : '';
    const grp = g => { const b = sum(g.items, i => badges[i] || 0); return `<button class="tile tile-group" data-a="tileTap" data-tile="g:${esc(g.g)}"><span class="g-ico">${g.items.slice(0, 4).map(i => `<i>${TILE_DEF[i][0]}</i>`).join('')}</span>${esc(g.name)}${b ? `<span class="badge">${b}</span>` : ''}</button>`; };
    const open = S.homeFolder && L.items.find(x => isGroup(x) && x.g === S.homeFolder);
    if (S.homeFolder && !open) S.homeFolder = null;
    return `<div class="tiles ${S.homeEdit ? 'editing' : ''}">${L.items.map(x => isGroup(x) ? grp(x) : one(x)).join('')}${addSlot}</div>
      ${S.homeEdit ? `<div class="tiles-bar"><span class="muted xs">اسحب أي أيقونة لمكان تاني، أو حطها فوق أيقونة تانية تعملوا جروب</span><button class="btn sm" data-a="tilesDone">تم</button></div>` : ''}
      ${open ? `<div class="folder-back" data-a="folderClose"><div class="folder" data-a="noop" data-folder>
        <input class="folder-name" data-c="renameGroup" data-g="${esc(open.g)}" value="${esc(open.name)}" maxlength="20" aria-label="اسم الجروب" autocomplete="off">
        <div class="tiles in-folder ${S.homeEdit ? 'editing' : ''}">${open.items.map(one).join('')}${addSlot}</div>
        <p class="muted xs" style="text-align:center;margin:10px 0 0">${S.homeEdit ? 'اسحب أيقونة برّه المربع ده عشان تطلعها من الجروب' : 'دوس على الاسم تغيّره، وطوّل على أي أيقونة تحركها'}</p></div></div>` : ''}`;
  }
  /* Moving tiles: take one out of wherever it is, then put it before/after another, into a group, or out of its group. */
  function tileFind(L, id) {
    if (id.startsWith('g:')) { const i = L.items.findIndex(x => isGroup(x) && x.g === id.slice(2)); return i >= 0 ? { arr: L.items, i } : null; }
    let i = L.items.indexOf(id);
    if (i >= 0) return { arr: L.items, i };
    for (const g of L.items.filter(isGroup)) { i = g.items.indexOf(id); if (i >= 0) return { arr: g.items, i, g }; }
    return null;
  }
  function tileDrop(from, hint) {
    const L = homeLayout();
    const src = tileFind(L, from);
    if (!src || !hint || hint.id === from) return;
    const srcGroup = src.g;
    const item = src.arr.splice(src.i, 1)[0];
    let openNew = null;
    if (hint.mode === 'out') {
      const at = srcGroup ? L.items.indexOf(srcGroup) : L.items.length - 1;
      L.items.splice(at + 1, 0, item);
    } else {
      const dst = tileFind(L, hint.id);
      if (!dst) return;
      const target = dst.arr[dst.i];
      if (hint.mode === 'merge' && !isGroup(item) && isGroup(target)) target.items.push(item);
      else if (hint.mode === 'merge' && !isGroup(item) && !dst.g) { openNew = Store.uid('g'); dst.arr[dst.i] = { g: openNew, name: 'جروب جديد', items: [target, item] }; }
      else dst.arr.splice(dst.i + (hint.mode === 'after' ? 1 : 0), 0, item);
    }
    /* A group with one tile left goes back to being that tile, like on the phone. */
    L.items = L.items.flatMap(x => !isGroup(x) ? [x] : x.items.length > 1 ? [x] : x.items);
    saveLayout(L);
    if (openNew) { S.homeFolder = openNew; tilesHold(); }
    else if (hint.mode === 'out' && srcGroup && !L.items.includes(srcGroup)) S.homeFolder = null;
    render();
    if (openNew) { const n = app.querySelector('.folder-name'); if (n) { n.focus(); n.select(); } }
  }
  let TD = null;
  function tileLift() {
    if (!TD) return;
    TD.on = true;
    if (navigator.vibrate) navigator.vibrate(15);
    if (!S.homeEdit) { S.homeEdit = true; tilesHold(); render(); }
    const el = app.querySelector(`.folder [data-tile="${TD.id}"]`) || app.querySelector(`[data-tile="${TD.id}"]`);
    if (!el) { TD = null; return; }
    const r = el.getBoundingClientRect();
    TD.dx = TD.x - r.left; TD.dy = TD.y - r.top;
    TD.ghost = el.cloneNode(true);
    TD.ghost.className = 'tile tile-ghost';
    TD.ghost.style.width = r.width + 'px';
    TD.ghost.style.left = r.left + 'px'; TD.ghost.style.top = r.top + 'px';
    document.body.appendChild(TD.ghost);
    el.classList.add('dragging');
  }
  function tileHint(x, y) {
    app.querySelectorAll('.hint-merge,.hint-before,.hint-after').forEach(e => e.classList.remove('hint-merge', 'hint-before', 'hint-after'));
    const folder = app.querySelector('[data-folder]');
    if (folder) {
      const fr = folder.getBoundingClientRect();
      if (x < fr.left || x > fr.right || y < fr.top || y > fr.bottom) { folder.classList.add('hint-out'); return { mode: 'out' }; }
      folder.classList.remove('hint-out');
    }
    const under = document.elementFromPoint(x, y);
    const t = under && under.closest('[data-tile]');
    if (!t || t.dataset.tile === TD.id || (folder && !folder.contains(t))) return null;
    const r = t.getBoundingClientRect();
    const fx = (x - r.left) / r.width;
    /* The middle of a tile makes a group; its sides place the tile before or after it (tiles run left to right). */
    const canMerge = !TD.id.startsWith('g:') && !folder;
    const mode = canMerge && fx > 0.22 && fx < 0.78 ? 'merge' : fx < 0.5 ? 'before' : 'after';
    t.classList.add('hint-' + mode);
    return { id: t.dataset.tile, mode };
  }
  document.addEventListener('pointerdown', e => {
    const t = e.target.closest && e.target.closest('[data-tile]');
    if (!t || (e.button && e.button > 0) || e.target.closest('.tile-x')) return;
    TD = { id: t.dataset.tile, x: e.clientX, y: e.clientY, on: false };
    TD.timer = setTimeout(tileLift, S.homeEdit ? 200 : 450);
  });
  document.addEventListener('pointermove', e => {
    if (!TD) return;
    const dist = Math.hypot(e.clientX - TD.x, e.clientY - TD.y);
    if (!TD.on) {
      if (S.homeEdit && dist > 6) { clearTimeout(TD.timer); tileLift(); }
      else if (dist > 10) { clearTimeout(TD.timer); TD = null; }
      return;
    }
    TD.ghost.style.left = (e.clientX - TD.dx) + 'px';
    TD.ghost.style.top = (e.clientY - TD.dy) + 'px';
    TD.hint = tileHint(e.clientX, e.clientY);
  });
  const tileEnd = cancel => {
    if (!TD) return;
    clearTimeout(TD.timer);
    const d = TD;
    TD = null;
    if (!d.on) return;
    if (d.ghost) d.ghost.remove();
    S.justDragged = true;
    setTimeout(() => { S.justDragged = false; }, 350);
    if (!cancel && d.hint) tileDrop(d.id, d.hint); else render();
  };
  document.addEventListener('pointerup', () => tileEnd(false));
  document.addEventListener('pointercancel', () => tileEnd(true));
  /* While a tile is held, the finger moves the tile, not the page. */
  document.addEventListener('touchmove', e => { if (TD && TD.on && e.cancelable) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest('[data-tile]')) e.preventDefault(); });

  V.home = () => {
    const h = hh(), p = periodOf(today(), h.startDay);
    const tx = allTx().filter(t => inPeriod(t.date, p));
    const spent = sum(tx.filter(isSpend), t => t.amount);
    const income = sum(tx.filter(t => t.kind === 'income'), t => t.amount);
    const budget = Number(h.monthlyBudget) || 0;
    const left = budget - spent;
    const pct = budget ? Math.min(100, spent / budget * 100) : 0;
    const daysLeft = Math.max(1, daysBetween(today(), p.end));
    const due = Store.all('commitment').map(c => ({ c, n: commitmentNext(c) })).filter(x => x.n && x.n.status !== 'later').sort((a, b) => a.n.days - b.n.days);
    /* The badge counts exactly what the commitments page lists under «مستني سداد». A gameya payout that's close
       has its own notice above, so it doesn't make the badge say something is unpaid. */
    const monthEndHome = addDays(shiftMonth(monthKey(today()), 1) + '-01', -1);
    const unpaid = Store.all('commitment').filter(c => { const n = commitmentNext(c); return n && n.date <= monthEndHome; }).length;
    const payouts = Store.all('commitment').map(c => ({ c, p: gameyaPayout(c) })).filter(x => x.p && ['soon', 'overdue', 'partial'].includes(x.p.status));
    const shopLeft = Store.all('shop').filter(s => !s.done).length;
    const openDebts = peopleSummary().filter(p => p.mine || p.theirs).length + Store.all('debt').filter(d => d.fundId && debtRemaining(d) > 0).length;
    const sms = pendingSms();
    const d = Store.device();
    /* With sync working, the data already lives on the account too: no «take a backup» nagging. */
    const backupOld = !syncedOk() && allTx().length > 5 && (!d.lastBackup || Date.now() - d.lastBackup > 14 * 864e5);
    const notices = [];
    if (shareE && shareE.ready()) {
      const w = shareE.waiting(), rq = shareE.requests().length, no = shareE.refused().length;
      if (w.length) notices.push(`<div class="notice info"><span>🤝</span><span class="grow">${w.length === 1 ? `${raw(shareE.friendOf(w[0].key).name)}: ${shareTitle(w[0])}، محتاج موافقتك.` : w.length === 2 ? 'تعديلين مشتركين محتاجين موافقتك.' : `${w.length} تعديلات مشتركة محتاجة موافقتك.`} <button data-a="go" data-to="shared">راجع</button></span></div>`);
      if (rq) notices.push(`<div class="notice info"><span>👋</span><span class="grow">في حد عايز يتربط بيك. <button data-a="go" data-to="shared">رد عليه</button></span></div>`);
      if (no) notices.push(`<div class="notice"><span>✕</span><span class="grow">${no === 1 ? 'تعديل مشترك ما اتوافقش عليه' : `${no} تعديلات مشتركة ما اتوافقش عليها`}. <button data-a="go" data-to="shared">شوف</button></span></div>`);
    }
    if (sms.length) notices.push(`<div class="notice info"><span>🏦</span><span class="grow">${sms.length} رسالة بنك مستنية تأكيدك. <button data-a="go" data-to="sms">راجعها</button></span></div>`);
    Store.all('debt').filter(d => d.due && debtRemaining(d) > 0 && daysBetween(today(), d.due) <= 3).forEach(d => {
      const n = daysBetween(today(), d.due);
      notices.push(`<div class="notice ${n < 0 ? 'bad' : ''}"><span>🤝</span><span class="grow">${d.dir === 'lent' ? `ليك عند ${esc(d.person)}` : `عليك لـ ${esc(d.person)}`} ${money(debtRemaining(d))}، ميعاده ${n < 0 ? `فات من ${-n} يوم` : n === 0 ? 'النهارده' : n === 1 ? 'بكرة' : `بعد ${n} أيام`}. <button data-a="editDebt" data-id="${esc(d.id)}">افتح</button></span></div>`);
    });
    payouts.forEach(({ c, p }) => notices.push(p.status === 'partial' ? `<div class="notice info"><span>🪙</span><span class="grow">فاضلك تقبض ${money(p.left)} من ${esc(c.name)}. <button data-a="gotPayout" data-id="${esc(c.id)}">سجّل</button></span></div>` : `<div class="notice info"><span>🪙</span><span class="grow">دورك تقبض ${money(p.amount)} من ${esc(c.name)} ${p.days < 0 ? `من ${-p.days} يوم` : p.days === 0 ? 'النهارده' : p.days === 1 ? 'بكرة' : p.days === 2 ? 'بعد يومين' : `بعد ${p.days} أيام`}. <button data-a="go" data-to="commitments">افتح</button></span></div>`));
    if (due.length) {
      const over = due.filter(x => x.n.status === 'overdue').length;
      notices.push(`<div class="notice ${over ? 'bad' : ''}"><span>🔔</span><span class="grow">${over ? `${over} التزام متأخر` : `${due.length} التزام قرّب ميعاده`}: ${esc(due.slice(0, 2).map(x => x.c.name).join('، '))}. <button data-a="go" data-to="commitments">افتح</button></span></div>`);
    }
    /* Recurring entries waiting for an OK, and the ones that posted by themselves since the user last looked. */
    recurringWaiting().forEach(({ r, dates }) => notices.push(`<div class="notice info"><span>🔁</span><span class="grow">${esc(recurringName(r))} ${money(r.amount)} مستنية تأكيدك${dates.length > 1 ? ` (${dates.length} مرات)` : ''}. <button data-a="confirmRecurring" data-id="${esc(r.id)}">سجّلها</button></span></div>`));
    const seen = Number(Store.device().recSeen) || 0;
    const autoPosted = allTx().filter(t => t.auto && t.source === 'recurring' && Store.createdOf(t) > seen && Date.now() - Store.createdOf(t) < 7 * 864e5);
    if (autoPosted.length) notices.push(`<div class="notice"><span>✅</span><span class="grow">اتسجل لوحده: ${esc(autoPosted.slice(0, 3).map(t => `${t.note || (t.kind === 'transfer' ? 'تحويل' : catOf(t.catId).name)} ${moneyText(t.amount)}`).join('، '))}${autoPosted.length > 3 ? ` و${autoPosted.length - 3} كمان` : ''}. <button data-a="recSeen">تمام</button></span></div>`);
    const planWait = planDue();
    if (planWait.dates.length) notices.push(`<div class="notice info"><span>🗓️</span><span class="grow">توزيع التحويش للشهر ده مستنيك: ${money(planWait.total)} على الصناديق. <button data-a="distribute">وزّع</button></span></div>`);
    amanaUsed().forEach(u => notices.push(usedNotice(u)));
    if (backupOld) notices.push(`<div class="notice info"><span>💾</span><span class="grow">بياناتك على الموبايل ده بس، ولو مسحت التطبيق هتروح. <button data-a="go" data-to="settings">خد نسخة احتياطية</button></span></div>`);
    /* Latest recorded first, even when it was entered with an older date. */
    const recent = joinTx(allTx().filter(t => t.date <= today() && t.kind !== 'amana')).sort((a, b) => Store.createdOf(b) - Store.createdOf(a)).slice(0, 6);
    const noticeHtml = homeNotices(notices);
    return `${topbar({ html: `<span class="bn">اظبطها</span>${slogan()}` }, false, cloudBtn() + (notices.length > 1 ? `<button class="iconbtn bell" data-a="showNotices" aria-label="التنبيهات (${notices.length})">🔔<span class="dot"></span></button>` : ''))}
      <section class="hero">
        <div class="label">مصاريف ${esc(periodLabel(p))}</div>
        <div class="big">${money(spent)}</div>
        ${budget ? `<div class="track ${left < 0 ? 'over' : ''}"><i style="width:${pct}%"></i></div>
        <div class="foot"><span>${left >= 0 ? 'فاضل من الميزانية' : 'عدّيت الميزانية بـ'} <b>${money(Math.abs(left))}</b></span><span>${left > 0 ? `<b>${money(Math.floor(left / daysLeft / 100) * 100)}</b> في اليوم` : `من ${money(budget)}`}</span></div>`
        : `<div class="foot" style="margin-top:8px"><button data-a="go" data-to="budget" style="text-decoration:underline;color:inherit">حدد ميزانية للشهر</button></div>`}
        ${income ? `<div class="hero-in">دخل الشهر <b>${esc(moneyText(income))}</b> · ${income - spent >= 0 ? `فاضل منه <b>${esc(moneyText(income - spent))}</b>` : `صرفت أكتر منه بـ<b>${esc(moneyText(spent - income))}</b>`}</div>` : ''}
      </section>
      ${noticeHtml}
      ${homeTiles({ shopping: shopLeft, commitments: unpaid, debts: openDebts, sms: sms.length })}
      <div class="section"><div class="section-head"><h2>آخر المصاريف</h2><button class="linkbtn" data-a="go" data-to="txs">الكل</button></div>
      ${recent.length ? `<div class="list">${recent.map(txItem).join('')}</div>` : `<div class="card empty"><b>لسه مفيش مصاريف</b>دوس + وسجّل أول مصروف في ثانية</div>`}</div>`;
  };

  function filteredTx() {
    const f = S.filter, allMonths = f.all && S.txView === 'list';
    const p = curP();
    let list = (allMonths ? allTx() : allTx().filter(t => inPeriod(t.date, p))).filter(t => !commitHidden(t) && (t.kind !== 'amana' || f.kind === 'amana'));
    const scoped = list;
    if (S.txCat) list = list.filter(t => t.catId === S.txCat);    if (S.txTag) list = list.filter(t => tagsIn(t.note).includes(S.txTag));
    if (f.kind) list = list.filter(t => t.kind === f.kind);
    if (f.account) list = list.filter(t => t.accountId === f.account || t.toAccountId === f.account);
    if (f.min) list = list.filter(t => t.amount >= f.min);
    if (f.max) list = list.filter(t => t.amount <= f.max);
    const q = Parse.norm(S.txQuery.trim());
    /* Search the note, the item, the account, and the amount («18000», «١٨٬٠٠٠» or «18,000»). */
    const qNum = q.replace(/[,\s٬]/g, '');
    const accName = id => (id && Store.get(id) || {}).name || '';
    if (q) list = list.filter(t => Parse.norm([t.note || '', catOf(t.catId).name, accName(t.accountId), accName(t.toAccountId)].join(' ')).includes(q)
      || (/^\d+(\.\d+)?$/.test(qNum) && String(t.amount / 100).startsWith(qNum)));
    return { list, scoped };
  }

  function fmtShort(minor) {
    const v = minor / 100;
    return v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'K' : String(Math.round(v));
  }

  function calendarView(list) {
    const p = curP();
    const total = daysBetween(p.start, p.end);
    if (!S.calDay || !inPeriod(S.calDay, p)) S.calDay = inPeriod(today(), p) ? today() : p.start;
    const pad = (new Date(p.start + 'T12:00:00').getDay() + 1) % 7; /* the week starts on Saturday */
    const cells = [];
    for (let i = 0; i < pad; i++) cells.push('<span></span>');
    for (let i = 0; i < total; i++) {
      const d = addDays(p.start, i), dayTx = list.filter(t => t.date === d);
      const out = sum(dayTx.filter(isSpend), t => t.amount), inc = sum(dayTx.filter(t => t.kind === 'income'), t => t.amount);
      cells.push(`<button class="cal-day ${d === S.calDay ? 'on' : ''} ${d === today() ? 'now' : ''}" data-a="calDay" data-d="${d}" aria-label="${esc(dateLabel(d))}: ${esc(moneyText(out))}" aria-pressed="${d === S.calDay}"><b>${Number(d.slice(8))}</b>${out ? `<span class="num">${fmtShort(out)}</span>` : ''}${inc ? `<span class="num cal-in">+${fmtShort(inc)}</span>` : ''}</button>`);
    }
    const dayList = list.filter(t => t.date === S.calDay);
    return `<div class="card pad"><div class="cal-week">${['سبت', 'حد', 'اتنين', 'تلات', 'أربع', 'خميس', 'جمعة'].map(x => `<span>${x}</span>`).join('')}</div><div class="cal-grid">${cells.join('')}</div></div>
      ${dayList.length ? groupedTx(dayList) : `<div class="section card empty"><b>${esc(dateLabel(S.calDay))}</b>مفيش عمليات في اليوم ده</div>`}
      <button class="btn ghost block" style="margin-top:12px" data-a="addOnDay">سجّل عملية في ${esc(dateLabel(S.calDay))}</button>`;
  }

  V.txs = () => {
    const f = S.filter;
    const active = (f.kind ? 1 : 0) + (f.account ? 1 : 0) + (f.min ? 1 : 0) + (f.max ? 1 : 0) + (f.all ? 1 : 0);
    const { list, scoped } = filteredTx();
    const usedCats = [...new Set(scoped.filter(t => t.catId).map(t => t.catId))];
    const tags = [...new Set(scoped.flatMap(t => tagsIn(t.note)))];
    const allMode = f.all && S.txView === 'list';
    const outTotal = sum(list.filter(isSpend), t => t.amount), inTotal = sum(list.filter(t => t.kind === 'income'), t => t.amount);
    /* Search, list/calendar and filter are small icons at the top; the search box opens only when you want it. */
    const searching = S.txSearch || S.txQuery;
    return `${topbar('المصاريف', false, `<div class="row" style="gap:8px"><button class="iconbtn ${searching ? 'on' : ''}" data-a="txSearchToggle" aria-label="بحث">🔍</button><button class="iconbtn" data-a="txViewToggle" aria-label="${S.txView === 'cal' ? 'اعرضها قايمة' : 'اعرضها كالندر'}">${S.txView === 'cal' ? '☰' : '📅'}</button><button class="iconbtn" data-a="filterSheet" aria-label="فلتر">${svg('filter')}${active ? '<span class="dot"></span>' : ''}</button></div>`)}
      ${allMode ? '<div class="notice info" style="margin:0 0 12px"><span>🔎</span><span class="grow">بتدوّر في كل الشهور. <button data-a="clearAll">ارجع للشهر</button></span></div>' : periodBar()}
      ${searching ? `<input class="search" type="search" placeholder="دوّر بالاسم أو المبلغ أو الحساب" aria-label="بحث" value="${esc(S.txQuery)}" data-input="txQuery" ${S.txSearch === 'focus' ? 'autofocus' : ''}>` : ''}
      <div class="chips"><button class="chip ${!S.txCat ? 'on' : ''}" data-a="txCat" data-id="">كل البنود</button>${usedCats.map(id => `<button class="chip ${S.txCat === id ? 'on' : ''}" data-a="txCat" data-id="${esc(id)}">${esc(catOf(id).emoji)} ${esc(catOf(id).name)}</button>`).join('')}</div>
      ${tags.length ? `<div class="chips">${tags.map(t => `<button class="chip ${S.txTag === t ? 'on' : ''}" data-a="txTag" data-id="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
      ${S.txView === 'cal' ? calendarView(list) : `${list.length ? `<div class="stat2"><div class="stat"><div class="muted small">مصاريف</div><div class="v">${money(outTotal)}</div></div><div class="stat"><div class="muted small">دخل</div><div class="v">${money(inTotal)}</div></div></div>${groupedTx(list)}` : `<div class="card empty"><b>مفيش حاجة هنا</b>مفيش عمليات مسجلة بالفلتر ده</div>`}`}`;
  };

  V.reports = () => {
    const p = curP(), prev = shiftPeriod(p, -1), h = hh();
    const inP = allTx().filter(t => inPeriod(t.date, p));
    const exp = inP.filter(isSpend);
    const spent = sum(exp, t => t.amount);
    const income = sum(inP.filter(t => t.kind === 'income'), t => t.amount);
    const prevSpent = sum(allTx().filter(t => isSpend(t) && inPeriod(t.date, prev)), t => t.amount);
    const diff = prevSpent ? Math.round((spent - prevSpent) / prevSpent * 100) : null;

    const end = S.offset <= -5 ? Math.min(0, S.offset + 2) : 0;
    const base = periodOf(today(), h.startDay);
    const cols = [];
    for (let i = -5; i <= 0; i++) {
      const pp = shiftPeriod(base, end + i);
      cols.push({ off: end + i, label: shortMonth(pp), v: sum(allTx().filter(t => isSpend(t) && inPeriod(t.date, pp)), t => t.amount) });
    }
    const maxCol = Math.max(...cols.map(c => c.v), 1);

    const byCat = new Map();
    exp.forEach(t => byCat.set(t.catId, (byCat.get(t.catId) || 0) + t.amount));
    const catRows = [...byCat].sort((a, b) => b[1] - a[1]);
    const maxCat = catRows.length ? catRows[0][1] : 1;
    const byAcc = new Map();
    exp.forEach(t => byAcc.set(t.accountId || '', (byAcc.get(t.accountId || '') || 0) + t.amount));
    const accRows = [...byAcc].sort((a, b) => b[1] - a[1]);
    const weeks = [];
    exp.forEach(t => { const w = Math.floor(daysBetween(p.start, t.date) / 7); weeks[w] = (weeks[w] || 0) + t.amount; });
    const maxWeek = Math.max(...weeks.filter(Boolean), 1);
    const span = daysBetween(p.start, p.end);
    const elapsed = inPeriod(today(), p) ? daysBetween(p.start, today()) + 1 : span;

    const barRow = (label, v, max, attrs, extra) => `<button class="barrow" ${attrs || ''}><span class="top"><span>${label}</span><span class="bold">${money(v)}${spent ? ` <span class="muted xs num">${Math.round(v / spent * 100)}%</span>` : ''}</span></span><span class="bartrack" style="display:block"><i style="width:${v / max * 100}%"></i></span>${extra || ''}</button>`;

    return `${topbar('التقارير')}${periodBar()}
      <section class="hero"><div class="label">إجمالي المصاريف</div><div class="big">${money(spent)}</div>
        <div class="hero-sub"><span>${diff === null ? 'مفيش شهر قبله للمقارنة' : diff === 0 ? 'زي الشهر اللي فات بالظبط' : `${diff > 0 ? '▲ أكتر' : '▼ أقل'} من الشهر اللي فات بـ <b class="num">${Math.abs(diff)}%</b>`}</span></div>
        <div class="hero-sub"><span>متوسط اليوم</span><b style="white-space:nowrap">${money(Math.round(spent / elapsed))}</b></div></section>
      ${(() => { const comPaid = h.commitOut ? sum(inP.filter(t => t.kind === 'expense' && (t.commitmentId || t.source === 'commitment')), t => t.amount) : 0, net = income - spent - comPaid; return `<div class="section stat2"><div class="stat"><div class="muted small">الدخل</div><div class="v">${money(income)}</div></div><div class="stat"><div class="muted small">صافي الفترة</div><div class="v ${net < 0 ? 'neg' : ''}">${money(net)}</div><div class="muted xs">${comPaid ? 'الدخل − المصاريف − الالتزامات' : 'الدخل − المصاريف'}</div></div></div>`; })()}
      <div class="section card pad"><div class="colhead"><b>آخر 6 شهور</b><span class="muted">دوس على شهر تفتحه</span></div>
        <div class="cols">${cols.map(c => `<button class="col ${c.off === S.offset ? 'on' : ''}" data-a="setOffset" data-n="${c.off}" aria-label="${esc(c.label)}: ${esc(moneyText(c.v))}"><span class="num">${c.off === S.offset ? esc(fmt(c.v)) : ''}</span><i style="height:${Math.max(2, c.v / maxCol * 86)}px"></i>${esc(c.label)}</button>`).join('')}</div></div>
      <div class="section card pad"><div class="section-head"><h2>الفلوس راحت فين</h2></div>
        ${catRows.length ? `<div class="bars">${catRows.map(([id, v]) => barRow(`${esc(catOf(id).emoji)} ${esc(catOf(id).name)}`, v, maxCat, `data-a="openCat" data-id="${esc(id)}"`)).join('')}</div>` : '<div class="empty">مفيش مصاريف في الشهر ده</div>'}</div>
      ${accRows.length ? `<div class="section card pad"><div class="section-head"><h2>اتدفعت منين</h2></div><div class="bars">${accRows.map(([id, v]) => barRow(esc((Store.get(id) || {}).name || 'من غير حساب'), v, accRows[0][1])).join('')}</div></div>` : ''}
      ${exp.length ? `<div class="section card pad"><div class="section-head"><h2>كل أسبوع</h2></div><div class="bars">${weeks.map((v, i) => v ? barRow(`الأسبوع ${i + 1}`, v, maxWeek) : '').join('')}</div></div>` : ''}
      ${hh().commitOut ? (() => { const c = sum(inP.filter(t => t.kind === 'expense' && (t.commitmentId || t.source === 'commitment')), t => t.amount); return c ? `<div class="section card pad between"><span>🔔 الالتزامات اللي اتدفعت <span class="muted small">(مش محسوبة فوق)</span></span><b style="white-space:nowrap">${money(c)}</b></div>` : ''; })() : ''}
      <div class="section btnrow"><button class="btn ghost" data-a="reportPdf">🖨️ تقرير PDF</button><button class="btn ghost" data-a="reportXlsx">📊 ملف Excel</button></div>`;
  };

  V.more = () => {
    const entry = (to, e, t, s) => `<button class="item" data-a="go" data-to="${to}"><span class="ico">${e}</span><span class="grow"><span class="t" style="display:block">${t}</span><span class="s" style="display:block">${s}</span></span></button>`;
    /* Grouped by what you'd come here for, so nothing is hunted for in one long list. */
    const group = (title, items) => `<div class="section"><div class="section-head"><h2>${title}</h2></div><div class="list">${items}</div></div>`;
    return `${topbar('المزيد')}
      ${group('فلوسك', entry('accounts', '💳', 'حساباتي وأصولي', 'الفلوس اللي معاك فعلاً، كاش وبنك ومحافظ') + entry('debts', '🤝', 'الديون', 'ليا وعليا، والسداد والتسوية') + entry('shared', '🔗', 'مشترك مع غيري', 'ديون والتزامات بموافقة الاتنين') + entry('amanat', '🔐', 'الأمانات', 'فلوس ناس سايبينها معاك، ملكهم') + entry('funds', '🏦', 'صناديق التحويش', 'وفّر لهدف') + entry('budget', '💰', 'الميزانية', 'للشهر ولكل بند'))}
      ${group('اللي بيتكرر', entry('commitments', '🔔', 'الالتزامات', 'اشتراكات، أقساط، جمعيات') + entry('recurring', '🔁', 'العمليات المتكررة', 'مرتب وإيجار وتحويلات بتتسجل لوحدها') + entry('templates', '⭐', 'المفضلة', 'مصاريف بتتكرر بدوسة'))}
      ${group('أدوات', entry('outings', '🍕', 'قسّم الخروجة', 'احكيها بصوتك، وكل واحد عليه كام') + entry('shopping', '🛒', 'قايمة المشتريات', 'اللي ناقصك') + (Native ? entry('sms', '✉️', 'رسايل البنوك', 'اللي مستني تأكيدك، وسجل الرسايل') : ''))}
      ${group('الإعدادات', entry('categories', '🗂️', 'البنود', 'عدّل وزوّد بنود') + entry('settings', '⚙️', 'الإعدادات والبيانات', 'العملة، القفل، النسخ الاحتياطي'))}`;
  };

  V.shopping = () => {
    const list = Store.all('shop').sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || Store.createdOf(b) - Store.createdOf(a));
    const open = list.filter(s => !s.done), done = list.filter(s => s.done);
    const row = s => `<div class="item ${s.done ? 'done' : ''}"><button class="row grow" data-a="toggleShop" data-id="${esc(s.id)}" role="checkbox" aria-checked="${!!s.done}"><span class="tick">✓</span><span class="grow"><span class="t" style="display:block">${raw(s.name)}</span></span></button><button class="iconbtn" style="box-shadow:none;background:none" data-a="delShop" data-id="${esc(s.id)}" aria-label="احذف ${esc(s.name)}">✕</button></div>`;
    return `${topbar('قايمة المشتريات', true, open.length ? `<button class="iconbtn" data-a="shareShop" aria-label="شارك القايمة">📤</button>` : '')}
      <form class="shop-add" data-f="addShop"><input class="input" name="name" placeholder="إيه اللي ناقص؟" aria-label="اسم الحاجة" autocomplete="off" required><button class="btn">زوّد</button></form>
      ${open.length ? `<div class="list">${open.map(row).join('')}</div>` : (done.length ? '' : '<div class="card empty"><b>القايمة فاضية</b>اكتب اللي ناقصك، وشطّب وانت بتشتري</div>')}
      ${done.length ? `<div class="section"><div class="section-head"><h2>اتشترى (${done.length})</h2><button class="linkbtn" data-a="clearShop">مسح</button></div><div class="list">${done.map(row).join('')}</div><button class="btn block" style="margin-top:10px" data-a="shopToTx">سجّلهم كمصروف واحد</button></div>` : ''}`;
  };

  V.commitments = () => {
    /* Main tabs by kind: subscriptions, instalments, gameyas, plus any kind the user added. Everything below is for the open tab. */
    const allRows = Store.all('commitment');
    const kindTabs = [...Object.keys(COM_KINDS), ...new Set([...(hh().commitKinds || []), ...allRows.map(c => c.kind)].filter(k => k && !COM_KINDS[k]))];
    const kindTab = comKindTab(kindTabs);
    const rows = allRows.filter(c => (c.kind || 'subscription') === kindTab).map(c => ({ c, n: commitmentNext(c) }));
    const active = rows.filter(r => r.n).sort((a, b) => (a.n.date > b.n.date ? 1 : -1));
    const finished = rows.filter(r => !r.n).sort((a, b) => Store.createdOf(b.c) - Store.createdOf(a.c));
    /* "This month" is the calendar month: anything due up to its last day still needs paying, overdue included. */
    const monthEnd = addDays(shiftMonth(monthKey(today()), 1) + '-01', -1);
    const due = active.filter(r => r.n.date <= monthEnd);
    /* Latest payment first, so what you just paid is right at the top. */
    const lastPaidAt = c => Math.max(0, ...(c.paidLog || []).map(x => Store.createdOf(Store.get(x.txId)) || Store.createdOf(x)));
    const paidAhead = active.filter(r => r.n.date > monthEnd).sort((a, b) => lastPaidAt(b.c) - lastPaidAt(a.c));
    const sel = active.filter(r => S.selC.has(r.c.id));
    /* A weekly or every-few-days commitment counts by how often it falls in a month, and by every instalment due this month. */
    const monthly = sum(active, r => Logic.perMonth(r.c, r.c.amount));
    const dueThisMonth = sum(due, r => r.c.amount * Logic.commitmentDueUntil(r.c, monthEnd).length);
    const tab = ['due', 'paid', 'all'].includes(S.comTab) ? S.comTab : 'due';
    const tag = n => n.status === 'overdue' ? `<span class="tag bad">⚠ متأخر ${-n.days} يوم</span>` : n.status === 'soon' ? `<span class="tag warn">⏰ ${n.days === 0 ? 'النهارده' : n.days === 1 ? 'بكرة' : `بعد ${n.days} أيام`}</span>` : `<span class="tag">${esc(dateLabel(n.date))}</span>`;
    const remain = (c, n) => n ? (n.left !== null ? `فاضل ${n.left} من ${c.totalCount}` : 'مستمر') : 'خلص';
    const payoutLine = c => {
      const p = gameyaPayout(c);
      if (!p || p.status === 'past') return '';
      /* With more than one share: a small row of turns, the received ones ticked, then the next one in full. */
      const dots = p.count > 1 ? `<span class="turn-dots">${p.all.map(x => `<span class="turn-dot ${x.status === 'received' || x.status === 'past' ? 'done' : x === p.all.find(y => y.turn === p.turn) ? 'now' : ''}" title="${esc(monthLabel(x.month))}">${x.turn}${({ 0.5: '½', 0.25: '¼', 0.75: '¾' })[x.part] || ''}</span>`).join('')}</span>` : '';
      const which = p.count > 1 ? ` (دور ${p.index} من ${p.count}${p.part !== 1 ? ` · ${partTxt(p.part)}` : ''})` : p.part !== 1 ? ` (${partTxt(p.part)})` : '';
      if (p.status === 'received') return `<div class="payout"><span>🪙 ${p.count > 1 ? (p.count === 2 ? 'قبضت الدورين' : `قبضت الـ${p.count} أدوار`) : `قبضت ${money(p.amount)} في ${esc(monthLabel(p.month))}`}</span>${dots}</div>`;
      if (p.status === 'partial') return `<div class="payout near"><span>🪙 قبضت ${money(p.got)} من ${money(p.amount)}${which} · فاضل ${money(p.left)}</span><button class="btn sm" data-a="gotPayout" data-id="${esc(c.id)}">قبض الباقي</button>${dots}</div>`;
      const near = p.status !== 'later';
      return `<div class="payout ${near ? 'near' : ''}"><span>🪙 دورك تقبض ${money(p.amount)} يوم ${esc(dateLabel(p.date))}${which}</span>${near ? `<button class="btn sm" data-a="gotPayout" data-id="${esc(c.id)}">قبضت</button>` : ''}${dots}</div>`;
    };
    const kindName = c => COM_KINDS[c.kind] || c.kind || '';
    const row = ({ c, n }) => {
      const status = !n ? '<span class="tag good">✓ خلص</span>' : n.date > monthEnd ? `<span class="tag good">✓ الشهر ده</span> <span class="tag">الجاي ${esc(dateLabel(n.date))}</span>` : tag(n);
      /* Each commitment is its own card, so its pay and log buttons clearly belong to it. */
      return `<article class="com-card ${S.selC.has(c.id) ? 'picked' : ''}" aria-label="${esc(c.name)}">
        <div class="com-top">${n ? `<button class="tick ${S.selC.has(c.id) ? 'on' : ''}" data-a="selC" data-id="${esc(c.id)}" role="checkbox" aria-checked="${S.selC.has(c.id)}" aria-label="اختار ${esc(c.name)} للسداد مع غيره">✓</button>` : ''}<button class="grow com-info" data-a="editCommitment" data-id="${esc(c.id)}" aria-label="عدّل ${esc(c.name)}"><span class="t">${esc(c.name)}</span><span class="s">${esc(kindName(c))}${Logic.isPlainMonthly(c) ? '' : ` · ${esc(schedText({ ...c, day: c.dueDay }))}`} · ${esc(remain(c, n))}</span><span class="com-status">${status}${shTag(c)}</span></button><span class="amt">${money(c.amount)}</span></div>
        ${payoutLine(c)}
        <div class="com-actions">${n ? `<button class="btn sm" data-a="payOne" data-id="${esc(c.id)}">سداد</button>` : ''}<button class="btn sm ghost" data-a="commitLog" data-id="${esc(c.id)}">📜 السجل</button></div>
      </article>`;
    };

    let list, empty;
    if (tab === 'due') {
      list = due;
      empty = active.length ? '<b>كله اتسدد الشهر ده 🎉</b>مفيش حاجة مستنية سداد لحد آخر الشهر' : `<b>مفيش ${esc(KIND_PLURAL[kindTab] || kindTab)}</b>دوس «＋» وزوّد، وهنفكرك يوم السداد`;
    } else if (tab === 'paid') {
      list = paidAhead;
      empty = '<b>لسه مفيش حاجة اتسددت الشهر ده</b>اللي تسدده هيتنقل هنا لحد الشهر الجاي';
    } else {
      const q = personKey(S.comQuery || '');
      list = [...active, ...finished]
        .filter(r => S.comStatus === 'active' ? r.n : S.comStatus === 'done' ? !r.n : true)
        .filter(r => !q || personKey(r.c.name).includes(q));
      empty = '<b>مفيش حاجة بالفلتر ده</b>غيّر الفلتر أو امسح البحث';
      var filters = `<input class="search" type="search" placeholder="دوّر باسم الالتزام" aria-label="بحث في الالتزامات" value="${esc(S.comQuery || '')}" data-input="comQuery">
        <div class="chips">${[['', 'الكل'], ['active', 'شغال'], ['done', 'خلصان']].map(([k, t]) => `<button class="chip ${(S.comStatus || '') === k ? 'on' : ''}" data-a="comStatus" data-v="${k}">${t}</button>`).join('')}</div>
`;
    }

    return `${topbar('الالتزامات', true, `<button class="iconbtn" data-a="newCommitment" aria-label="التزام جديد">${svg('plus')}</button>`)}
      ${allRows.length ? (() => {
        /* Every commitment together, whatever tab is open: per month, still due this month, and everything left until they end. */
        const live = allRows.map(c => ({ c, n: commitmentNext(c) })).filter(x => x.n);
        const perMonth = sum(live, x => Logic.perMonth(x.c, x.c.amount));
        const dueAll = sum(live, x => x.c.amount * Logic.commitmentDueUntil(x.c, monthEnd).length);
        const leftAll = sum(live.filter(x => x.n.left !== null), x => x.n.left * x.c.amount);
        return `<section class="com-total"><div class="com-total-head"><b>كل الالتزامات اللي عليك</b><span class="muted small">${live.length} شغال</span></div>
          <div class="com-total-grid"><div><span class="muted small">في الشهر</span><b>${money(perMonth)}</b></div><div><span class="muted small">المطلوب الشهر ده</span><b>${money(dueAll)}</b></div><div><span class="muted small">الباقي عليك كله</span><b>${money(leftAll)}</b></div></div>
        </section>`;
      })() : ''}
      <div class="kindtabs" role="tablist" aria-label="نوع الالتزام">${kindTabs.map(k => { const n = allRows.filter(c => (c.kind || 'subscription') === k && (x => x && x.date <= monthEnd)(commitmentNext(c))).length; return `<button role="tab" aria-selected="${k === kindTab}" class="${k === kindTab ? 'on' : ''}" data-a="comKindTab" data-v="${esc(k)}">${esc(KIND_PLURAL[k] || k)}${n ? `<span class="kbadge">${n}</span>` : ''}</button>`; }).join('')}</div>
      <p class="tab-sum">${esc(KIND_PLURAL[kindTab] || kindTab)}: <b>${money(monthly)}</b> في الشهر${dueThisMonth ? ` · لسه مطلوب <b>${money(dueThisMonth)}</b>` : ' · ✓ الشهر ده خالص'}</p>
      <div class="segs" role="tablist" aria-label="الالتزامات" style="margin-bottom:12px">${[['due', `مستني سداد (${due.length})`], ['paid', `اتسدد (${paidAhead.length})`], ['all', `الكل (${rows.length})`]].map(([k, t]) => `<label><input type="radio" name="comTab" value="${k}" data-c="setComTab" ${tab === k ? 'checked' : ''}>${t}</label>`).join('')}</div>
      ${tab === 'all' && (rows.length > 5 || S.comQuery || S.comStatus) ? filters : ''}
      ${list.length ? `<div class="com-list">${list.map(row).join('')}</div>` : `<div class="card empty">${empty}${!rows.length ? `<br><button class="btn" data-a="newCommitment">زوّد ${esc(COM_KINDS[kindTab] || kindTab)}</button>` : ''}</div>`}
      ${sel.length ? `<div class="paybar"><button class="btn block" data-a="paySelected">سدد ${sel.length} بـ ${esc(moneyText(sum(sel, r => r.c.amount)))}</button></div><div style="height:70px"></div>` : ''}`;
  };

  /* Every part of a gameya pot received so far, oldest first (older versions kept a single payoutTx). */
  function payoutEntries(c) {
    if (c.payoutTx) { const t = Store.get(c.payoutTx); return t ? [{ txId: t.id, amount: t.amount, date: t.date, accountId: t.accountId }] : []; }
    return (c.payouts || []).map(x => { const t = x.txId && Store.get(x.txId); return { ...x, date: t ? t.date : x.date, accountId: t ? t.accountId : x.accountId }; });
  }
  const cashAccount = () => ((accounts().find(a => a.kind === 'cash') || accounts().find(a => ['debit', 'wallet'].includes(a.kind)) || {}).id || '');

  /* Receiving a gameya pot, all of it or part now and the rest later, into the account you choose (cash unless you change it). */
  function payoutSheet(c, pre) {
    pre = pre || {};
    const p = gameyaPayout(c);
    if (!p || !p.left) return toast('القبض ده اتسجل كله');
    const acc0 = pre.smsId ? ((accounts().find(a => a.kind === 'debit') || {}).id || cashAccount()) : cashAccount();
    openSheet(`قبض ${c.name}`, `<form data-f="savePayout" data-id="${esc(c.id)}" data-sms="${esc(pre.smsId || '')}" data-from="${esc(pre.fromTx || '')}">
      <div class="muted small">${p.got ? `قبضت ${money(p.got)} من ${money(p.amount)} · فاضل ${money(p.left)}` : `القبض كله ${money(p.amount)}`}</div>
      <label class="f">قبضت كام؟<input name="amount" inputmode="decimal" data-max="${p.left}" value="${esc(inputAmount(Math.min(pre.amount || p.left, p.left)))}" required autocomplete="off"></label>
      <p class="limit-msg" data-limit role="status"></p><p class="muted small" data-hint style="margin:0"></p>
      <div class="two"><label class="f">دخلت حساب<select name="accountId" data-add="account"><option value="">من غير حساب</option>${accounts().map(a => `<option value="${esc(a.id)}" ${acc0 === a.id ? 'selected' : ''}>${esc(accLabel(a))}</option>`).join('')}</select></label>
      <label class="f">التاريخ<input type="date" name="date" value="${esc(pre.date || today())}" max="${today()}" required></label></div>
      <p class="muted small">لو قبضت جزء بس، سجّله، والباقي هيفضل مستنيك تسجله لما تقبضه.</p>
      <button class="btn block" data-save>سجّل القبض</button></form>`, root => {
      const form = root.querySelector('form');
      const paint = () => {
        const amount = minorOf(form.elements.amount.value) || 0;
        const err = amount > p.left ? `فاضل ${moneyText(p.left)} بس` : null;
        form.querySelector('[data-limit]').textContent = err || '';
        form.querySelector('[data-hint]').textContent = !err && amount && amount < p.left ? `هيفضل ${moneyText(p.left - amount)} تقبضهم بعدين` : '';
        form.querySelector('[data-save]').disabled = !!err || !amount;
      };
      form.addEventListener('input', paint);
      paint();
    });
  }

  /* A bank message (or an entry) that is really a commitment: money out pays an instalment, money in is a gameya pot. */
  let commitPre = null;
  function commitFrom(pre) {
    commitPre = pre;
    const inFlow = pre.flow === 'in';
    const match = c => (pre.amount && (inFlow ? (gameyaPayout(c) || {}).left : c.amount) === pre.amount) ? 0 : 1;
    let list = inFlow
      ? Store.all('commitment').filter(c => { const p = gameyaPayout(c); return p && p.left > 0 && p.status !== 'past'; }).sort((a, b) => match(a) - match(b))
      : Store.all('commitment').map(c => ({ c, n: commitmentNext(c) })).filter(x => x.n).sort((a, b) => match(a.c) - match(b.c) || (a.n.date < b.n.date ? -1 : 1)).map(x => x.c);
    if (!list.length) return toast(inFlow ? 'مفيش جمعية مستنية تقبضها' : 'مفيش التزامات مستنية سداد', 3500);
    /* Step 1: which kind (قسط / جمعية / اشتراك), so step 2 lists only that kind. Skipped when there's one kind only. */
    const kinds = ['installment', 'gameya', 'subscription'].filter(k => list.some(c => c.kind === k));
    if (!pre.kind && kinds.length > 1) {
      const hit = pre.amount ? list.filter(c => !match(c)) : [];
      const KI = { installment: '🧾', gameya: '🪙', subscription: '🔔' };
      return openSheet('سداد التزام', `<p class="muted small" style="margin-top:0">${pre.amount ? `المبلغ ${money(pre.amount)}. ` : ''}ده يخص إيه؟</p>
      ${hit.length === 1 ? `<div class="list" style="margin-bottom:10px"><button class="item" data-a="commitPickPay" data-id="${esc(hit[0].id)}"><span class="ico">🎯</span><span class="grow"><span class="t" style="display:block">${esc(hit[0].name)}</span><span class="s" style="display:block">نفس المبلغ بالظبط · ${esc(COM_KINDS[hit[0].kind] || '')}</span></span><span class="amt">${money(hit[0].amount)}</span></button></div>` : ''}
      <div class="list">${kinds.map(k => { const n = list.filter(c => c.kind === k).length; return `<button class="item" data-a="commitPickKind" data-kind="${k}"><span class="ico">${KI[k]}</span><span class="grow"><span class="t">${esc(COM_KINDS[k])}</span></span><span class="muted small">${n === 1 ? 'واحد' : n}</span><span class="chev">‹</span></button>`; }).join('')}</div>`);
    }
    if (pre.kind) list = list.filter(c => c.kind === pre.kind);
    openSheet(inFlow ? 'قبض جمعية' : pre.kind ? `سداد ${COM_KINDS[pre.kind]}` : 'سداد التزام', `<p class="muted small" style="margin-top:0">${pre.amount ? `المبلغ ${money(pre.amount)}. ` : ''}${inFlow ? 'أنهي جمعية قبضتها؟' : pre.kind ? `أنهي ${COM_KINDS[pre.kind]}؟` : 'ده سداد أنهي التزام؟'}</p>
      <div class="list">${list.map(c => { const n = !inFlow && commitmentNext(c), p = inFlow && gameyaPayout(c), amt = inFlow ? p.left : c.amount; return `<button class="item" data-a="${inFlow ? 'commitPickPayout' : 'commitPickPay'}" data-id="${esc(c.id)}"><span class="ico">${amt === pre.amount ? '🎯' : c.kind === 'gameya' ? '🪙' : c.kind === 'installment' ? '🧾' : '🔔'}</span><span class="grow"><span class="t" style="display:block">${esc(c.name)}</span><span class="s" style="display:block">${esc(COM_KINDS[c.kind] || c.kind || '')}${n ? ` · ميعاده ${esc(dateLabel(n.date))}` : ''}</span></span><span class="amt">${money(amt)}</span></button>`; }).join('')}</div>`);
  }
  /* Paying one commitment: amount, account and date start from its saved values and can be changed for this payment only. */
  function payCommitmentSheet(c, pre) {
    pre = pre || {};
    const n = commitmentNext(c);
    if (!n) return toast('الالتزام ده خلص');
    const acc0 = pre.smsId ? ((accounts().find(a => a.kind === 'debit') || {}).id || c.accountId) : pre.accountId !== undefined ? pre.accountId : c.accountId;
    openSheet(`سداد ${c.name}`, `<form data-f="payCommitment" data-id="${esc(c.id)}" data-sms="${esc(pre.smsId || '')}" data-from="${esc(pre.fromTx || '')}">
      <div class="muted small">${Logic.isPlainMonthly(c) ? esc(instName(c, n.month)) + ' · ' : ''}ميعاده ${esc(dateLabel(n.date))}${n.left !== null ? ` · فاضل ${n.left}` : ''}</div>
      <label class="f">المبلغ<input name="amount" inputmode="decimal" value="${esc(inputAmount(pre.amount || c.amount))}" required autocomplete="off"></label>
      <p class="limit-msg" data-limit role="status"></p>
      <div class="two"><label class="f">هيتدفع من<select name="accountId" data-add="account"><option value="">من غير حساب</option>${accounts().map(a => `<option value="${esc(a.id)}" ${acc0 === a.id ? 'selected' : ''}>${esc(accLabel(a))}</option>`).join('')}</select></label>
      <label class="f">التاريخ<input type="date" name="date" value="${esc(pre.date || today())}" max="${today()}" required></label></div>
      <p class="muted small">التغيير هنا للدفعة دي بس. الالتزام نفسه هيفضل بمبلغه وحسابه.</p>
      <button class="btn block" data-save>سجّل السداد</button></form>`, root => {
      const form = root.querySelector('form');
      const paint = () => {
        const acc = form.elements.accountId.value;
        const amount = minorOf(form.elements.amount.value) || 0;
        const max = spendable(acc);
        form.elements.amount.dataset.max = max === null ? '' : max;
        /* A bank message means the money already left, so there's nothing to check. */
        const err = amount && !pre.smsId && !pre.fromTx ? noFunds(acc, amount) : null;
        form.querySelector('[data-limit]').textContent = err || '';
        form.querySelector('[data-save]').disabled = !!err;
      };
      form.addEventListener('input', paint);
      form.addEventListener('change', paint);
      paint();
    });
  }

  /** A commitment's whole story: when it was added, when it starts and ends, and every payment with its date, amount and account. */
  function commitmentLog(c) {
    const n = commitmentNext(c), p = gameyaPayout(c);
    const tsDay = ts => { const d = new Date(ts); return Logic.ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
    const start = c.startMonth || monthKey(today());
    const total = Number(c.totalCount) || 0;
    const end = total ? shiftMonth(start, total - (Number(c.prePaid) || 0) - 1) : null;
    const accName = id => id ? ((Store.get(id) || {}).name || 'حساب محذوف') : 'من غير حساب';
    const pays = [...(c.paidLog || [])].map(x => ({ ...x, tx: x.txId ? Store.get(x.txId) : null })).reverse();
    const paidSum = sum(pays.filter(x => x.tx), x => x.tx.amount);
    const info = [
      ['النوع', COM_KINDS[c.kind] || c.kind || ''],
      ['المبلغ كل شهر', money(c.amount)],
      ['بيتكرر', esc(Logic.isPlainMonthly(c) ? `يوم ${c.dueDay} من كل شهر` : schedText({ ...c, day: c.dueDay }))],
      ['بدايته', esc(monthLabel(start))],
      ['المدة', total ? (Logic.isPlainMonthly(c) ? `${total} شهر · آخر شهر ${esc(monthLabel(end))}` : `${total} مرة`) : 'مستمر'],
      ['اتسجل في التطبيق', esc(dateLabel(tsDay(Store.createdOf(c))))],
      ['الحالة', n ? `الجاي ${esc(dateLabel(n.date))}${n.left !== null ? ` · فاضل ${n.left}` : ''}` : '✓ خلص'],
      ...(c.kind === 'gameya' && p ? (p.count > 1 || p.shares !== 1
        ? [['داخل', `ب${sharesTxt(p.shares)} · ${money(p.per)} للنفر الكامل`], ...p.all.map(x => [`الدور ${x.index}`, `الشهر رقم ${x.turn} · ${esc(monthLabel(x.month))} · ${x.status === 'received' || x.status === 'past' ? '✓ اتقبض' : x.got ? `قبضت ${moneyText(x.got)}` : moneyText(x.amount)}`])]
        : [['دورك في القبض', `الشهر رقم ${esc(p.turn)} · ${esc(monthLabel(p.month))}`]]) : []),
      ...(c.accountId ? [['بيتخصم من', esc(accName(c.accountId))]] : [])
    ];
    const notes = [];
    if (c.fromMonth && c.fromMonth > start) notes.push(`الشهور من ${esc(monthLabel(start))} لـ ${esc(monthLabel(shiftMonth(c.fromMonth, -1)))} اتحسبت مدفوعة، لأنها كانت قبل ما تسجله.`);
    if (Number(c.prePaid)) notes.push(`اتدفع ${esc(c.prePaid)} قبل ما يتسجل في التطبيق.`);
    const payoutsGot = payoutEntries(c).slice().reverse();
    openSheet(`سجل ${c.name}`, `${shLine(c)}
      <div class="info-grid">${info.map(([k, v]) => `<span class="muted">${k}</span><b>${v}</b>`).join('')}</div>
      ${notes.map(t => `<p class="muted small" style="margin-top:8px">${t}</p>`).join('')}
      <div class="section"><div class="section-head"><h2>السداد</h2><span class="muted small">${pays.length} مرة · ${money(paidSum)}</span></div>
      ${payoutsGot.length ? `<div class="list" style="box-shadow:none;background:var(--brand-soft);margin-bottom:8px">${payoutsGot.map(x => `<div class="item"><span class="ico">🪙</span><span class="grow"><span class="t" style="display:block">قبضت ${money(x.amount)}</span><span class="s" style="display:block">${esc(dateLabel(x.date))} · ${esc(accName(x.accountId))}</span></span></div>`).join('')}</div>${p && p.left ? `<p class="muted small" style="margin:0 0 8px">فاضل تقبض ${money(p.left)} من ${money(p.amount)}.</p>` : ''}` : ''}
      ${pays.length ? `<div class="list" style="box-shadow:none;background:var(--sunk)">${pays.map(x => `<div class="item"><span class="ico">✅</span><span class="grow"><span class="t" style="display:block">${esc(instName(c, x.month))}</span><span class="s" style="display:block">${x.tx ? `اتدفع ${esc(dateLabel(x.tx.date))} · ${esc(accName(x.tx.accountId))}` : x.by === 'them' ? 'دفعها شريكك في الالتزام' : 'من غير حركة على حساباتك'}</span></span>${x.tx ? `<span class="amt">${money(x.tx.amount)}</span>` : ''}</div>`).join('')}</div>` : '<p class="muted small">لسه ما اتسددش من التطبيق.</p>'}</div>
      <div class="btnrow" style="margin-top:14px"><button class="btn ghost" data-a="editCommitment" data-id="${esc(c.id)}">تعديل</button>${(c.paidLog || []).length ? `<button class="btn danger" data-a="undoPay" data-id="${esc(c.id)}">ترجيع آخر دفعة</button>` : ''}</div>`);
  }

  V.accounts = () => {
    const tx = allTx(), moves = Store.all('fundmove');
    const list = accounts().map(a => ({ a, b: accountBalance(a, tx, moves) }));
    /* Accounts the user chose to keep out of the totals still show in the list, with their balance hidden there. */
    const counted = list.filter(x => !x.a.hideTotal);
    const assets = sum(counted.filter(x => !isLiability(x.a.kind) || x.b > 0), x => x.b);
    const debt = sum(counted.filter(x => isLiability(x.a.kind) && x.b < 0), x => -x.b);
    /* A hidden account stays out of every total on this page, with its debts and savings moves too.
       Inside its own page, and on the debts page, everything still counts. */
    const hidden = new Set(list.filter(x => x.a.hideTotal).map(x => x.a.id));
    const loans = Store.all('debt').filter(d => !hidden.has(placeOf(d)));
    const shownMoves = moves.filter(m => !hidden.has(m.accountId));
    /* Same totals as the debts page when nothing is hidden. */
    const lentOut = sum(loans.filter(d => d.dir === 'lent'), d => debtRemaining(d));
    const owedAll = sum(loans.filter(d => d.dir === 'borrowed'), d => debtRemaining(d));
    /* A debt to your own savings fund doesn't make you poorer, so it stays out of the net figure. */
    const owedOutside = sum(loans.filter(d => d.dir === 'borrowed' && !d.fundId), d => debtRemaining(d));
    /* Qard hasan now lives in the debts; older qard accounts still count here until they're moved. */
    const qardOwed = debt + sum(loans.filter(d => d.dir === 'borrowed' && d.dtype === 'qard'), d => debtRemaining(d));
    const inFunds = sum(shownMoves.filter(m => m.accountId), m => m.amount);
    const base = periodOf(today(), hh().startDay);
    const trend = [];
    for (let i = 5; i >= 0; i--) {
      const pp = shiftPeriod(base, -i);
      const asOf = i === 0 ? today() : addDays(pp.end, -1);
      trend.push({ off: -i, label: shortMonth(pp), v: netWorth(counted.map(x => x.a), tx, moves, asOf, loans, Store.all('amana')) });
    }
    const maxT = Math.max(...trend.map(c => Math.abs(c.v)), 1);
    const hiddenCount = list.length - counted.length;
    const held = amanaHeld(new Set(counted.map(x => x.a.id))), givenOut = amanaGiven(new Set(counted.map(x => x.a.id)));
    /* The filter is the funnel in the top bar: it marks which accounts count in the total, with a dot when some are left out. */
    return `${topbar('حساباتي وأصولي', true, `<div class="row" style="gap:8px">${list.length > 1 ? `<button class="iconbtn" data-a="accFilter" aria-label="اختار الحسابات المحسوبة" style="position:relative">${svg('filter')}</button>` : ''}<button class="iconbtn" data-a="newAccount" aria-label="حساب جديد">${svg('plus')}</button></div>`)}
      <section class="hero"><div class="label">الفلوس اللي معاك فعلاً</div>
        <div class="big">${money(assets - held)}</div>
        <div class="hero-sub"><span>كل اللي ليك بعد الديون</span><b>${money(assets - debt + lentOut - owedOutside + sum(Store.all("fundmove"), m => m.amount) - held + givenOut)}</b></div>
        ${held ? `<div class="hero-sub" style="opacity:.85;font-size:12px"><span>من غير ${moneyText(held)} أمانات ناس</span></div>` : ''}</section>
      ${amanaUsed().map(usedNotice).join('')}
      ${list.length ? `<div class="list">${list.map(({ a, b }) => `<button class="item" data-a="go" data-to="account/${esc(a.id)}"><span class="ico">${kindInfo(a.kind)[0]}</span><span class="grow"><span class="t" style="display:block">${esc(a.name)}</span><span class="s wrap" style="display:block">${kindInfo(a.kind)[1]}${a.id === savingsAccount() ? ' · <span class="tag">🗓️ بيتاخد منه التحويش</span>' : ''}${accParts(a, b) ? `<span style="display:block">${accParts(a, b)}</span>` : ''}</span></span><span class="amt">${a.hideTotal ? `<span class="muted">${money(b)}</span>` : money(b)}</span></button>`).join('')}</div>` : '<div class="card empty"><b>مفيش حسابات</b></div>'}
      ${(() => { const sv = sum(Store.all('fundmove'), m => m.amount); return sv ? `<div class="section list"><button class="item" data-a="go" data-to="funds"><span class="ico">🏦</span><span class="grow"><span class="t" style="display:block">صناديق التحويش</span><span class="s" style="display:block">لوحدها، مش جوه أي حساب</span></span><span class="amt">${money(sv)}</span></button></div>` : ''; })()}
      ${lentOut || owedAll + debt ? `<div class="section list"><button class="item" data-a="go" data-to="debts"><span class="ico">🤝</span><span class="grow"><span class="t" style="display:block">الديون</span>${qardOwed ? `<span class="s" style="display:block">${qardOwed >= owedAll + debt ? 'اللي عليك كله قرض حسن' : `منها قرض حسن ${moneyText(qardOwed)}`}</span>` : ''}</span><span class="pamts">${lentOut ? `<span class="pamt good"><small>ليا</small>${money(lentOut)}</span>` : ''}${owedAll + debt ? `<span class="pamt bad"><small>عليا</small>${money(owedAll + debt)}</span>` : ''}</span></button></div>` : ''}
      <div class="section card pad"><div class="colhead"><b>صافي ثروتك في 6 شهور</b><span class="muted">آخر كل شهر</span></div>
        <div class="cols">${trend.map(c => `<button class="col ${c.off === S.nwSel ? 'on' : ''}" data-a="nwSel" data-n="${c.off}" aria-label="${esc(c.label)}: ${esc(moneyText(c.v))}"><span class="num">${c.off === S.nwSel ? esc(fmtShort(c.v)) : ''}</span><i style="height:${c.v > 0 ? Math.max(2, c.v / maxT * 86) : 2}px"></i>${esc(c.label)}</button>`).join('')}</div></div>
      <button class="btn ghost block" style="margin-top:10px" data-a="newTransfer">تحويل بين الحسابات</button>`;
  };

  /** One account: its balance, whether it counts in the totals, and everything that went out of it or came into it. */
  V.account = id => {
    const a = Store.get(id);
    if (!a || a.type !== 'account') return `${topbar('الحساب', true)}<div class="card empty">الحساب ده اتمسح</div>`;
    const tx = allTx(), moves = Store.all('fundmove');
    const bal = accountBalance(a, tx, moves);
    const accName = x => (Store.get(x) || {}).name || 'حساب محذوف';
    const rows = [];
    joinTx(tx).forEach(t => {
      let dir = null;
      if (t.kind === 'expense' && t.accountId === id) dir = 'out';
      else if (t.kind === 'income' && t.accountId === id) dir = 'in';
      else if (t.kind === 'transfer' && t.accountId === id) dir = 'out';
      else if (t.kind === 'transfer' && t.toAccountId === id) dir = 'in';
      else if ((t.kind === 'debt' || t.kind === 'amana') && t.accountId === id) dir = t.flow === 'in' ? 'in' : 'out';
      if (dir) rows.push({ dir, date: t.date, at: Store.createdOf(t), amount: t.amount, html: txItem(t) });
    });
    /* Savings-fund moves aren't transactions, but money did leave or enter this account. */
    moves.filter(m => m.accountId === id).forEach(m => {
      const f = Store.get(m.fundId) || { name: 'صندوق', emoji: '🏦' };
      const dir = m.amount > 0 ? 'out' : 'in';
      const what = m.debtId ? (m.amount < 0 ? 'دين من التحويش' : 'سداد دين للتحويش') : (m.amount > 0 ? 'حطيت في الصندوق' : 'سحبت من الصندوق');
      rows.push({ dir, date: m.date, at: Store.createdOf(m), amount: Math.abs(m.amount), html: `<button class="item" ${m.debtId ? `data-a="editDebt" data-id="${esc(m.debtId)}"` : `data-a="editFundMove" data-id="${esc(m.id)}"`}><span class="ico">${esc(f.emoji || '🏦')}</span><span class="grow"><span class="t" style="display:block">${esc(f.name)}</span><span class="s" style="display:block">${esc(what)}</span></span><span class="amt ${dir === 'in' ? 'in' : ''}">${money(Math.abs(m.amount), dir === 'in' ? '+' : '−')}</span></button>` });
    });
    const tab = S.accTab === 'in' ? 'in' : 'out';
    const shown = rows.filter(r => r.dir === tab).sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : y.at - x.at));
    const totalOut = sum(rows.filter(r => r.dir === 'out'), r => r.amount), totalIn = sum(rows.filter(r => r.dir === 'in'), r => r.amount);
    const groups = new Map();
    shown.forEach(r => { if (!groups.has(r.date)) groups.set(r.date, []); groups.get(r.date).push(r); });
    return `${topbar(a.name, true, `<button class="iconbtn" data-a="editAccount" data-id="${esc(id)}" aria-label="عدّل الحساب">✏️</button>`)}
      <section class="hero"><div class="label">${esc(kindInfo(a.kind)[1])} · الرصيد دلوقتي</div><div class="big">${money(bal)}</div>
        <div class="foot" style="margin-top:6px"><span>دخل <b>${money(totalIn)}</b></span><span>خرج <b>${money(totalOut)}</b></span></div>
        ${accParts(a, bal) ? `<div class="hero-sub" style="font-size:12px">${accParts(a, bal)}</div>` : ''}</section>
      ${amanaUsed().filter(u => u.acc.id === id).map(usedNotice).join('')}
      <label class="check card pad" style="margin-top:12px"><input type="checkbox" data-c="accInTotal" data-id="${esc(id)}" ${a.hideTotal ? '' : 'checked'}><span class="grow">يتحسب في الإجمالي بره<span class="muted small" style="display:block;font-weight:500">${a.hideTotal ? 'مخفي: رصيده وديونه وتحويشه مش محسوبين في إجماليات الحسابات بره، وبيظهروا هنا وفي صفحة الديون عادي' : 'رصيده وديونه داخلين في إجماليات الحسابات'}</span></span></label>
      ${id === savingsAccount() ? `<button class="card pad between" style="width:100%;margin-top:10px;text-align:inherit" data-a="go" data-to="funds"><span class="grow"><b>🗓️ التحويش الشهري بيتاخد من هنا</b><span class="muted small" style="display:block">كل شهر بيتخصم منه مبلغ التحويش ويروح للصناديق، فبيخرج من الحساب</span></span><span class="linkbtn">الصناديق</span></button>` : ''}
      <div class="segs" role="radiogroup" aria-label="السجل" style="margin:12px 0">${[['out', `المصروفات (${rows.filter(r => r.dir === 'out').length})`], ['in', `الدخل (${rows.filter(r => r.dir === 'in').length})`]].map(([k, t]) => `<label><input type="radio" name="accTab" value="${k}" data-c="setAccTab" ${tab === k ? 'checked' : ''}>${t}</label>`).join('')}</div>
      ${shown.length ? [...groups].map(([d, l]) => `<div class="section" style="margin-top:12px"><div class="section-head"><h2>${esc(dateLabel(d))}</h2><span class="muted small">${money(sum(l, r => r.amount))}</span></div><div class="list">${l.map(r => r.html).join('')}</div></div>`).join('')
        : `<div class="card empty"><b>${tab === 'out' ? 'مفيش مصروفات من الحساب ده' : 'مفيش دخل في الحساب ده'}</b>${tab === 'out' ? 'أي مصروف أو تحويل أو دين يطلع منه هيظهر هنا' : 'أي دخل أو تحويل أو سداد يدخله هيظهر هنا'}</div>`}
      <p class="muted small" style="margin-top:12px">رصيد البداية ${money(a.opening || 0)}، والرصيد دلوقتي = رصيد البداية + الدخل − المصروفات.</p>`;
  };


  /* ---------- amanat: money left for keeping, either way, kept apart from debts.
     'held' (عندي): someone left it with me. It sits in my account but is theirs, so it isn't counted as mine.
     'given' (عندهم): I left mine with someone. It's still mine, just not with me.
     Each has its own movements (tx kind 'amana'): the deposit, then whatever comes back. ---------- */
  const amanaDir = a => (a && a.dir === 'given' ? 'given' : 'held');
  const amanaLeft = a => Math.max(0, (Number(a.amount) || 0) - sum(a.returns || [], r => r.amount));
  const amanat = () => Store.all('amana').sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : Store.createdOf(b) - Store.createdOf(a)));
  /* What's still held for others inside the given accounts (or everywhere when no list is given). */
  /* Person by person: what came back out of one account is taken off there, whichever of their amanat it was counted on. */
  const heldIn = (recs, accIds) => {
    const by = new Map();
    recs.forEach(r => { const k = personKey(r.person); if (!by.has(k)) by.set(k, []); by.get(k).push(r); });
    return sum([...by.values()], l => sum(placesOf(l).filter(([id]) => id && (!accIds || accIds.has(id))), x => x[1]));
  };
  const heldAmanat = () => amanat().filter(a => amanaDir(a) === 'held');
  const amanaHeld = accIds => heldIn(heldAmanat(), accIds);
  /* What of mine is still with others, out of the given accounts. */
  const amanaGiven = accIds => sum(amanat().filter(a => amanaDir(a) === 'given' && a.accountId && (!accIds || accIds.has(a.accountId))), a => amanaLeft(a));
  /* An account whose balance is lower than the amanat kept in it: the shortfall is someone's amana that got spent.
     Spending a trust turns it into a debt on you (you owe it back), so it's offered as one tap to record it that way. */
  function amanaUsed() {
    const tx = allTx(), moves = Store.all('fundmove');
    return accounts().map(acc => {
      const held = amanaHeld(new Set([acc.id]));
      if (!held) return null;
      const all = heldAmanat().filter(a => amanaLeft(a) > 0), here = new Set(all.filter(a => heldIn(all.filter(x => personKey(x.person) === personKey(a.person)), new Set([acc.id]))).map(a => personKey(a.person)));
      const list = all.filter(a => here.has(personKey(a.person))).sort(byOldest);
      const bal = accountBalance(acc, tx, moves), short = Math.min(held, held - bal);
      return short > 0 ? { acc, short, list, held, bal } : null;
    }).filter(Boolean);
  }
  const usedNames = u => [...new Set(u.list.map(a => a.person))].join(' و');
  const usedNotice = u => `<div class="notice bad"><span>🔐</span><span class="grow">صرفت ${money(u.short)} من أمانة ${esc(usedNames(u))} اللي في ${esc(u.acc.name)}، فبقت دين عليك. <button data-a="amanaUsedDebt" data-id="${esc(u.acc.id)}">سجّلها دين</button> <button data-a="amanaUsedMoved" data-id="${esc(u.acc.id)}">نقلتها لحساب تاني</button></span></div>`;
  /* The account's money split into what's yours, what's set aside for the savings funds, and what's others' amanat. */
  function accParts(acc, bal) {
    const held = amanaHeld(new Set([acc.id]));
    /* Borrowed money is yours to use, so it's named but not taken out of «بتاعك». */
    const owed = heldIn(Store.all('debt').filter(d => d.dir === 'borrowed' && !d.fundId), new Set([acc.id]));
    const bits = [];
    if (held) bits.push(`منها ${moneyText(held)} أمانات`);
    if (held) bits.push(`<b class="${bal - held < 0 ? 'neg' : ''}">بتاعك ${money(bal - held)}</b>`);
    if (owed) bits.push(`داخله ${moneyText(owed)} دين عليك`);
    return bits.join(' · ');
  }
  const AMANA_TXT = {
    held: { tag: 'عندي', who: p => `أمانة ${p} عندي`, open: 'حد ساب معايا فلوس', back: 'رجّعتله منها', backBtn: 'سجّل إنها رجعتله', from: 'طلعت من', inAcc: 'حطيتها في', none: 'برّه الحسابات (شايلها لوحدها)', note: 'ملكه، مش محسوبة معاك' },
    given: { tag: 'عندهم', who: p => `أمانتي عند ${p}`, open: 'سبت فلوسي مع حد', back: 'رجعتلي منها', backBtn: 'سجّل إنها رجعتلي', from: 'دخلت في', inAcc: 'طلعت من', none: 'برّه الحسابات', note: 'فلوسك، بس مش معاك' }
  };
  /* ---------- where the money of a debt or an amana is: the account it was first put in, then wherever it was moved ---------- */
  const movesOf = r => (r && r.moves) || [];
  /* I'm the one holding the money: someone's amana with me, or money I borrowed. */
  const isHolder = r => (r.type === 'debt' ? r.dir === 'borrowed' : amanaDir(r) === 'held');
  const leftOf = r => (r.type === 'debt' ? debtRemaining(r) : amanaLeft(r));
  const canMove = r => isHolder(r) && leftOf(r) > 0 && !r.fundId && !r.outingId && !r.fromAmana;
  const noPlace = r => (r.type === 'debt' ? 'من غير حساب' : 'برّه الحسابات');
  const placeName = (r, id) => (id ? (Store.get(id) || {}).name || 'حساب محذوف' : noPlace(r));
  const placeHtml = (r, id) => (id ? raw(placeName(r, id)) : noPlace(r));
  /* Where one debt or amana sits, worked out together with the rest of that person's. */
  function placesOf(r) {
    if (Array.isArray(r)) return Logic.placesOf(r);
    if (!isHolder(r) || r.fundId) return Logic.placesOf(r);
    const k = personKey(r.person), all = r.type === 'debt' ? Store.all('debt').filter(d => d.dir === 'borrowed' && !d.fundId) : heldAmanat();
    const same = all.filter(x => x.id !== r.id && personKey(x.person) === k);
    return partsOf([...same, r].sort(byOldest)).get(r);
  }
  const placeOf = r => placesOf(r).reduce((a, b) => (b[1] > a[1] ? b : a), [null, 0])[0];
  const partAt = (r, id) => sum(placesOf(r).filter(x => x[0] === (id || null)), x => x[1]);
  const moveAmount = (r, m) => moveAmt(m, r);
  function syncMoves(r) {
    movesOf(r).forEach(m => { const t = m.txId && Store.get(m.txId), amount = moveAmount(r, m); if (t && (t.amount !== amount || t.note !== r.person)) Store.put({ ...t, amount, note: r.person }); });
    return r;
  }
  /* One move can carry money of several debts or amanat; they share m.b and show as the one move it was. */
  const moveBatch = (r, m) => (m.b ? [...Store.all('debt'), ...amanat()].flatMap(x => movesOf(x).filter(y => y.b === m.b).map(y => ({ r: x, m: y }))) : [{ r, m }]);
  const dropMoves = r => movesOf(r).forEach(m => { if (m.txId) Store.del(m.txId); });
  /* What the other side is told: only the kind of account, never its name or balance. */
  const PLACE_KIND = { cash: ['💵', 'كاش'], debit: ['🏦', 'حساب بنك'], wallet: ['📲', 'محفظة إلكترونية'], none: ['👜', 'برّه حساباته'], other: ['💼', 'حساب تاني'] };
  const placeKind = id => { if (!id) return 'none'; const a = Store.get(id); return a && ['cash', 'debit', 'wallet'].includes(a.kind) ? a.kind : 'other'; };
  const kindText = k => (PLACE_KIND[k] || PLACE_KIND.other)[1];
  const theirPlace = r => { const p = !isHolder(r) && shareE && shareE.placeOf(r); return p && !(r.type === 'debt' && p.at === 'none') ? p : null; };
  const theirMoves = r => { const p = !isHolder(r) && shareE && shareE.placeOf(r); return (p && Array.isArray(p.mv) && p.mv) || []; };
  /* «كاش 300 + حساب بنك 400» when it's in more than one place. */
  const placesText = (list, name) => (list.length === 1 ? name(list[0][0]) : list.map(([k, n]) => `${name(k)} ${esc(moneyText(n))}`).join(' + '));
  const theirPlaces = p => (Array.isArray(p.pl) && p.pl.length ? p.pl.map(x => [x.k, Number(x.n) || 0]) : [[p.at, 0]]);
  const moveWords = m => `من ${kindText(m.f)} لـ ${kindText(m.t)}${m.f === m.t ? ' تاني' : ''}`;
  /* One short bit for the lists. */
  const placeBit = r => {
    if (canMove(r)) { const ps = placesOf(r); return ps.some(x => x[0]) || r.type === 'amana' ? ` · 📍 ${ps.map(x => placeHtml(r, x[0])).join(' + ')}` : ''; }
    const p = leftOf(r) > 0 && theirPlace(r);
    return p ? ` · 📍 عنده في ${theirPlaces(p).map(x => esc(kindText(x[0]))).join(" + ")}` : '';
  };
  function placeRow(r) {
    if (canMove(r)) {
      const id = placeOf(r), a = id && Store.get(id), k = a ? kindInfo(a.kind) : ['👜', ''], n = placeName(r, id);
      return `<button type="button" class="place-row" data-a="moveHeld" data-id="${esc(r.id)}"><span>${k[0]}</span><span class="grow"><small>${r.type === 'debt' ? 'فلوسه دلوقتي في' : 'مكانها دلوقتي'}</small><span class="place-name">${placesText(placesOf(r), x => placeHtml(r, x))}${placesOf(r).length === 1 && k[1] && k[1] !== n ? ` <span class="muted">· ${esc(k[1])}</span>` : ''}</span></span><b>انقلها</b></button>`;
    }
    const p = leftOf(r) > 0 && theirPlace(r), k = p && (PLACE_KIND[p.at] || PLACE_KIND.other);
    return p ? `<div class="place-row"><span>${k[0]}</span><span class="grow"><small>عنده دلوقتي في</small><span class="place-name">${placesText(theirPlaces(p), x => esc(kindText(x)))}</span></span></div>` : '';
  }
  const newestLog = (x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : y.at - x.at);
  /* Moves as lines for the item's own log: mine open the whole move, where it can be undone. */
  function moveLog(r) {
    const line = (amount, date, what, more) => `<span class="ico">🔁</span><span class="grow"><span class="t" style="display:block">${what}</span><span class="s" style="display:block">${esc(dateLabel(date))}${amount ? ' · ' + money(amount) : ''}${more || ''}</span></span>`;
    if (isHolder(r)) return movesOf(r).map(m => ({ at: Store.createdOf(m), date: m.date, html: `<button class="item" data-a="moveBatch" data-id="${esc(r.id)}" data-m="${esc(m.id)}">${line(moveAmount(r, m), m.date, `اتنقلت من ${placeHtml(r, m.from)} لـ ${placeHtml(r, m.to)}`, m.note ? ' · ' + raw(m.note) : '')}</button>` }));
    return theirMoves(r).map(m => ({ at: Store.createdOf({ id: m.i }), date: m.d, html: `<div class="item">${line(Number(m.n) || 0, m.d, `نقلها ${esc(moveWords(m))}`)}</div>` }));
  }
  function allocPart(form, o) {
    const box = form.querySelector('[data-alloc]'), total = form.elements.amount;
    let manual = false, typed = !!o.typed;
    const rows = () => [...box.querySelectorAll('.alloc-row')].map(x => { const c = x.querySelector('[data-rec]'); return { id: c.dataset.rec, max: Number(c.dataset.max), on: c.checked, input: x.querySelector('.alloc-amt') }; }).reverse();
    const paint = () => {
      const rs = rows(), on = rs.filter(r => r.on), can = sum(on, r => r.max);
      if (!manual) {
        if (!typed) total.value = can ? inputAmount(can) : '';
        let left = minorOf(total.value) || 0;
        rs.forEach(r => { const n = r.on ? Math.min(r.max, left) : 0; left -= n; r.input.value = n ? inputAmount(n) : ''; });
      } else {
        rs.forEach(r => { if (!r.on) r.input.value = ''; });
        const t = sum(on, r => minorOf(r.input.value) || 0);
        total.value = t ? inputAmount(t) : '';
      }
      rs.forEach(r => { r.input.disabled = !r.on; });
      total.dataset.max = can;
      const n = minorOf(total.value) || 0, over = on.find(r => (minorOf(r.input.value) || 0) > r.max);
      const err = (o.check && o.check()) || (!on.length ? 'علّم على واحدة على الأقل' : over ? `باقي فيها ${moneyText(over.max)} بس` : n > can ? `الباقي في اللي معلّم عليه ${moneyText(can)} بس` : '');
      form.querySelector('[data-limit]').textContent = err;
      form.querySelector('[data-save]').disabled = !!err || !n;
    };
    const build = () => {
      manual = false;
      const list = o.rows();
      box.hidden = list.length < 2;
      box.innerHTML = `<p class="muted small" style="margin:0">بيتخصم من الأقدم الأول. شيل علامة الصح من اللي مش عايزه يتخصم.</p>` + list.slice().reverse().map(({ r, max }) => `<div class="alloc-row"><label class="alloc-check"><input type="checkbox" data-rec="${esc(r.id)}" data-max="${max}" checked><span class="grow"><span class="bold">${esc(dateLabel(r.date))}</span><span class="muted xs" style="display:block">${o.left} ${money(max)}${r.note ? ' · ' + raw(r.note) : ''}</span></span></label><input class="input alloc-amt" inputmode="decimal" data-nocalc aria-label="المبلغ منها" placeholder="0"></div>`).join('') + (o.after ? o.after() : '');
      paint();
    };
    form.addEventListener('input', e => {
      if (e.target === total) { manual = false; typed = true; }
      else if (e.target.classList.contains('alloc-amt')) manual = true;
      paint();
    });
    form.addEventListener('change', e => { if (o.rebuild && e.target.name === o.rebuild) { typed = false; build(); } else paint(); });
    build();
  }
  /* What was typed on each one, checked again against what's really there. */
  function allocRead(form, room) {
    const out = [];
    for (const x of [...form.querySelectorAll('.alloc-row')].reverse()) {
      const c = x.querySelector('[data-rec]'), r = Store.get(c.dataset.rec), n = c.checked ? minorOf(x.querySelector('.alloc-amt').value) || 0 : 0;
      if (!r || !n) continue;
      if (n > room(r)) { toast(`اللي من يوم ${dateLabel(r.date)} باقي فيها ${moneyText(room(r))} بس`, 4000); return null; }
      out.push({ r, n });
    }
    if (!out.length) { toast('اكتب المبلغ'); return null; }
    return out;
  }
  /* Moving a person's money between my accounts, filled in like a return: one amount, taken off the oldest first. */
  function moveSheet(recs, pre) {
    pre = pre || {};
    recs = recs.filter(canMove).sort(byOldest);
    if (!recs.length) return toast('مفيش فلوس تتنقل');
    const r = recs[0], isD = r.type === 'debt', linked = recs.find(x => x.sh && x.sh !== 'off'), f = linked && shareE && shareE.friendOf(linked.sh);
    const by = new Map();
    recs.forEach(x => placesOf(x).forEach(([id, n]) => by.set(id || '', (by.get(id || '') || 0) + n)));
    const places = [...by].map(([id, n]) => [id || null, n]), at = id => (places.find(x => (x[0] || '') === id) || [0, 0])[1];
    const from0 = pre.from !== undefined && at(pre.from) ? pre.from : (placeOf(r) || ''); /* starts where the oldest one is */
    const accs = accounts().filter(a => ['cash', 'debit', 'wallet'].includes(a.kind)), to0 = (accs.find(a => a.id !== from0) || {}).id || '';
    openSheet(`${isD ? 'نقل دين' : 'نقل أمانة'} ${r.person}`, `<form data-f="moveHeld" data-ids="${esc(recs.map(x => x.id).join(','))}" class="stack">
      <p class="muted small" style="margin:0">من حساب لحساب عندك، مش ${isD ? 'سداد' : 'رجوع'}: ${isD ? 'الدين هيفضل زي ما هو' : 'أمانته هتفضل عندك زي ما هي'}.</p>
      <label class="f">من حساب<select name="from">${places.map(([id, n]) => `<option value="${esc(id || '')}" ${(id || '') === from0 ? 'selected' : ''}>${esc(placeName(r, id))} · ${isD ? 'منه' : 'فيه ليه'} ${esc(moneyText(n))}</option>`).join('')}</select></label>
      <label class="f">لحساب<select name="to" data-add="account">${accs.map(a => `<option value="${esc(a.id)}" ${a.id === to0 ? 'selected' : ''}>${esc(accLabel(a))}</option>`).join('')}<option value="">${noPlace(r)}</option></select></label>
      <div class="two"><label class="f">المبلغ<input name="amount" inputmode="decimal" required autocomplete="off" value="${esc(inputAmount(Math.min(pre.amount || at(from0), at(from0))))}"></label>
      <label class="f">التاريخ<input type="date" name="date" value="${today()}" min="${esc(r.date)}" max="${today()}" required></label></div>
      <p class="limit-msg" data-limit role="status"></p>
      <div class="alloc-list" data-alloc></div>
      ${payNoteField}
      <label class="check"><input type="checkbox" name="fix" ${pre.fix ? 'checked' : ''}><span class="grow">الفلوس محسوبة هناك أصلًا<span class="muted small" style="display:block;font-weight:500">علّم عليها لو نقلتها قبل كده: المكان بس هيتغير، ورصيد حساباتك مش هيتحرك</span></span></label>
      ${f ? `<p class="muted small" style="margin:0">🔗 ${raw(f.name)} هيشوف نوع الحساب بس (كاش أو بنك)، من غير اسمه ولا رصيده.</p>` : ''}
      <button class="btn block" data-save>انقل</button></form>`, root => {
      const form = root.querySelector('form'), el = form.elements;
      allocPart(form, {
        typed: !!pre.amount, rebuild: 'from', left: isD ? 'منه' : 'فيها',
        rows: () => recs.map(x => ({ r: x, max: partAt(x, el.from.value) })).filter(x => x.max),
        /* Older ones that aren't in this account, so it's clear why they were passed over. */
        after: () => {
          const here = recs.filter(x => partAt(x, el.from.value)), last = here[here.length - 1], off = recs.slice(0, recs.indexOf(last)).filter(x => !here.includes(x));
          return off.length ? `<p class="muted xs" style="margin:0">الأقدم دول مش في الحساب ده: ${off.slice(0, 3).map(x => `${esc(dateLabel(x.date))} (${placesOf(x).map(p => placeHtml(x, p[0])).join(' + ')})`).join('، ')}${off.length > 3 ? ' …' : ''}</p>` : '';
        },
        check: () => (el.from.value === el.to.value ? 'اختار حساب تاني غير اللي هي فيه' : '')
      });
    });
  }
  /* One move as it happened: its amount, note, what it was made of, and undoing all of it. */
  function moveBatchSheet(r, m) {
    const g = moveBatch(r, m), isD = r.type === 'debt', ids = `data-id="${esc(r.id)}" data-m="${esc(m.id)}"`;
    openSheet(`${isD ? 'نقل دين' : 'نقل أمانة'} ${r.person}`, `<section class="debt-sum"><div class="debt-big">${money(sum(g, x => moveAmount(x.r, x.m)))}</div><div class="debt-meta"><span>${esc(dateLabel(m.date))}</span><span>${placeHtml(r, m.from)} ← ${placeHtml(r, m.to)}</span></div></section>
      <form data-f="moveNote" ${ids} class="stack" style="margin-top:12px"><label class="f">ملاحظة<input name="note" value="${esc(m.note || '')}" autocomplete="off"></label><button class="btn block">احفظ الملاحظة</button></form>
      <details class="log-fold" ${g.length === 1 ? 'open' : ''}><summary>${g.length > 1 ? partsText(r.type, g.length) : 'من'}</summary><div class="list flat">${g.slice().sort((a, b) => byNewest(a.r, b.r)).map(x => `<button class="item" data-a="recLog" data-id="${esc(x.r.id)}"><span class="ico">${isD ? '🤝' : '🔐'}</span><span class="grow"><span class="t" style="display:block">${isD ? 'دين' : 'أمانة'} ${esc(dateLabel(x.r.date))}</span><span class="s" style="display:block">أصلها ${money(x.r.amount)}</span></span><span class="amt">${money(moveAmount(x.r, x.m))}</span></button>`).join('')}</div></details>
      <button class="btn danger block" data-a="delMove" ${ids} style="margin-top:14px">إلغاء</button>`);
  }
  function putAmana(base, fields) {
    const rec = { ...(base || { type: 'amana', returns: [] }), ...fields };
    if (!rec.id) rec.id = Store.uid('amana');
    const flow = amanaDir(rec) === 'given' ? 'out' : 'in';
    if (rec.accountId) {
      const t = (rec.txId && Store.get(rec.txId)) || { type: 'tx', kind: 'amana', role: 'open', amanaId: rec.id, source: 'amana' };
      rec.txId = Store.put({ ...t, flow, amount: rec.amount, accountId: rec.accountId, date: rec.date, note: rec.person }).id;
    } else {
      if (rec.txId) Store.del(rec.txId);
      rec.txId = null;
    }
    return syncMoves(Store.put(rec));
  }
  V.amanat = () => {
    const list = amanat(), open = list.filter(a => amanaLeft(a) > 0), done = list.filter(a => amanaLeft(a) <= 0);
    const held = sum(open.filter(a => amanaDir(a) === 'held'), a => amanaLeft(a)), given = sum(open.filter(a => amanaDir(a) === 'given'), a => amanaLeft(a));
    const show = ['held', 'given'].includes(S.amanaFilter) ? S.amanaFilter : 'all';
    /* One line per person, however many times they left something; their page has each one and the history. */
    const groups = arr => { const m = new Map(); arr.forEach(a => { const k = personKey(a.person); const g = m.get(k) || { key: k, name: a.person, held: 0, given: 0, last: '' }; if (amanaDir(a) === 'given') g.given += amanaLeft(a); else g.held += amanaLeft(a); if (a.date > g.last) g.last = a.date; m.set(k, g); }); return [...m.values()].sort((x, y) => (y.last > x.last ? 1 : -1)); };
    const all = groups(open);
    const active = all.filter(g => show === 'held' ? g.held > 0 : show === 'given' ? g.given > 0 : true);
    const nHeld = all.filter(g => g.held > 0).length, nGiven = all.filter(g => g.given > 0).length;
    const openKeys = new Set(open.map(a => personKey(a.person)));
    const doneGroups = groups(done.filter(a => !openKeys.has(personKey(a.person))));
    /* The same row as the debts page: each person's amounts on the row itself. */
    const row = g => {
      const parts = show === 'held' ? [['bad', g.held, 'عندي']] : show === 'given' ? [['good', g.given, 'عنده']] : [['good', g.given, 'عنده'], ['bad', g.held, 'عندي']].filter(x => x[1]);
      return `<button class="item" data-a="go" data-to="personam/${esc(encodeURIComponent(g.key))}"><span class="avatar" style="width:40px;height:40px;font-size:16px;margin:0" aria-hidden="true">${esc(String(g.name).trim().charAt(0))}</span><span class="grow"><span class="t" style="display:block">${esc(g.name)}</span><span class="s" style="display:block">${g.last ? esc(dateLabel(g.last)) : ''}</span></span><span class="pamts">${parts.length ? parts.map(([tone, v, t]) => `<span class="pamt ${tone}"><small>${t}</small>${money(v)}</span>`).join('') : '<span class="tag good">✓ رجعت</span>'}</span></button>`;
    };
    const tabs = `<div class="segs" role="radiogroup" aria-label="الأمانات" style="margin-bottom:12px">${[['all', 'الكل'], ['held', `عندي لناس${nHeld ? ` (${nHeld})` : ''}`], ['given', `ليا عند ناس${nGiven ? ` (${nGiven})` : ''}`]].map(([k, t]) => `<label><input type="radio" name="amanaTab" value="${k}" data-c="setAmanaFilter" ${show === k ? 'checked' : ''}>${t}</label>`).join('')}</div>`;
    const stat = (k, tone) => `<div class="stat"><div class="muted small">${k === 'held' ? '🔐 عندي لناس' : '📤 ليا عند ناس'}</div><div class="v ${tone}">${money(k === 'held' ? held : given)}</div><div class="muted xs">${k === 'held' ? 'ملكهم، مش محسوبة معاك' : 'فلوسك، بس مش معاك'}</div></div>`;
    const head = show === 'all' ? `<div class="stat2">${stat('given', 'good')}${stat('held', 'bad')}</div>` : stat(show, show === 'held' ? 'bad' : 'good');
    const shared = shareOnPage('amana');
    return `${topbar('الأمانات', true, `<button class="iconbtn" data-a="newAmana" aria-label="أمانة جديدة">${svg('plus')}</button>`)}
      ${tabs}${head}${shared}
      ${active.length ? `<div class="section list">${active.map(row).join('')}</div>` : shared ? '' : `<div class="section card empty"><b>مفيش أمانات${show === 'held' ? ' عندك' : show === 'given' ? ' ليك عند حد' : ''}</b>لو حد ساب معاك فلوس، أو انت سبت فلوسك مع حد، دوس ＋ وسجّلها.</div>`}
      ${show === 'all' && doneGroups.length ? `<details class="section more-opts" data-keep="amana-done" ${S.open && S.open.has('amana-done') ? 'open' : ''}><summary>اترجعت كلها (${doneGroups.length})</summary><div class="list">${doneGroups.map(row).join('')}</div></details>` : ''}`;
  };
  function amanaSheet(a) {
    a = a || {};
    const dir = amanaDir(a);
    const names = allNames();
    const locked = (a.returns || []).length > 0 || movesOf(a).length > 0;
    /* Most amanat are kept aside, outside the accounts. A bank message is the exception: that money did move in the bank. */
    const defAcc = a.id || a.accountId !== undefined ? (a.accountId || '') : a.smsId ? ((accounts().find(x => x.kind === 'debit') || {}).id || '') : '';
    openSheet(a.id ? 'تعديل الأمانة' : 'أمانة جديدة', `<form data-f="saveAmana" data-id="${esc(a.id || '')}" data-sms="${esc(a.smsId || '')}" data-from="${esc(a.fromTx || '')}">
      <div class="segs" role="radiogroup" aria-label="نوع الأمانة">${[['held', '🔐 حد ساب معايا'], ['given', '📤 سبت مع حد']].map(([k, v]) => `<label><input type="radio" name="dir" value="${k}" ${dir === k ? 'checked' : ''} ${locked ? 'disabled' : ''}>${v}</label>`).join('')}</div>
      <label class="f">صاحبها / اللي معاه<input name="person" value="${esc(a.person || '')}" required autocomplete="off" placeholder="الاسم" ${shState(a) ? 'readonly' : ''}></label>
      ${a.id ? '' : nameChips(names, 'person')}
      <div class="two"><label class="f">المبلغ<input name="amount" inputmode="decimal" value="${esc(inputAmount(a.amount))}" required></label><label class="f">التاريخ<input type="date" name="date" value="${esc(a.date || today())}" max="${today()}"></label></div>
      <label class="f"><span data-amana-acc>${AMANA_TXT[dir].inAcc}</span><select name="accountId" data-add="account" ${locked ? 'disabled' : ''}><option value="">برّه الحسابات</option>${debtAccOpts(defAcc)}</select></label>
      <label class="f">ملاحظة<input name="note" value="${esc(a.note || '')}" autocomplete="off"></label>
      <button class="btn block">احفظ</button></form>`, root => {
      const form = root.querySelector('form');
      attachNameFilter(form, 'person');
      form.querySelectorAll('input[name="dir"]').forEach(r => r.addEventListener('change', () => { form.querySelector('[data-amana-acc]').textContent = AMANA_TXT[r.value].inAcc; }));
    });
  }
  function amanaDetail(a, pre) {
    pre = pre || {};
    const d = amanaDir(a), T = AMANA_TXT[d];
    const left = amanaLeft(a);
    const retAmt = pre.amount ? Math.min(pre.amount, left) : left;
    const accN = id => id ? ((Store.get(id) || {}).name || 'حساب محذوف') : 'برّه الحسابات';
    const log = [...(a.returns || []).map(r => ({ at: Store.createdOf(r), date: r.date, html: `<div class="item"><span class="ico">↩️</span><span class="grow"><span class="t" style="display:block">${money(r.amount)}</span><span class="s" style="display:block">${esc(dateLabel(r.date))} · ${r.used ? 'اتصرفت ← بقت دين' : r.settle ? (r.via ? `تسوية عن طريق ${esc(r.via)}` : 'تسوية') : esc(accN(r.accountId))}${partOf(a, r)}</span></span><button class="iconbtn" style="width:36px;height:36px;box-shadow:none;background:none" data-a="delAmanaReturn" data-id="${esc(a.id)}" data-r="${esc(r.id)}" aria-label="الغي ده">✕</button></div>` })), ...moveLog(a)].sort(newestLog);
    /* The return comes out of (or goes back into) the account the amana was put in, unless told otherwise. */
    const preAcc = pre.accountId !== undefined && pre.accountId !== null ? pre.accountId : Store.get(placeOf(a)) ? placeOf(a) : pre.smsId ? ((accounts().find(x => x.kind === 'debit') || {}).id || '') : '';
    openSheet(T.who(a.person), `
      <button class="to-amana" data-a="amanaToDebt" data-id="${esc(a.id)}"><span>🤝</span><span class="grow">دي دين مش أمانة؟</span><b>حوّلها</b></button>
      <section class="debt-sum ${d === 'given' ? 'mine' : ''}"><div class="debt-tags"><span class="tag">${d === 'given' ? '📤' : '🔐'} أمانة ${T.tag}</span></div><div class="debt-big">${money(left)}</div>
        <div class="debt-sub">${left ? (d === 'given' ? 'لسه عنده' : 'لسه عندك') : 'رجعت كلها'} من ${money(a.amount)} · ${T.note}</div>
        <div class="debt-meta"><span>${esc(dateLabel(a.date))}</span><span>${canMove(a) ? '' : a.accountId && d === 'given' ? `طلعت من ${raw(accN(a.accountId))}` : placeHtml(a, a.accountId)}</span></div>${a.note ? `<p class="debt-note">${raw(a.note)}</p>` : ''}</section>
      ${placeRow(a)}${shLine(a)}
      ${left ? `<form data-f="returnAmana" data-id="${esc(a.id)}" data-sms="${esc(pre.smsId || '')}" data-from="${esc(pre.fromTx || '')}" class="pay-form"><h2 class="pay-title">${T.back}</h2>
        <div class="two"><label class="f">المبلغ<input name="amount" inputmode="decimal" value="${esc(inputAmount(retAmt))}" required></label><label class="f">التاريخ<input type="date" name="date" value="${esc(pre.date && pre.date >= a.date ? pre.date : today())}" min="${esc(a.date)}" max="${today()}"></label></div>
        <label class="f">${T.from}<select name="accountId" data-add="account"><option value="">برّه الحسابات</option>${debtAccOpts(preAcc)}</select></label>
        ${payNoteField}
        <button class="btn block">${T.backBtn}</button></form>` : ''}
      ${log.length ? `<details class="log-fold"><summary>📜 السجل (${log.length})</summary><div class="list flat">${log.map(x => x.html).join('')}</div></details>` : ''}
      <div class="btnrow" style="margin-top:14px"><button class="btn ghost" data-a="editAmana" data-id="${esc(a.id)}">تعديل</button><button class="btn danger" data-a="delAmana" data-id="${esc(a.id)}">احذف</button></div>`);
  }
  /* A bank message or an entry that is an amana. Money in: someone left it with me, or mine came back.
     Money out: I left mine with someone, or gave theirs back. Asks which only when both are possible. */
  let amanaPre = null;
  /* Everyone the user has dealt with, once each (أحمد and احمد are the same person), most recent first. */
  const uniqBy = (list, key) => { const seen = new Set(); return list.filter(x => { const k = key(x); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };
  const allNames = () => { const hidden = hiddenPeople(); return uniqBy([...peopleSummary().map(p => ({ n: p.name, at: p.lastAt })), ...amanat().map(a => ({ n: a.person, at: Store.createdOf(a) }))].sort((x, y) => y.at - x.at), x => personKey(x.n)).filter(x => !hidden.has(personKey(x.n))).map(x => x.n); };
  /* Returning from a person's amanat as one amount, spread over them oldest first, the way a repayment spreads over debts. */
  function amanaBackSheet(key, dir, pre) {
    pre = pre || {};
    const list = amanat().filter(a => personKey(a.person) === key && amanaDir(a) === dir && amanaLeft(a) > 0).sort(byOldest);
    if (!list.length) return toast('مفيش أمانات مفتوحة');
    if (list.length === 1) return amanaDetail(list[0], pre);
    const given = dir === 'given', total = sum(list, a => amanaLeft(a)), name = list[0].person;
    /* Same account the amanat were put in (the oldest one first, since that's what's returned first). */
    const defAcc = pre.accountId !== undefined && pre.accountId !== null ? (pre.accountId || '') : (list.map(a => placeOf(a)).find(id => id && Store.get(id)) || '');
    openSheet(`${given ? 'رجعتلي أمانة من' : 'رجّعت أمانة لـ'} ${name}`, `<form data-f="returnAmanaAll" data-key="${esc(key)}" data-dir="${dir}" data-sms="${esc(pre.smsId || '')}" data-from="${esc(pre.fromTx || '')}" class="pay-form">
      <p class="muted small" style="margin:0">${given ? 'أمانتك عنده' : 'أمانته عندك'} ${money(total)} على ${list.length === 2 ? "مرتين" : `${list.length} مرات`}.</p>
      <label class="f">المبلغ<input name="amount" inputmode="decimal" required autocomplete="off" value="${esc(inputAmount(Math.min(pre.amount || total, total)))}"></label>
      <p class="limit-msg" data-limit role="status"></p>
      <div class="alloc-list" data-alloc></div>
      <div class="two"><label class="f">${given ? 'دخلت حساب' : 'طلعت من'}<select name="accountId" data-add="account"><option value="">من غير حساب</option>${accounts().map(a => `<option value="${esc(a.id)}" ${defAcc === a.id ? 'selected' : ''}>${esc(accLabel(a))}</option>`).join('')}</select></label>
      <label class="f">التاريخ<input type="date" name="date" value="${esc(pre.date || today())}" max="${today()}" required></label></div>
      ${payNoteField}
      <button class="btn block" data-save>سجّل</button></form>`, root => {
      allocPart(root.querySelector('form'), { typed: !!pre.amount, left: 'باقي', rows: () => list.map(a => ({ r: a, max: amanaLeft(a) })) });
    });
  }
  function amanaFrom(pre) {
    amanaPre = pre;
    const inFlow = pre.flow !== 'out';
    const newDir = inFlow ? 'held' : 'given', backDir = inFlow ? 'given' : 'held';
    const openBack = amanat().filter(a => amanaDir(a) === backDir && amanaLeft(a) > 0);
    const fresh = () => amanaSheet({ dir: newDir, amount: pre.amount, date: pre.date, note: pre.note, accountId: pre.accountId === undefined ? undefined : pre.accountId, smsId: pre.smsId, fromTx: pre.fromTx });
    if (pre.mode === 'new' || !openBack.length) {
      if (pre.mode === 'back') return toast(inFlow ? 'مفيش أمانات ليك عند حد عشان ترجعلك' : 'مفيش أمانات عندك لحد عشان ترجّعها', 4000);
      return fresh();
    }
    if (pre.mode === 'back' && openBack.length === 1) return amanaDetail(openBack[0], pre);
    openSheet(inFlow ? 'الفلوس دي…' : 'الفلوس دي…', `<div class="stack">
      ${pre.mode === 'back' ? '' : `<button class="card pad choice" data-a="amanaNewPick"><b>${inFlow ? '🔐 أمانة جديدة حد سابها معايا' : '📤 أمانة جديدة سبتها مع حد'}</b></button>
      <div class="muted small" style="margin:6px 2px 0">${inFlow ? 'أو أمانة ليا رجعتلي من:' : 'أو أمانة رجّعتها لصاحبها:'}</div>`}
      <div class="list">${uniqBy(openBack, a => personKey(a.person)).map(a => { const key = personKey(a.person), left = sum(openBack.filter(x => personKey(x.person) === key), x => amanaLeft(x)); return `<button class="item" data-a="amanaRetPerson" data-key="${esc(key)}" data-dir="${backDir}"><span class="ico">↩️</span><span class="grow"><span class="t" style="display:block">${esc(a.person)}</span><span class="s" style="display:block">${backDir === 'held' ? 'عندك ليه' : 'ليك عنده'} ${money(left)}</span></span></button>`; }).join('')}</div></div>`);
  }
  /* Recorded in the wrong place: a debt that was really an amana, or the other way round. Same person, money and
     history; عليا ↔ أمانة عندي, ليا ↔ أمانة عندهم, so no money moves differently. */
  function debtToAmana(d) {
    const id = Store.uid('amana');
    const move = (txId, role) => { const t = txId && Store.get(txId); if (t) { const n = { ...t, kind: 'amana', role, amanaId: id, source: 'amana' }; delete n.debtId; Store.put(n); } };
    move(d.txId, 'open');
    movesOf(d).forEach(m => { const t = m.txId && Store.get(m.txId); if (t) { const n = { ...t, amanaId: id, ...(t.kind === 'transfer' ? {} : { kind: 'amana' }) }; delete n.debtId; Store.put(n); } });
    const returns = (d.payments || []).map(p => { move(p.txId, 'return'); return { id: p.id || Store.uid('ret'), date: p.date, amount: p.amount, accountId: p.accountId || null, txId: p.txId || null, ...(p.note ? { note: p.note } : {}), ...(p.createdAt ? { createdAt: p.createdAt } : {}) }; });
    Store.del(d.id);
    Store.all('smslog').filter(l => l.ref === d.id).forEach(l => Store.put({ ...l, ref: id, what: 'amana' }));
    return Store.put({ id, type: 'amana', dir: d.dir === 'lent' ? 'given' : 'held', person: d.person, amount: d.amount, date: d.date, accountId: d.accountId || null, txId: d.txId || null, note: d.note || '', returns, ...(movesOf(d).length ? { moves: d.moves } : {}), ...(d.sh ? { sh: d.sh } : {}) });
  }
  function amanaToDebt(a) {
    const id = Store.uid('debt');
    const move = (txId, role) => { const t = txId && Store.get(txId); if (t) { const n = { ...t, kind: 'debt', role, debtId: id, source: 'debt' }; delete n.amanaId; Store.put(n); } };
    move(a.txId, 'open');
    movesOf(a).forEach(m => { const t = m.txId && Store.get(m.txId); if (t) { const n = { ...t, debtId: id, ...(t.kind === 'transfer' ? {} : { kind: 'debt' }) }; delete n.amanaId; Store.put(n); } });
    const payments = (a.returns || []).map(r => { move(r.txId, 'pay'); return { id: r.id || Store.uid('pay'), date: r.date, amount: r.amount, accountId: r.accountId || null, txId: r.txId || null, ...(r.note ? { note: r.note } : {}), ...(r.createdAt ? { createdAt: r.createdAt } : {}) }; });
    Store.del(a.id);
    Store.all('smslog').filter(l => l.ref === a.id).forEach(l => Store.put({ ...l, ref: id, what: 'debt' }));
    return Store.put({ id, type: 'debt', dir: amanaDir(a) === 'given' ? 'lent' : 'borrowed', person: a.person, amount: a.amount, date: a.date, accountId: a.accountId || null, txId: a.txId || null, ...(movesOf(a).length ? { moves: a.moves } : {}), ...(a.sh ? { sh: a.sh } : {}), note: a.note || '', payments });
  }

  /* ---------- people: debts are grouped by name so everything with one person is in one place ---------- */
  const dueTag = date => { const n = daysBetween(today(), date); return n < 0 ? '<span class="tag bad">⚠ فات ميعاده</span>' : n <= 3 ? '<span class="tag warn">⏰ قرّب</span>' : ''; };
  const personKey = name => Parse.norm(String(name || '')).replace(/\s+/g, ' ').trim();
  const personDebts = key => Store.all('debt').filter(d => !d.fundId && personKey(d.person) === key);

  /* Name suggestions under a text field: a few recent ones while it's empty, then only names starting like what's typed. */
  /* Name suggestions as a drop-down under the field: hidden until you type, then only names that start like what you typed. */
  const nameChips = (names, field) => names.length ? `<div class="combo" data-names="${field}" role="listbox" aria-label="اقتراحات" hidden>${names.map(n => `<button type="button" class="combo-opt" role="option" data-a="pickName" data-field="${field}" data-name="${esc(n)}" data-key="${esc(personKey(n))}">${esc(n)}</button>`).join('')}</div>` : '';
  function attachNameFilter(form, field) {
    const box = form.querySelector(`[data-names="${field}"]`), input = form.elements[field];
    if (!box || !input) return;
    const run = () => {
      const q = personKey(input.value);
      let shown = 0;
      box.querySelectorAll('[data-key]').forEach(b => {
        const k = b.dataset.key;
        /* "سا" finds سارة and سامي, not هالة: match the start of the name or of any word in it. */
        const show = !!q && k !== q && (k.startsWith(q) || k.split(' ').some(w => w.startsWith(q))) && shown < 6;
        b.hidden = !show;
        if (show) shown++;
      });
      box.hidden = !shown || document.activeElement !== input;
    };
    input.addEventListener('input', run);
    input.addEventListener('focus', run);
    input.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 150));
    /* Keep the field focused while a name is tapped, so the tap lands on the name. */
    box.addEventListener('pointerdown', e => e.preventDefault());
    run();
  }
  /* People the user chose to keep out of the suggestions (a one-off debt, for example). */
  const hiddenPeople = () => new Set(hh().hiddenPeople || []);
  const COMMITMENT_NAMES = ['جمعية', 'قسط', 'إيجار', 'اشتراك النت', 'فاتورة الموبايل', 'الكهربا', 'الغاز', 'المية', 'النادي', 'مصاريف المدرسة', 'الدروس', 'التأمين'];

  /** Everyone you've had a debt with: what's still owed each way, and when you last dealt with them. */
  function peopleSummary() {
    const map = new Map();
    Store.all('debt').filter(d => !d.fundId && d.person).forEach(d => {
      const key = personKey(d.person);
      const p = map.get(key) || { key, name: d.person, mine: 0, theirs: 0, last: '', lastAt: 0, count: 0 };
      const rem = debtRemaining(d);
      if (d.dir === 'lent') p.mine += rem; else p.theirs += rem;
      /* The person you recorded something with most recently goes on top. */
      const steps = [{ at: Store.createdOf(d), date: d.date }, ...(d.payments || []).map(x => ({ at: Store.createdOf(x), date: x.date }))];
      const latest = steps.reduce((m, s) => (s.at > m.at ? s : m));
      if (latest.at > p.lastAt) { p.lastAt = latest.at; p.last = latest.date; p.name = d.person; }
      p.count++;
      map.set(key, p);
    });
    return [...map.values()].sort((a, b) => b.lastAt - a.lastAt);
  }

  const netTag = (mine, theirs) => {
    const net = mine - theirs;
    if (!mine && !theirs) return '<span class="tag good">✓ خالصين</span>';
    return net > 0 ? `<span class="tag good">ليا ${money(net)}</span>` : net < 0 ? `<span class="tag bad">عليا ${money(-net)}</span>` : '<span class="tag">متعادلين</span>';
  };

  V.debts = () => {
    const open = Store.all('debt').filter(d => debtRemaining(d) > 0);
    const lent = sum(open.filter(d => d.dir === 'lent'), d => debtRemaining(d));
    const owed = sum(open.filter(d => d.dir === 'borrowed'), d => debtRemaining(d));
    const fromFunds = open.filter(d => d.fundId).sort((a, b) => Store.createdOf(b) - Store.createdOf(a));
    const people = peopleSummary();
    const show = S.debtFilter || 'all';
    const active = people.filter(p => show === 'mine' ? p.mine > 0 : show === 'theirs' ? p.theirs > 0 : (p.mine || p.theirs));
    const nMine = people.filter(p => p.mine > 0).length, nTheirs = people.filter(p => p.theirs > 0).length;
    /* Each person shows their numbers on the row itself: in «ليا» what they owe me, in «عليا» what I owe them, in «الكل» both. */
    const row = p => {
      const parts = show === 'mine' ? [['good', p.mine]] : show === 'theirs' ? [['bad', p.theirs]] : [['good', p.mine], ['bad', p.theirs]].filter(x => x[1]);
      const amts = parts.map(([tone, v]) => `<span class="pamt ${tone}"><small>${tone === 'good' ? 'ليا' : 'عليا'}</small>${money(v)}</span>`).join('');
      return `<button class="item" data-a="go" data-to="person/${esc(encodeURIComponent(p.key))}"><span class="avatar" style="width:40px;height:40px;font-size:16px;margin:0" aria-hidden="true">${esc(String(p.name).trim().charAt(0))}</span><span class="grow"><span class="t" style="display:block">${raw(p.name)}</span><span class="s" style="display:block">${p.last ? esc(dateLabel(p.last)) : ''}</span></span><span class="pamts">${amts}</span></button>`;
    };
    const tabs = `<div class="segs" role="radiogroup" aria-label="الديون" style="margin-bottom:12px">${[['all', 'الكل'], ['mine', `ليا${nMine ? ` (${nMine})` : ''}`], ['theirs', `عليا${nTheirs ? ` (${nTheirs})` : ''}`]].map(([k, t]) => `<label><input type="radio" name="debtTab" value="${k}" data-c="setDebtFilter" ${show === k ? 'checked' : ''}>${t}</label>`).join('')}</div>`;
    const head = show === 'mine' ? `<div class="stat"><div class="muted small">ليك عند الناس</div><div class="v good">${money(lent)}</div></div>`
      : show === 'theirs' ? `<div class="stat"><div class="muted small">عليك للناس</div><div class="v bad">${money(owed)}</div></div>`
      : `<div class="stat2"><div class="stat"><div class="muted small">ليا</div><div class="v good">${money(lent)}</div></div><div class="stat"><div class="muted small">عليا</div><div class="v bad">${money(owed)}</div></div></div>`;
    const settled = show === 'all' ? people.filter(p => !p.mine && !p.theirs) : [];
    const funds = show === 'mine' ? [] : fromFunds;
    const empty = show === 'mine' ? 'مفيش حد عليه فلوس ليك' : show === 'theirs' ? 'مش عليك فلوس لحد' : 'دوس ＋ وسجّل اللي ليك واللي عليك عشان ما يضيعش';
    const shared = shareOnPage('debt');
    return `${topbar('الديون', true, `<div class="row" style="gap:8px">${people.length ? `<button class="iconbtn" data-a="settleAny" aria-label="تسوية بين شخصين">⚖️</button>` : ''}<button class="iconbtn" data-a="newDebt" aria-label="دين جديد">${svg('plus')}</button></div>`)}
      ${tabs}${head}${shared}
      ${active.length ? `<div class="section list">${active.map(row).join('')}</div>` : (funds.length || shared ? '' : `<div class="section card empty"><b>مفيش ديون هنا</b>${empty}</div>`)}
      ${funds.length ? `<div class="section"><div class="section-head"><h2>عليا لصناديق التحويش</h2></div><div class="list">${[...new Set(funds.map(d => d.fundId))].map(fid => { const ds = funds.filter(d => d.fundId === fid), f = Store.get(fid), n = ds.length, last = ds.map(d => d.date).sort().pop(); return `<button class="item" data-a="fundDebts" data-id="${esc(fid)}"><span class="ico">${esc((f && f.emoji) || '🏦')}</span><span class="grow"><span class="t" style="display:block">${esc(f ? f.name : ds[0].person)}</span><span class="s" style="display:block">${n > 1 ? `${n === 2 ? 'مرتين' : `${n} مرات`} · ` : ''}${esc(dateLabel(last))}</span></span><span class="amt">${money(sum(ds, d => debtRemaining(d)))}</span></button>`; }).join('')}</div></div>` : ''}
      ${settled.length ? `<details class="section more-opts" data-keep="debts-done" ${S.open && S.open.has('debts-done') ? 'open' : ''}><summary>خالصين (${settled.length})</summary><div class="list">${settled.map(p => personRow(p.key, p.name, netTag(0, 0), p.last)).join('')}</div></details>` : ''}`;
  };
  /* One line per person, the same on the debts and amanat pages: it opens everything with them. */
  const personRow = (key, name, tags, last, to = 'person') => `<button class="item" data-a="go" data-to="${to}/${esc(encodeURIComponent(key))}"><span class="avatar" style="width:40px;height:40px;font-size:16px;margin:0" aria-hidden="true">${esc(String(name).trim().charAt(0))}</span><span class="grow"><span class="t" style="display:block">${raw(name)}</span><span class="s" style="display:block">${tags}${last ? ` <span class="muted">· ${esc(dateLabel(last))}</span>` : ''}</span></span><span class="chev" aria-hidden="true">‹</span></button>`;

  /* Everything with one person: debts and amanat side by side. They're different things with different names,
     but they add up into one position: what they have of mine (ليا ديون + أمانتي عنده) and what I have of theirs. */
  function personState(key) {
    const debts = personDebts(key);
    const ams = amanat().filter(a => personKey(a.person) === key);
    const all = [...debts, ...ams];
    if (!all.length) return null;
    const name = all.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0].person;
    const lent = sum(debts.filter(d => d.dir === 'lent'), d => debtRemaining(d));
    const borrowed = sum(debts.filter(d => d.dir === 'borrowed'), d => debtRemaining(d));
    const given = sum(ams.filter(a => amanaDir(a) === 'given'), a => amanaLeft(a));
    const held = sum(ams.filter(a => amanaDir(a) === 'held'), a => amanaLeft(a));
    return { key, name, debts, ams, lent, borrowed, given, held, mine: lent + given, theirs: borrowed + held };
  }
  /* A person's page is either their debts or their amanat, depending on where you came from: debts stay debts, amanat stay amanat.
     The other side shows only as one small link at the bottom, and settling still counts both. */
  function personView(param, mode) {
    const key = decodeURIComponent(param || '');
    const P = personState(key);
    const isA = mode === 'a';
    if (!P) return `${topbar('', true)}<div class="card empty">مفيش حاجة بالاسم ده</div>`;
    const mine = isA ? P.given : P.lent, theirs = isA ? P.held : P.borrowed;
    const net = mine - theirs;
    const chips = (isA ? [[P.given, 'أمانتي عنده', 'good'], [P.held, 'أمانته عندي', 'bad']] : [[P.lent, 'ليا', 'good'], [P.borrowed, 'عليا', 'bad']])
      .filter(x => x[0]).map(([v, t, tone]) => `<span class="pchip ${tone}">${t} <b>${money(v)}</b></span>`).join('');
    const openD = P.debts.filter(d => debtRemaining(d) > 0), openA = P.ams.filter(a => amanaLeft(a) > 0);
    const items = isA
      ? openA.sort(byNewest).map(a => `<button class="item" data-a="amanaOpen" data-id="${esc(a.id)}"><span class="ico">${amanaDir(a) === 'given' ? '📤' : '🔐'}</span><span class="grow"><span class="t" style="display:block">${amanaDir(a) === 'given' ? '<span class="tag good">أمانتي عنده</span>' : '<span class="tag bad">أمانته عندي</span>'}${shTag(a)}</span><span class="s wrap" style="display:block">${esc(dateLabel(a.date))}${placeBit(a)}${a.note ? ' · ' + raw(a.note) : ''}</span></span><span class="amt">${money(amanaLeft(a))}</span></button>`)
      : openD.sort(byNewest).map(d => `<button class="item" data-a="editDebt" data-id="${esc(d.id)}"><span class="ico">🤝</span><span class="grow"><span class="t" style="display:block">${d.dir === 'lent' ? '<span class="tag good">ليا</span>' : '<span class="tag bad">عليا</span>'} ${debtTypeTag(d.dtype)}${shTag(d)}</span><span class="s wrap" style="display:block">${esc(dateLabel(d.date))}${placeBit(d)}${d.note ? ' · ' + raw(d.note) : ''}${d.due ? ' · ' + dueTag(d.due) : ''}</span></span><span class="amt">${money(debtRemaining(d))}</span></button>`);
    /* The other side, folded into one quiet line. */
    const oMine = isA ? P.lent : P.given, oTheirs = isA ? P.borrowed : P.held;
    const other = oMine || oTheirs ? `<button class="item other-side" data-a="go" data-to="${isA ? 'person' : 'personam'}/${esc(encodeURIComponent(key))}"><span class="ico">${isA ? '🤝' : '🔐'}</span><span class="grow"><span class="t" style="display:block">${isA ? 'ديون' : 'أمانات'} مع ${esc(P.name)}</span><span class="s" style="display:block">${[oMine ? `${isA ? 'ليا' : 'أمانتي عنده'} ${moneyText(oMine)}` : '', oTheirs ? `${isA ? 'عليا' : 'أمانته عندي'} ${moneyText(oTheirs)}` : ''].filter(Boolean).join(' · ')}</span></span><span class="chev" aria-hidden="true">‹</span></button>` : '';
    const act = (a, ico, label) => `<button class="pact" data-a="${a}" data-key="${esc(key)}" data-mode="${isA ? 'a' : 'd'}"><span class="pact-ico">${ico}</span>${label}</button>`;
    const label = isA ? (net > 0 ? 'أمانتك عنده' : net < 0 ? 'أمانته عندك' : 'الأمانات') : (net > 0 ? 'ليك عنده' : net < 0 ? 'عليك ليه' : 'الديون');
    return `${topbar({ html: raw(P.name) }, true, `<div class="row" style="gap:8px"><button class="iconbtn" data-a="go" data-to="${isA ? 'personamlog' : 'personlog'}/${esc(encodeURIComponent(key))}" aria-label="السجل">📜</button><button class="iconbtn" data-a="renamePerson" data-key="${esc(key)}" aria-label="الاسم والإعدادات">✏️</button></div>`)}
      <section class="hero"><div class="label">${label}</div><div class="big">${net ? money(Math.abs(net)) : 'خالصين ✓'}</div>
        ${chips && mine && theirs ? `<div class="pchips">${chips}</div>` : ''}</section>
      <div class="pacts">
        ${act('personNew', '＋', isA ? 'أمانة جديدة' : 'دين جديد')}
        ${isA ? (openA.length ? act('personAmanaBack', '↩️', 'رجوع أمانة') : '') : (openD.length ? act('payPerson', '✅', 'سداد') : '')}
        ${(isA ? openA : openD).some(canMove) ? act('personMove', '🔁', 'نقل') : ''}
        ${act('settle', '⚖️', 'تسوية')}
        ${(f => act('sharePersonLink', '🔗', f ? `<bdi dir="ltr">@${esc(f.username)}</bdi>` : 'اربطه'))(friendByKey(key))}
      </div>
      ${items.length ? `<div class="section list">${items.join('')}</div>` : `<div class="section card empty"><b>${isA ? 'مفيش أمانات مفتوحة' : 'مفيش ديون مفتوحة'}</b>السجل كله في 📜 فوق.</div>`}
      ${other ? `<div class="section list">${other}</div>` : ''}`;
  }
  V.person = param => personView(param, 'd');
  V.personam = param => personView(param, 'a');
  /* The full story with one person, newest first, with where things stood after each step: debts or amanat. */
  const payMine = r => (r.type === 'debt' ? r.dir === 'lent' : amanaDir(r) === 'given');
  const payTitle = (r, p) => p.used ? 'اتصرفت وبقت دين' : p.settle ? 'تسوية' : r.type === 'debt' ? (payMine(r) ? 'استلمت منه' : 'دفعتله') : payMine(r) ? 'رجعتلي أمانة' : 'رجّعتله أمانة';
  const payWhere = p => p.via ? `عن طريق ${p.via}` : p.settle ? 'من غير فلوس' : p.accountId ? ((Store.get(p.accountId) || {}).name || 'حساب محذوف') : 'من غير حساب';
  /* One repayment or return as it happened: the whole amount, its note, what it was taken off, and undoing all of it. */
  const partOf = (r, p) => { const g = batchOf(r, payIdOf(p)); return (g && g.parts.length > 1 ? ` · جزء من ${moneyText(g.amount)}` : '') + (p.note ? ' · ' + raw(p.note) : ''); };
  function payBatchSheet(rec, pid) {
    const g = batchOf(rec, pid);
    if (!g) return rec.type === 'debt' ? debtDetail(rec) : amanaDetail(rec);
    const { r, p } = g.parts[0], isD = r.type === 'debt', n = g.parts.length, ids = `data-id="${esc(rec.id)}" data-p="${esc(pid)}"`;
    openSheet(`${payTitle(r, p)} · ${r.person}`, `<section class="debt-sum ${payMine(r) ? 'mine' : ''}"><div class="debt-big">${money(g.amount)}</div><div class="debt-meta"><span>${esc(dateLabel(g.date))}</span><span>${esc(payWhere(p))}</span></div></section>
      <form data-f="payNote" ${ids} class="stack" style="margin-top:12px"><label class="f">ملاحظة<input name="note" value="${esc(g.note)}" autocomplete="off"></label><button class="btn block">احفظ الملاحظة</button></form>
      <details class="log-fold" ${n === 1 ? 'open' : ''}><summary>${n > 1 ? `اتخصم ${partsText(r.type, n)}` : 'اتخصم من'}</summary><div class="list flat">${g.parts.slice().sort((a, b) => byNewest(a.r, b.r)).map(x => `<button class="item" data-a="recLog" data-id="${esc(x.r.id)}"><span class="ico">${isD ? '🤝' : '🔐'}</span><span class="grow"><span class="t" style="display:block">${isD ? 'دين' : 'أمانة'} ${esc(dateLabel(x.r.date))}</span><span class="s" style="display:block">أصلها ${money(x.r.amount)}${x.r.note ? ' · ' + raw(x.r.note) : ''}</span></span><span class="amt">${money(x.p.amount)}</span></button>`).join('')}</div></details>
      <button class="btn danger block" data-a="delPayBatch" ${ids} style="margin-top:14px">إلغاء</button>`);
  }
  function recLogSheet(r) {
    const isD = r.type === 'debt', kind = isD ? 'دين' : 'أمانة', left = leftOf(r);
    const line = (ico, t, amount, date, more) => `<span class="ico">${ico}</span><span class="grow"><span class="t" style="display:block">${t} ${money(amount)}</span><span class="s wrap" style="display:block">${esc(dateLabel(date))}${more}</span></span>`;
    const log = [...paysOf(r).map(p => ({ at: Store.createdOf(p), date: p.date, html: `<button class="item" data-a="payBatch" data-id="${esc(r.id)}" data-p="${esc(payIdOf(p))}">${line(isD ? '✅' : '↩️', payTitle(r, p), p.amount, p.date, ' · ' + esc(payWhere(p)) + partOf(r, p))}</button>` })), ...moveLog(r)].sort(newestLog);
    openSheet(`${kind} ${dateLabel(r.date)} · ${r.person}`, `<section class="debt-sum ${payMine(r) ? 'mine' : ''}"><div class="debt-big">${money(left)}</div><div class="debt-sub">باقي من ${money(r.amount)}</div>${r.note ? `<p class="debt-note">${raw(r.note)}</p>` : ''}</section>
      ${log.length ? `<div class="list flat" style="margin-top:12px">${log.map(x => x.html).join('')}</div>` : '<div class="card empty">لسه مفيش حاجة هنا</div>'}
      <button class="linkbtn" data-a="${isD ? 'editDebt' : 'amanaOpen'}" data-id="${esc(r.id)}" style="margin-top:6px">${isD ? 'افتح الدين' : 'افتح الأمانة'}</button>`);
  }
  function personLogView(param, mode) {
    const key = decodeURIComponent(param || '');
    const P = personState(key);
    if (!P) return `${topbar('السجل', true)}<div class="card empty">مفيش حاجة بالاسم ده</div>`;
    const accName = id => id ? ((Store.get(id) || {}).name || 'حساب محذوف') : 'من غير حساب';
    const ev = [];
    if (mode !== 'a') P.debts.forEach(d => {
      const lent = d.dir === 'lent';
      ev.push({ at: Store.createdOf(d), date: d.date, a: 'recLog', id: d.id, ico: lent ? '↗️' : '↙️', t: lent ? ['ليا', 'good'] : ['عليا', 'bad'], amount: d.amount, where: d.via ? `عن طريق ${d.via}` : accName(d.accountId), change: lent ? d.amount : -d.amount, open: 1, note: d.note });
    });
    if (mode === 'a') P.ams.forEach(a => {
      const given = amanaDir(a) === 'given';
      ev.push({ at: Store.createdOf(a), date: a.date, a: 'recLog', id: a.id, ico: given ? '📤' : '🔐', t: given ? ['سبت أمانة معاه', 'good'] : ['أمانة سابها عندي', 'bad'], amount: a.amount, where: accName(a.accountId), change: given ? a.amount : -a.amount, open: 1, note: a.note });
    });
    payBatches(mode === 'a' ? P.ams : P.debts).forEach(g => {
      const { r, p } = g.parts[0], n = g.parts.length, mine = payMine(r);
      ev.push({ at: g.at, date: g.date, a: 'payBatch', id: r.id, p: payIdOf(p), ico: r.type === 'debt' ? '✅' : '↩️', t: [payTitle(r, p), ''], amount: g.amount, where: payWhere(p) + (n > 1 ? ' · ' + partsText(r.type, n) : ''), change: mine ? -g.amount : g.amount, note: g.note });
    });
    const mvs = new Map();
    (mode === 'a' ? P.ams : P.debts).forEach(r => {
      const isD = r.type === 'debt', mine = isHolder(r);
      const add = (key, n, e) => { const g = mvs.get(key); if (g) { g.amount += n; return; } const x = { ico: '🔁', change: 0, amount: n, ...e }; mvs.set(key, x); ev.push(x); };
      if (mine) movesOf(r).forEach(m => add(m.b || m.id, moveAmount(r, m), { at: Store.createdOf(m), date: m.date, a: 'moveBatch', id: r.id, m: m.id, t: [isD ? 'نقلت فلوس الدين' : 'نقلت أمانته', ''], where: `من ${placeName(r, m.from)} لـ ${placeName(r, m.to)}`, note: m.note }));
      else theirMoves(r).forEach(m => add(m.b || m.i, Number(m.n) || 0, { at: Store.createdOf({ id: m.i }), date: m.d, a: 'recLog', id: r.id, t: [isD ? 'نقل فلوس الدين' : 'نقل أمانتك', ''], where: moveWords(m) }));
    });
    ev.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.at - y.at || (y.open || 0) - (x.open || 0)));
    let run = 0;
    ev.forEach(e => { run += e.change; e.after = run; });
    const after = v => mode === 'a' ? (v > 0 ? `بعدها أمانتك عنده ${moneyText(v)}` : v < 0 ? `بعدها أمانته عندك ${moneyText(-v)}` : 'بعدها مفيش أمانات')
      : (v > 0 ? `بعدها ليك ${moneyText(v)}` : v < 0 ? `بعدها عليك ${moneyText(-v)}` : 'بعدها خالصين');
    return `${topbar({ html: `${esc(mode === 'a' ? 'سجل الأمانات' : 'السجل')} · ${raw(P.name)}` }, true)}
      ${ev.length ? `<div class="list">${ev.reverse().map(e => `<button class="item" data-a="${e.a}" data-id="${esc(e.id)}"${e.p ? ` data-p="${esc(e.p)}"` : ''}${e.m ? ` data-m="${esc(e.m)}"` : ''}><span class="ico">${e.ico}</span><span class="grow"><span class="t" style="display:block">${e.t[1] ? `<span class="tag ${e.t[1]}">${e.t[0]}</span>` : esc(e.t[0])} ${e.amount ? money(e.amount) : ''}</span><span class="s" style="display:block">${esc(dateLabel(e.date))} · ${esc(e.where)}</span><span class="s" style="display:block">${esc(after(e.after))}</span>${e.note ? `<span class="s" style="display:block">📝 ${raw(e.note)}</span>` : ''}</span></button>`).join('')}</div>` : '<div class="card empty">لسه مفيش حاجة هنا</div>'}`;
  }
  V.personlog = param => personLogView(param, 'd');
  V.personamlog = param => personLogView(param, 'a');

  /* ---------- the savings account: one account feeds the funds, and a monthly plan splits money across them ---------- */
  const fundPlan = () => hh().fundPlan || {};
  const savingsAccount = () => { const id = fundPlan().accountId; return id && Store.get(id) ? id : ''; };
  const planFunds = () => Store.all('fund').filter(f => Number(f.monthly) > 0);
  /* Months whose distribution is due and not done yet (empty when the plan is off or has nothing to split). */
  function planDue() {
    const p = fundPlan(), total = sum(planFunds(), f => f.monthly);
    if (!p.mode || p.mode === 'off' || !p.day || !total) return { dates: [], total };
    return { ...recurringDue({ day: p.day, nextMonth: p.nextMonth }), total };
  }
  const setPlan = patch => Store.put({ ...hh(), fundPlan: { ...fundPlan(), ...patch } });
  function postDistribution(date, rows, accountId, auto) {
    rows.filter(r => r.amount > 0).forEach(r => Store.put({ ...(auto ? { id: `fundmove_plan_${r.fundId}_${monthKey(date)}` } : {}), type: 'fundmove', fundId: r.fundId, amount: r.amount, accountId: accountId || null, date, note: 'التوزيع الشهري', plan: monthKey(date) }));
  }
  /* In automatic mode every due month is split as soon as the app opens, while the savings account can cover it. */
  function runFundPlan() {
    const p = fundPlan(), due = planDue();
    if (p.mode !== 'auto' || !due.dates.length) return { posted: 0, waiting: false };
    let posted = 0, next = p.nextMonth, waiting = false;
    for (const date of due.dates) {
      if (noFunds(savingsAccount(), due.total)) { waiting = true; break; }
      postDistribution(date, planFunds().map(f => ({ fundId: f.id, amount: Number(f.monthly) })), savingsAccount(), true);
      posted += due.total;
      next = shiftMonth(date.slice(0, 7), 1);
    }
    if (next !== p.nextMonth) setPlan({ nextMonth: next });
    return { posted, waiting };
  }
  /* The month's split, waiting for the user: amounts can be changed for this month only, or the month skipped. */
  function distributeSheet() {
    const due = planDue();
    if (!due.dates.length) return toast('مفيش توزيع مستني دلوقتي');
    const date = due.dates[0], acc = savingsAccount();
    openSheet(`توزيع شهر ${monthLabel(date.slice(0, 7))}`, `<form data-f="saveDistribution" data-date="${esc(date)}">
      <div class="alloc-list">${planFunds().map(f => `<div class="alloc-row"><span class="grow bold">${esc(f.emoji || '🎯')} ${esc(f.name)}</span><input class="input alloc-amt" name="d_${esc(f.id)}" inputmode="decimal" value="${esc(inputAmount(f.monthly))}" aria-label="المبلغ لـ ${esc(f.name)}"></div>`).join('')}</div>
      <div class="between" style="margin:10px 0"><b>الإجمالي</b><b data-total></b></div>
      <div class="two"><label class="f">هيتخصم من<select name="accountId" data-add="account"><option value="">من غير حساب</option>${accounts().map(a => `<option value="${esc(a.id)}" ${acc === a.id ? 'selected' : ''}>${esc(accLabel(a))}</option>`).join('')}</select></label>
      <label class="f">التاريخ<input type="date" name="date" value="${esc(date)}" max="${today()}" required></label></div>
      <p class="limit-msg" data-limit role="status"></p>
      <p class="muted small">التغيير هنا للشهر ده بس. المبالغ الثابتة بتتغير من «ظبط التوزيع».</p>
      <button class="btn block" data-save>وزّع</button>
      <button type="button" class="btn ghost block" data-a="skipDistribution">فوّت الشهر ده</button></form>`, root => {
      const form = root.querySelector('form');
      const paint = () => {
        const total = sum([...form.querySelectorAll('.alloc-amt')], i => minorOf(i.value) || 0);
        form.querySelector('[data-total]').innerHTML = money(total);
        const err = total ? noFunds(form.elements.accountId.value, total) : 'اكتب مبلغ لصندوق واحد على الأقل';
        form.querySelector('[data-limit]').textContent = err || '';
        form.querySelector('[data-save]').disabled = !!err;
      };
      form.addEventListener('input', paint);
      form.addEventListener('change', paint);
      paint();
    });
  }
  function fundPlanSheet() {
    const p = fundPlan(), funds = Store.all('fund');
    if (!funds.length) return toast('اعمل صندوق الأول');
    const mode = p.mode || 'ask';
    openSheet('التوزيع الشهري على الصناديق', `<form data-f="saveFundPlan">
      <label class="f">الحساب اللي بيتاخد منه التحويش<select name="accountId" data-add="account"><option value="">اختار الحساب</option>${accounts().map(a => `<option value="${esc(a.id)}" ${savingsAccount() === a.id ? 'selected' : ''}>${esc(accLabel(a))}</option>`).join('')}</select></label>
      <p class="muted small" style="margin-top:-4px">كل شهر بيتخصم منه مبلغ التحويش ويتوزع على الصناديق، والفلوس دي بتخرج من الحساب. ولو حطيت أو سحبت من صندوق، هيبقى هو الحساب المختار من الأول.</p>
      <label class="f">كل شهر يوم<input name="day" inputmode="numeric" data-nocalc value="${esc(p.day || '')}" placeholder="1 – 31"></label>
      <div class="segs" role="radiogroup" aria-label="طريقة التوزيع">${[['ask', 'يفكرني وأأكد'], ['auto', 'يتعمل لوحده'], ['off', 'مقفول']].map(([k, t]) => `<label><input type="radio" name="mode" value="${k}" ${mode === k ? 'checked' : ''}>${t}</label>`).join('')}</div>
      <p class="muted small" data-mode-hint></p>
      <div class="section-head" style="margin-top:6px"><h2>كل صندوق ياخد كام في الشهر</h2></div>
      <div class="alloc-list">${funds.map(f => `<div class="alloc-row"><span class="grow bold">${esc(f.emoji || '🎯')} ${esc(f.name)}</span><input class="input alloc-amt" name="m_${esc(f.id)}" inputmode="decimal" value="${esc(inputAmount(f.monthly))}" placeholder="0" aria-label="كل شهر لـ ${esc(f.name)}"></div>`).join('')}</div>
      <div class="between" style="margin:10px 0"><b>كل شهر</b><b data-total></b></div>
      <button class="btn block">احفظ</button></form>`, root => {
      const form = root.querySelector('form');
      const hints = { ask: 'في ميعاده هيظهرلك تنبيه، وانت تأكد التوزيع أو تغيّر المبالغ للشهر ده أو تفوّته.', auto: 'في ميعاده هيتوزع لوحده أول ما تفتح التطبيق، طالما في الحساب فلوس كفاية. ولو مفيش، هيستنى ويقولك.', off: 'مفيش توزيع. تقدر تحط في الصناديق بإيدك.' };
      const paint = () => {
        form.querySelector('[data-mode-hint]').textContent = hints[form.querySelector('input[name="mode"]:checked').value];
        form.querySelector('[data-total]').innerHTML = money(sum([...form.querySelectorAll('.alloc-amt')], i => minorOf(i.value) || 0));
      };
      form.addEventListener('input', paint);
      form.addEventListener('change', paint);
      paint();
    });
  }

  V.funds = () => {
    const moves = Store.all('fundmove');
    const list = Store.all('fund').map(f => ({ f, b: sum(moves.filter(m => m.fundId === f.id), m => m.amount) }));
    const p = fundPlan(), due = planDue(), planOn = p.mode && p.mode !== 'off' && due.total;
    const saveAcc = savingsAccount();
    const planCard = !list.length ? '' : due.dates.length
      ? `<div class="notice info" style="margin-bottom:12px"><span>🗓️</span><span class="grow">توزيع شهر ${esc(monthLabel(due.dates[0].slice(0, 7)))} مستنيك: ${money(due.total)} على ${planFunds().length === 1 ? 'صندوق واحد' : planFunds().length === 2 ? 'صندوقين' : planFunds().length + ' صناديق'}${p.mode === 'auto' ? `، ومفيش فلوس كفاية في ${esc((Store.get(saveAcc) || {}).name || 'الحساب')}` : ''}. <button data-a="distribute">وزّع</button></span></div>`
      : '';
    const planInfo = !list.length ? '' : `<div class="card pad" style="margin-bottom:12px"><div class="between"><span class="grow"><b>🗓️ التوزيع الشهري</b><span class="muted small" style="display:block">${planOn ? `${money(due.total)} كل شهر يوم ${esc(p.day)} من ${esc((Store.get(saveAcc) || {}).name || 'من غير حساب')} · ${p.mode === 'auto' ? 'بيتعمل لوحده' : 'بيستنى تأكيدك'}${!due.dates.length ? ` · الجاي ${esc(dateLabel(dayInMonth(p.nextMonth, p.day)))}` : ''}` : 'كل شهر خد مبلغ من حساب ووزّعه على الصناديق، زي الالتزام'}</span></span><button class="btn sm ${planOn ? 'ghost' : ''}" data-a="fundPlan">${planOn ? 'ظبط' : 'ظبّطه'}</button></div></div>`;
    return `${topbar('صناديق التحويش', true, `<button class="iconbtn" data-a="newFund" aria-label="صندوق جديد">${svg('plus')}</button>`)}
      ${planCard}${planInfo}
      ${list.length ? `<div class="stack">${list.map(({ f, b }) => { const pct = f.target ? Math.min(100, Math.max(0, b / f.target * 100)) : 0; return `<div class="card pad"><div class="between"><button class="grow bold" data-a="editFund" data-id="${esc(f.id)}">${esc(f.emoji || '🎯')} ${esc(f.name)}${Number(f.monthly) > 0 && planOn ? `<span class="muted small" style="display:block;font-weight:500">كل شهر ${money(f.monthly)}</span>` : ''}</button><div class="row"><button class="btn sm ghost" data-a="fundLog" data-id="${esc(f.id)}">السجل</button><button class="btn sm" data-a="fundMove" data-id="${esc(f.id)}">حط / اسحب</button></div></div><div class="v bold" style="font-size:22px;margin-top:6px">${money(b)}</div>${f.target ? `<div class="bartrack" style="margin:6px 0"><i style="width:${pct}%"></i></div><div class="muted small">${Math.round(pct)}% من ${money(f.target)}</div>` : ''}
        ${(() => { const ds = Store.all('debt').filter(d => d.fundId === f.id && debtRemaining(d) > 0); return ds.length ? `<button class="payout near" style="width:100%;margin-top:10px;border-radius:10px" data-a="fundDebts" data-id="${esc(f.id)}"><span>🤝 عليك للصندوق ${money(sum(ds, d => debtRemaining(d)))}${ds.length > 1 ? ` <span class="muted xs">(${ds.length === 2 ? 'مرتين' : `${ds.length} مرات`})</span>` : ''}</span><span class="linkbtn">سدد</span></button>` : ''; })()}</div>`; }).join('')}</div>`
      : `<div class="card empty"><b>وفّر لحلم</b>عربية، رحلة، أو أي حاجة. اعمل صندوق وحط فيه على قد ما تقدر<br><button class="btn" data-a="newFund">صندوق جديد</button></div>`}`;
  };

  /* Category budgets add up into the month's total: the total is never less than what the categories need. */
  const budgetSumText = s => s ? `مجموع ميزانيات البنود ${moneyText(s)}، والإجمالي مش بيقل عنه. لو كتبت أكتر، الفرق لباقي المصاريف.` : 'لو حطيت ميزانية لأي بند تحت، هتتجمع هنا لوحدها.';
  document.addEventListener('input', e => {
    const form = e.target.closest && e.target.closest('form[data-f="saveBudget"]');
    if (!form || !/^cat_/.test(e.target.name || '')) return;
    const s = sum([...form.querySelectorAll('input[name^="cat_"]')], i => minorOf(i.value) || 0);
    /* The total follows the categories: it moves with them, keeping any extra the user added on top. */
    const prev = Number(form.dataset.catSum || 0);
    const total = minorOf(form.elements.monthly.value) || 0;
    const extra = Math.max(0, total - prev);
    form.dataset.catSum = s;
    form.elements.monthly.value = s + extra ? inputAmount(s + extra) : '';
    form.querySelector('[data-budget-sum]').textContent = budgetSumText(s);
  });

  V.budget = () => {
    const h = hh(), p = periodOf(today(), h.startDay);
    const exp = allTx().filter(t => isSpend(t) && inPeriod(t.date, p));
    return `${topbar('الميزانية', true)}
      <form data-f="saveBudget" class="stack" data-cat-sum="${sum(cats('expense'), c => c.budget)}">
        <label class="f">ميزانيتك في الشهر (${esc(sym())})<input name="monthly" inputmode="decimal" value="${esc(inputAmount(Math.max(Number(h.monthlyBudget) || 0, sum(cats('expense'), c => c.budget))))}" placeholder="مثلاً 13000"></label>
        <p class="muted small" data-budget-sum style="margin-top:-4px">${budgetSumText(sum(cats('expense'), c => c.budget))}</p>
        <div class="section-head" style="margin-top:8px"><h2>ميزانية كل بند (اختياري)</h2></div>
        <div class="list">${cats('expense').map(c => {
          const used = sum(exp.filter(t => t.catId === c.id), t => t.amount), b = Number(c.budget) || 0, ratio = b ? used / b : 0;
          const st = ratio >= 1 ? 'bad' : ratio >= .8 ? 'warn' : '';
          return `<div class="item" style="display:block"><div class="between"><span class="bold grow" style="min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.emoji)} ${esc(c.name)}</span><input class="input" data-nocalc style="width:110px;flex:none;min-height:40px;padding:6px 10px" name="cat_${esc(c.id)}" inputmode="decimal" aria-label="ميزانية ${esc(c.name)}" value="${esc(inputAmount(b))}" placeholder="—"></div>${b ? `<div class="bartrack ${st}" style="margin-top:8px"><i style="width:${Math.min(100, ratio * 100)}%"></i></div><div class="xs muted" style="margin-top:3px">${st === 'bad' ? '⚠ خلصت: ' : st === 'warn' ? '⏰ قرّبت: ' : ''}صرفت ${money(used)} من ${money(b)}</div>` : ''}</div>`;
        }).join('')}</div>
        <button class="btn block">احفظ الميزانية</button>
      </form>`;
  };

  V.categories = () => {
    const row = c => `<button class="item" data-a="editCat" data-id="${esc(c.id)}"><span class="ico">${esc(c.emoji)}</span><span class="grow t">${esc(c.name)}</span></button>`;
    return `${topbar('البنود', true, `<button class="iconbtn" data-a="newCat" aria-label="بند جديد">${svg('plus')}</button>`)}
      <div class="section-head"><h2>المصاريف</h2></div><div class="list">${cats('expense').map(row).join('')}</div>
      <div class="section"><div class="section-head"><h2>الدخل</h2></div><div class="list">${cats('income').map(row).join('')}</div></div>`;
  };

  V.recurring = () => {
    const list = Store.all('recurring').sort((a, b) => String(recurringNext(a)).localeCompare(String(recurringNext(b))));
    return `${topbar('العمليات المتكررة', true, `<button class="iconbtn" data-a="newRecurring" aria-label="عملية متكررة جديدة">${svg('plus')}</button>`)}
      ${list.length ? `<div class="list">${list.map(r => { const tr = r.kind === 'transfer'; return `<button class="item" data-a="editRecurring" data-id="${esc(r.id)}"><span class="ico">${tr ? '🔁' : esc(catOf(r.catId).emoji)}</span><span class="grow"><span class="t" style="display:block">${esc(recurringName(r))}</span><span class="s" style="display:block">${tr && r.note ? `${esc((Store.get(r.accountId) || {}).name || 'حساب محذوف')} ← ${esc((Store.get(r.toAccountId) || {}).name || 'حساب محذوف')} · ` : ''}${esc(schedText(r))}${recurringNext(r) ? ` · الجاية ${esc(dateLabel(recurringNext(r)))}` : ''}</span></span><span class="amt ${r.kind === 'income' ? 'in' : ''}">${money(r.amount, r.kind === 'income' ? '+' : '')}</span></button>`; }).join('')}</div>`
      : `<div class="card empty"><b>مفيش عمليات متكررة</b>المرتب والإيجار والتحويل بين الحسابات بيتسجلوا لوحدهم كل شهر لما تفتح التطبيق<br><button class="btn" data-a="newRecurring">زوّد عملية</button></div>`}
      <p class="muted small" style="margin-top:10px">العمليات دي بتتسجل أول ما تفتح التطبيق بعد ميعادها، حتى لو فات عليها كذا شهر.</p>`;
  };

  V.templates = () => {
    const list = Store.all('template');
    return `${topbar('المفضلة', true)}
      ${list.length ? `<div class="list">${list.map(t => `<div class="item"><button class="row grow" data-a="useTplFromList" data-id="${esc(t.id)}"><span class="ico">${esc(catOf(t.catId).emoji)}</span><span class="grow t">${esc(t.name)}</span><span class="amt">${money(t.amount)}</span></button><button class="iconbtn" style="box-shadow:none;background:none" data-a="delTpl" data-id="${esc(t.id)}" aria-label="احذف ${esc(t.name)}">✕</button></div>`).join('')}</div>`
      : `<div class="card empty"><b>مفيش مفضلة لسه</b>وانت بتسجل مصروف، علّم على «احفظها في المفضلة»، وهتظهرلك في أول الشاشة المرة الجاية</div>`}`;
  };

  /* Picks up bank messages the phone got while the app wasn't listening (stopped, restarted, or a sender added later). */
  function scanSms(quiet) {
    if (!Native || !Native.smsScan || !Native.smsEnabled()) return 0;
    const n = Native.smsScan();
    if (n > 0 && !quiet) toast(`لقيت ${n === 1 ? 'رسالة بنك' : n === 2 ? 'رسالتين بنك' : n + ' رسايل بنك'} مستنية تأكيدك`, 3500);
    return n;
  }
  const readJson = j => { try { return JSON.parse(j || '[]'); } catch (e) { return []; } };
  const tsLabel = ts => ts ? dateLabel(Logic.ymd(new Date(ts).getFullYear(), new Date(ts).getMonth() + 1, new Date(ts).getDate())) : '';
  const senderKey = s => String(s || '').replace(/[\s\-_.]/g, '').toLowerCase();

  /** Bank messages: turn reading on or off, confirm what was read, and choose which senders are read. */
  /* Bank messages: the main page is only what waits for you. The history and the list of banks have pages of their own. */
  /* The APK also comes without the SMS permission, for phones that refuse to install an app that asks for it. */
  const smsLite = () => !!(Native && Native.smsAvailable && !Native.smsAvailable());
  const smsNative = () => Native && Native.smsSenders && !smsLite();
  const smsOff = head => smsLite() ? `${head}<div class="card empty"><b>سجّل رسالة البنك بنفسك</b>من تطبيق الرسايل: دوس مطوّل على رسالة البنك، اختار «مشاركة»، وبعدها «اظبطها». هتظهرلك هنا تسجلها.</div>${pendingSms().length ? `<div class="com-list" style="margin-top:12px">${pendingSms().slice().reverse().map(smsCard).join('')}</div>` : ''}` : `${head}<div class="card empty"><b>بتشتغل من التطبيق على الموبايل</b>قراءة رسايل البنك محتاجة الموبايل نفسه. وفي أي وقت تقدر تلصق نص الرسالة في خانة المصروف وهو يفهمها.</div>`;
  const smsCard = m => { const r = Parse.parseEntry(m.body, cats(), today()); return `<article class="com-card"><div class="between"><span class="bold">${esc(m.sender)}</span><span class="amt">${r.amount ? money(r.amount) : ''}</span></div>${m.ts ? `<span class="muted xs">${esc(tsLabel(m.ts))}</span>` : ''}<p class="small muted" style="margin:0">${esc(m.body)}</p><div class="sms-actions"><button class="btn sm" data-a="smsUse" data-id="${esc(m.id)}">سجّله</button><button class="btn sm ghost" data-a="smsDebt" data-id="${esc(m.id)}">دين</button><button class="btn sm ghost" data-a="smsRepay" data-id="${esc(m.id)}">سداد</button><button class="btn sm ghost" data-a="smsAmana" data-id="${esc(m.id)}">أمانة</button><button class="btn sm ghost" data-a="smsCommit" data-id="${esc(m.id)}">التزام</button><button class="btn sm ghost" data-a="smsDrop" data-id="${esc(m.id)}">تجاهل</button></div></article>`; };
  V.sms = () => {
    const head = topbar('رسايل البنوك', true);
    if (!smsNative()) return smsOff(head);
    const on = Native.smsEnabled();
    const access = Native.smsAccess ? Native.smsAccess() : (on ? 'ok' : 'off');
    const pending = pendingSms();
    const banks = (Native.smsWatched ? readJson(Native.smsWatched()).length : 0) + readJson(Native.smsSenders()).length;
    const permNote = !on && access === 'off'
      ? `<div class="notice info"><span>🔐</span><span class="grow">لو الموبايل رفض الإذن: افتح إعدادات التطبيق، ومن النقط اللي فوق اختار «السماح بالإعدادات المقيّدة»، وارجع شغّلها من هنا. <button data-a="smsAppSettings">افتح الإعدادات</button></span></div>`
      : on && access === 'noread'
        ? `<div class="notice bad"><span>⚠</span><span class="grow">اسمح بقراية الرسايل عشان مايفوتكش حاجة. <button data-a="smsAllowRead">اسمح</button></span></div>` : '';
    return `${head}
      <label class="check card pad"><input type="checkbox" data-c="setSms" ${on ? 'checked' : ''}><span class="grow">اقرا رسايل البنوك<span class="muted xs" style="display:block;font-weight:500">على موبايلك بس، ومفيش حاجة بتتسجل غير لما تأكدها. ومن غيرها تقدر تشارك أي رسالة للتطبيق بنفسك.</span></span></label>
      ${permNote}
      <div class="section"><div class="section-head"><h2>مستنية تأكيدك${pending.length ? ` (${pending.length})` : ''}</h2>${on && Native.smsScan ? '<button class="linkbtn" data-a="smsScan">🔄 دوّر على اللي فات</button>' : ''}</div>
      ${pending.length ? `<div class="com-list">${pending.slice().reverse().map(smsCard).join('')}</div>` : '<div class="card empty" style="padding:22px"><b>مفيش رسايل مستنية</b>أول ما رسالة بنك توصل هتلاقيها هنا.</div>'}</div>
      <div class="section list">
        <button class="item" data-a="go" data-to="smslog"><span class="ico">📜</span><span class="grow"><span class="t" style="display:block">سجل الرسايل</span><span class="s" style="display:block">اللي سجلته أو تجاهلته، وتقدر تسجله تاني</span></span><span class="muted">${smsLogs().length || ''}</span></button>
        <button class="item" data-a="go" data-to="smsbanks"><span class="ico">📥</span><span class="grow"><span class="t" style="display:block">الرسايل بتتقري من</span><span class="s" style="display:block">الأرقام والبنوك اللي التطبيق بيقرا رسايلها</span></span><span class="muted">${banks || ''}</span></button>
        <button class="item" data-a="go" data-to="smsmuted"><span class="ico">🔕</span><span class="grow"><span class="t" style="display:block">مش بتتقري من</span><span class="s" style="display:block">أرقام وقّفتها، رسايلها مش بتظهرلك</span></span><span class="muted">${(smsNative() && readJson(Native.smsMuted()).length) || ''}</span></button>
      </div>`;
  };
  V.smslog = () => `${topbar('سجل الرسايل', true)}${smsHistory()}`;
  /* Everyone who texted this phone, once each: read (on), stopped (off) or not read yet (new). */
  function smsPeople() {
    const map = new Map();
    const add = (sender, o) => { const k = senderKey(sender); map.set(k, { sender, state: 'new', ...map.get(k), ...o }); };
    (Native.smsInboxSenders ? readJson(Native.smsInboxSenders()) : []).forEach(s => add(s.sender, { count: s.count, last: s.last, sample: s.sample }));
    readJson(Native.smsSenders()).forEach(s => { const x = map.get(senderKey(s.sender)); add(s.sender, { state: 'on', count: Math.max(s.count || 0, (x && x.count) || 0), last: Math.max(s.last || 0, (x && x.last) || 0) }); });
    (Native.smsWatched ? readJson(Native.smsWatched()) : []).forEach(w => add(w, { state: 'on', mine: true, sender: w }));
    readJson(Native.smsMuted()).forEach(m => add(m, { state: 'off', sender: m }));
    return [...map.values()].sort((a, b) => (b.last || 0) - (a.last || 0) || a.sender.localeCompare(b.sender));
  }
  const SMS_STATE = { on: ['🏦', '<span class="tag good">بتتقري</span>'], off: ['🔕', '<span class="tag bad">متوقفة</span>'], new: ['📩', ''] };
  const smsBtns = s => {
    const d = `data-s="${esc(s.sender)}"`;
    const stop = `<button class="btn sm ghost" data-a="smsStop" ${d}>وقّفه</button>`;
    if (s.state === 'on') return stop;
    if (s.state === 'off') return `<button class="btn sm" data-a="smsBack" ${d}>رجّعه</button>`;
    return `${Native.smsWatch ? `<button class="btn sm" data-a="smsWatch" ${d}>زوّده</button>` : ''}${stop}`;
  };
  const smsRow = (s, tag) => `<div class="item person-row" data-find="${esc(senderKey(s.sender))}" data-text="${esc(senderKey(s.sample || ''))}"><span class="ico">${s.mine && s.state === 'on' ? '⭐' : SMS_STATE[s.state][0]}</span><span class="grow"><span class="t" style="display:block">${raw(s.sender)} ${tag ? SMS_STATE[s.state][1] : ''}</span><span class="s" style="display:block">${s.mine && s.state === 'on' ? 'انت زودته' : ''}${s.mine && s.state === 'on' && s.count ? ' · ' : ''}${s.count ? `${s.count} رسالة${s.last ? ` · آخر واحدة ${esc(tsLabel(s.last))}` : ''}` : ''}</span>${s.state === 'new' && s.sample ? `<span class="muted xs sms-sample" data-raw dir="auto">${esc(s.sample)}</span>` : ''}</span><span class="sms-btns">${smsBtns(s)}</span></div>`;
  /* Filters the rows as you type, without redrawing them. */
  function smsFilter(box, list, after) {
    const run = () => {
      const q = senderKey(box.value), rows = [...list.querySelectorAll('[data-find]')];
      /* By name first; the message text counts only when no name has it (e.g. «انستاباي»). */
      const byName = rows.filter(x => x.dataset.find.includes(q));
      const hit = new Set(byName.length || q.length < 3 ? byName : rows.filter(x => x.dataset.text.includes(q))), n = hit.size;
      rows.forEach(x => { x.hidden = !hit.has(x); });
      after(box.value.trim(), n);
    };
    box.addEventListener('input', run); run();
  }
  const smsListPage = (title, state, empty) => {
    const head = topbar(title, true, smsNative() ? `<button class="iconbtn" data-a="smsAdd" data-tab="${state}" aria-label="دوّر على رقم">${svg('plus')}</button>` : '');
    if (!smsNative()) return smsOff(head);
    const rows = smsPeople().filter(s => s.state === state);
    if (!rows.length) return `${head}${empty}`;
    /* Redrawn while searching (after a tap): what was typed stays. */
    const was = document.querySelector('[data-smsq]');
    setTimeout(() => {
      const box = document.querySelector('[data-smsq]'), list = document.querySelector('[data-smslist]'), none = document.querySelector('[data-smsnone]');
      if (box && list) smsFilter(box, list, (q, n) => { list.hidden = !n; none.hidden = !!n; });
    });
    return `${head}
      ${rows.length > 5 ? `<input class="sms-q" type="search" data-smsq autocomplete="off" placeholder="دوّر في ${rows.length} رقم" aria-label="دوّر" value="${esc(was ? was.value : '')}">` : ''}
      <div class="list" data-smslist>${rows.map(s => smsRow(s, false)).join('')}</div>
      <p class="muted small" data-smsnone hidden>مش في القايمة دي. <button class="linkbtn" data-a="smsAdd" data-tab="${state}">دوّر في كل الأرقام</button></p>`;
  };
  V.smsbanks = () => smsListPage('الرسايل بتتقري من', 'on', '<div class="card empty"><b>لسه ما اتقريتش رسايل من حد</b>لو بنك بعتلك والتطبيق ماقراش رسالته، دوس ＋ واختاره.</div>');
  V.smsmuted = () => smsListPage('مش بتتقري من', 'off', '<div class="card empty"><b>مفيش أرقام متوقفة</b>لو رقم بيبعت رسايل ملهاش لازمة، دوس ＋ ووقّفه.</div>');

  /* Messages already handled: what happened to each, a way to open what it became, or to record it again. */
  function smsHistory() {
    const logs = smsLogs(), shown = logs.slice(0, S.smsHistN || 15);
    const live = l => l.ref && Store.get(l.ref);
    const item = l => {
      const r = Parse.parseEntry(l.body, cats(), today());
      const [ico, txt] = SMS_WHAT[l.what] || ['📩', 'اتعملت'];
      const ref = live(l);
      const open = ref ? (ref.type === 'amana' ? `<button class="btn sm ghost" data-a="amanaOpen" data-id="${esc(ref.id)}">افتحها</button>` : ref.type === 'debt' ? `<button class="btn sm ghost" data-a="editDebt" data-id="${esc(ref.id)}">افتحها</button>` : `<button class="btn sm ghost" data-a="editTx" data-id="${esc(ref.id)}">افتحها</button>`) : '';
      const again = ref ? '' : `<button class="btn sm" data-a="smsUse" data-id="${esc(l.smsId)}">سجّله</button><button class="btn sm ghost" data-a="smsDebt" data-id="${esc(l.smsId)}">دين</button><button class="btn sm ghost" data-a="smsRepay" data-id="${esc(l.smsId)}">سداد</button><button class="btn sm ghost" data-a="smsAmana" data-id="${esc(l.smsId)}">أمانة</button><button class="btn sm ghost" data-a="smsCommit" data-id="${esc(l.smsId)}">التزام</button>`;
      return `<details class="card pad sms-log"><summary class="between"><span class="grow"><span class="bold">${ico} ${esc(l.sender)}</span><span class="muted xs" style="display:block">${esc(txt)}${l.ref && !ref ? ' · واتمسحت بعدها' : ''}${l.ts ? ' · ' + esc(tsLabel(l.ts)) : ''}</span></span><span class="amt">${r.amount ? money(r.amount) : ''}</span></summary>
        <p class="small muted" style="margin:8px 0">${esc(l.body)}</p><div class="com-actions">${open}${again}${ref && ref.type !== 'amana' && (ref.type === 'debt' || ref.kind === 'income' || ref.kind === 'expense') ? `<button class="btn sm ghost" data-a="smsLogAmana" data-id="${esc(l.smsId)}">🔐 دي أمانة</button>` : ''}</div></details>`;
    };
    return `<div>
      ${logs.length ? `<div class="stack">${shown.map(item).join('')}</div>${logs.length > shown.length ? `<button class="btn ghost block" style="margin-top:8px" data-a="smsMore">اعرض أكتر (${logs.length - shown.length})</button>` : ''}`
        : '<div class="card empty"><b>السجل فاضي</b>أي رسالة تسجلها أو تتجاهلها هتفضل هنا، وتقدر ترجعلها وتسجلها تاني.</div>'}</div>`;
  }

  /* One search over every sender: type a few letters, and each result says what you can do with it (add, stop, bring back). */
  function smsAddSheet(tab) {
    if (!smsNative()) return;
    if (!Native.smsEnabled()) return toast('شغّل قراية رسايل البنوك الأول');
    const canRead = !Native.smsAccess || Native.smsAccess() === 'ok';
    /* From «مش بتتقري من» you are mostly here to stop one, so what is read comes first; otherwise what isn't. */
    const rank = tab === 'off' ? { on: 0, new: 1, off: 2 } : { new: 0, off: 1, on: 2 };
    const people = smsPeople().sort((a, b) => rank[a.state] - rank[b.state]);
    openSheet('دوّر على رقم', `<input class="sms-q" type="search" autocomplete="off" placeholder="اكتب اسم البنك أو الرقم" aria-label="دوّر">
      <div class="list" data-all>${people.map(s => smsRow(s, true)).join('')}</div>
      <div data-typed hidden class="list sms-typed"></div>
      ${canRead ? (people.length ? '' : '<p class="muted small">مفيش رسايل من بنوك أو شركات في آخر 4 شهور. اكتب الاسم فوق زي ما بيظهر في الرسايل.</p>')
    : '<p class="muted small">عشان تشوف اللي بعتولك هنا، اسمح للتطبيق يقرا الرسايل. <button class="linkbtn" data-a="smsAllowRead">اسمح</button></p>'}`, root => {
      const box = root.querySelector('.sms-q'), list = root.querySelector('[data-all]'), typed = root.querySelector('[data-typed]');
      smsFilter(box, list, (q, n) => {
        list.hidden = !n;
        /* A name nobody on the list has exactly can still be added or stopped ahead of time. */
        const known = !q || smsPeople().some(s => senderKey(s.sender) === senderKey(q));
        typed.hidden = known;
        typed.innerHTML = known ? '' : `<div class="item person-row"><span class="grow"><span class="t">${raw(q)}</span><span class="s" style="display:block">${n ? 'مش من اللي فوق؟' : 'مش في رسايلك'}</span></span><span class="sms-btns">${smsBtns({ sender: q, state: 'new' })}</span></div>`;
      });
    });
  }
  /* After a tap the row changes in place, so several can be done in one go with the search kept. */
  function smsChanged(sender, text, ms) {
    toast(text, ms || 2500);
    const root = document.querySelector('#sheet-root'), list = root && root.querySelector('[data-all]');
    if (list) {
      const now = smsPeople().find(s => senderKey(s.sender) === senderKey(sender));
      const old = [...list.querySelectorAll('[data-s]')].find(b => senderKey(b.dataset.s) === senderKey(sender));
      if (now && old) old.closest('[data-find]').outerHTML = smsRow(now, true);
      else if (now) list.insertAdjacentHTML('afterbegin', smsRow(now, true));
      root.querySelector('.sms-q').dispatchEvent(new Event('input'));
    }
    render();
  }
  function watchSender(sender) {
    const s = String(sender || '').trim();
    if (!s) return toast('اكتب اسم الراسل');
    const n = Native.smsWatch(s);
    smsChanged(s, n > 0 ? `اتزود ✓ ولقيت ${n === 1 ? 'رسالة' : n + ' رسايل'} منه مستنية تأكيدك` : n < 0 ? 'اتزود ✓ هيتقرا من الرسايل الجاية' : 'اتزود ✓ كل رسايله هتتقرا', 4500);
  }

  V.settings = () => {
    const h = hh(), d = Store.device();
    /* Each setting is a folded row showing its current value; open only the one you need. */
    const r = remCfg();
    const sec = (id, ico, title, sub, body) => `<details class="set-sec" data-keep="set-${id}" ${S.open && S.open.has('set-' + id) ? 'open' : ''}><summary><span class="ico">${ico}</span><span class="grow"><b>${title}</b><small>${sub}</small></span><span class="chev" aria-hidden="true">‹</span></summary><div class="set-body">${body}</div></details>`;
    const themeName = { auto: 'زي الموبايل', light: 'فاتح', dark: 'غامق' }[d.theme || 'auto'];
    const lastB = d.lastBackup ? `آخر نسخة ${esc(dateLabel(Logic.ymd(new Date(d.lastBackup).getFullYear(), new Date(d.lastBackup).getMonth() + 1, new Date(d.lastBackup).getDate())))}` : 'لسه ما اتاخدتش نسخة';
    return `${topbar('الإعدادات', true)}
      <div class="set-list">
      ${(() => { const x = syncSection(); return x ? sec('sync', '☁️', 'المزامنة على النت', x.sub, x.body) : ''; })()}
      ${sec('lang', '🌐', 'اللغة', (window.I18N && I18N.lang === 'en') ? 'English' : 'عربي', `<div class="segs" role="radiogroup" aria-label="اللغة">${[['ar', 'عربي'], ['en', 'English']].map(([k, t]) => `<label><input type="radio" name="appLang" value="${k}" data-c="setLang" ${((window.I18N && I18N.lang) || 'ar') === k ? 'checked' : ''}><span data-raw>${t}</span></label>`).join('')}</div><p class="muted small">التقارير بتسألك على لغتها كل مرة تطلعها.</p>`)}
      ${sec('money', '💱', 'العملة وبداية الشهر', `${esc(h.currency || 'EGP')} · الشهر بيبدأ يوم ${h.startDay || 1}`, `<form data-f="saveHousehold" class="stack">
        <div class="two"><label class="f">العملة<select name="currency">${Object.entries(CURRENCIES).map(([k, v]) => `<option value="${k}" ${h.currency === k ? 'selected' : ''}>${k} (${v})</option>`).join('')}</select></label>
        <label class="f">شهرك بيبدأ يوم<select name="startDay">${Array.from({ length: 28 }, (_, i) => `<option ${(h.startDay || 1) === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label></div>
        <button class="btn block">احفظ</button></form>`)}
      ${sec('commit', '🔔', 'الالتزامات والمصاريف', h.commitOut ? 'مش بتتحسب من المصاريف' : 'بتتحسب من المصاريف', `<label class="check"><input type="checkbox" data-c="setCommitOut" ${h.commitOut ? '' : 'checked'}>احسب سداد الالتزامات من المصاريف</label>
        <p class="muted small" style="margin:6px 0 0">لو شلتها، الأقساط والاشتراكات والجمعيات مش هتظهر في المصاريف ولا في الميزانية والتقارير، بس فلوسها بتنزل من الحساب عادي وسجلها في صفحة الالتزامات.</p>`)}
      ${sec('theme', '🎨', 'الشكل', themeName, `<div class="segs" role="radiogroup" aria-label="الشكل">${[['auto', 'زي الموبايل'], ['light', 'فاتح'], ['dark', 'غامق']].map(([k, v]) => `<label><input type="radio" name="theme" value="${k}" data-c="setTheme" ${(d.theme || 'auto') === k ? 'checked' : ''}>${v}</label>`).join('')}</div>`)}
      ${sec('lock', '🔒', 'قفل التطبيق', d.pinHash ? 'مقفول برقم سري' : 'مفتوح', `<div class="stack"><div class="btnrow">${d.pinHash ? '<button class="btn ghost" data-a="setPin">غيّر الرقم</button><button class="btn danger" data-a="removePin">شيل القفل</button>' : '<button class="btn" data-a="setPin">اقفل برقم سري</button>'}</div>
        <p class="muted small" style="margin:0">الرقم السري بيقفل الشاشة بس، ومفيش طريقة نرجّعه لو نسيته غير مسح بيانات التطبيق.</p></div>`)}
      ${!Native ? '' : sec('rem', '🔔', 'التنبيهات', r.on ? `شغالة · ${esc(timeText(r.hour, r.minute))}` : 'مقفولة', remindersForm())}
      ${sec('backup', '💾', 'النسخ الاحتياطي', lastB, `<div class="stack"><p class="small muted" style="margin:0">${syncedOk() ? '☁️ بياناتك متزامنة على حسابك، فمش محتاج نسخة. النسخة هنا لو حبيت ملف تحتفظ بيه.' : 'بياناتك على الموبايل ده بس. لو مسحت التطبيق أو غيّرت الموبايل من غير نسخة، هتضيع.'}</p>
        <div class="btnrow"><button class="btn" data-a="exportBackup">💾 خد نسخة كاملة</button><button class="btn ghost" data-a="importFile">♻️ استرجع نسخة</button></div>
        <div class="btnrow"><button class="btn ghost" data-a="reportXlsx" data-scope="all">📊 كله في Excel</button><button class="btn ghost" data-a="reportPdf" data-scope="all">🖨️ كله PDF</button></div></div>`)}
      ${sec('wipe', '🗑️', 'مسح البيانات', 'من الموبايل ده', '<button class="btn danger block" data-a="wipe">امسح كل البيانات من الموبايل ده</button>')}
      </div>
      <p class="muted xs" style="text-align:center;margin-top:14px" data-a="voiceInfo">اظبطها · إصدار 5.20</p>`;
  };

  V.outings = () => {
    const list = Store.all('outing').sort((a, b) => Store.createdOf(b) - Store.createdOf(a));
    return `${topbar('خروجاتي', true, `<button class="iconbtn" data-a="newOuting" aria-label="خروجة جديدة">${svg('plus')}</button>`)}
      ${list.length ? `<div class="list">${list.map(o => {
        const c = computeOuting(o), others = (o.people || []).filter(p => p.id !== 'me');
        const payer = others.find(p => p.id === o.payer);
        /* With debts on, "still owes" comes from the debts themselves. */
        const owes = p => o.toDebts && o.debts && o.debts[p.id] ? debtRemaining(Store.get(o.debts[p.id]) || { amount: 0 }) > 0 : !p.paid;
        const unpaid = others.filter(owes);
        const status = !others.length ? 'لوحدك' : payer ? `اللي دفع: ${esc(payer.name)}` : unpaid.length ? `${unpaid.length} لسه ما دفعوش` : 'الكل دفع ✓';
        return `<button class="item" data-a="go" data-to="outing/${esc(o.id)}"><span class="ico">🍕</span><span class="grow"><span class="t" style="display:block">${raw(o.title)}</span><span class="s" style="display:block">${esc(dateLabel(o.date))} · ${status}</span></span><span class="amt">${money(c.total)}</span></button>`;
      }).join('')}</div>` : `<div class="card empty"><b>قسّم الحساب بالعدل</b>احكي اللي حصل بصوتك، أو اكتب البنود وحدد مين أكل إيه<br><button class="btn" data-a="voiceOuting">🎙️ احكيها بصوتك</button> <button class="btn ghost" data-a="newOuting">بإيدك</button></div>`}`;
  };

  V.outing = id => {
    const o = Store.get(id);
    if (!o) return `${topbar('الخروجة', true)}<div class="card empty">الخروجة دي اتمسحت</div>`;
    const c = computeOuting(o), people = o.people || [];
    const payer = people.some(p => p.id === o.payer) ? o.payer : 'me';
    const payerName = (people.find(p => p.id === payer) || {}).name || '';
    /* Each person's line: with debts on, it shows what's still owed and opens their debts page. */
    const debtOf = pid => { const d = o.toDebts && o.debts && o.debts[pid] ? Store.get(o.debts[pid]) : null; return d; };
    const personLine = p => {
      const share = c.shares[p.id] || 0;
      if (p.id === 'me') {
        const d = payer !== 'me' ? debtOf(payer) : null;
        const sub = payer === 'me' ? 'دفعت الحساب كله، ونصيبك في المصاريف' : d ? `عليك لـ ${esc(payerName)} · باقي ${money(debtRemaining(d))}` : o.accountId && Store.get(o.accountId) ? `اديت ${esc(payerName)} نصيبك من ${esc(Store.get(o.accountId).name)}` : `${esc(payerName)} دفع عنك، ونصيبك في المصاريف`;
        return `<div class="item"><span class="grow"><span class="t" style="display:block">أنا</span><span class="s" style="display:block">${sub}</span></span><span class="amt">${money(share)}</span></div>`;
      }
      if (payer === p.id) return `<div class="item"><span class="grow"><span class="t" style="display:block">${esc(p.name)}</span><span class="s" style="display:block">دفع الحساب كله ${money(c.total)}</span></span><span class="amt">${money(share)}</span></div>`;
      const d = payer === 'me' ? debtOf(p.id) : null;
      if (d) { const rem = debtRemaining(d); return `<button class="item" data-a="go" data-to="person/${esc(encodeURIComponent(personKey(d.person)))}"><span class="grow"><span class="t" style="display:block">${esc(p.name)}</span><span class="s" style="display:block">${rem ? `<span class="tag good">ليا</span> باقي عليه ${money(rem)}` : '<span class="tag good">✓ سدد</span>'}</span></span><span class="amt">${money(share)}</span></button>`; }
      if (payer !== 'me') return `<div class="item"><span class="grow"><span class="t" style="display:block">${esc(p.name)}</span><span class="s" style="display:block">بيحاسب ${esc(payerName)}</span></span><span class="amt">${money(share)}</span></div>`;
      return `<button class="item" data-a="outPaid" data-id="${esc(id)}" data-p="${esc(p.id)}" role="checkbox" aria-checked="${!!p.paid}"><span class="tick ${p.paid ? 'on' : ''}">✓</span><span class="grow"><span class="t" style="display:block">${esc(p.name)}</span><span class="s" style="display:block">${p.paid ? 'دفع' : 'لسه ما دفعش'}</span></span><span class="amt">${money(share)}</span></button>`;
    };
    return `${topbar({ html: raw(o.title) }, true, `<button class="iconbtn" data-a="shareOuting" data-id="${esc(id)}" aria-label="شارك">📤</button>`)}
      <div class="card pad stack">
        <div class="section-head"><h2>مين خرج؟</h2></div>
        <div class="people-pick">${people.map(p => `<span class="pp on">${esc(p.name)}${p.id !== 'me' ? ` <button data-a="outDelPerson" data-id="${esc(id)}" data-p="${esc(p.id)}" aria-label="شيل ${esc(p.name)}">✕</button>` : ''}</span>`).join('')}</div>
        <form class="shop-add" style="margin:0" data-f="outAddPerson" data-id="${esc(id)}"><input class="input" name="name" placeholder="اسم صاحبك" aria-label="اسم الشخص" autocomplete="off" required><button class="btn ghost">زوّد</button></form>
      </div>
      <div class="section"><div class="section-head"><h2>البنود</h2></div>
        ${(o.items || []).length ? `<div class="list">${o.items.map(it => `<div class="item" style="display:block"><div class="between"><span class="grow bold">${esc(it.name)} ${it.qty > 1 ? `<span class="muted num">×${esc(it.qty)}</span>` : ''}</span><span class="amt">${money(it.price * it.qty)}</span><button class="iconbtn" style="width:32px;height:32px;box-shadow:none;background:none" data-a="outDelItem" data-id="${esc(id)}" data-i="${esc(it.id)}" aria-label="احذف ${esc(it.name)}">✕</button></div>
          <div class="people-pick">${people.map(p => { const on = !(it.people && it.people.length) || it.people.includes(p.id); return `<button class="pp ${on ? 'on' : ''}" data-a="outToggle" data-id="${esc(id)}" data-i="${esc(it.id)}" data-p="${esc(p.id)}" aria-pressed="${on}">${esc(p.name)}</button>`; }).join('')}</div></div>`).join('')}</div>` : ''}
        <details class="more-opts" data-keep="out-add" style="margin-top:10px" ${!(o.items || []).length || (S.open && S.open.has('out-add')) ? 'open' : ''}><summary>＋ زوّد بند</summary>
        <form class="card pad stack" style="margin-top:8px" data-f="outAddItem" data-id="${esc(id)}">
          <label class="f">البند<input name="name" placeholder="بيتزا" autocomplete="off" required></label>
          <div class="two"><label class="f">العدد<input name="qty" inputmode="numeric" value="1"></label><label class="f">سعر الواحدة<input name="price" inputmode="decimal" placeholder="150" required></label></div>
          <button class="btn ghost block">زوّد البند</button>
        </form>
        </details>
      </div>
      <div class="section card pad stack">
        <div class="section-head"><h2>مين دفع الحساب؟</h2></div>
        <div class="people-pick" role="radiogroup" aria-label="مين دفع الحساب">${people.map(p => `<button class="pp ${payer === p.id ? 'on' : ''}" role="radio" aria-checked="${payer === p.id}" data-a="outPayer" data-id="${esc(id)}" data-p="${esc(p.id)}">${p.id === 'me' ? 'أنا' : esc(p.name)}</button>`).join('')}</div>
        ${people.length > 1 ? `<label class="check"><input type="checkbox" data-c="outDebts" data-id="${esc(id)}" ${o.toDebts ? 'checked' : ''}><span class="grow">سجّلها في الديون<span class="muted small" style="display:block;font-weight:500">${payer === 'me' ? 'نصيب كل واحد يتسجل ليك عنده (ليا)، ويتشال لما يسددهولك من صفحة الديون.' : `نصيبك ${money(c.shares.me || 0)} يتسجل عليك لـ ${esc(payerName)} (عليا).`}</span></span></label>` : ''}
        <label class="f" ${payer === 'me' || !o.toDebts || people.length < 2 ? '' : 'hidden'}>${payer === 'me' ? 'دفعت الحساب من' : `اديت ${esc(payerName)} نصيبك من`}<select data-add="account" data-c="outAcc" data-id="${esc(id)}"><option value="">من غير حساب</option>${accounts().map(a => `<option value="${esc(a.id)}" ${o.accountId === a.id || (o.accountId === undefined && o.txId && (Store.get(o.txId) || {}).accountId === a.id) ? 'selected' : ''}>${esc(accLabel(a))}</option>`).join('')}</select></label>
        <div class="two"><label class="f">خدمة %<input inputmode="decimal" data-c="outPct" data-field="servicePct" data-id="${esc(id)}" value="${esc(o.servicePct || 0)}"></label><label class="f">ضريبة %<input inputmode="decimal" data-c="outPct" data-field="taxPct" data-id="${esc(id)}" value="${esc(o.taxPct || 0)}"></label></div>
        <div><div class="billline"><span>البنود</span><span>${money(c.sub)}</span></div><div class="billline"><span>الخدمة</span><span>${money(c.service)}</span></div><div class="billline"><span>الضريبة</span><span>${money(c.tax)}</span></div><div class="billline total"><span>الإجمالي</span><span>${money(c.total)}</span></div></div>
      </div>
      <div class="section"><div class="section-head"><h2>كل واحد عليه كام</h2></div><div class="list">${people.map(personLine).join('')}</div></div>
      ${o.story ? `<details class="card pad" style="margin-top:12px"><summary class="bold">🎙️ اللي حكيته</summary><p class="small muted" style="margin:8px 0 0;line-height:1.8">${esc(o.story)}</p></details>` : ''}
      <div class="section btnrow"><button class="btn" data-a="shareOuting" data-id="${esc(id)}">ابعت الحساب لصحابك</button><button class="btn danger" data-a="delOuting" data-id="${esc(id)}">احذف</button></div>`;
  };

  /* ---------- onboarding ---------- */
  /* «يلا اظبط مصاريفك / ديونك…»: the delay carries on from when the app opened, so a redraw doesn't start it over. */
  const openedAt = Date.now();
  const slogan = () => `<span class="slog"><span>يلا اظبط</span><span class="rot" style="--t:${((openedAt - Date.now()) / 1000).toFixed(1)}s"><i>مصاريفك</i><i aria-hidden="true">ديونك</i><i aria-hidden="true">تحويشك</i><i aria-hidden="true">جمعياتك</i></span></span>`;

  /* First run: with an account or without, then the few basics. Someone with an account gets everything from it and skips them. */
  function viewWelcome() {
    const head = `<div class="welcome"><img src="icons/icon-192.png" alt=""><h1>اظبطها</h1>${slogan()}<p class="promise">.. وفلوسك تكفي الشهر</p></div>`;
    if (S.joining) return `${head}<div class="card pad wl-wait" role="status"><b>بنجيب بياناتك…</b><span class="muted small">ثواني وكل حاجة تبقى عندك</span></div>`;
    const canSync = syncE && syncE.ready(), inAcc = canSync && syncE.signedIn();
    if (canSync && !inAcc && !S.welcomeForm) return `${head}
      <section class="card pad wl-pick"><div class="wl-row"><span class="ico">☁️</span><span class="grow"><b>بحساب</b><small>بياناتك تتزامن على كل أجهزتك، وما تضيعش لو غيّرت الموبايل، وتربط ديونك مع صحابك</small></span></div>
        <button class="btn block" data-a="syncAuth" data-m="up">اعمل حساب جديد</button><button class="btn ghost block" data-a="syncAuth" data-m="in">عندي حساب، ادخل</button></section>
      <section class="card pad wl-pick"><div class="wl-row"><span class="ico">📱</span><span class="grow"><b>من غير حساب</b><small>بياناتك على الجهاز ده بس. وتقدر تعمل حساب في أي وقت</small></span></div>
        <button class="btn ghost block" data-a="welcomeLocal">كمّل من غير حساب</button></section>
      <button class="linkbtn wl-restore" data-a="importFile">عندك نسخة احتياطية؟ استرجعها</button>`;
    return `${head}
      <form class="card pad stack" data-f="createHousehold">
        <h2 class="wl-title">${inAcc ? 'حسابك جاهز ✓ فاضل خطوة' : 'فاضل خطوة واحدة'}</h2>
        <div class="two"><label class="f">العملة<select name="currency">${Object.entries(CURRENCIES).map(([k, v]) => `<option value="${k}">${k} (${v})</option>`).join('')}</select></label>
        <label class="f">شهرك بيبدأ يوم<select name="startDay">${Array.from({ length: 28 }, (_, i) => `<option>${i + 1}</option>`).join('')}</select></label></div>
        <label class="f">معاك كاش كام دلوقتي؟<input name="cash" inputmode="decimal" placeholder="0"></label>
        <label class="f">ميزانية الشهر (اختياري)<input name="budget" inputmode="decimal" placeholder="0"></label>
        <button class="btn block">يلا نبدأ</button>
        ${canSync && !inAcc ? '<button type="button" class="linkbtn" data-a="welcomeBack">رجوع</button>' : ''}
      </form>`;
  }

  function createHousehold({ currency, startDay, budget, cash }) {
    Store.putMany([
      { id: 'household', type: 'household', currency, startDay: Number(startDay) || 1, monthlyBudget: budget || 0 },
      ...DEFAULT_CATS.map(c => ({ ...c })), ...INCOME_CATS.map(c => ({ ...c })),
      { type: 'account', kind: 'cash', name: 'الكاش', opening: cash || 0, order: 0 }
    ]);
  }

  /* ---------- transaction sheet ---------- */
  function txSheet(rec) {
    const t = rec || {};
    const editing = !!t.id;
    const kind = t.kind || 'expense';
    const catGrid = (k, selected) => `<div class="catgrid" data-kinds="${k}">${cats(k).map(c => `<label><input type="radio" name="cat_${k}" value="${esc(c.id)}" ${selected === c.id ? 'checked' : ''}><span>${esc(c.emoji)}</span><span>${esc(c.name)}</span></label>`).join('')}<button type="button" class="catadd" data-a="addCatInline" data-kind="${k}"><span>＋</span><span>بند جديد</span></button></div>
      <div class="newcat" data-newcat-for="${k}" hidden><input class="input" data-newcat placeholder="اسم البند الجديد" aria-label="اسم البند الجديد" autocomplete="off"><button type="button" class="btn sm" data-a="saveCatInline" data-kind="${k}">زوّد</button></div>`;
    const accOpts = (sel, none) => `${none ? `<option value="">${none}</option>` : ''}${accounts().map(a => `<option value="${esc(a.id)}" ${sel === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}`;
    const tpls = editing ? [] : Store.all('template');
    const body = `<form data-f="saveTx" data-id="${esc(t.id || '')}" data-sms="${esc(t.smsId || '')}" data-shop="${esc((t.shopIds || []).join(','))}" data-photo="${esc(t.photoId || '')}">
      ${editing && t.kind !== 'income' && t.kind !== 'expense' ? ''
        : `<div class="alt-kinds" data-kinds="expense,income"><button type="button" class="alt-kind" data-a="txToDebt"><i>🤝</i>دين</button><button type="button" class="alt-kind" data-a="txToRepay"><i>✅</i>سداد دين</button><button type="button" class="alt-kind" data-a="txToAmana" data-mode="new"><i>🔐</i>أمانة</button><button type="button" class="alt-kind" data-a="txToAmana" data-mode="back"><i>↩️</i>رجوع أمانة</button><button type="button" class="alt-kind" data-a="txToCommit"><i>🧾</i>التزام</button></div>`}
      ${tpls.length ? `<div class="chips" style="margin:0" aria-label="المفضلة">${tpls.map(x => `<button type="button" class="chip" data-a="useTpl" data-id="${esc(x.id)}">⭐ ${esc(x.name)}</button>`).join('')}</div>` : ''}
      ${editing ? '' : `<div class="smart"><textarea id="smartText" rows="1" placeholder='دفعت مية بنزين، أو الصق رسالة البنك' aria-label="سجّل بجملة أو الصق رسالة البنك"></textarea><button type="button" class="iconbtn" id="micBtn" data-a="voice" aria-label="سجّل بصوتك">🎙</button></div>`}
      <div class="segs" role="radiogroup" aria-label="النوع">${[['expense', 'مصروف'], ['income', 'دخل'], ['transfer', 'تحويل']].map(([k, v]) => `<label><input type="radio" name="kind" value="${k}" ${kind === k ? 'checked' : ''}>${v}</label>`).join('')}</div>
      <div class="amount-wrap"><input class="amount-input num" name="amount" inputmode="decimal" placeholder="0" aria-label="المبلغ" value="${esc(inputAmount(t.amount))}" autocomplete="off"><div class="muted small">${esc(sym())}</div></div>
      <div data-kinds="expense,income">
        <label class="f">الحساب<select name="account" data-add="account">${accOpts(t.accountId === undefined ? (accounts()[0] || {}).id : t.accountId, 'من غير حساب')}</select></label>
      </div>
      <div class="two" data-kinds="transfer">
        <label class="f">من<select name="fromAcc" data-add="account">${accOpts(t.accountId)}</select></label>
        <label class="f">إلى<select name="toAcc" data-add="account">${accOpts(t.toAccountId)}</select></label>
      </div>
      ${catGrid('expense', kind === 'expense' ? t.catId : '')}
      ${catGrid('income', kind === 'income' ? t.catId : '')}
      <label class="f">التاريخ<input type="date" name="date" value="${esc(t.date || today())}" required></label>
      <label class="f">ملاحظة<input name="note" value="${esc(t.note || '')}" autocomplete="off"></label>
      <p class="limit-msg" data-limit role="status"></p>
      <details class="more-opts" ${t.photoId ? 'open' : ''}><summary>خيارات أكتر<span class="muted xs">${editing ? 'صورة' : 'صورة، مفضلة، تكرار'}</span></summary>
        <div class="stack" style="padding-top:10px">
        <div class="photo-row" id="photoRow">${photoRow(t.photoId ? (Store.get(t.photoId) || {}).data : '')}</div>
        ${editing ? '' : `<div data-kinds="expense,income"><label class="check"><input type="checkbox" name="saveTpl">⭐ احفظها في المفضلة</label></div>
          <label class="check"><input type="checkbox" name="repeat">🔁 كررها كل شهر</label>
`}
        </div></details>
      <div class="sticky-save"><button class="btn block" data-save>${editing ? 'احفظ التعديل' : 'سجّل'}</button></div>
      ${editing ? `<div class="btnrow"><button type="button" class="btn ghost" data-a="dupTx" data-id="${esc(t.id)}">كرر العملية</button><button type="button" class="btn danger" data-a="delTx" data-id="${esc(t.id)}">احذف</button></div>` : ''}
    </form>`;
    openSheet(editing ? 'تعديل العملية' : 'عملية جديدة', body, root => {
      const form = root.querySelector('form');
      form.dataset.source = t.source || 'manual';
      const applyKind = () => {
        const k = form.elements.kind.value;
        form.querySelectorAll('[data-kinds]').forEach(el => { el.hidden = !el.dataset.kinds.split(',').includes(k); });
      };
      /* Shows the balance limit while typing, for anything that takes money out of an account. */
      const paintLimit = () => {
        const k = form.elements.kind.value;
        const acc = k === 'expense' ? form.elements.account.value : k === 'transfer' ? form.elements.fromAcc.value : '';
        const amount = minorOf(form.elements.amount.value) || 0;
        const unchanged = t.id && t.kind === k && (t.accountId || '') === acc && amount <= t.amount;
        const max = acc ? spendable(acc, t.id) : null;
        form.elements.amount.dataset.max = max === null || unchanged ? '' : max;
        const err = acc && !unchanged ? noFunds(acc, amount, t.id) : null;
        form.querySelector('[data-limit]').textContent = err || '';
        form.querySelector('[data-save]').disabled = !!err;
      };
      form._paintLimit = paintLimit;
      /* Enter in the new-category box adds the category instead of saving the whole expense. */
      form.addEventListener('keydown', e => {
        if (e.key === 'Enter' && e.target.dataset && e.target.dataset.newcat !== undefined) {
          e.preventDefault();
          e.target.parentElement.querySelector('[data-a="saveCatInline"]').click();
        }
      });
      form.addEventListener('input', paintLimit);
      form.addEventListener('change', e => { if (e.target.name === 'kind') applyKind(); paintLimit(); });
      applyKind();
      paintLimit();
      const box = root.querySelector('#smartText');
      if (box) {
        let timer;
        box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => applyParsed(form, box.value), 220); });
        form.addEventListener('voice-result', e => { box.value = e.detail; applyParsed(form, e.detail, 'voice'); });
      }
    });
  }

  function photoRow(data) {
    return data
      ? `<button type="button" class="photo-thumb" data-a="viewPhoto" aria-label="كبّر الصورة"><img src="${esc(data)}" alt="صورة الإيصال"></button><button type="button" class="btn sm ghost" data-a="pickPhoto">غيّر</button><button type="button" class="btn sm danger" data-a="removePhoto">شيل</button>`
      : '<button type="button" class="btn sm ghost" data-a="pickPhoto">📎 صورة الإيصال</button>';
  }

  /* Photos stay small so they fit in the database and in backup files. */
  async function shrinkPhoto(file) {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return c.toDataURL('image/jpeg', 0.65);
  }

  function fillFromTemplate(form, x) {
    const k = form.querySelector(`input[name="kind"][value="${x.kind}"]`);
    if (k) { k.checked = true; k.dispatchEvent(new Event('change', { bubbles: true })); }
    form.elements.amount.value = inputAmount(x.amount);
    const cr = form.querySelector(`input[name="cat_${x.kind}"][value="${CSS.escape(x.catId || '')}"]`);
    if (cr) cr.checked = true;
    form.elements.account.value = x.accountId && Store.get(x.accountId) ? x.accountId : '';
    form.elements.account.dispatchEvent(new Event('change', { bubbles: true }));
    form.elements.note.value = x.note || '';
    if (form._paintLimit) form._paintLimit();
  }

  /* Income runs first so a salary can cover a bill due the same day. An expense the account can't cover waits for the next time the app opens. */
  function runRecurring() {
    let posted = 0;
    const waiting = [];
    /* Income first, then transfers, then expenses, so money that arrives can be moved and spent the same day. */
    const rank = k => k === 'income' ? 0 : k === 'transfer' ? 1 : 2;
    const rules = Store.all('recurring').sort((a, b) => rank(a.kind) - rank(b.kind));
    rules.forEach(r => {
      /* Rules set to wait for the user show up on the home page instead of posting by themselves. */
      if (r.confirm) return;
      const { dates, nextDate } = recurringDue(r);
      if (!dates.length) return;
      const transfer = r.kind === 'transfer';
      /* A transfer whose account was deleted can't run; it waits until it's fixed. */
      if (transfer && (!Store.get(r.accountId) || !Store.get(r.toAccountId))) { waiting.push(recurringName(r)); return; }
      let next = nextDate;
      for (const date of dates) {
        if ((r.kind === 'expense' || transfer) && noFunds(r.accountId, r.amount)) {
          next = date;
          waiting.push(recurringName(r));
          break;
        }
        /* The same id on every device: if two phones post this month's bill before syncing, it's still one record. */
        Store.put(transfer
          ? { id: `tx_rec_${r.id}_${date}`, type: 'tx', kind: 'transfer', amount: r.amount, catId: null, accountId: r.accountId, toAccountId: r.toAccountId, date, note: r.note || '', source: 'recurring', recurringId: r.id, auto: true }
          : { id: `tx_rec_${r.id}_${date}`, type: 'tx', kind: r.kind, amount: r.amount, catId: r.catId, accountId: r.accountId || null, date, note: r.note || '', source: 'recurring', recurringId: r.id, auto: true });
        posted++;
      }
      if (next && next !== r.nextDate) Store.put({ ...r, nextDate: next, nextMonth: next.slice(0, 7) });
    });
    const plan = runFundPlan();
    if (plan.waiting) waiting.push('توزيع التحويش');
    if (waiting.length) toast(`مفيش فلوس كفاية لـ ${waiting.join('، ')}، فما اتسجلتش`, 4500);
    else if (posted || plan.posted) toast([posted ? `اتسجل ${posted} عملية متكررة` : '', plan.posted ? `اتوزع ${moneyText(plan.posted)} على الصناديق` : ''].filter(Boolean).join(' · '), 3500);
    return posted;
  }

  /* Rules waiting for the user's OK, each with the first date still due. */
  const recurringWaiting = () => Store.all('recurring').filter(r => r.confirm).map(r => ({ r, dates: recurringDue(r).dates })).filter(x => x.dates.length);

  /* Confirming one month of a recurring rule: amount, account and date can be changed for this time only. */
  function recurringConfirmSheet(r) {
    const due = recurringDue(r).dates;
    if (!due.length) return toast('مفيش حاجة مستنية');
    const date = due[0], tr = r.kind === 'transfer';
    const opts = (sel, none) => `${none ? '<option value="">من غير حساب</option>' : ''}${accounts().map(a => `<option value="${esc(a.id)}" ${sel === a.id ? 'selected' : ''}>${esc(accLabel(a))}</option>`).join('')}`;
    openSheet(recurringName(r), `<form data-f="confirmRecurring" data-id="${esc(r.id)}" data-due="${esc(date)}">
      <div class="muted small">ميعادها ${esc(dateLabel(date))}${due.length > 1 ? ` · ومستني كمان ${due.length - 1} ${due.length === 2 ? 'مرة' : 'مرات'} بعدها` : ''}</div>
      <label class="f">المبلغ<input name="amount" inputmode="decimal" value="${esc(inputAmount(r.amount))}" required autocomplete="off"></label>
      <p class="limit-msg" data-limit role="status"></p>
      ${tr ? `<div class="two"><label class="f">من<select name="accountId" data-add="account">${opts(r.accountId)}</select></label><label class="f">إلى<select name="toAccountId" data-add="account">${opts(r.toAccountId)}</select></label></div>`
        : `<label class="f">${r.kind === 'income' ? 'دخلت حساب' : 'من حساب'}<select name="accountId" data-add="account">${opts(r.accountId, true)}</select></label>`}
      <label class="f">التاريخ<input type="date" name="date" value="${esc(date)}" max="${today()}" required></label>
      <p class="muted small">التغيير هنا للمرة دي بس.</p>
      <button class="btn block" data-save>سجّلها</button>
      <button type="button" class="btn ghost block" data-a="skipRecurring" data-id="${esc(r.id)}">فوّت المرة دي</button></form>`, root => {
      const form = root.querySelector('form');
      const paint = () => {
        const amount = minorOf(form.elements.amount.value) || 0;
        const err = r.kind !== 'income' && amount ? noFunds(form.elements.accountId.value, amount) : null;
        form.querySelector('[data-limit]').textContent = err || '';
        form.querySelector('[data-save]').disabled = !!err || !amount;
      };
      form.addEventListener('input', paint);
      form.addEventListener('change', paint);
      paint();
    });
  }

  /* ---------- schedules: every month (default), chosen weekdays, or every few days ---------- */
  const WDAYS = ['الحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
  const countWord = (n, one, two, many) => n === 1 ? one : n === 2 ? two : `${n} ${many}`;
  /** "كل شهر يوم 5", "كل أسبوع: الحد والأربع", "كل 3 أيام". */
  function schedText(x) {
    const s = Logic.schedOf(x);
    if (s.freq === 'days') return 'كل ' + countWord(s.every, 'يوم', 'يومين', 'أيام');
    if (s.freq === 'week') {
      const names = [6, 0, 1, 2, 3, 4, 5].filter(d => s.wdays.includes(d)).map(d => WDAYS[d]);
      if (names.length === 7 && s.every === 1) return 'كل يوم';
      return `كل ${countWord(s.every, 'أسبوع', 'أسبوعين', 'أسابيع')}: ${names.join(' و')}`;
    }
    return `كل ${countWord(s.every, 'شهر', 'شهرين', 'شهور')} يوم ${s.day}`;
  }
  /**
   * The "how often" part of a form. `dayName` is the form's day-of-month field. With `startMonth` the form has its
   * own start-month field, so the start date only shows for weekly and every-few-days schedules.
   */
  function schedFields(x, dayName, startMonth) {
    const s = Logic.schedOf(x);
    const n = v => esc(v || '');
    return `<div class="sched">
      <div class="segs" role="radiogroup" aria-label="بتتكرر إمتى">${[['month', 'كل شهر'], ['week', 'أيام في الأسبوع'], ['days', 'كل كام يوم']].map(([k, t]) => `<label><input type="radio" name="freq" value="${k}" ${s.freq === k ? 'checked' : ''}>${t}</label>`).join('')}</div>
      <div class="two" data-freq="month"><label class="f">يوم كام في الشهر<input name="${dayName}" inputmode="numeric" data-nocalc value="${n(x[dayName])}" placeholder="1 – 31"></label><label class="f">كل كام شهر<input name="everyM" inputmode="numeric" data-nocalc value="${s.freq === 'month' ? s.every : 1}"></label></div>
      <div data-freq="week"><div class="wdays" role="group" aria-label="أيام الأسبوع">${[6, 0, 1, 2, 3, 4, 5].map(d => `<label><input type="checkbox" name="wd" value="${d}" ${s.freq === 'week' && s.wdays.includes(d) ? 'checked' : ''}><span>${WDAYS[d]}</span></label>`).join('')}</div>
        <label class="f">كل كام أسبوع<input name="everyW" inputmode="numeric" data-nocalc value="${s.freq === 'week' ? s.every : 1}"></label></div>
      <label class="f" data-freq="days">كل كام يوم<input name="everyD" inputmode="numeric" data-nocalc value="${s.freq === 'days' ? s.every : ''}" placeholder="مثلاً 10"></label>
      <label class="f" data-anchor>يبدأ من<input type="date" name="anchor" value="${n(x.anchor || x.startDate || today())}"></label>
      <p class="muted small" data-sched-preview style="margin:0"></p></div>`;
  }
  /** Reads the schedule from a form: { sched } or { err }. */
  function readSched(form, dayName, startMonthValue) {
    const v = name => Parse.digits((form.elements[name] || {}).value || '').trim();
    const freq = (form.querySelector('input[name="freq"]:checked') || {}).value || 'month';
    const anchor = form.elements.anchor ? form.elements.anchor.value : '';
    if (freq === 'week') {
      const wdays = [...form.querySelectorAll('input[name="wd"]:checked')].map(i => Number(i.value));
      if (!wdays.length) return { err: 'اختار يوم واحد على الأقل في الأسبوع' };
      const every = Number(v('everyW')) || 1;
      if (every < 1 || every > 52) return { err: 'كل كام أسبوع: من 1 لـ 52' };
      return { sched: { freq, every, wdays, anchor: anchor || today() } };
    }
    if (freq === 'days') {
      const every = Number(v('everyD'));
      if (!(every >= 1 && every <= 365)) return { err: 'اكتب كل كام يوم (من 1 لـ 365)' };
      return { sched: { freq, every, wdays: [], anchor: anchor || today() } };
    }
    const day = Number(v(dayName)), every = Number(v('everyM')) || 1;
    if (!(day >= 1 && day <= 31)) return { err: 'اليوم في الشهر من 1 لـ 31' };
    if (every < 1 || every > 24) return { err: 'كل كام شهر: من 1 لـ 24' };
    const start = startMonthValue ? startMonthValue + '-01' : (anchor || today());
    return { sched: { freq: 'month', every, wdays: [], anchor: every > 1 ? start : null }, day };
  }
  /* Shows the fields for the chosen rhythm and the next few dates it lands on. */
  function attachSched(form, dayName, startMonthName) {
    const paint = () => {
      const freq = (form.querySelector('input[name="freq"]:checked') || {}).value || 'month';
      form.querySelectorAll('[data-freq]').forEach(el => { el.hidden = el.dataset.freq !== freq; });
      const everyM = Number(Parse.digits(form.elements.everyM.value)) || 1;
      form.querySelector('[data-anchor]').hidden = startMonthName ? freq === 'month' : (freq === 'month' && everyM === 1);
      if (startMonthName) form.querySelectorAll('[data-startmonth]').forEach(el => { el.hidden = freq !== 'month'; });
      const r = readSched(form, dayName, startMonthName ? form.elements[startMonthName].value : '');
      let text = '';
      if (r.sched) {
        const s = Logic.schedOf({ ...r.sched, day: r.day });
        const from = s.anchor && s.anchor > today() ? s.anchor : today();
        const dates = [];
        for (let d = Logic.nextOn(s, from); d && dates.length < 3; d = Logic.afterOn(s, d)) dates.push(d);
        text = `${schedText({ ...r.sched, day: r.day })} · الجاية: ${dates.map(d => dateLabel(d)).join('، ')}`;
      }
      form.querySelector('[data-sched-preview]').textContent = text || r.err || '';
    };
    form.addEventListener('input', paint);
    form.addEventListener('change', paint);
    paint();
  }
  /* The next date a recurring rule will post (or ask), and what to store after one date is done. */
  const recurringNext = r => r.nextDate || (Logic.isPlainMonthly(r) && r.nextMonth ? dayInMonth(r.nextMonth, r.day) : Logic.nextOn(Logic.schedOf(r), today()));
  const afterRecurring = (r, date) => { const d = Logic.afterOn(Logic.schedOf(r), date); return { nextDate: d, nextMonth: d ? d.slice(0, 7) : null }; };

  const recurringName = r => r.note || (r.kind === 'transfer' ? `تحويل من ${(Store.get(r.accountId) || {}).name || 'حساب محذوف'} لـ ${(Store.get(r.toAccountId) || {}).name || 'حساب محذوف'}` : catOf(r.catId).name);

  function recurringSheet(r) {
    r = r || {};
    const kind = r.kind || 'expense';
    const opts = sel => accounts().map(a => `<option value="${esc(a.id)}" ${sel === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
    openSheet(r.id ? 'تعديل العملية المتكررة' : 'عملية متكررة', `<form data-f="saveRecurring" data-id="${esc(r.id || '')}">
      <div class="segs">${[['expense', 'مصروف'], ['income', 'دخل'], ['transfer', 'تحويل']].map(([k, t]) => `<label><input type="radio" name="kind" value="${k}" ${kind === k ? 'checked' : ''}>${t}</label>`).join('')}</div>
      <label class="f">المبلغ<input name="amount" inputmode="decimal" value="${esc(inputAmount(r.amount))}" required></label>
      ${schedFields(r, 'day')}
      <div data-kinds="expense,income"><label class="f">البند<select name="catId" data-add="cat">${cats().map(c => `<option value="${esc(c.id)}" ${r.catId === c.id ? 'selected' : ''}>${esc(c.emoji)} ${esc(c.name)}</option>`).join('')}</select></label>
      <label class="f">الحساب<select name="accountId" data-add="account"><option value="">من غير حساب</option>${opts(r.accountId)}</select></label></div>
      <div class="two" data-kinds="transfer"><label class="f">من<select name="fromAcc" data-add="account">${opts(r.accountId || (accounts()[0] || {}).id)}</select></label>
      <label class="f">إلى<select name="toAcc" data-add="account">${opts(r.toAccountId || (accounts()[1] || {}).id)}</select></label></div>
      <label class="f">الاسم<input name="note" value="${esc(r.note)}" placeholder="المرتب" data-ph-transfer="تحويل التحويش" data-ph="المرتب"></label>
      <div class="segs" role="radiogroup" aria-label="إزاي تتسجل">${[['auto', 'تتسجل لوحدها'], ['confirm', 'تستنى تأكيدي']].map(([k, t]) => `<label><input type="radio" name="mode" value="${k}" ${(r.confirm ? 'confirm' : 'auto') === k ? 'checked' : ''}>${t}</label>`).join('')}</div>
      <p class="muted small" data-mode-hint></p>
      <button class="btn block">احفظ</button>
      ${r.id ? `<button type="button" class="btn danger block" data-a="delRecord" data-id="${esc(r.id)}" data-msg="توقف التكرار؟ العمليات اللي اتسجلت هتفضل.">وقّف التكرار</button>` : ''}</form>`, root => {
      const form = root.querySelector('form');
      const apply = () => {
        const k = form.elements.kind.value;
        form.querySelectorAll('[data-kinds]').forEach(el => { el.hidden = !el.dataset.kinds.split(',').includes(k); });
        form.elements.note.placeholder = k === 'transfer' ? form.elements.note.dataset.phTransfer : form.elements.note.dataset.ph;
        const confirm = form.querySelector('input[name="mode"]:checked').value === 'confirm';
        form.querySelector('[data-mode-hint]').textContent = confirm
          ? 'في ميعادها هيجيلك إشعار، وتظهرلك في الرئيسية تأكدها أو تغيّر مبلغها أو تفوّتها.'
          : 'هتتسجل لوحدها أول ما تفتح التطبيق في ميعادها أو بعده، وهيجيلك إشعار يومها. ' + (k === 'income' ? '' : 'ولو الحساب مفيهوش فلوس كفاية، بتستنى لحد ما يبقى فيه.');
      };
      form.addEventListener('change', e => { if (e.target.name === 'kind' || e.target.name === 'mode') apply(); });
      apply();
      attachSched(form, 'day');
    });
  }

  function filterSheet() {
    const f = S.filter;
    openSheet('فلتر العمليات', `<form data-f="saveFilter">
      <label class="f">النوع<select name="kind"><option value="">الكل</option>${[['expense', 'مصروف'], ['income', 'دخل'], ['transfer', 'تحويل'], ['debt', 'ديون']].map(([k, v]) => `<option value="${k}" ${f.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="f">الحساب<select name="account"><option value="">كل الحسابات</option>${accounts().map(a => `<option value="${esc(a.id)}" ${f.account === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
      <div class="two"><label class="f">من مبلغ<input name="min" inputmode="decimal" value="${esc(inputAmount(f.min))}"></label><label class="f">لحد مبلغ<input name="max" inputmode="decimal" value="${esc(inputAmount(f.max))}"></label></div>
      <label class="check"><input type="checkbox" name="all" ${f.all ? 'checked' : ''}>دوّر في كل الشهور</label>
      <div class="btnrow"><button type="button" class="btn ghost" data-a="clearFilter">امسح الفلتر</button><button class="btn">طبّق</button></div></form>`);
  }

  /* ---------- PIN lock: a screen lock, not encryption ---------- */
  async function hashPin(pin, salt) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pin));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  let lockEl = null;
  function showLock() {
    const d = Store.device();
    if (!d.pinHash || lockEl) return;
    let entry = '', fails = 0, blockedUntil = 0;
    const o = document.createElement('div');
    o.className = 'lock';
    o.innerHTML = `<h1>اظبطها</h1><p class="muted" id="lockMsg" role="status">اكتب الرقم السري</p><div class="lock-dots" aria-hidden="true"></div>
      <div class="lock-keys" dir="ltr">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map(k => k === '' ? '<span></span>' : `<button type="button" data-k="${k}" aria-label="${k === '⌫' ? 'امسح رقم' : k}">${k}</button>`).join('')}</div>`;
    const dots = o.querySelector('.lock-dots'), msg = o.querySelector('#lockMsg');
    const paint = () => { dots.innerHTML = Array.from({ length: d.pinLen || 4 }, (_, i) => `<i class="${i < entry.length ? 'on' : ''}"></i>`).join(''); };
    o.addEventListener('click', async e => {
      const b = e.target.closest('[data-k]');
      if (!b) return;
      if (Date.now() < blockedUntil) { msg.textContent = `استنى ${Math.ceil((blockedUntil - Date.now()) / 1000)} ثانية`; return; }
      if (b.dataset.k === '⌫') entry = entry.slice(0, -1);
      else if (entry.length < (d.pinLen || 4)) entry += b.dataset.k;
      paint();
      if (entry.length === (d.pinLen || 4)) {
        if (await hashPin(entry, d.pinSalt) === d.pinHash) { o.remove(); lockEl = null; document.removeEventListener('keydown', keys, true); return; }
        entry = '';
        fails++;
        if (fails >= 5) { fails = 0; blockedUntil = Date.now() + 30000; msg.textContent = 'محاولات كتير. استنى 30 ثانية'; }
        else msg.textContent = 'الرقم غلط، جرّب تاني';
        paint();
      }
    });
    /* On a computer the number keys and Backspace type the PIN too. */
    const keys = e => {
      if (lockEl !== o) return;
      const k = e.key === 'Backspace' ? '⌫' : /^[0-9٠-٩]$/.test(e.key) ? String('٠١٢٣٤٥٦٧٨٩'.indexOf(e.key) >= 0 ? '٠١٢٣٤٥٦٧٨٩'.indexOf(e.key) : e.key) : null;
      if (k === null) return;
      e.preventDefault(); e.stopPropagation();
      const b = o.querySelector(`[data-k="${k}"]`);
      if (b) b.click();
    };
    document.addEventListener('keydown', keys, true);
    paint();
    document.body.appendChild(o);
    lockEl = o;
  }
  function pauseApp() { S.pausedAt = Date.now(); }
  function resumeApp() {
    if (!window.__ready) return;
    if (S.pausedAt && Date.now() - S.pausedAt > 60000) showLock();
    S.pausedAt = 0;
    if (Store.household()) runRecurring();
    scanSms();
    if (!sheetOpen && !calcEl) render();
    quickAdd();
    if (syncE) syncE.schedule(300);
  }
  function quickAdd() {
    if (Native && Native.consumeQuickAdd && Native.consumeQuickAdd() && Store.household()) txSheet();
    /* A message shared from another app waits with the bank ones; show it straight away. */
    if (Native && Native.consumeShared && Native.consumeShared() && Store.household()) { if (sheetOpen) closeSheet(); setTimeout(() => { render(); A.smsInbox(); }, 50); }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseApp(); else if (S.pausedAt) { if (Date.now() - S.pausedAt > 60000) showLock(); } });

  function applyParsed(form, text, source) {
    const r = Parse.parseEntry(text, cats(), today());
    if (r.amount) form.elements.amount.value = inputAmount(r.amount);
    const kindRadio = form.querySelector(`input[name="kind"][value="${r.kind}"]`);
    if (kindRadio && !kindRadio.checked) { kindRadio.checked = true; kindRadio.dispatchEvent(new Event('change', { bubbles: true })); }
    if (r.catId) {
      const cr = form.querySelector(`input[name="cat_${r.kind}"][value="${CSS.escape(r.catId)}"]`);
      if (cr) cr.checked = true;
    }
    /* The parser only fills the note when ملاحظة was said. A note it filled earlier is cleared if that word goes away,
       but a note the user typed by hand is left alone. */
    if (r.note) { form.elements.note.value = r.note; form._noteAuto = true; }
    else if (form._noteAuto) { form.elements.note.value = ''; form._noteAuto = false; }
    if (r.date) form.elements.date.value = r.date;
    form.dataset.source = source || (r.source === 'sms' ? 'sms' : 'manual');
    if (form._paintLimit) form._paintLimit();
  }

  function budgetAlert(t) {
    if (!isSpend(t)) return;
    const p = periodOf(t.date, hh().startDay);
    if (!inPeriod(today(), p)) return;
    const exp = allTx().filter(x => isSpend(x) && inPeriod(x.date, p));
    const c = catOf(t.catId);
    if (c.budget) {
      const u = sum(exp.filter(x => x.catId === t.catId), x => x.amount);
      if (u >= c.budget) return toast(`⚠ عدّيت ميزانية ${c.name}`, 3500);
      if (u >= c.budget * .8) return toast(`⏰ وصلت ${Math.round(u / c.budget * 100)}% من ميزانية ${c.name}`, 3500);
    }
    const b = Number(hh().monthlyBudget) || 0;
    if (b) {
      const u = sum(exp, x => x.amount);
      if (u >= b) return toast('⚠ عدّيت ميزانية الشهر', 3500);
      if (u >= b * .8) return toast(`⏰ وصلت ${Math.round(u / b * 100)}% من ميزانية الشهر`, 3500);
    }
    toast('اتسجل ✓');
  }

  /* A number field also accepts a typed sum such as 100+50. */
  const minorOf = v => {
    const s = Parse.digits(String(v || '').trim());
    if (!Calc.isExpression(s)) return Parse.amountToMinor(s);
    const r = Calc.evaluate(s);
    return r === null || r < 0 ? null : Math.round(r * 100);
  };

  /* ---------- simple record sheets ---------- */
  function accountSheet(a) {
    a = a || {};
    /* Show what the account holds now, not the starting balance it was created with. */
    const current = a.id ? balanceOf(a.id) : 0;
    const openingShown = isLiability(a.kind) ? -current : current;
    openSheet(a.id ? 'تعديل الحساب' : 'حساب جديد', `<form data-f="saveAccount" data-id="${esc(a.id || '')}">
      <label class="f">الاسم<input name="name" value="${esc(a.name)}" required placeholder="بنك مصر"></label>
      <label class="f">النوع<select name="kind" data-add="accKind">${Object.entries({ ...ACC_KINDS, ...Object.fromEntries((hh().accKinds || []).map(n => ['u:' + n, ['💼', n]])), ...(OLD_KINDS[a.kind] || String(a.kind).startsWith('u:') ? { [a.kind]: kindInfo(a.kind) } : {}) }).map(([k, v]) => `<option value="${k}" ${a.kind === k ? 'selected' : ''}>${v[0]} ${v[1]}</option>`).join('')}</select></label>
      <label class="f">${a.id ? 'الرصيد دلوقتي' : 'الرصيد'}<input name="opening" inputmode="decimal" value="${esc(inputAmount(openingShown))}" placeholder="0"></label>
      ${a.id ? '<p class="muted small">لو غيّرته، الرصيد بيتظبط على الرقم ده من غير ما العمليات المسجلة تتغير.</p>' : ''}
      <button class="btn block">احفظ</button>
      ${a.id ? `<button type="button" class="btn danger block" data-a="delRecord" data-id="${esc(a.id)}" data-msg="تحذف الحساب؟ العمليات هتفضل بس من غير حساب.">احذف</button>` : ''}</form>`);
  }
  /* One turn field of a gameya; with two or more shares each gets a ✕. */
  /* «نفر ونص», «ربع نفر», «نفرين»: how many shares, in words. */
  const FRAC = { 0.25: 'ربع', 0.5: 'نص', 0.75: 'تلت أرباع' };
  const sharesTxt = n => {
    const w = Math.floor(n + 1e-9), f = Math.round((n - w) * 100) / 100;
    const wt = w === 1 ? 'نفر' : w === 2 ? 'نفرين' : w ? `${w} أنفار` : '';
    return !w ? `${FRAC[f] || f} نفر` : !f ? (w === 1 ? 'نفر واحد' : wt) : `${wt} و${FRAC[f] || f}`;
  };
  const partTxt = p => p === 1 ? '' : FRAC[p] ? `${FRAC[p]} نفر` : `${p} نفر`;
  const turnField = t => `<div class="turn-row"><input class="input" name="turn" inputmode="numeric" data-nocalc value="${esc((t && t.turn) || '')}" placeholder="مثلاً 3" aria-label="رقم الدور"><select class="input turn-part" name="part" aria-label="قد إيه من النفر">${[[1, 'نفر كامل'], [0.5, 'نص نفر'], [0.25, 'ربع نفر'], [0.75, 'تلت أرباع']].map(([v, l]) => `<option value="${v}" ${((t && t.part) || 1) === v ? 'selected' : ''}>${l}</option>`).join('')}</select><button type="button" class="iconbtn turn-x" data-a="delTurn" aria-label="شيل الدور ده">✕</button></div>`;
  function commitmentSheet(c) {
    c = c || {};
    const canUndo = (c.paidLog || []).length > 0;
    openSheet(c.id ? 'تعديل الالتزام' : 'التزام جديد', `<form data-f="saveCommitment" data-id="${esc(c.id || '')}">
      <label class="f">الاسم<input name="name" value="${esc(c.name)}" required placeholder="جمعية الشغل" autocomplete="off"></label>
      ${c.id ? '' : nameChips([...new Set([...Store.all('commitment').sort((a, b) => Store.createdOf(b) - Store.createdOf(a)).map(x => x.name), ...COMMITMENT_NAMES])], 'name')}
      <div class="two"><label class="f">النوع<select name="kind" data-add="commitKind">${Object.entries({ ...COM_KINDS, ...Object.fromEntries((hh().commitKinds || []).map(n => [n, n])), ...(c.kind && !COM_KINDS[c.kind] ? { [c.kind]: c.kind } : {}) }).map(([k, v]) => `<option value="${k}" ${c.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="f"><span data-amount-label>المبلغ كل مرة</span><input name="amount" inputmode="decimal" value="${esc(inputAmount(c.kind === 'gameya' ? (c.share || Math.round(c.amount / (sum(Logic.gameyaTurns(c), x => x.part) || 1))) : c.amount))}" required></label></div>
      <label class="f">البند<select name="catId" data-add="cat">${cats('expense').map(x => `<option value="${esc(x.id)}" ${(c.catId || 'other') === x.id ? 'selected' : ''}>${esc(x.emoji)} ${esc(x.name)}</option>`).join('')}</select></label>
      ${schedFields({ ...c, anchor: c.startDate }, 'dueDay', true)}
      <div class="two"><label class="f" data-startmonth>بدأ أو هيبدأ شهر<input type="month" name="startMonth" value="${esc(c.startMonth || monthKey(today()))}"></label>
      <label class="f"><span data-count-label>عدد الشهور</span><input name="totalCount" inputmode="numeric" value="${esc(c.totalCount || '')}"></label></div>
      <div class="f turns-box" data-only="gameya"><span>دورك في القبض (الشهر رقم كام؟)</span>
        <div class="turns" data-turns>${(Logic.gameyaTurns(c).length ? Logic.gameyaTurns(c) : ['']).map(turnField).join('')}</div>
        <button type="button" class="linkbtn" data-a="addTurn">＋ داخل بسهم كمان؟ زوّد دور</button></div>
      <p class="muted small" data-only="gameya" data-preview></p>
      <label class="f">يتخصم من<select name="accountId" data-add="account"><option value="">من غير حساب</option>${accounts().map(a => `<option value="${esc(a.id)}" ${c.accountId === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
      ${liveFriends().length || c.with ? `<label class="f">مشترك مع<select name="with" ${shState(c) ? 'disabled' : ''}><option value="">محدش، بتاعي لوحدي</option>${liveFriends().map(f => `<option value="${esc(f.link)}" ${c.with === f.link ? 'selected' : ''}>${esc(f.name)} (@${esc(f.username)})</option>`).join('')}</select></label>` : ''}
      <button class="btn block">احفظ</button>
      ${c.id && payoutEntries(c).length ? `<button type="button" class="btn ghost block" data-a="undoPayout" data-id="${esc(c.id)}">ترجيع آخر قبض</button>` : ''}
      ${canUndo ? `<button type="button" class="btn ghost block" data-a="undoPay" data-id="${esc(c.id)}">ترجيع آخر دفعة</button>` : ''}
      ${c.id ? `<button type="button" class="btn danger block" data-a="delRecord" data-id="${esc(c.id)}" data-msg="تحذف الالتزام؟ المصاريف اللي اتسجلت منه هتفضل.">احذف</button>` : ''}</form>`, root => {
      const form = root.querySelector('form');
      attachNameFilter(form, 'name');
      attachSched(form, 'dueDay', 'startMonth');
      const paint = () => {
        const k = form.elements.kind.value;
        form.querySelectorAll('[data-only]').forEach(el => { el.hidden = el.dataset.only !== k; });
        /* A gameya is monthly by nature: its rhythm choice is hidden and fixed to every month. */
        const gameya = k === 'gameya';
        if (gameya) { const m = form.querySelector('input[name="freq"][value="month"]'); if (!m.checked) { m.checked = true; m.dispatchEvent(new Event('change', { bubbles: true })); } form.elements.everyM.value = '1'; }
        form.querySelector('.sched .segs').hidden = gameya;
        form.elements.everyM.closest('label').hidden = gameya;
        const monthly = (form.querySelector('input[name="freq"]:checked') || {}).value === 'month' && (Number(Parse.digits(form.elements.everyM.value)) || 1) === 1;
        const turnEls = [...form.querySelectorAll('input[name="turn"]')];
        const turns = turnEls.map(el => Number(Parse.digits(el.value)) || 0);
        const parts = [...form.querySelectorAll('select[name="part"]')].map(el => Number(el.value) || 1);
        const shares = sum(parts, x => x) || 1;
        form.querySelectorAll('[data-a="delTurn"]').forEach(b => { b.hidden = turnEls.length < 2; });
        form.querySelector('[data-amount-label]').textContent = gameya ? (shares !== 1 ? 'قسط النفر الكامل كل شهر' : 'المبلغ كل شهر') : monthly ? 'المبلغ كل شهر' : 'المبلغ كل مرة';
        form.querySelector('[data-count-label]').textContent = gameya ? 'عدد الشهور' : monthly ? 'عدد الشهور (فاضي = مستمر)' : 'عدد المرات (فاضي = مستمر)';
        const preview = form.querySelector('[data-preview]');
        const amount = minorOf(form.elements.amount.value) || 0;
        const months = Number(Parse.digits(form.elements.totalCount.value)) || 0;
        const start = form.elements.startMonth.value;
        const good = turns.map((t, i) => ({ t, p: parts[i] || 1 })).filter(x => x.t >= 1 && x.t <= months).sort((a, b) => a.t - b.t);
        const dup = turns.filter(Boolean).length !== new Set(turns.filter(Boolean)).size;
        const ok = start && months && good.length === turns.length && !dup;
        preview.innerHTML = !gameya || !start || !months || !turns.some(Boolean) ? ''
          : dup ? '<span class="limit-msg">نفس الدور متكرر</span>'
          : !ok ? `<span class="limit-msg">الدور لازم يكون من 1 لـ ${months}</span>`
          : `<span class="gy-sum">${shares !== 1 ? `<b>داخل ب${sharesTxt(shares)}:</b> هتدفع ${money(Math.round(amount * shares))} كل شهر.<br>` : ''}${good.map(x => `🪙 هتقبض ${money(Math.round(amount * months * x.p))} في ${esc(monthLabel(shiftMonth(start, x.t - 1)))}${x.p !== 1 ? ` <span class="muted">(${partTxt(x.p)})</span>` : ''}`).join('<br>')}<br><span class="muted">آخر شهر فيها ${esc(monthLabel(shiftMonth(start, months - 1)))}.</span></span>`;
      };
      form.addEventListener('input', paint);
      form.addEventListener('change', paint);
      paint();
    });
  }
  /* New loan or editing one. The direction locks once a repayment exists, since repayments depend on it. */
  function debtSheet(d) {
    d = d || {};
    const locked = (d.payments || []).length > 0 || movesOf(d).length > 0;
    /* A new debt carried over from an entry or a bank message keeps that entry's account, even "none". */
    const defaultAcc = d.id || d.accountId !== undefined ? (d.accountId || '') : ((accounts().find(a => ['cash', 'debit', 'wallet'].includes(a.kind)) || {}).id || '');
    openSheet(d.id ? 'تعديل الدين' : 'دين جديد', `<form data-f="saveDebt" data-id="${esc(d.id || '')}" data-sms="${esc(d.smsId || '')}" data-from="${esc(d.fromTx || '')}">
      <div class="segs"><label><input type="radio" name="dir" value="lent" ${d.dir !== 'borrowed' ? 'checked' : ''} ${locked ? 'disabled' : ''}>ليا</label><label><input type="radio" name="dir" value="borrowed" ${d.dir === 'borrowed' ? 'checked' : ''} ${locked ? 'disabled' : ''}>عليا</label></div>
      <label class="f">الاسم<input name="person" value="${esc(d.person)}" required autocomplete="off" ${shState(d) ? 'readonly' : ''}></label>
      ${d.id ? '' : nameChips(allNames(), 'person')}
      <div class="two"><label class="f">المبلغ<input name="amount" inputmode="decimal" value="${esc(inputAmount(d.amount))}" required></label><label class="f">التاريخ<input type="date" name="date" value="${esc(d.date || today())}" max="${today()}"></label></div>
      <label class="f">النوع<select name="dtype" data-add="debtType"><option value="">عادي</option><option value="qard" ${d.dtype === 'qard' ? 'selected' : ''}>قرض حسن</option>${(hh().debtTypes || []).concat(d.dtype && d.dtype !== 'qard' && !(hh().debtTypes || []).includes(d.dtype) ? [d.dtype] : []).map(t => `<option value="${esc(t)}" ${d.dtype === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
      <label class="f">ميعاد السداد (اختياري، عشان نفكرك)<input type="date" name="due" value="${esc(d.due || '')}"></label>
      <label class="f"><span data-acc-label></span><select name="accountId" data-add="account" ${movesOf(d).length ? 'disabled' : ''}><option value="">من غير حساب</option>${debtAccOpts(defaultAcc)}</select></label>
      <p class="limit-msg" data-limit role="status"></p>
      <label class="f">ملاحظة<input name="note" value="${esc(d.note)}"></label>
      <button class="btn block">احفظ</button></form>`, root => {
      const form = root.querySelector('form');
      const paint = () => {
        const lent = form.querySelector('input[name="dir"]:checked').value === 'lent';
        form.querySelector('[data-acc-label]').textContent = lent ? 'هيتخصم من حساب' : 'هيدخل حساب';
        const amount = minorOf(form.elements.amount.value) || 0;
        const err = lent ? noFunds(form.elements.accountId.value, amount, d.txId) : null;
        const max = lent ? spendable(form.elements.accountId.value, d.txId) : null;
        form.elements.amount.dataset.max = max === null ? '' : max;
        form.querySelector('[data-limit]').textContent = err || '';
      };
      attachNameFilter(form, 'person');
      form.addEventListener('input', paint);
      form.addEventListener('change', paint);
      paint();
    });
  }

  /* ---------- paying a debt: one form, used inside the debt's page and as a quick sheet from the lists ---------- */
  const debtAccName = id => id ? ((Store.get(id) || {}).name || 'حساب محذوف') : 'من غير حساب';
  /* A debt recorded without an account is repaid without one too, unless the user picks an account. */
  /* The account money with these debts mostly went through (by amount, counting the debts and their repayments). */
  function usualAccount(debts) {
    const tally = {};
    debts.forEach(d => {
      if (d.accountId) tally[d.accountId] = (tally[d.accountId] || 0) + (Number(d.amount) || 0);
      (d.payments || []).forEach(p => { if (p.accountId && !p.settle) tally[p.accountId] = (tally[p.accountId] || 0) + (Number(p.amount) || 0); });
    });
    const usable = Object.keys(tally).filter(id => { const a = Store.get(id); return a && ['cash', 'debit', 'wallet'].includes(a.kind); });
    return usable.sort((a, b) => tally[b] - tally[a])[0] || '';
  }
  /* Repay through the debt's own account; failing that, the account used most with this person; otherwise none. */
  const debtPayAccount = d => {
    if (Store.get(placeOf(d))) return placeOf(d);
    if (d.fundId) return (accounts().find(a => ['cash', 'debit', 'wallet'].includes(a.kind)) || {}).id || '';
    return usualAccount(personDebts(personKey(d.person)));
  };

  function debtPayForm(d, quick) {
    const lent = d.dir === 'lent';
    return `<form data-f="saveDebtPay" data-id="${esc(d.id)}" data-quick="${quick ? '1' : ''}" class="pay-form">
      <div class="between"><h2 class="pay-title">${lent ? 'استلمت سداد' : 'سداد'}</h2><button type="button" class="linkbtn" data-a="fillRem">الباقي كله</button></div>
      <label class="f">المبلغ<input name="amount" inputmode="decimal" required placeholder="0" autocomplete="off"></label>
      <p class="limit-msg" data-limit role="status"></p>
      <div class="two"><label class="f">${lent ? 'دخلت حساب' : 'من حساب'}<select name="accountId" data-add="account">${d.fundId ? '' : '<option value="">من غير حساب</option>'}${debtAccOpts(debtPayAccount(d))}</select></label>
      <label class="f">التاريخ<input type="date" name="date" value="${today()}" min="${esc(d.date)}" max="${today()}" required></label></div>
      ${payNoteField}
      <button class="btn block" data-pay>سجّل سداد</button>
    </form>`;
  }

  function attachDebtPay(root, d) {
    const form = root.querySelector('form[data-f="saveDebtPay"]');
    if (!form) return;
    const lent = d.dir === 'lent', rem = debtRemaining(d);
    const payBtn = form.querySelector('[data-pay]');
    /* The amount starts as everything still owed (or as much as the account can pay) until the user types their own. */
    let typed = false;
    form.elements.amount.addEventListener('input', () => { typed = true; });
    const paint = () => {
      const acc = form.elements.accountId.value;
      const cap = !lent ? spendable(acc) : null;
      const max = cap === null ? rem : Math.min(rem, cap);
      form.elements.amount.dataset.max = max;
      if (!typed) form.elements.amount.value = max ? inputAmount(max) : '';
      const amount = minorOf(form.elements.amount.value) || 0;
      const err = amount > rem ? `الباقي ${moneyText(rem)} بس، مينفعش تسدد أكتر منه` : (!lent ? noFunds(acc, amount) : null);
      form.querySelector('[data-limit]').textContent = err || (!lent && cap === 0 ? noFunds(acc, 1) : '');
      payBtn.disabled = !!err || max === 0;
    };
    form.addEventListener('input', paint);
    form.addEventListener('change', paint);
    paint();
  }

  /* The top of a debt: how much is left, of how much, and the facts about it. */
  function debtSummary(d, compact) {
    const rem = debtRemaining(d), paid = d.amount - rem, lent = d.dir === 'lent';
    const pct = d.amount ? Math.min(100, paid / d.amount * 100) : 0;
    const tags = [lent ? '<span class="tag good">ليا</span>' : '<span class="tag bad">عليا</span>', d.fundId ? '<span class="tag">🏦 من التحويش</span>' : '', debtTypeTag(d.dtype), d.due && rem > 0 ? `${dueTag(d.due)}<span class="tag">ميعاده ${esc(dateLabel(d.due))}</span>` : ''].join('');
    return `<section class="debt-sum ${lent ? 'mine' : 'theirs'}">
      <div class="debt-tags">${tags}</div>
      <div class="debt-big">${money(rem)}</div>
      <div class="debt-sub">${rem ? (lent ? 'لسه ليا' : 'لسه عليا') : 'خالصين'} من ${money(d.amount)}${paid ? ` · اتسدد ${money(paid)}` : ''}</div>
      <div class="bartrack"><i style="width:${pct}%"></i></div>
      ${compact ? '' : `<div class="debt-meta"><span>${esc(dateLabel(d.date))}</span><span>${canMove(d) ? '' : d.accountId && lent ? `طلعت من ${raw(debtAccName(d.accountId))}` : placeHtml(d, d.accountId)}</span></div>${d.note ? `<p class="debt-note">${raw(d.note)}</p>` : ''}`}
    </section>`;
  }

  /* A debt's own page: summary, repayment form and repayment history. */
  function debtDetail(d) {
    const rem = debtRemaining(d);
    const log = [...(d.payments || []).map(p => ({ at: Store.createdOf(p), date: p.date, html: `<div class="item"><span class="ico">✅</span><span class="grow"><span class="t" style="display:block">${money(p.amount)}</span><span class="s" style="display:block">${esc(dateLabel(p.date))} · ${p.settle ? (p.via ? `تسوية عن طريق ${esc(p.via)}` : 'تسوية') : esc(debtAccName(p.accountId))}${partOf(d, p)}</span></span><button class="iconbtn" style="width:36px;height:36px;box-shadow:none;background:none" data-a="delPay" data-id="${esc(d.id)}" data-p="${esc(p.id || p.date + ':' + p.amount)}" aria-label="احذف السداد ده">✕</button></div>` })), ...moveLog(d)].sort(newestLog);
    const canAmana = !d.fundId && !d.outingId && !(d.payments || []).some(p => p.settle || p.moveId);
    openSheet(d.person, `
      ${canAmana ? `<button class="to-amana" data-a="debtToAmana" data-id="${esc(d.id)}"><span>🔐</span><span class="grow">دي أمانة مش دين؟</span><b>حوّلها</b></button>` : ''}
      ${debtSummary(d)}${placeRow(d)}${shLine(d)}
      ${rem > 0 ? debtPayForm(d, false) : '<div class="notice info" style="margin:0"><span>🎉</span><span class="grow">الدين ده اتسدد بالكامل.</span></div>'}
      ${log.length ? `<details class="log-fold"><summary>📜 السجل (${log.length})</summary><div class="list flat">${log.map(x => x.html).join('')}</div></details>` : ''}
      <div class="btnrow" style="margin-top:14px"><button class="btn ghost" data-a="editDebtForm" data-id="${esc(d.id)}">تعديل</button><button class="btn danger" data-a="delDebt" data-id="${esc(d.id)}">احذف</button></div>
      `, root => attachDebtPay(root, d));
  }

  /* Quick repayment from a list, without opening the debt's page. */
  function debtPaySheet(d) {
    if (!d || debtRemaining(d) <= 0) return toast('الدين ده اتسدد بالكامل');
    openSheet(`سداد · ${d.person}`, `${debtSummary(d, true)}${debtPayForm(d, true)}
      <button class="linkbtn" data-a="editDebt" data-id="${esc(d.id)}" style="margin-top:6px">📜 السجل والتفاصيل</button>`, root => attachDebtPay(root, d));
  }

  /* Records one repayment on a person's debt (not a savings-fund debt), moving money in or out of the account. */
  function recordDebtPayment(d, amount, accountId, date, extra) {
    const txId = accountId ? Store.put({ type: 'tx', kind: 'debt', role: 'pay', debtId: d.id, source: 'debt', flow: d.dir === 'lent' ? 'in' : 'out', amount, accountId, date, note: d.person }).id : null;
    return Store.put({ ...d, payments: [...(d.payments || []), { id: Store.uid('pay'), date, amount, accountId, txId, ...(extra || {}) }] });
  }

  /**
   * Settling up: what I owe a person and what they owe me cancel out. Every open debt with them is closed
   * by a settlement entry (no money moves), and whatever is left over becomes one new debt in the right direction.
   */
  function settleSheet(key) {
    const mine = openDebtsOf(key, 'lent'), theirs = openDebtsOf(key, 'borrowed');
    const a = sum(mine, x => debtRemaining(x)), b = sum(theirs, x => debtRemaining(x));
    if (!a || !b) return toast('التسوية محتاجة يكون في ليا وعليا مع نفس الشخص');
    const name = mine[0].person, net = a - b;
    openSheet(`تسوية · ${name}`, `<form data-f="settlePerson" data-key="${esc(key)}">
      <div class="settle-grid"><div class="stat"><div class="muted small">ليا عنده</div><div class="v">${money(a)}</div></div><div class="stat"><div class="muted small">عليا ليه</div><div class="v">${money(b)}</div></div></div>
      <section class="debt-sum ${net > 0 ? 'mine' : net < 0 ? 'theirs' : ''}"><div class="debt-sub">بعد التسوية</div><div class="debt-big">${net ? money(Math.abs(net)) : 'خالصين'}</div><div class="debt-sub">${net > 0 ? `هيفضل ليا عنده، كدين جديد واحد` : net < 0 ? `هيفضل عليا ليه، كدين جديد واحد` : 'مش هيفضل حاجة بينكم'}</div></section>
      <p class="muted small">كل الديون المفتوحة معاه (${mine.length + theirs.length}) هتتقفل بـ«تسوية» من غير ما فلوس تتحرك من حساباتك، وهتفضل في السجل.</p>
      <label class="f">ملاحظة<input name="note" value="باقي بعد التسوية" autocomplete="off"></label>
      <button class="btn block">سوّي</button></form>`);
  }

  /* ---------- settling: no money moves through your accounts, only what's between you and people changes ---------- */
  const byNewest = (a, b) => byOldest(b, a); /* how lists are shown; money still comes off the oldest first */
  const byOldest = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : Store.createdOf(a) - Store.createdOf(b));
  /* One side with a person: give=true is what they have of mine (debts they owe me, my amanat with them), false is what I have of theirs. */
  function sideOf(key, give) {
    const d = openDebtsOf(key, give ? 'lent' : 'borrowed').map(x => ({ k: 'd', x, left: debtRemaining(x) }));
    const a = amanat().filter(x => personKey(x.person) === key && amanaDir(x) === (give ? 'given' : 'held') && amanaLeft(x) > 0).sort(byOldest).map(x => ({ k: 'a', x, left: amanaLeft(x) }));
    return { d, a, dT: sum(d, o => o.left), aT: sum(a, o => o.left) };
  }
  const SIDE_TXT = { true: { d: 'دين ليك عنده', a: 'أمانتك عنده', n: 'هيتسجل دين جديد عليك ليه' }, false: { d: 'دين عليك ليه', a: 'أمانته عندك', n: 'هيتسجل دين جديد ليك عنده' } };
  /* Taking an amount off one side: the chosen kind first (oldest first), then the other kind; what's left over has nowhere to go. */
  function takePlan(side, amount, first) {
    let left = amount;
    const steps = [];
    (first === 'a' ? [side.a, side.d] : [side.d, side.a]).forEach(list => list.forEach(o => { if (left <= 0) return; const take = Math.min(left, o.left); steps.push({ ...o, take }); left -= take; }));
    return { steps, rest: Math.max(0, left) };
  }
  function applySteps(steps, date, via) {
    steps.forEach(s => {
      const day = s.x.date > date ? s.x.date : date, extra = via ? { via } : {};
      const cur = Store.get(s.x.id) || s.x;
      if (s.k === 'd') recordDebtPayment(cur, s.take, null, day, { settle: true, ...extra });
      else Store.put({ ...cur, returns: [...(cur.returns || []), { id: Store.uid('ret'), date: day, amount: s.take, accountId: null, txId: null, settle: true, ...extra }] });
    });
  }
  /* «أمانتك عنده 2,000 ← 1,500»: one line per kind it touches, and the new debt if there's an overflow. */
  function planLines(side, plan, give) {
    const T = SIDE_TXT[give], out = [];
    const order = [...new Set(plan.steps.map(s => s.k))];
    order.forEach(k => {
      const t = sum(plan.steps.filter(s => s.k === k), s => s.take), tot = k === 'd' ? side.dT : side.aT;
      out.push(`<div class="pl-row"><span class="grow">${k === 'd' ? '🤝' : '🔐'} ${T[k]}</span><span class="num">${moneyText(tot)}</span><span class="pl-arrow">←</span><b class="num">${tot - t ? moneyText(tot - t) : '0'}</b></div>`);
    });
    if (plan.rest > 0) out.push(`<div class="pl-row new"><span class="grow">➕ ${T.n}</span><b class="num">${moneyText(plan.rest)}</b></div>`);
    return out.join('');
  }
  /* When one side has both a debt and an amana, you pick which one goes down first. */
  const firstPick = (field, side, cur) => side.dT && side.aT ? `<div class="pl-first"><span class="muted xs">يتخصم الأول من</span><div class="segs sm" role="radiogroup">${[['d', `الدين ${moneyText(side.dT)}`], ['a', `الأمانة ${moneyText(side.aT)}`]].map(([k, t]) => `<label><input type="radio" name="${field}" value="${k}" ${cur === k ? 'checked' : ''}>${t}</label>`).join('')}</div></div>` : '';
  const netWords = v => v > 0 ? `ليك عنده ${moneyText(v)}` : v < 0 ? `عليك ليه ${moneyText(-v)}` : 'خالصين';
  /* Where things stand with a person after a plan, debts and amanat each named on their own, never mixed into one number. */
  function afterWords(P, give, plan) {
    const t = k => sum(plan.steps.filter(s => s.k === k), s => s.take);
    let lent = P ? P.lent : 0, borrowed = P ? P.borrowed : 0, given = P ? P.given : 0, held = P ? P.held : 0;
    if (give) { lent -= t('d'); given -= t('a'); borrowed += plan.rest; } else { borrowed -= t('d'); held -= t('a'); lent += plan.rest; }
    const dn = lent - borrowed;
    const parts = [dn > 0 ? `دين ليك ${moneyText(dn)}` : dn < 0 ? `دين عليك ${moneyText(-dn)}` : '', given ? `أمانتك عنده ${moneyText(given)}` : '', held ? `أمانته عندك ${moneyText(held)}` : ''].filter(Boolean);
    return parts.length ? parts.join(' · ') : 'خالصين';
  }

  /* Settling with the person themself: what they have of mine cancels what I have of theirs. */
  function crossSettleSheet(key, mode) {
    const P = personState(key);
    if (!P || !P.mine || !P.theirs) return toast('التسوية معاه محتاجة يكون ليك عنده وعليك ليه', 3500);
    mode = mode === 'a' ? 'a' : 'd';
    openSheet(`تسوية مع ${P.name}`, `<form data-f="settleCross" data-key="${esc(key)}" data-mode="${mode}">
      <p class="muted small" style="margin-top:0">اللي ليك عند ${esc(P.name)} بيتخصم من اللي عليك ليه، والفرق بس هو اللي بيفضل.</p>
      <div data-preview></div>
      <button class="btn block">سوّي</button></form>`, root => {
      const form = root.querySelector('form');
      let fm = mode, ft = mode;
      const paint = () => {
        const cut = Math.min(P.mine, P.theirs), sm = sideOf(key, true), stt = sideOf(key, false);
        const pm = takePlan(sm, cut, fm), pt = takePlan(stt, cut, ft);
        const amana = [...pm.steps, ...pt.steps].some(s => s.k === 'a');
        form.querySelector('[data-preview]').innerHTML = `
          <div class="pl-card"><div class="pl-head">اللي ليك عنده <span class="muted xs">هيقل ${moneyText(cut)}</span></div>${firstPick('fm', sm, fm)}${planLines(sm, pm, true)}</div>
          <div class="pl-card"><div class="pl-head">اللي عليك ليه <span class="muted xs">هيقل ${moneyText(cut)}</span></div>${firstPick('ft', stt, ft)}${planLines(stt, pt, false)}</div>
          <div class="pl-result">بعد التسوية: <b>${esc(afterWords({ ...P, lent: P.lent - sum(pm.steps.filter(s => s.k === 'd'), s => s.take), given: P.given - sum(pm.steps.filter(s => s.k === 'a'), s => s.take) }, false, pt))}</b></div>
          <p class="muted xs pl-note">💳 مفيش فلوس هتدخل أو تطلع من حساباتك.${amana ? ' ولأن فيها أمانة، اعملها بس لو متفقين.' : ''}</p>`;
      };
      form.addEventListener('input', e => { if (e.target.name === 'fm') fm = e.target.value; if (e.target.name === 'ft') ft = e.target.value; paint(); });
      paint();
    });
  }
  /* ⚖️ on a person: up to three clear choices, each saying what it touches. */
  function settleChooser(key, mode) {
    const P = personState(key);
    if (!P) return thirdPartySheet({ mode });
    const n = esc(P.name), md = `data-mode="${mode === 'a' ? 'a' : 'd'}"`;
    const opt = (a, attrs, ico, title, sub) => `<button class="card pad choice" data-a="${a}" ${attrs} ${md}><b>${ico} ${title}</b><span class="muted small" style="display:block">${sub}</span></button>`;
    openSheet(`تسوية · ${P.name}`, `<p class="muted small" style="margin-top:0">في التسوية مفيش فلوس بتدخل أو تطلع من حساباتك. اللي بيتغير هو اللي ليك وعليك عند الناس، وهتشوف قبل ما تأكد إيه بالظبط اللي هيتخصم.</p><div class="stack">
      ${P.mine && P.theirs ? opt('settleSelf', `data-key="${esc(key)}"`, '⚖️', `مع ${n} نفسه`, `ليك عنده ${moneyText(P.mine)} وعليك ليه ${moneyText(P.theirs)}: يتخصموا من بعض.`) : ''}
      ${opt('settleThird', `data-name="${n}" data-dir="payer"`, '➡️', `${n} دفع عنك لحد`, P.mine ? `بيتخصم من اللي ليك عنده (${moneyText(P.mine)}).` : 'مفيش ليك حاجة عنده، فاللي دفعه هيتسجل دين عليك ليه.')}
      ${opt('settleThird', `data-name="${n}" data-dir="payee"`, '⬅️', `حد دفع لـ${n} بدالك`, P.theirs ? `بيتخصم من اللي عليك ليه (${moneyText(P.theirs)}).` : 'مش عليك حاجة ليه، فاللي اتدفعله هيتسجل دين ليك عنده.')}
    </div>`);
  }

  /**
   * A settlement through someone else: «A paid B for me». What A has of mine goes down (or I end up owing A),
   * and what I owe B goes down (or B ends up owing me). A live preview shows every line that changes.
   */
  function thirdPartySheet(pre) {
    pre = pre || {};
    const hidden = hiddenPeople();
    const states = [...new Set([...peopleSummary().map(p => p.key), ...amanat().map(a => personKey(a.person))])].map(personState).filter(p => p && !hidden.has(p.key));
    const quick = (field, give) => {
      const list = states.filter(p => (give ? p.mine : p.theirs) > 0);
      /* The few that matter most stay visible; typing filters everyone else, like the other name fields. */
      return list.length ? `<div class="chips tp-quick" data-quick="${field}">${list.sort((a, b) => (give ? b.mine - a.mine : b.theirs - a.theirs)).slice(0, 4).map(p => `<button type="button" class="chip" data-a="pickName" data-field="${field}" data-name="${esc(p.name)}">${esc(p.name)} <small>${esc(moneyText(give ? p.mine : p.theirs))}</small></button>`).join('')}</div>` : '';
    };
    const mode = pre.mode === 'a' ? 'a' : 'd';
    openSheet('تسوية عن طريق شخص تاني', `<form data-f="saveThirdParty" class="pay-form" data-mode="${mode}">
      <p class="muted small" style="margin:0">حد دفع لحد تاني بدالك. مثلاً: أحمد عليه ليك، وانت عليك لسامي، فأحمد دفع لسامي على طول.</p>
      <label class="f">مين اللي دفع؟<input name="payer" value="${esc(pre.payer || '')}" required autocomplete="off" placeholder="اكتب الاسم أو اختار"></label>
      ${nameChips(allNames(), 'payer')}
      ${quick('payer', true)}
      <div class="between"><span></span><button type="button" class="linkbtn" data-a="swapThird">⇅ اعكس الاسمين</button></div>
      <label class="f">دفع لمين بدالك؟<input name="payee" value="${esc(pre.payee || '')}" required autocomplete="off" placeholder="اكتب الاسم أو اختار"></label>
      ${nameChips(allNames(), 'payee')}
      ${quick('payee', false)}
      <div class="two"><label class="f">المبلغ<input name="amount" inputmode="decimal" required autocomplete="off"></label>
      <label class="f">التاريخ<input type="date" name="date" value="${today()}" max="${today()}" required></label></div>
      <div data-preview></div>
      <label class="f">ملاحظة<input name="note" autocomplete="off"></label>
      <button class="btn block" data-save>سجّل التسوية</button></form>`, root => {
      const form = root.querySelector('form');
      let typed = false, fp = mode, fq = mode;
      const st = n => n.trim() ? personState(personKey(n)) : null;
      const paint = () => {
        const pn = form.elements.payer.value.trim(), qn = form.elements.payee.value.trim();
        const a = st(pn), b = st(qn);
        /* Until an amount is typed, it's whatever both sides can cover. */
        if (!typed) {
          const cap = a && b && a.mine > 0 && b.theirs > 0 ? Math.min(a.mine, b.theirs) : (a && a.mine > 0 ? a.mine : b && b.theirs > 0 ? b.theirs : 0);
          form.elements.amount.value = cap ? inputAmount(cap) : '';
        }
        form.querySelectorAll('[data-quick] .chip').forEach(c => c.classList.toggle('on', personKey(c.dataset.name) === personKey(form.elements[c.dataset.field].value)));
        const x = minorOf(form.elements.amount.value) || 0;
        const same = pn && qn && personKey(pn) === personKey(qn);
        let html = '';
        if (same) html = '<p class="limit-msg">لازم يبقوا شخصين مختلفين</p>';
        else if (pn && qn && x) {
          const sa = sideOf(personKey(pn), true), sb = sideOf(personKey(qn), false);
          const pa = takePlan(sa, x, fp), pb = takePlan(sb, x, fq);
          const amana = [...pa.steps, ...pb.steps].some(s => s.k === 'a');
          html = `<div class="tp-flow"><b>${esc(pn)}</b><span>دفع ${esc(moneyText(x))} ←</span><b>${esc(qn)}</b></div>
            <div class="pl-card"><div class="pl-head">${esc(pn)} <span class="muted xs">اللي دفع</span></div>${firstPick('fp', sa, fp)}${planLines(sa, pa, true)}<div class="pl-after">بعدها: <b>${esc(afterWords(a, true, pa))}</b></div></div>
            <div class="pl-card"><div class="pl-head">${esc(qn)} <span class="muted xs">اللي اتدفعله</span></div>${firstPick('fq', sb, fq)}${planLines(sb, pb, false)}<div class="pl-after">بعدها: <b>${esc(afterWords(b, false, pb))}</b></div></div>
            <p class="muted xs pl-note">💳 مفيش فلوس هتدخل أو تطلع من حساباتك. ${amana ? 'ولأن فيها أمانة، اعملها بس لو التلاتة متفقين.' : 'التسوية دي بتبقى باتفاق التلاتة.'}</p>`;
        }
        form.querySelector('[data-preview]').innerHTML = html;
        form.querySelector('[data-save]').disabled = !pn || !qn || same || !x;
      };
      form._paint = paint;
      attachNameFilter(form, 'payer');
      attachNameFilter(form, 'payee');
      form.addEventListener('input', e => { if (e.target.name === 'amount') typed = true; if (e.target.name === 'fp') fp = e.target.value; if (e.target.name === 'fq') fq = e.target.value; paint(); });
      form.addEventListener('change', e => { if (e.target.name === 'date') paint(); });
      paint();
    });
  }

  /* Moves a person's balance by `delta` without touching any account: + means they paid for me, − means they were paid for me.
     The chosen kind goes down first, then the other; what's left becomes one new debt. */
  function applyPersonEffect(name, delta, date, note, via, first) {
    const give = delta > 0;
    const plan = takePlan(sideOf(personKey(name), give), Math.abs(delta), first);
    applySteps(plan.steps, date, via);
    if (plan.rest > 0) Store.put({ type: 'debt', dir: give ? 'borrowed' : 'lent', person: name, amount: plan.rest, date, note, accountId: null, payments: [], fromSettlement: true, via });
  }

  /* Open debts with a person in one direction, oldest first: that's the order a lump payment pays them off. */
  const openDebtsOf = (key, dir) => personDebts(key).filter(x => x.dir === dir && debtRemaining(x) > 0)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : Store.createdOf(a) - Store.createdOf(b)));

  /* A person with one open debt pays it directly; with several, they pay from the total and it's split across them. */
  function pickDebtToPay(key) {
    const open = personDebts(key).filter(x => debtRemaining(x) > 0);
    if (!open.length) return toast('مفيش ديون مفتوحة مع الشخص ده');
    if (open.length === 1) return debtPaySheet(open[0]);
    personPaySheet(key);
  }

  /**
   * Paying from the total: type one amount and it fills the oldest debts first. Untick a debt to skip it,
   * or type an amount on any debt to split it yourself; the total then follows what you typed.
   */
  /* `pre` comes from a bank message or an entry: its amount, date, account and note fill the form, and whatever is
     more than what's owed can become a new debt the other way. */
  function personPaySheet(key, dirWanted, pre) {
    pre = pre || {};
    const mineOpen = openDebtsOf(key, 'lent'), theirsOpen = openDebtsOf(key, 'borrowed');
    if (!mineOpen.length && !theirsOpen.length) return toast('مفيش ديون مفتوحة مع الشخص ده');
    const name = (mineOpen[0] || theirsOpen[0]).person;
    const both = mineOpen.length && theirsOpen.length;
    /* With money owed both ways, the payment goes on the bigger side; settling cancels the two out instead. */
    const owedToMe = sum(mineOpen, x => debtRemaining(x)), iOwe = sum(theirsOpen, x => debtRemaining(x));
    const startDir = dirWanted || (owedToMe >= iOwe && mineOpen.length ? 'lent' : 'borrowed');
    /* A bank message's money went through the bank, so with no usual account for this person it starts on the bank one. */
    const bankAcc = pre.smsId ? ((accounts().find(a => a.kind === 'debit') || {}).id || '') : '';
    const firstAcc = pre.accountId !== undefined ? (pre.accountId || '') : (usualAccount(openDebtsOf(key, startDir)) || usualAccount(personDebts(key)) || bankAcc);
    openSheet(`سداد من المجموع · ${name}`, `<form data-f="savePersonPay" data-key="${esc(key)}" data-sms="${esc(pre.smsId || '')}" data-from="${esc(pre.fromTx || '')}" data-pre="${pre.amount || ''}" data-note="${esc(pre.note || '')}" class="pay-form">
      <input type="hidden" name="dir" value="${startDir}">
      ${both ? `<div class="notice info" style="margin:0"><span>⚖️</span><span class="grow">ليك عنده ${money(owedToMe)} وعليك له ${money(iOwe)}. اعمل تسوية يتخصموا من بعض ويفضل الفرق بس.</span></div><button type="button" class="btn ghost block" data-a="settleSelf" data-key="${esc(key)}">⚖️ تسوية</button>` : ''}
      <div class="pay-dir ${startDir === 'lent' ? 'mine' : 'theirs'}">${startDir === 'lent' ? `استلمت فلوس منه · ليك ${money(owedToMe)}` : `دفعت فلوس له · عليك ${money(iOwe)}`}</div>
      <label class="f">المبلغ كله<input name="total" inputmode="decimal" autocomplete="off" required></label>
      <p class="limit-msg" data-limit role="status"></p>
      <div class="muted small" data-hint></div>
      <div class="alloc-list" data-alloc></div>
      <div class="two"><label class="f" data-acc-label>الحساب<select name="accountId" data-add="account"><option value="">من غير حساب</option>${debtAccOpts(firstAcc)}</select></label>
      <label class="f">التاريخ<input type="date" name="date" value="${esc(payDateFrom(pre.date, openDebtsOf(key, startDir)))}" max="${today()}" required></label></div>
      ${pre.amount ? `<label class="alloc-check" data-extra hidden><input type="checkbox" name="extraDebt" value="1" checked><span class="grow small" data-extra-text></span></label>` : ''}
      ${payNoteField}
      <button class="btn block" data-pay>سجّل السداد</button>
    </form>`, root => {
      const form = root.querySelector('form');
      const list = form.querySelector('[data-alloc]');
      let manual = false, typedTotal = false, preUsed = false;
      const dir = () => (form.querySelector('input[name="dir"]:checked') || form.elements.dir).value;
      const debts = () => openDebtsOf(key, dir());
      const build = () => {
        manual = false; typedTotal = false;
        list.innerHTML = debts().reverse().map(d => `<div class="alloc-row"><label class="alloc-check"><input type="checkbox" data-debt="${esc(d.id)}" checked><span class="grow"><span class="bold">${debtTypeTag(d.dtype) || 'دين'} من يوم ${esc(dateLabel(d.date))}</span><span class="muted xs" style="display:block">باقي ${money(debtRemaining(d))}${d.note ? ' · ' + raw(d.note) : ''}</span></span></label><input class="input alloc-amt" inputmode="decimal" data-nocalc data-debt-amt="${esc(d.id)}" aria-label="المبلغ من الدين ده" placeholder="0"></div>`).join('');
        decorateCalc(list);
        form.querySelector('[data-acc-label]').firstChild.textContent = dir() === 'lent' ? 'دخلت حساب' : 'من حساب';
        /* The message's amount fills the total once (capped at what's owed); the rest is offered as a new debt. */
        if (pre.amount && !preUsed) {
          preUsed = true;
          form.elements.total.value = inputAmount(Math.min(pre.amount, sum(debts(), x => debtRemaining(x))));
          typedTotal = true;
        }
        paint();
      };
      const rows = () => [...list.querySelectorAll('.alloc-row')].reverse().map(r => ({ d: Store.get(r.querySelector('[data-debt]').dataset.debt), on: r.querySelector('[data-debt]').checked, input: r.querySelector('.alloc-amt') }));
      const paint = () => {
        const lent = dir() === 'lent', acc = form.elements.accountId.value;
        const rs = rows(), chosen = rs.filter(r => r.on);
        const remChosen = sum(chosen, r => debtRemaining(r.d));
        const cap = !lent ? spendable(acc) : null;
        const maxTotal = cap === null ? remChosen : Math.min(remChosen, cap);
        form.elements.total.dataset.max = maxTotal;
        if (!manual) {
          if (!typedTotal) form.elements.total.value = maxTotal ? inputAmount(maxTotal) : '';
          let left = minorOf(form.elements.total.value) || 0;
          rs.forEach(r => {
            const give = r.on ? Math.min(debtRemaining(r.d), left) : 0;
            left -= give;
            r.input.value = give ? inputAmount(give) : '';
          });
        } else {
          rs.forEach(r => { if (!r.on) r.input.value = ''; });
          const t = sum(chosen, r => minorOf(r.input.value) || 0);
          form.elements.total.value = t ? inputAmount(t) : '';
        }
        rs.forEach(r => { r.input.disabled = !r.on; });
        const total = minorOf(form.elements.total.value) || 0;
        const extraBox = form.querySelector('[data-extra]');
        const extra = pre.amount ? Math.max(0, pre.amount - total) : 0;
        if (extraBox) {
          extraBox.hidden = !extra;
          extraBox.querySelector('[data-extra-text]').textContent = lent
            ? `الـ ${moneyText(extra)} الزيادة اللي وصلتك سجّلها عليا لـ ${name}`
            : `الـ ${moneyText(extra)} الزيادة اللي دفعتها سجّلها ليا عند ${name}`;
        }
        const extraOut = !lent && extra && form.elements.extraDebt && form.elements.extraDebt.checked ? extra : 0;
        const tooMuch = chosen.find(r => (minorOf(r.input.value) || 0) > debtRemaining(r.d));
        const err = !chosen.length ? 'اختار دين واحد على الأقل'
          : tooMuch ? `الدين اللي من يوم ${dateLabel(tooMuch.d.date)} باقي فيه ${moneyText(debtRemaining(tooMuch.d))} بس`
          : total > remChosen ? `الباقي في الديون اللي اخترتها ${moneyText(remChosen)} بس`
          : !lent ? noFunds(acc, total + extraOut) : null;
        form.querySelector('[data-limit]').textContent = err || '';
        const used = chosen.filter(r => (minorOf(r.input.value) || 0) > 0).length;
        form.querySelector('[data-hint]').textContent = total && !err ? `هيتسجل على ${used === 1 ? 'دين واحد' : used === 2 ? 'دينين' : used + ' ديون'}، الأقدم الأول. وتقدر تشيل علامة دين أو تكتب مبلغه بنفسك.` : '';
        form.querySelector('[data-pay]').disabled = !!err || !total;
      };
      form.addEventListener('input', e => {
        if (e.target.name === 'total') { manual = false; typedTotal = true; }
        else if (e.target.dataset.debtAmt !== undefined) manual = true;
        paint();
      });
      form.addEventListener('change', e => {
        if (e.target.name === 'dir') return build();
        paint();
      });
      build();
    });
  }

  /**
   * A bank message or an entry that is really a repayment: money out pays what I owe (عليا), money in is someone paying
   * back what they owe me (ليا). Pick the person, then it's the usual pay-from-the-total form, already filled.
   */
  /* A repayment can't be dated before the debt it pays; a message older than the debt takes the debt's day. */
  function payDateFrom(date, debts) {
    if (!date || date > today()) return today();
    const first = debts.length ? debts[0].date : null;
    return first && date < first ? first : date;
  }
  let repayPre = null;
  function repaySheet(pre) {
    repayPre = pre;
    const dir = pre.flow === 'in' ? 'lent' : 'borrowed';
    const owed = p => (dir === 'lent' ? p.mine : p.theirs) || 0;
    const people = peopleSummary().filter(p => owed(p) > 0)
      .sort((a, b) => (owed(b) === pre.amount) - (owed(a) === pre.amount) || owed(b) - owed(a));
    if (people.length === 1) return personPaySheet(people[0].key, dir, pre);
    const asDebt = `<button class="btn ghost block" data-a="repayAsDebt">🤝 مش سداد، سجّلها دين جديد</button>`;
    openSheet(dir === 'lent' ? 'استلمت سداد من مين؟' : 'سداد لمين؟', people.length ? `<div class="stack">
      ${pre.amount ? `<p class="muted small" style="margin:0">المبلغ ${money(pre.amount)}. اختار الشخص${dir === 'lent' ? ' اللي ليك عنده' : ' اللي عليك له'}:</p>` : ''}
      <div class="list flat">${people.map(p => `<button class="item" data-a="repayPick" data-key="${esc(p.key)}" style="width:100%;text-align:start"><span class="ico">${owed(p) === pre.amount ? '🎯' : '👤'}</span><span class="grow"><span class="t" style="display:block">${esc(p.name)}</span><span class="s" style="display:block">${dir === 'lent' ? 'ليا عنده' : 'عليا له'} ${money(owed(p))}${owed(p) === pre.amount ? ' · نفس المبلغ' : ''}</span></span><span class="muted">‹</span></button>`).join('')}</div>
      ${asDebt}</div>` : `<div class="stack"><div class="notice info" style="margin:0"><span>ℹ️</span><span class="grow">${dir === 'lent' ? 'مفيش حد عليه ليك فلوس دلوقتي.' : 'مفيش حد ليه عندك فلوس دلوقتي.'}</span></div>${asDebt}</div>`);
  }

  const fundTotal = (fundId, exceptId) => sum(Store.all('fundmove').filter(m => m.fundId === fundId && m.id !== exceptId), m => m.amount);

  /* Why a savings-fund change can't happen, or null. `signed` is the new amount: + into the fund, − out, 0 to cancel.
     `old` is the movement being edited or cancelled, whose effect is undone first. */
  function fundMoveProblem(fundId, old, signed, accountId) {
    const left = fundTotal(fundId, old && old.id);
    if (left + signed < 0) {
      if (!signed) return `مينفعش تلغيها: اتسحب من الصندوق بعدها، والباقي فيه هيبقى بالسالب`;
      if (signed > 0) return `اتسحب من الصندوق بعدها، فأقل مبلغ هنا ${moneyText(-left)}`;
      return `في الصندوق ${moneyText(Math.max(0, left))} بس`;
    }
    const acc = accountId && Store.get(accountId);
    if (acc && !isLiability(acc.kind)) {
      const bal = balanceOf(accountId) + (old && old.accountId === accountId ? old.amount : 0);
      if (bal - signed < 0) {
        if (!signed) return `مينفعش تلغيها: مفيش فلوس كفاية في ${acc.name} ترجع للصندوق`;
        return bal <= 0 ? `مفيش فلوس في ${acc.name}` : `مفيش فلوس كفاية في ${acc.name}: رصيده ${moneyText(bal)} بس`;
      }
    }
    return null;
  }

  function fundMoveSheet(fundId, move) {
    const f = Store.get(fundId);
    if (!f) return;
    const m = move || {};
    const left = fundTotal(fundId, m.id);
    const out = m.amount < 0;
    /* A new move starts from the main savings account, when one is set. */
    const selAcc = m.id ? (m.accountId || '') : savingsAccount();
    openSheet(m.id ? 'تعديل الحركة' : f.name, `<form data-f="saveFundMove" data-id="${esc(fundId)}" data-move="${esc(m.id || '')}">
      <div class="muted small">في الصندوق ${money(fundTotal(fundId))}</div>
      <div class="segs"><label><input type="radio" name="dir" value="1" ${out ? '' : 'checked'}>حط فلوس</label><label><input type="radio" name="dir" value="-1" ${out ? 'checked' : ''}>اسحب</label>${m.id ? '' : '<label><input type="radio" name="dir" value="loan">خد دين</label>'}</div>
      <p class="muted small" data-loanhint hidden>المبلغ هيتخصم من الصندوق ويدخل الحساب اللي تختاره، ويظهر عليك في الديون لحد ما ترجّعه.</p>
      <label class="f">المبلغ<input name="amount" inputmode="decimal" value="${esc(inputAmount(Math.abs(m.amount || 0)))}" required></label>
      <p class="limit-msg" data-limit role="status"></p>
      <div class="two"><label class="f">الحساب (اختياري)<select name="accountId" data-add="account"><option value="">من غير حساب</option>${accounts().map(a => `<option value="${esc(a.id)}" ${selAcc === a.id ? 'selected' : ''}>${esc(accLabel(a))}</option>`).join('')}</select></label>
      <label class="f">التاريخ<input type="date" name="date" value="${esc(m.date || today())}" max="${today()}" required></label></div>
      <label class="f">ملاحظة<input name="note" value="${esc(m.note)}" autocomplete="off"></label>
      <button class="btn block" data-save>احفظ</button>
      ${m.id ? `<button type="button" class="btn danger block" data-a="delFundMove" data-id="${esc(m.id)}">الغي الحركة</button>` : ''}</form>`, root => {
      const form = root.querySelector('form');
      const paint = () => {
        const mode = form.querySelector('input[name="dir"]:checked').value;
        const loan = mode === 'loan', dir = loan ? -1 : Number(mode);
        form.querySelector('[data-loanhint]').hidden = !loan;
        const acc = form.elements.accountId.value;
        const amount = minorOf(form.elements.amount.value) || 0;
        const a = acc && Store.get(acc);
        const cap = a && !isLiability(a.kind) ? Math.max(0, balanceOf(acc) + (m.accountId === acc ? m.amount : 0)) : null;
        const max = dir > 0 ? cap : Math.max(0, left);
        form.elements.amount.dataset.max = max === null ? '' : max;
        /* A debt from the fund needs somewhere for the money to land. */
        const err = loan && !acc ? 'اختار الحساب اللي الفلوس هتدخله' : amount ? fundMoveProblem(fundId, m.id ? m : null, amount * dir, loan ? null : acc) : null;
        form.querySelector('[data-limit]').textContent = err || '';
        form.querySelector('[data-save]').disabled = !!err;
      };
      form.addEventListener('input', paint);
      form.addEventListener('change', paint);
      paint();
    });
  }

  /* Borrowing from your own savings fund: money leaves the fund and enters an account, and is owed back to the fund. */
  function selfLoanSheet(fundId, loan) {
    const f = Store.get(fundId);
    if (!f) return;
    const d = loan || {};
    const old = d.moveId ? Store.get(d.moveId) : null;
    const cap = Math.max(0, fundTotal(fundId, old && old.id));
    const firstAcc = (accounts().find(a => ['cash', 'debit', 'wallet'].includes(a.kind)) || {}).id || '';
    openSheet(d.id ? 'تعديل الدين' : `دين من ${f.name}`, `<form data-f="saveSelfLoan" data-fund="${esc(fundId)}" data-id="${esc(d.id || '')}">
      <div class="muted small">تقدر تاخد لحد ${money(cap)}. المبلغ هيتخصم من الصندوق ويدخل الحساب، وهيظهر عليا في صفحة الديون لحد ما ترجّعه.</div>
      <label class="f">المبلغ<input name="amount" inputmode="decimal" data-max="${cap}" value="${esc(inputAmount(d.amount))}" required autocomplete="off"></label>
      <p class="limit-msg" data-limit role="status"></p>
      <div class="two"><label class="f">هتدخل حساب<select name="accountId" data-add="account" required>${debtAccOpts(d.accountId || firstAcc)}</select></label>
      <label class="f">التاريخ<input type="date" name="date" value="${esc(d.date || today())}" max="${today()}" required></label></div>
      <label class="f">ملاحظة<input name="note" value="${esc(d.note)}" autocomplete="off"></label>
      <button class="btn block" data-save>سجّل الدين</button></form>`, root => {
      const form = root.querySelector('form');
      const paint = () => {
        const amount = minorOf(form.elements.amount.value) || 0;
        const err = amount > cap ? (cap ? `في الصندوق ${moneyText(cap)} بس` : 'مفيش فلوس في الصندوق') : null;
        form.querySelector('[data-limit]').textContent = err || (cap ? '' : 'مفيش فلوس في الصندوق');
        form.querySelector('[data-save]').disabled = !!err || !cap;
      };
      form.addEventListener('input', paint);
      paint();
    });
  }

  function fundLog(fundId) {
    const f = Store.get(fundId);
    if (!f) return closeSheet();
    const moves = Store.all('fundmove').filter(m => m.fundId === fundId)
      .sort((a, b) => Store.createdOf(b) - Store.createdOf(a));
    const accName = id => id ? ((Store.get(id) || {}).name || 'حساب محذوف') : 'من غير حساب';
    openSheet(`سجل ${f.name}`, `<div class="stat" style="background:var(--sunk);box-shadow:none;margin-bottom:12px"><div class="muted small">في الصندوق</div><div class="v">${money(fundTotal(fundId))}</div></div>
      ${moves.length ? `<div class="list" style="box-shadow:none;background:var(--sunk)">${moves.map(m => `<div class="item"><button class="grow" ${m.debtId ? `data-a="editDebt" data-id="${esc(m.debtId)}" aria-label="افتح الدين"` : `data-a="editFundMove" data-id="${esc(m.id)}" aria-label="عدّل الحركة"`}><span class="t" style="display:block"><span class="amt ${m.amount > 0 ? 'in' : ''}">${money(Math.abs(m.amount), m.amount > 0 ? '+' : '−')}</span>${m.debtId ? ' <span class="tag">🤝 دين</span>' : ''}</span><span class="s" style="display:block">${esc(dateLabel(m.date))} · ${esc(accName(m.accountId))}${m.debtId ? ' · ' + (m.amount < 0 ? 'دين من التحويش' : 'سداد دين') : m.note ? ' · ' + esc(m.note) : ''}</span></button>${m.debtId ? '' : `<button class="iconbtn" style="width:36px;height:36px;box-shadow:none;background:none" data-a="delFundMove" data-id="${esc(m.id)}" aria-label="الغي الحركة">✕</button>`}</div>`).join('')}</div><p class="muted small" style="margin-top:8px">دوس على أي حركة تعدّلها، أو ✕ تلغيها.</p>` : '<p class="muted small">لسه مفيش حركات.</p>'}`);
  }

  function fundSheet(f) {
    f = f || {};
    openSheet(f.id ? 'تعديل الصندوق' : 'صندوق جديد', `<form data-f="saveFund" data-id="${esc(f.id || '')}">
      <div class="two"><label class="f">الاسم<input name="name" value="${esc(f.name)}" required placeholder="رحلة المصيف"></label><label class="f">إيموجي<input name="emoji" value="${esc(f.emoji || '🎯')}"></label></div>
      <div class="two"><label class="f">المبلغ المستهدف (اختياري)<input name="target" inputmode="decimal" value="${esc(inputAmount(f.target))}"></label>
      <label class="f">ياخد كل شهر (اختياري)<input name="monthly" inputmode="decimal" value="${esc(inputAmount(f.monthly))}" placeholder="0"></label></div>
      <p class="muted small">المبلغ الشهري بيتوزع عليه من الحساب اللي بيتاخد منه التحويش في «التوزيع الشهري».</p>
      <button class="btn block">احفظ</button>
      ${f.id ? `<button type="button" class="btn danger block" data-a="delFund" data-id="${esc(f.id)}">احذف</button>` : ''}</form>`);
  }
  function catSheet(c) {
    c = c || { kind: 'expense' };
    openSheet(c.id ? 'تعديل البند' : 'بند جديد', `<form data-f="saveCat" data-id="${esc(c.id || '')}">
      <div class="two"><label class="f">الاسم<input name="name" value="${esc(c.name)}" required></label><label class="f">إيموجي<input name="emoji" value="${esc(c.emoji || '📌')}"></label></div>
      ${c.id ? '' : `<label class="f">النوع<select name="kind"><option value="expense">مصروف</option><option value="income">دخل</option></select></label>`}
      <button class="btn block">احفظ</button>
      ${c.id && c.id !== 'other' ? `<button type="button" class="btn danger block" data-a="delRecord" data-id="${esc(c.id)}" data-msg="تحذف البند؟ عملياته هتظهر تحت «تانية».">احذف</button>` : ''}</form>`);
  }
  /* ---------- outing helpers ---------- */
  /**
   * Creates or updates a debt the way the debt form does, including the account movement when it has an account.
   * Returns the saved debt. An amount below what was already repaid is raised to that.
   */
  function putDebt(base, fields) {
    const rec = { ...(base || { id: Store.uid('debt'), type: 'debt', payments: [] }), ...fields };
    rec.amount = Math.max(rec.amount, sum(rec.payments || [], p => p.amount));
    const flow = rec.dir === 'lent' ? 'out' : 'in';
    if (rec.accountId) {
      const t = (rec.txId && Store.get(rec.txId)) || { type: 'tx', kind: 'debt', role: 'open', debtId: rec.id, source: 'debt' };
      rec.txId = Store.put({ ...t, flow, amount: rec.amount, accountId: rec.accountId, date: rec.date, note: rec.person }).id;
    } else {
      if (rec.txId) Store.del(rec.txId);
      rec.txId = null;
    }
    return syncMoves(Store.put(rec));
  }
  /* Removes an outing's debt, or just lets go of it when repayments were already recorded on it. */
  function dropOutingDebt(d) {
    if (!d) return;
    if ((d.payments || []).length) { Store.put({ ...d, outingId: null }); return; }
    if (d.txId) Store.del(d.txId);
    dropMoves(d);
    Store.del(d.id);
  }
  /**
   * Keeps an outing's debts in step with the bill. If I paid, everyone else owes me their share (ليا), and that money
   * left the account I paid from. If someone else paid, I owe them my share (عليا); what the others owe them isn't mine.
   */
  function syncOutingDebts(o) {
    const c = computeOuting(o), payer = o.payer || 'me';
    const want = {};
    if (o.toDebts) {
      if (payer === 'me') (o.people || []).filter(p => p.id !== 'me' && c.shares[p.id] > 0).forEach(p => { want[p.id] = { dir: 'lent', person: p.name, amount: c.shares[p.id] }; });
      else { const p = (o.people || []).find(x => x.id === payer); if (p && c.shares.me > 0) want[p.id] = { dir: 'borrowed', person: p.name, amount: c.shares.me }; }
    }
    const links = { ...(o.debts || {}) };
    Object.keys(links).forEach(pid => {
      const d = Store.get(links[pid]);
      if (!d || !want[pid] || want[pid].dir !== d.dir) { dropOutingDebt(d); delete links[pid]; }
    });
    let short = false;
    const skip = new Set(o.skipDebts || []);
    Object.entries(want).forEach(([pid, w]) => {
      /* A debt the user deleted from the debts page stays deleted. */
      if (skip.has(pid)) return;
      const d = links[pid] ? Store.get(links[pid]) : null;
      let accountId = w.dir === 'lent' ? (o.accountId || null) : null;
      if (accountId && noFunds(accountId, w.amount, d && d.txId)) { accountId = null; short = true; }
      const saved = putDebt(d, { dir: w.dir, person: w.person, amount: w.amount, date: o.date, note: `خروجة: ${o.title}`, accountId, outingId: o.id });
      links[pid] = saved.id;
    });
    if (short) toast('الحساب مفيهوش فلوس كفاية، فالديون اتسجلت من غير حساب', 4500);
    o.debts = links;
  }

  function saveOuting(o) {
    const c = computeOuting(o);
    const share = c.shares.me || 0;
    syncOutingDebts(o);
    if (!o.noTx) {
      const t = o.txId ? Store.get(o.txId) : null;
      if (share > 0) {
        const rec = t || { type: 'tx', kind: 'expense', catId: 'outings', source: 'outing' };
        /* Only the account chosen on the outing. Older outings without a choice keep what their expense already had.
           When someone else paid the bill, my share is still my spending, but no money left my accounts yet. */
        /* Someone else paid: my share left my account only if I handed it to them on the spot (not recorded as a debt). */
        rec.accountId = (o.payer && o.payer !== 'me') ? (o.toDebts ? null : (o.accountId || null)) : o.accountId !== undefined ? (o.accountId || null) : (t ? t.accountId || null : null);
        rec.amount = share; rec.date = o.date; rec.note = o.title; rec.outingId = o.id;
        /* The bill is real even if the account can't cover it, so the share stays recorded, just without an account. */
        if (rec.accountId && noFunds(rec.accountId, share, rec.id)) {
          toast(`${noFunds(rec.accountId, share, rec.id)}، فنصيبك اتسجل من غير حساب`, 4500);
          rec.accountId = null;
        }
        Store.put(rec);
        o.txId = rec.id;
      } else if (t) { Store.del(t.id); o.txId = null; }
    }
    Store.put(o);
  }
  /* ---------- telling an outing by voice: say what happened, see what was understood, answer only what's missing ---------- */
  let VO = null;
  const voKnown = () => [...new Set([...peopleSummary().map(p => p.name), ...Store.all('outing').flatMap(o => (o.people || []).filter(p => p.id !== 'me').map(p => p.name))])];
  const voItemKey = it => `${Parse.norm(it.name)}|${it.price}|${it.qty}`;
  const pick = (a, b, c) => (a !== undefined && a !== null ? a : b !== undefined && b !== null ? b : c);
  function voState() {
    const r = OutVoice.parseOuting(VO.text, { people: voKnown(), accounts: accounts().map(a => ({ id: a.id, name: a.name, kind: a.kind })) });
    const ov = VO.over;
    const people = r.people.filter(p => !ov.removed.includes(p.key));
    const keys = new Set(['me', ...people.map(p => p.key)]);
    /* «كل واحد دفع حاجته»: I record my part; nobody owes anybody. */
    const eachOwn = !!pick(ov.eachOwn, r.eachOwn, false);
    const payer = eachOwn ? 'me' : pick(ov.payer, r.payer, null);
    const st = {
      r, people, alone: !!ov.alone && !people.length,
      title: pick(ov.title, r.title, ''),
      /* Two identical lines («تيشيرت بـ450» twice) get their own keys, so ✕ removes just one. */
      items: (() => { const seen = {}; return r.items.map(it => { const k = voItemKey(it); seen[k] = (seen[k] || 0) + 1; return { ...it, key: k + '#' + seen[k] }; }); })().filter(it => it.price > 0 && !(ov.dropItems || []).includes(it.key)).map(it => {
        const e = it.eaters === 'all' ? 'all' : it.eaters.filter(k => keys.has(k));
        return { ...it, eaters: e === 'all' || !e.length || e.length === keys.size ? 'all' : e };
      }),
      payer: payer && keys.has(payer) ? payer : null,
      svc: pick(ov.svc, r.svc, 0), tax: pick(ov.tax, r.tax, 0),
      myShare: pick(ov.myShare, r.myShare, null),
      accountId: ov.accountId !== undefined ? ov.accountId : r.accountId,
      status: {}
    };
    people.forEach(p => { st.status[p.key] = eachOwn ? 'cash' : pick(ov.status[p.key], r.status[p.key], r.allStatus); });
    st.eachOwn = eachOwn;
    return st;
  }
  /* The outing as it would be saved (ids are fresh each time; only the last one is kept). */
  function voOuting(st) {
    const ids = { me: 'me' };
    const people = [{ id: 'me', name: 'أنا', paid: true }, ...st.people.map(p => { ids[p.key] = Store.uid('p'); return { id: ids[p.key], name: p.name, paid: false }; })];
    const items = st.items.map(it => ({ id: Store.uid('i'), name: it.name, qty: it.qty, price: it.price, people: it.eaters === 'all' ? [] : it.eaters.map(k => ids[k]).filter(Boolean) }));
    const payer = st.payer ? ids[st.payer] : 'me';
    const o = { type: 'outing', title: String(st.title || '').trim() || 'خروجة', date: today(), servicePct: Math.min(100, Number(st.svc) || 0), taxPct: Math.min(100, Number(st.tax) || 0), people, items, payer, debts: {}, skipDebts: [], story: VO.text.trim() };
    if (payer === 'me') {
      o.toDebts = true;
      o.accountId = st.accountId || null;
      st.people.forEach(p => { if (st.status[p.key] === 'cash') { o.skipDebts.push(ids[p.key]); people.find(x => x.id === ids[p.key]).paid = true; } });
    } else {
      o.toDebts = st.myShare === 'debt';
      o.accountId = st.myShare === 'cash' ? (st.accountId || null) : null;
    }
    return { o, ids };
  }
  /* What still needs an answer, most important first. */
  function voQuestions(st) {
    const q = [];
    const pp = (a, attrs, label, on) => `<button type="button" class="pp ${on ? 'on' : ''}" data-a="${a}" ${attrs}>${label}</button>`;
    if (!st.people.length && !st.alone) {
      const known = voKnown().slice(0, 14);
      q.push({ id: 'people', html: `<b>👥 مين كان معاك؟</b><span class="muted small">قول الأسامي في الرد تحت${known.length ? '، أو اختار' : ''}:</span><div class="people-pick">${known.map(n => pp('voAddName', `data-n="${esc(n)}"`, esc(n))).join('')}${pp('voAlone', '', 'كنت لوحدي')}</div>` });
    }
    if (!st.items.length) q.push({ id: 'items', html: '<b>🧾 أكلتوا إيه وبكام؟</b><span class="muted small">مثلاً «اكلنا تلات بيتزا كل واحدة بمية» أو «الحساب كله ستمية».</span>' });
    if (!st.payer) q.push({ id: 'payer', html: `<b>💳 مين دفع الحساب؟</b><div class="people-pick">${[['me', 'أنا'], ...st.people.map(p => [p.key, p.name])].map(([k, n]) => pp('voSet', `data-f="payer" data-v="${esc(k)}"`, esc(n))).join('')}${st.people.length ? pp('voSet', 'data-f="eachOwn" data-v="1"', 'كل واحد دفع حاجته') : ''}</div>` });
    const accQ = title => ({ id: 'account', html: `<b>${title}</b><div class="people-pick">${accounts().filter(a => ['cash', 'debit', 'wallet'].includes(a.kind)).map(a => pp('voSet', `data-f="accountId" data-v="${esc(a.id)}"`, esc(a.name))).join('')}${pp('voSet', 'data-f="accountId" data-v=""', 'من غير حساب')}</div>` });
    if (st.payer === 'me') {
      if (VO.over.accountId === undefined && !st.r.accountId) q.push(accQ(st.eachOwn ? '🏦 دفعت حاجتك من أنهي حساب؟' : '🏦 دفعت الحساب من أنهي حساب؟'));
      const unknown = st.people.filter(p => !st.status[p.key]);
      if (unknown.length) q.push({ id: 'status', html: `<b>🤝 مين دفعلك نصيبه في ساعتها، ومين يتسجل عليه دين (ليا)؟</b>${unknown.map(p => `<div class="vo-person"><span class="grow">${esc(p.name)}</span>${pp('voStatus', `data-k="${esc(p.key)}" data-v="debt"`, 'دين عليه')}${pp('voStatus', `data-k="${esc(p.key)}" data-v="cash"`, 'دفع في ساعتها')}</div>`).join('')}${unknown.length > 1 ? `<div class="btnrow">${pp('voStatusAll', 'data-v="debt"', 'كلهم دين')}${pp('voStatusAll', 'data-v="cash"', 'كلهم دفعوا')}</div>` : ''}` });
    } else if (st.payer) {
      const pn = (st.people.find(p => p.key === st.payer) || {}).name || '';
      if (!st.myShare) q.push({ id: 'myShare', html: `<b>🤝 ${esc(pn)} دفع عنك. نصيبك إيه اللي حصل فيه؟</b><div class="people-pick">${pp('voSet', 'data-f="myShare" data-v="debt"', `يتسجل عليا دين لـ ${esc(pn)}`)}${pp('voSet', 'data-f="myShare" data-v="cash"', 'اديته نصيبي في ساعتها')}${pp('voSet', 'data-f="myShare" data-v="treat"', 'هو عزمني')}</div>` });
      else if (st.myShare === 'cash' && VO.over.accountId === undefined && !st.r.accountId) q.push(accQ(`🏦 اديت ${esc(pn)} نصيبك من أنهي حساب؟`));
    }
    return q;
  }
  function voDraft(st) {
    const nameOf = k => k === 'me' ? 'أنا' : ((st.people.find(p => p.key === k) || {}).name || k);
    const rows = [];
    const row = (k, v) => rows.push(`<div class="vo-row"><span class="k">${k}</span><div class="v">${v}</div></div>`);
    row('👥', st.people.length ? `أنا، ${st.people.map(p => `${esc(p.name)} <button type="button" class="linkbtn" data-a="voRemove" data-k="${esc(p.key)}" aria-label="شيل ${esc(p.name)}">✕</button>`).join('، ')}` : st.alone ? 'أنا لوحدي' : '<span class="muted">لسه مش عارف مين كان معاك</span>');
    if (st.items.length) row('🧾', st.items.map(it => `<div class="vo-item"><span class="grow">${esc(it.name)}: ${it.qty > 1 ? `${it.qty} × ${money(it.price)} = ` : ''}<b>${money(it.qty * it.price)}</b> <small>${it.eaters === 'all' ? 'على الكل' : 'على ' + it.eaters.map(k => esc(nameOf(k))).join(' و')}</small></span><button type="button" class="vo-x" data-a="voDropItem" data-k="${esc(it.key)}" aria-label="شيل ${esc(it.name)}">✕</button></div>`).join(''));
    if (st.svc || st.tax) row('➕', `${st.svc ? `خدمة ${esc(st.svc)}%` : ''}${st.svc && st.tax ? ' · ' : ''}${st.tax ? `ضريبة ${esc(st.tax)}%` : ''}`);
    if (!st.items.length || !(st.people.length || st.alone)) return rows.join('');
    const { o, ids } = voOuting(st);
    const c = computeOuting(o);
    const shareOf = k => c.shares[ids[k]] || 0;
    const acc = id => id ? ((Store.get(id) || {}).name || '') : '';
    row('💰', `الإجمالي <b>${money(c.total)}</b> <small>${['me', ...st.people.map(p => p.key)].map(k => `${esc(nameOf(k))} ${moneyText(shareOf(k))}`).join(' · ')}</small>`);
    if (st.payer === 'me') {
      if (st.eachOwn) row('💳', `كل واحد دفع حاجته${st.accountId ? ` · انت من ${esc(acc(st.accountId))}` : ''}`);
      else row('💳', `انت دفعت${st.accountId ? ` من ${esc(acc(st.accountId))}` : VO.over.accountId === '' ? ' (من غير حساب)' : ''}`);
      const own = new Set(st.r.ownPaid || []);
      const lines = st.people.filter(p => st.status[p.key]).map(p => own.has(p.key) && shareOf(p.key) && st.status[p.key] === 'cash' ? `<span class="vo-ok">✓ ${esc(p.name)} دفع نصيبه ${moneyText(shareOf(p.key))} بنفسه</span>` : !shareOf(p.key) ? `<span class="vo-ok">✓ ${esc(p.name)} دفع لنفسه، مش داخل في الحساب ده</span>` : st.status[p.key] === 'cash' ? `<span class="vo-ok">✓ ${esc(p.name)} دفعلك ${moneyText(shareOf(p.key))} في ساعتها</span>` : `🤝 ${esc(p.name)} عليه ليك ${moneyText(shareOf(p.key))} <small>هيتسجل في الديون (ليا)</small>`);
      if (lines.length && !st.eachOwn) row('📒', lines.join('<br>'));
    } else if (st.payer) {
      const pn = esc(nameOf(st.payer));
      row('💳', `اللي دفع الحساب: ${pn}`);
      if (st.myShare) row('📒', st.myShare === 'debt' ? `🤝 عليك لـ ${pn} ${moneyText(shareOf('me'))} <small>هيتسجل في الديون (عليا)</small>` : st.myShare === 'cash' ? `<span class="vo-ok">✓ اديته نصيبك ${moneyText(shareOf('me'))}${st.accountId ? ` من ${esc(acc(st.accountId))}` : ''}</span>` : `🎁 ${pn} عزمك <small>نصيبك هيتسجل في المصاريف من غير ما فلوس تطلع منك</small>`);
    }
    return rows.join('');
  }
  function voiceOutingSheet(text) {
    VO = { text: text || '', over: { status: {}, removed: [] } };
    openSheet('احكيلي الخروجة', `<div class="stack">
      <p class="muted small" style="margin:0">احكي كل اللي حصل بكلامك: مين كان معاك، أكلتوا إيه وبكام، مين دفع ومن أنهي حساب، ومين دفعلك أو هيتسجل عليه دين. اللي مش هقدر أفهمه هسألك عليه.</p>
      <button type="button" class="vo-mic-big" data-a="voMic">🎙<span>اضغط واحكي</span></button>
      <span class="dictate-wrap"><textarea class="vo-story" data-vo-text aria-label="اللي حصل في الخروجة" placeholder="مثلاً: خرجت أنا وأحمد وسامي، أكلنا تلات بيتزا كل واحدة بمية وخمسين، وأحمد شرب عصير بخمسين، أنا دفعت من الكاش، وأحمد اداني فلوسه وسامي عليه."></textarea></span>
      <label class="f">اسم الخروجة<input data-vo-title autocomplete="off" placeholder="هتتسمى لوحدها من كلامك"></label>
      <div data-vo-out></div>
    </div>`, root => {
      const ta = root.querySelector('[data-vo-text]'), title = root.querySelector('[data-vo-title]');
      ta.value = VO.text;
      let t = null;
      ta.addEventListener('input', () => { VO.text = ta.value; clearTimeout(t); t = setTimeout(voPaint, 350); });
      title.addEventListener('input', () => { VO.over.title = title.value; });
      voPaint();
    });
  }
  function voPaint() {
    const out = sheetRoot.querySelector('[data-vo-out]');
    if (!out || !VO) return;
    const st = voState();
    const title = sheetRoot.querySelector('[data-vo-title]');
    if (title && VO.over.title === undefined) title.value = st.title;
    if (!VO.text.trim() && !st.people.length) { out.innerHTML = ''; return; }
    const qs = voQuestions(st);
    out.innerHTML = `<div class="section-head" style="margin-top:4px"><h2>فهمت كده</h2></div><div class="vo-draft">${voDraft(st)}</div>
      ${qs.length ? `<div class="section-head" style="margin-top:14px"><h2>محتاج أعرف</h2><span class="muted small">${qs.length}</span></div>
        <div class="stack">${qs.map(x => `<div class="vo-q" data-q="${x.id}">${x.html}</div>`).join('')}</div>` : ''}
      ${qs.length || st.items.length || st.people.length ? `<div class="shop-add" style="margin-top:10px"><span class="dictate-wrap"><input class="input" data-vo-answer placeholder="${qs.length ? 'رد بصوتك أو اكتب الرد هنا' : 'فيه حاجة غلط؟ قولها، زي «سامي ماكلش بيتزا» أو «شيل العصير»'}" autocomplete="off" aria-label="${qs.length ? 'ردك على السؤال' : 'صحّح حاجة'}"><button type="button" class="dictate-btn" data-a="dictate" aria-label="اتكلم">🎙</button></span><button type="button" class="btn ghost" data-a="voAnswer">${qs.length ? 'رد' : 'صحّح'}</button></div>` : ''}
      <button type="button" class="btn block" style="margin-top:14px" data-a="voCreate" ${qs.length ? 'disabled' : ''}>${qs.length ? 'جاوب على الأسئلة اللي فوق الأول' : 'اعمل الخروجة ✓'}</button>
      <p class="muted xs" style="margin-top:6px">بعد ما تتعمل تقدر تعدّل أي حاجة فيها من صفحتها.</p>`;
    const ans = out.querySelector('[data-vo-answer]');
    if (ans) {
      ans.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); A.voAnswer(); } });
      ans.addEventListener('dictate-end', () => { if (ans.value.trim()) A.voAnswer(); });
    }
  }
  /* A spoken or typed answer joins the story, shaped by the question it answers, and everything is understood again. */
  function voAddText(s) {
    VO.text = (VO.text.trim() ? VO.text.trim() + '، ' : '') + s;
    const ta = sheetRoot.querySelector('[data-vo-text]');
    if (ta) ta.value = VO.text;
    voPaint();
  }

  /* A short picture of what was understood, to tell the user what a correction changed. */
  function voSnap(st) {
    const nm = k => k === 'me' ? 'أنا' : ((st.people.find(p => p.key === k) || {}).name || k);
    return {
      people: st.people.map(p => p.name),
      items: st.items.map(it => ({ name: it.name, qty: it.qty, price: it.price, on: it.eaters === 'all' ? 'الكل' : it.eaters.map(nm).join(' و') })),
      payer: st.payer ? nm(st.payer) : '', myShare: st.myShare || '', svc: st.svc || 0, tax: st.tax || 0,
      acc: st.accountId ? ((Store.get(st.accountId) || {}).name || '') : '',
      status: Object.fromEntries(st.people.map(p => [p.name, st.status[p.key] || '']))
    };
  }
  function voDiff(a, b) {
    const out = [];
    b.people.filter(n => !a.people.includes(n)).forEach(n => out.push(`ضفت ${n}`));
    a.people.filter(n => !b.people.includes(n)).forEach(n => out.push(`شيلت ${n}`));
    const left = [...a.items];
    b.items.forEach(it => {
      const i = left.findIndex(x => x.name === it.name);
      if (i < 0) { out.push(`ضفت ${it.name} ${moneyText(it.qty * it.price)}`); return; }
      const was = left.splice(i, 1)[0];
      if (was.qty * was.price !== it.qty * it.price || was.qty !== it.qty) out.push(`${it.name} بقت ${it.qty > 1 ? it.qty + ' × ' : ''}${moneyText(it.price)}`);
      if (was.on !== it.on) out.push(`${it.name} بقت على ${it.on}`);
    });
    left.forEach(x => out.push(`شيلت ${x.name}`));
    if (a.payer !== b.payer && b.payer) out.push(`اللي دفع: ${b.payer}`);
    if (a.myShare !== b.myShare && b.myShare) out.push(b.myShare === 'debt' ? 'نصيبك هيتسجل دين عليك' : b.myShare === 'cash' ? 'نصيبك اديته في ساعتها' : 'اتعزمت');
    if (a.svc !== b.svc) out.push(`الخدمة ${b.svc}%`);
    if (a.tax !== b.tax) out.push(`الضريبة ${b.tax}%`);
    if (a.acc !== b.acc && b.acc) out.push(`من ${b.acc}`);
    Object.keys(b.status).forEach(n => { if (a.status[n] !== b.status[n] && b.status[n]) out.push(b.status[n] === 'debt' ? `${n} عليه دين` : `${n} دفع في ساعتها`); });
    return out.slice(0, 4);
  }
  function outingText(o) {
    const c = computeOuting(o);
    return [`🍕 حساب ${o.title}`, '', ...(o.items || []).map(i => `• ${i.name}${i.qty > 1 ? ' ×' + i.qty : ''}: ${moneyText(i.price * i.qty)}`), '',
      `الخدمة: ${moneyText(c.service)}`, `الضريبة: ${moneyText(c.tax)}`, `الإجمالي: ${moneyText(c.total)}`, '',
      ...(o.people || []).map(p => `${p.name}: ${moneyText(c.shares[p.id])}${p.paid ? ' ✓' : ''}`)].join('\n');
  }

  /* ---------- online sync (an account, then everything stays in step by itself) ---------- */
  let syncE = null;
  const SYNC_ERR = {
    invalid_credentials: 'الإيميل أو كلمة السر غلط', invalid_grant: 'الإيميل أو كلمة السر غلط',
    email_not_confirmed: 'لازم تأكد الإيميل الأول بالكود اللي اتبعتلك', otp_expired: 'الكود غلط أو خلص وقته. اطلب كود جديد',
    weak_password: 'كلمة السر ضعيفة، خليها 8 حروف أو أكتر', offline: 'مفيش نت دلوقتي. جرّب لما النت يرجع',
    'wrong-key': 'كلمة السر دي مش بتفتح البيانات اللي على النت', over_email_send_rate_limit: 'استنى شوية قبل ما تطلب كود تاني',
    over_request_rate_limit: 'محاولات كتير. استنى دقيقة وجرّب تاني', user_already_exists: 'الإيميل ده عليه حساب. اختار «عندي حساب»',
    validation_failed: 'الإيميل مكتوب غلط', email_address_invalid: 'الإيميل مكتوب غلط', 'key-changed': 'كلمة السر اتغيرت من جهاز تاني. ادخل بالجديدة'
  };
  const syncErr = e => SYNC_ERR[e && e.code] || SYNC_ERR[e && e.message] || ('حصلت مشكلة: ' + ((e && e.message) || ''));
  const inEn = () => !!(window.I18N && I18N.lang === 'en');
  function ago(ms) {
    const m = Math.round((Date.now() - (ms || 0)) / 60000), h = Math.round(m / 60), d = Math.round(m / 1440);
    if (inEn()) return !ms ? 'not yet' : m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${h} h ago` : `${d} d ago`;
    return !ms ? 'لسه' : m < 1 ? 'دلوقتي' : m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${h} ساعة` : `من ${d} يوم`;
  }
  function syncLine(st) {
    if (!st.signedIn) return 'مقفولة · بياناتك على الجهاز ده بس';
    if (st.needLogin) return '🔑 محتاج تدخل حسابك تاني';
    if (st.running) return '⏳ بيزامن…';
    if (st.error === 'offline') return `مفيش نت · هيزامن لوحده لما يرجع${st.pending ? ` · ${st.pending} تغيير مستني` : ''}`;
    if (st.error) return '⚠ المزامنة وقفت، جرّب تاني';
    return `✓ متزامن ${ago(st.lastSync)}${st.pending ? ` · ${st.pending} تغيير مستني` : ''}`;
  }
  const CONFLICT_FIELD = { amount: 'المبلغ', note: 'الملاحظة', name: 'الاسم', date: 'التاريخ', catId: 'البند', accountId: 'الحساب', person: 'الاسم', title: 'العنوان', budget: 'الميزانية', opening: 'الرصيد', '*': 'المسح' };
  const conflictVal = (field, v) => v === undefined || v === null || v === '' ? '—' : v === 'deleted' ? 'اتمسح' : v === 'kept' ? 'فضل موجود'
    : field === 'amount' || field === 'opening' || field === 'budget' ? moneyText(v) : field === 'catId' ? catOf(v).name : field === 'accountId' ? ((Store.get(v) || {}).name || '—') : typeof v === 'object' ? '…' : String(v);
  function syncSection() {
    const st = syncE ? syncE.status() : { ready: false };
    if (!st.ready) return '';
    const body = !st.signedIn ? `<div class="stack"><ul class="sync-perks">
          <li><span>📱💻</span>موبايلك وكمبيوترك واللينك على النت، كلهم نفس البيانات</li>
          <li><span>⚡</span>بتتزامن لوحدها بعد كل حاجة تسجلها، من غير ما تدوس حاجة</li>
          <li><span>🔐</span>مقفولة بكلمة سرك قبل ما تطلع، محدش يقدر يقراها غيرك</li>
          <li><span>🛟</span>لو الموبايل ضاع أو اتمسح، بياناتك مستنياك</li></ul>
        <div class="btnrow"><button class="btn" data-a="syncAuth" data-m="up">اعمل حساب</button><button class="btn ghost" data-a="syncAuth" data-m="in">عندي حساب</button></div></div>`
      : `<div class="stack"><p class="small" style="margin:0">${esc(st.email)}<br><span class="muted">${esc(syncLine(st))}</span></p>
        ${st.needLogin ? `<button class="btn block" data-a="syncAuth" data-m="in">ادخل تاني</button>` : `<button class="btn block" data-a="syncNow">☁️ زامن دلوقتي</button>`}
        ${st.conflicts.length ? `<details class="sync-conf"><summary class="small">اتعدّل على جهازين في نفس الوقت (${st.conflicts.length}) · اتاخد الأحدث</summary>
          <div class="stack" style="margin-top:8px">${st.conflicts.map((c, i) => {
            const rec = Store.raw(c.id) || {};
            const what = rec.note || rec.name || rec.person || rec.title || '';
            const f = c.field.split('.')[0];
            const canBack = c.field === '*' ? c.kept === 'deleted' : !/[.[]/.test(c.field);
            const fn = CONFLICT_FIELD[f] || f, kv = conflictVal(f, c.kept), ov = conflictVal(f, c.other);
            const line = inEn() ? `${fn}${what ? ` of «${what}»` : ''}: kept ${kv} instead of ${ov}` : `${fn}${what ? ` في «${what}»` : ''}: اتاخد ${kv} بدل ${ov}`;
            return `<div class="small">${esc(line)}
              ${canBack ? `<button class="linkbtn" data-a="syncRestore" data-i="${i}">رجّع ${esc(conflictVal(f, c.other))}</button>` : ''}</div>`;
          }).join('')}<button class="linkbtn" data-a="syncClearConf">تمام، شيل القايمة دي</button></div></details>` : ''}
        <div class="btnrow"><button class="btn ghost" data-a="syncPw">غيّر كلمة السر</button><button class="btn ghost" data-a="syncOut">اطلع من الحساب</button></div></div>`;
    return { sub: st.signedIn ? `${st.email} · ${syncLine(st).replace(/^✓ /, '')}` : 'مش شغالة · تتعمل في دقيقة', body };
  }
  /* The cloud on the home top bar: always there, so sync is easy to find. Green dot = synced, red = needs a look. */
  function cloudState() {
    const st = syncE ? syncE.status() : null;
    if (!st || !st.ready) return null;
    if (!st.signedIn) return 'off';
    if (st.needLogin || (st.error && st.error !== 'offline')) return 'warn';
    return st.running ? 'busy' : 'ok';
  }
  function cloudBtn() {
    const s = cloudState();
    if (!s) return '';
    const label = { off: 'المزامنة على النت', ok: 'المزامنة شغالة', busy: 'بيزامن', warn: 'المزامنة محتاجة تبص عليها' }[s];
    return `<button class="iconbtn cloud ${s}" data-a="syncSheet" aria-label="${label}">☁️${s === 'off' ? '' : '<span class="dot"></span>'}</button>`;
  }
  function syncSheet() {
    const x = syncSection(); if (!x) return;
    openSheet('☁️ المزامنة على النت', x.body);
  }
  function syncAuthSheet(mode, email) {
    const up = mode === 'up';
    openSheet(up ? 'حساب جديد للمزامنة' : 'ادخل حسابك', `<form data-f="syncAuth" data-m="${up ? 'up' : 'in'}" class="stack">
      <label class="f">الإيميل<input name="email" type="email" inputmode="email" autocomplete="username" required value="${esc(email || '')}" dir="ltr"></label>
      <label class="f">كلمة السر<input name="password" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" required minlength="8" dir="ltr"></label>
      ${up ? `<label class="f">اكتبها تاني<input name="password2" type="password" autocomplete="new-password" required dir="ltr"></label>
      <p class="small muted" style="margin:0">🔐 كلمة السر دي هي اللي بتقفل بياناتك قبل ما تطلع على النت، فمحدش يقدر يقراها، ولا حتى صاحب السيرفر. لو نسيتها، النسخة اللي على النت مش هتتفتح، بس اللي على أجهزتك هيفضل سليم ويترفع تاني.</p>` : ''}
      <button class="btn block">${up ? 'اعمل الحساب' : 'ادخل'}</button>
      ${up ? '' : `<button type="button" class="linkbtn" data-a="syncForgot">نسيت كلمة السر؟</button>`}
    </form>`);
  }
  function syncCodeSheet(email, kind, password) {
    S.syncPw = password || S.syncPw || '';
    const rec = kind === 'recovery';
    openSheet(rec ? 'كلمة سر جديدة' : 'أكّد الإيميل', `<form data-f="syncCode" data-k="${kind}" data-e="${esc(email)}" class="stack">
      <p class="small" style="margin:0">بعتنا كود من 6 أرقام على <b dir="ltr">${esc(email)}</b>. لو مش لاقيه، بص في الـ Spam.</p>
      <label class="f">الكود<input name="code" inputmode="numeric" autocomplete="one-time-code" required maxlength="8" dir="ltr" style="letter-spacing:6px;text-align:center;font-size:20px"></label>
      ${rec ? `<label class="f">كلمة السر الجديدة<input name="password" type="password" autocomplete="new-password" required minlength="8" dir="ltr"></label>
      <label class="f">اكتبها تاني<input name="password2" type="password" autocomplete="new-password" required dir="ltr"></label>
      <p class="small muted" style="margin:0">⚠️ النسخة القديمة اللي على النت مقفولة بكلمة السر القديمة، فهتتمسح، والجهاز ده هيرفع بياناته من الأول. لو عندك جهاز تاني عليه حاجات مش هنا، ادخل منه بعد كده وهيرفعها هو كمان.</p>` : ''}
      <button class="btn block">${rec ? 'غيّر كلمة السر' : 'أكّد'}</button>
      <button type="button" class="linkbtn" data-a="syncResend" data-e="${esc(email)}" data-k="${kind}">ابعت كود تاني</button>
    </form>`);
  }
  /* This device has its own data and so does the account: the user picks. */
  function syncJoinSheet() {
    openSheet('عندك بيانات هنا وعلى الحساب', `<div class="stack">
      <p class="small" style="margin:0">الجهاز ده عليه بيانات، والحساب عليه بيانات من جهاز تاني. تحب تعمل إيه؟</p>
      <button class="btn block" data-a="syncJoin" data-c="merge">🔀 ادمجهم مع بعض (الأحسن)</button>
      <p class="xs muted" style="margin:-4px 0 4px">كل حاجة من الناحيتين تفضل. لو نفس الحاجة اتعدلت في الاتنين، الأحدث هو اللي يفضل.</p>
      <button class="btn ghost block" data-a="syncJoin" data-c="server">☁️ خد اللي على الحساب بس</button>
      <p class="xs muted" style="margin:-4px 0 4px">بيانات الجهاز ده تتمسح وتتبدل باللي على الحساب.</p>
      <button class="btn ghost block" data-a="syncJoin" data-c="mine">📱 خلّي اللي على الجهاز ده بس</button>
      <p class="xs muted" style="margin:-4px 0 0">اللي على الحساب يتمسح ويترفع مكانه اللي هنا.</p></div>`);
    S.syncJoining = true;
  }
  /* Does this device hold anything the user made (more than the empty starting records)? */
  const hasOwnData = () => Store.rawAll().some(r => !r.deleted && !['household', 'category', 'account'].includes(r.type))
    || Store.all('account').length > 1 || Store.all('account').some(a => Number(a.opening));
  async function afterLogin(res) {
    closeSheet();
    if (res.serverHas && hasOwnData()) return syncJoinSheet();
    toast('☁️ اتوصلت. بيزامن…');
    /* A fresh device (just the starting records) takes the account's data as it is, so nothing is doubled. */
    const first = !Store.household();
    if (first) { S.joining = !!res.serverHas; render(); }
    try { if (res.serverHas) await syncE.firstJoin('server'); else await syncE.syncNow(); } finally { if (first) { S.joining = false; render(); } }
    afterRemote();
    if (!first || Store.household()) toast('✓ المزامنة شغالة. أي حاجة تسجلها هتتزامن لوحدها', 3500);
  }
  function afterRemote() {
    if (!window.__ready) return;
    if (sheetOpen || calcEl || pickerEl) { S.renderLater = true; return; }
    render(); pushReminders();
  }
  async function wipeKeepDevice() {
    const d = Store.device(), st = Store.syncState();
    await Store.wipe();
    await Store.setDevice(d);
    await Store.setSyncState(st);
  }
  /* The «forgot password» email link opens the web copy with a one-time sign-in in the address (#access_token=…&type=recovery). */
  function takeAuthLink() {
    const h = new URLSearchParams(location.hash.replace(/^#/, ''));
    if (!h.get('access_token') && !h.get('error_code')) return;
    history.replaceState(null, '', location.pathname + location.search + '#/settings');
    if (h.get('error_code')) { S.syncLinkErr = h.get('error_code') === 'otp_expired' ? 'اللينك ده خلص وقته أو اتستخدم قبل كده. اطلب لينك جديد' : 'اللينك ده مش شغال. اطلب لينك جديد'; return; }
    if (h.get('type') !== 'recovery') return;
    let email = '', id = '';
    try { const p = JSON.parse(atob(h.get('access_token').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); email = p.email || ''; id = p.sub || ''; } catch (e) { }
    S.syncRecovery = { email, session: { access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), user: { id } } };
  }
  function syncNewPwSheet() {
    const r = S.syncRecovery; if (!r) return;
    openSheet('كلمة سر جديدة', `<form data-f="syncNewPw" class="stack">
      <p class="small" style="margin:0">للحساب <b dir="ltr">${esc(r.email)}</b></p>
      <label class="f">كلمة السر الجديدة<input name="password" type="password" autocomplete="new-password" required minlength="8" dir="ltr"></label>
      <label class="f">اكتبها تاني<input name="password2" type="password" autocomplete="new-password" required dir="ltr"></label>
      <p class="small muted" style="margin:0">⚠️ النسخة القديمة اللي على النت مقفولة بكلمة السر القديمة، فهتتمسح. بعد كده ادخل بكلمة السر الجديدة على موبايلك وكمبيوترك، وهما هيرفعوا بياناتهم تاني.</p>
      <button class="btn block">غيّر كلمة السر</button>
    </form>`);
  }
  /* Signed in and synced within the last week: the account holds a copy. */
  function syncedOk() {
    if (!syncE || !syncE.signedIn()) return false;
    const s = syncE.status();
    return !s.needLogin && !!s.lastSync && Date.now() - s.lastSync < 7 * 864e5;
  }
  function startSync() {
    if (!window.Sync || !window.DAFTARI_SYNC) return;
    takeAuthLink();
    syncE = Sync.Engine({ store: Store, config: window.DAFTARI_SYNC, onRemote: afterRemote, wipeLocal: wipeKeepDevice, after: () => shareE && shareE.run() });
    shareE = Share.Engine({ store: Store, sync: syncE, host: shareHost });
    let lastNeed = false;
    syncE.onStatus(st => {
      if (st.needLogin && !lastNeed) toast(st.error === 'key-changed' ? '🔑 كلمة السر اتغيرت من جهاز تاني. ادخل بالجديدة من الإعدادات' : '🔑 المزامنة محتاجة تدخل حسابك تاني (من الإعدادات)', 5000);
      lastNeed = st.needLogin;
      if (S.route === 'settings' && !sheetOpen) render();
      const cb = document.querySelector('.topbar .iconbtn.cloud');
      if (cb) cb.outerHTML = cloudBtn();
    });
    addEventListener('online', () => syncE.schedule(400));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - syncE.status().lastSync > 30000) syncE.schedule(300); });
    setInterval(() => { if (document.visibilityState === 'visible') syncE.syncNow(); }, 5 * 60000);
    /* With shared items the other side may be waiting: look every minute while the app is open. */
    setInterval(() => { if (document.visibilityState === 'visible' && shareE.ready()) syncE.syncNow(); }, 60000);
  }

  /* ---------- native & files ---------- */
  function shareText(text) {
    if (Native) return Native.shareText(text);
    if (navigator.share) return navigator.share({ text }).catch(() => {});
    navigator.clipboard && navigator.clipboard.writeText(text);
    toast('اتنسخ');
  }
  /* Outside the Android app (the iPhone home-screen version) a file goes through the phone's share menu, so «حفظ في الملفات» works; else it's downloaded. */
  function webShareFile(name, blob) {
    try {
      const f = new File([blob], name, { type: blob.type });
      /* Only on phones/tablets: on a computer a plain download (to Downloads) is what you expect. */
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f] }).catch(() => {}); return true; }
    } catch (e) { }
    return false;
  }
  function shareFile(name, text) {
    if (Native) return Native.shareFile(name, text);
    if (webShareFile(name, new Blob([text], { type: 'text/plain' }))) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  /* ---------- the printable report (PDF through the phone's print screen) and a tidy Excel file ---------- */
  const TX_KIND = t => t.kind === 'expense' ? (t.commitmentId || t.source === 'commitment' ? 'التزام' : 'مصروف') : t.kind === 'income' ? (t.payoutOf ? 'قبض جمعية' : 'دخل')
    : t.role === 'move' || (t.kind === 'transfer' && (t.amanaId || t.debtId)) ? (t.amanaId ? 'نقل أمانة' : 'نقل دين') : t.kind === 'transfer' ? 'تحويل' : t.kind === 'debt' ? (t.role === 'pay' ? 'سداد دين' : 'دين') : t.kind === 'amana' ? (t.role === 'return' ? 'رجوع أمانة' : 'أمانة') : t.kind;
  /* Money that went out (−) or came in (+) for one entry, as the report shows it. */
  const txSign = t => t.kind === 'expense' ? -1 : t.kind === 'income' ? 1 : t.kind === 'transfer' ? 0 : t.flow === 'in' ? 1 : -1;
  function reportData(scope) {
    const all = scope === 'all', p = curP();
    const inP = allTx().filter(t => all || inPeriod(t.date, p)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : Store.createdOf(a) - Store.createdOf(b)));
    const isCom = t => t.kind === 'expense' && (t.commitmentId || t.source === 'commitment');
    const exp = inP.filter(t => t.kind === 'expense' && !isCom(t)), com = inP.filter(isCom), inc = inP.filter(t => t.kind === 'income');
    const group = list => { const m = new Map(); list.forEach(t => { const c = catOf(t.catId); const g = m.get(t.catId) || { name: `${c.emoji || ''} ${c.name}`.trim(), total: 0, count: 0 }; g.total += t.amount; g.count++; m.set(t.catId, g); }); return [...m.values()].sort((a, b) => b.total - a.total); };
    const comBy = (() => { const m = new Map(); com.forEach(t => { const c = t.commitmentId && Store.get(t.commitmentId); const k = t.commitmentId || t.note; const g = m.get(k) || { name: c ? c.name : (t.note || 'التزام'), kind: c ? (COM_KINDS[c.kind] || c.kind || '') : '', total: 0, count: 0 }; g.total += t.amount; g.count++; m.set(k, g); }); return [...m.values()].sort((a, b) => b.total - a.total); })();
    const tx = allTx(), moves = Store.all('fundmove');
    /* Every account, hidden ones too: its balance, the amanat of others kept in it, what was set aside from it for savings, and what's really yours. */
    const accs = accounts().map(a => {
      const balance = accountBalance(a, tx, moves);
      const held = amanaHeld(new Set([a.id]));
      return { name: a.name, kind: kindInfo(a.kind)[1], balance, held, own: balance - held, hidden: !!a.hideTotal, liab: isLiability(a.kind) };
    });
    const keys = [...new Set([...Store.all('debt').filter(d => !d.fundId && d.person).map(d => personKey(d.person)), ...amanat().map(a => personKey(a.person))])];
    const people = keys.map(personState).filter(P => P && (P.lent || P.borrowed || P.given || P.held)).sort((a, b) => (b.lent + b.borrowed + b.given + b.held) - (a.lent + a.borrowed + a.given + a.held));
    const commits = Store.all('commitment').map(c => ({ c, n: commitmentNext(c), g: gameyaPayout(c) })).filter(x => x.n || (x.g && x.g.totalLeft));
    const spent = sum(exp, t => t.amount), comT = sum(com, t => t.amount), income = sum(inc, t => t.amount);
    /* «الفلوس اللي معاك فعلاً» exactly as on the accounts page: only the accounts ticked in its filter, minus others' amanat in them. */
    const mine = sum(accs.filter(a => !a.hidden && (!a.liab || a.balance > 0)), a => a.balance) - sum(accs.filter(a => !a.hidden), a => a.held);
    /* Savings funds stand on their own: money moved there isn't in any account any more. */
    const funds = Store.all('fund').map(f => {
      const mv = moves.filter(m => m.fundId === f.id);
      return {
        name: `${f.emoji || '🏦'} ${f.name}`, monthly: Number(f.monthly) || 0, target: Number(f.target) || 0,
        put: sum(mv.filter(m => m.amount > 0), m => m.amount),
        took: -sum(mv.filter(m => m.amount < 0 && !m.debtId), m => m.amount),
        lent: -sum(mv.filter(m => m.amount < 0 && m.debtId), m => m.amount),
        owed: sum(Store.all('debt').filter(d => d.fundId === f.id), d => debtRemaining(d)),
        total: sum(mv, m => m.amount)
      };
    });
    return {
      all, p, title: all ? 'كل الفترات' : periodLabel(p), rows: inP, exp, com, inc, byCat: group(exp), incCat: group(inc), comBy, accs, people, commits, spent, comT, income,
      net: income - spent - comT, mine, funds, savings: sum(funds, f => f.total), owedToMe: sum(people, P => P.lent), iOwe: sum(people, P => P.borrowed), comHidden: !!hh().commitOut
    };
  }
  /* What «صافي الفترة» means, said once in the same words on screen, in the PDF and in Excel. */
  const NET_NOTE = 'صافي الفترة = الدخل − المصاريف − الالتزامات اللي اتدفعت في الفترة. يعني اللي فضل من دخل الفترة بعد كل اللي اتصرف، ولو بالسالب يبقى صرفت أكتر من الدخل.';
  const MINE_NOTE = 'الفلوس اللي معاك فعلاً = أرصدة الحسابات المحسوبة في فلتر صفحة حساباتي − أمانات الناس اللي فيها، زي الصفحة بالظبط. فلوس التحويش مش جوه أي حساب، وهي في جدول لوحدها.';
  const repT = L => s => L === 'en' && window.I18N ? window.I18N.tr(s) : s;
  /* Names and notes the user typed: translated only when the whole of it is known (a ready-made category), never half of it. */
  const repOwn = T => s => { s = String(s || ''); const t = T(s); return /[\u0600-\u06FF]/.test(t) ? s : t; };
  const repTimes = (n, en) => !n ? '' : en ? (n === 1 ? 'once' : `${n} times`) : n === 1 ? 'مرة واحدة' : n === 2 ? 'مرتين' : n > 2 && n < 11 ? `${n} مرات` : `${n} مرة`;
  const isoDate = s => { const [y, m, d] = String(s).split('-'); return d ? `${d}/${m}/${y}` : s; };

  function reportHtml(R, L) {
    const T = repT(L), en = L === 'en', own = repOwn(T), kept = [];
    /* The page is translated as one text at the end; what the user typed is set aside until then. */
    const keep = s => `\uE000${kept.push(esc(s)) - 1}\uE001`, u = s => keep(own(s));
    const dash = v => v ? m(v) : '—';
    const m = (v, sign) => `<span dir="ltr">${sign || ''}${esc(fmt(v))}</span> ${esc(sym())}`;
    const card = (label, v, tone, foot) => `<div class="kpi ${tone || ''}"><small>${label}</small><b>${m(v)}</b>${foot ? `<i>${foot}</i>` : ''}</div>`;
    const table = (head, rows, foot, cls) => rows.length ? `<table class="${cls || ''}"><thead><tr>${head.map(h => { const k = /^<span class="([cn])">/.exec(h); return `<th${k ? ` class="${k[1]}"` : ''}>${h}</th>`; }).join('')}</tr></thead><tbody>${rows.join('')}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table>` : '<p class="none">مفيش حاجة هنا</p>';
    const bar = v => `<span class="bar"><i style="width:${Math.max(2, Math.round(v / (R.spent || 1) * 100))}%"></i></span>`;
    const pct = v => R.spent ? Math.round(v / R.spent * 100) + '%' : '';
    const net = R.net;
    const html = `<!doctype html><html lang="${en ? 'en' : 'ar'}" dir="${en ? 'ltr' : 'rtl'}"><head><meta charset="utf-8"><title>اظبطها - ${esc(R.title)}</title><style>
      @page { size: A4; margin: 12mm 11mm 14mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      body { font-family: ${en ? "'Segoe UI', Roboto, Arial" : "'Noto Naskh Arabic', 'Segoe UI', Tahoma"}, sans-serif; color: #1b1f33; margin: 0; font-size: 11.5px; line-height: 1.45; }
      header { background: linear-gradient(135deg, #141c36, #1f2a4d 60%, #35467a); color: #fff; border-radius: 16px; padding: 18px 20px; display: flex; justify-content: space-between; align-items: center; }
      header h1 { margin: 0; font-size: 24px; letter-spacing: .3px; } header .per { margin: 3px 0 0; font-size: 14px; opacity: .95; } header .when { text-align: end; font-size: 11px; opacity: .8; }
      .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 12px 0 0; }
      .kpi { border: 1px solid #dee1ee; border-radius: 12px; padding: 10px 12px; background: #f7f8fe; break-inside: avoid; }
      .kpi small { display: block; color: #5b6078; font-size: 11px; margin-bottom: 3px; } .kpi b { font-size: 17px; font-weight: 800; } .kpi i { display: block; font-style: normal; color: #6b718a; font-size: 10px; margin-top: 3px; }
      .kpi.main { background: #1f2a4d; border-color: #1f2a4d; color: #fff; } .kpi.main small, .kpi.main i { color: #c6cde3; }
      .kpi.bad b { color: #b3261e; } .kpi.good b { color: #12703f; } .kpi.main.bad { background: #8f2a21; border-color: #8f2a21; } .kpi.main.bad b { color: #fff; }
      .explain { background: #fff8e6; border: 1px solid #f1dfae; border-radius: 10px; padding: 8px 12px; margin: 8px 0 0; color: #6b5a24; font-size: 10.5px; }
      h2 { font-size: 14px; margin: 18px 0 8px; display: flex; align-items: center; gap: 8px; color: #1f2a4d; break-after: avoid; }
      h2::after { content: ''; flex: 1; height: 2px; background: linear-gradient(to ${en ? 'right' : 'left'}, #1f2a4d, transparent); }
      table { width: 100%; border-collapse: separate; border-spacing: 0; border: 1px solid #dee1ee; border-radius: 10px; overflow: hidden; }
      .em { width: 1.35em; height: 1.35em; vertical-align: -.32em; } h2 .em { width: 22px; height: 22px; vertical-align: -5px; }
      th { background: #e9ecf6; color: #1f2a4d; font-weight: 800; padding: 7px 9px; text-align: start; font-size: 11px; border-bottom: 1px solid #d3d8ea; }
      td { padding: 6px 9px; border-bottom: 1px solid #eef0f8; vertical-align: middle; }
      tbody tr:nth-child(even) td { background: #fafbff; } tbody tr:last-child td { border-bottom: 0; }
      tr { break-inside: avoid; } thead { display: table-header-group; }
      td.n, th.n { text-align: end; white-space: nowrap; font-variant-numeric: tabular-nums; } td.c, th.c { text-align: center; }
      tfoot td { font-weight: 800; background: #e9ecf6; border-top: 2px solid #1f2a4d; border-bottom: 0; }
      .neg { color: #b3261e; } .pos { color: #12703f; } .muted { color: #6b718a; }
      .share div { display: flex; align-items: center; gap: 7px; white-space: nowrap; color: #6b718a; } .share span:last-child { min-width: 28px; }
      .bar { flex: 1; min-width: 44px; height: 7px; background: #e6e8f2; border-radius: 9px; overflow: hidden; } .bar i { display: block; height: 100%; background: #1f2a4d; border-radius: 9px; }
      .pill { display: inline-block; padding: 1px 7px; border-radius: 9px; font-size: 10px; background: #eef0f8; color: #4b5168; }
      .pill.exp { background: #fdeceb; color: #b3261e; } .pill.inc { background: #e6f4ec; color: #12703f; } .pill.com { background: #fff3dc; color: #8a5a00; } .pill.debt { background: #e8eefc; color: #2c3b70; }
      .note { color: #5b6078; font-size: 10.5px; margin: 6px 0 0; } .none { color: #6b718a; margin: 4px 0; }
      .two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; align-items: start; }
    </style></head><body>
      <header><div><h1>اظبطها</h1><p class="per">تقرير ${esc(R.title)}</p></div><div class="when">اتعمل<br><b>${esc(isoDate(today()))}</b>${syncedOk() ? '' : '<br>بياناتك على جهازك بس'}</div></header>
      <div class="kpis">
        ${card('الدخل', R.income, 'good', repTimes(R.inc.length, en))}${card('المصاريف', R.spent, '', repTimes(R.exp.length, en))}${card('الالتزامات اللي اتدفعت', R.comT, '', R.comHidden ? 'مش محسوبة في المصاريف' : repTimes(R.com.length, en))}
        ${card('صافي الفترة', net, 'main ' + (net < 0 ? 'bad' : ''), 'الدخل − المصاريف − الالتزامات')}${card('الفلوس اللي معاك فعلاً', R.mine, R.mine < 0 ? 'bad' : '', 'زي فلتر صفحة حساباتي')}${card('ليك عند الناس / عليك', R.owedToMe - R.iOwe, R.owedToMe - R.iOwe < 0 ? 'bad' : 'good', `ليك ${esc(moneyText(R.owedToMe))} · عليك ${esc(moneyText(R.iOwe))}`)}
      </div>
      <p class="explain">ℹ️ ${NET_NOTE}<br>${MINE_NOTE}</p>
      <div class="two"><div><h2>🧾 المصاريف حسب البند</h2>${table(['البند', '<span class="c">المرات</span>', '<span class="n">المبلغ</span>', 'النسبة'], R.byCat.map(g => `<tr><td>${u(g.name)}</td><td class="c">${g.count}</td><td class="n">${m(g.total)}</td><td class="share"><div>${bar(g.total)}<span>${pct(g.total)}</span></div></td></tr>`), `<tr><td>الإجمالي</td><td class="c">${R.exp.length}</td><td class="n">${m(R.spent)}</td><td></td></tr>`)}</div>
      <div><h2>💰 الدخل</h2>${table(['البند', '<span class="c">المرات</span>', '<span class="n">المبلغ</span>'], R.incCat.map(g => `<tr><td>${u(g.name)}</td><td class="c">${g.count}</td><td class="n pos">${m(g.total)}</td></tr>`), R.incCat.length ? `<tr><td>الإجمالي</td><td class="c">${R.inc.length}</td><td class="n">${m(R.income)}</td></tr>` : '')}
      <h2>🔔 الالتزامات اللي اتدفعت</h2>${table(['الالتزام', 'النوع', '<span class="c">المرات</span>', '<span class="n">المبلغ</span>'], R.comBy.map(g => `<tr><td>${u(g.name)}</td><td><span class="pill com">${esc(g.kind)}</span></td><td class="c">${g.count}</td><td class="n">${m(g.total)}</td></tr>`), R.comBy.length ? `<tr><td>الإجمالي</td><td></td><td class="c">${R.com.length}</td><td class="n">${m(R.comT)}</td></tr>` : '')}</div></div>
      <h2>💳 الحسابات دلوقتي</h2>${table(['الحساب', 'النوع', '<span class="n">الرصيد</span>', '<span class="n">أمانات ناس فيه</span>', '<span class="n">بتاعك</span>'], R.accs.map(a => `<tr><td>${u(a.name)}${a.hidden ? ' <span class="pill">مش محسوب بره</span>' : ''}</td><td class="muted">${esc(a.kind)}</td><td class="n ${a.balance < 0 ? 'neg' : ''}">${m(a.balance)}</td><td class="n muted">${a.held ? m(a.held) : '—'}</td><td class="n ${a.own < 0 ? 'neg' : ''}"><b>${m(a.own)}</b></td></tr>`), `<tr><td>الإجمالي</td><td></td><td class="n">${m(sum(R.accs, a => a.balance))}</td><td class="n">${dash(sum(R.accs, a => a.held))}</td><td class="n">${m(sum(R.accs, a => a.own))}</td></tr>`)}
      ${R.funds.length ? `<h2>🏦 صناديق التحويش (لوحدها)</h2>${table(['الصندوق', '<span class="n">شهريًا</span>', '<span class="n">الهدف</span>', '<span class="n">اتحط فيه</span>', '<span class="n">اتسحب منه</span>', '<span class="n">اتسلف منه</span>', '<span class="n">عليك له</span>', '<span class="n">الرصيد</span>'], R.funds.map(f => `<tr><td>${u(f.name)}</td><td class="n muted">${f.monthly ? m(f.monthly) : '—'}</td><td class="n muted">${f.target ? m(f.target) : '—'}</td><td class="n pos">${f.put ? m(f.put) : '—'}</td><td class="n">${f.took ? m(f.took) : '—'}</td><td class="n">${f.lent ? m(f.lent) : '—'}</td><td class="n neg">${f.owed ? m(f.owed) : '—'}</td><td class="n ${f.total < 0 ? 'neg' : ''}"><b>${m(f.total)}</b></td></tr>`), `<tr><td>الإجمالي</td><td class="n">${dash(sum(R.funds, f => f.monthly))}</td><td class="n">${sum(R.funds, f => f.target) ? m(sum(R.funds, f => f.target)) : "—"}</td><td class="n">${dash(sum(R.funds, f => f.put))}</td><td class="n">${dash(sum(R.funds, f => f.took))}</td><td class="n">${dash(sum(R.funds, f => f.lent))}</td><td class="n">${dash(sum(R.funds, f => f.owed))}</td><td class="n">${m(R.savings)}</td></tr>`)}<p class="note">«اتسلف منه» = اللي خدته من الصندوق كدين. «عليك له» = اللي لسه مارجّعتوش. لو رجّعته الرصيد هيبقى ${esc(moneyText(R.savings + sum(R.funds, f => f.owed)))}.</p>` : ''}
      <h2>🤝 الديون والأمانات دلوقتي</h2>${table(['الشخص', '<span class="n">دين ليا</span>', '<span class="n">دين عليا</span>', '<span class="n">أمانتي عنده</span>', '<span class="n">أمانته عندي</span>'], R.people.map(P => `<tr><td>${keep(P.name)}</td><td class="n pos">${dash(P.lent)}</td><td class="n neg">${dash(P.borrowed)}</td><td class="n">${dash(P.given)}</td><td class="n">${dash(P.held)}</td></tr>`), R.people.length ? `<tr><td>الإجمالي</td><td class="n">${dash(sum(R.people, P => P.lent))}</td><td class="n">${dash(sum(R.people, P => P.borrowed))}</td><td class="n">${dash(sum(R.people, P => P.given))}</td><td class="n">${dash(sum(R.people, P => P.held))}</td></tr>` : '')}
      <h2>📅 الالتزامات الشغالة</h2>${table(['الالتزام', 'النوع', '<span class="n">القسط</span>', 'الجاي', 'الباقي'], R.commits.map(({ c, n, g }) => `<tr><td>${u(c.name)}</td><td><span class="pill com">${esc(COM_KINDS[c.kind] || c.kind || '')}</span></td><td class="n">${m(c.amount)}</td><td>${n ? esc(isoDate(n.date)) : '✓'}</td><td>${n && n.left !== null ? `${n.left} ${en ? 'of' : 'من'} ${c.totalCount}` : n ? 'مستمر' : ''}${g && g.totalLeft ? ` · هتقبض ${m(g.totalLeft)}` : ''}</td></tr>`))}
      <h2>📜 كل العمليات</h2>${table(['التاريخ', 'النوع', 'البند', 'ملاحظة', 'الحساب', '<span class="n">المبلغ</span>'], R.rows.map(t => { const s = txSign(t), k = TX_KIND(t); const pc = t.kind === 'income' ? 'inc' : t.kind === 'expense' ? (k === 'التزام' ? 'com' : 'exp') : t.kind === 'debt' || t.kind === 'amana' ? 'debt' : ''; return `<tr><td class="muted" style="white-space:nowrap">${esc(isoDate(t.date))}</td><td><span class="pill ${pc}">${esc(k)}</span></td><td>${t.catId ? u(catOf(t.catId).name) : ''}</td><td>${u(t.note)}</td><td class="muted">${u((Store.get(t.accountId) || {}).name)}</td><td class="n ${s < 0 ? 'neg' : s > 0 ? 'pos' : ''}">${m(t.amount, s < 0 ? '−' : s > 0 ? '+' : '')}</td></tr>`; }))}
    </body></html>`;
    const done = T(html);
    return (window.ICONS ? window.ICONS.inText(done) : done).replace(/\uE000(\d+)\uE001/g, (x, i) => window.ICONS ? window.ICONS.inText(kept[i]) : kept[i]);
  }

  /* A real .xlsx built here (a small zip, no compression). */
  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zipStore(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let off = 0;
    const d = new Date(), dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    files.forEach(([name, text]) => {
      const nb = enc.encode(name), data = enc.encode(text), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, dosT, true); h.setUint16(12, dosD, true);
      h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nb.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), nb, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, dosT, true); c.setUint16(14, dosD, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), nb);
      off += 30 + nb.length + data.length;
    });
    const cSize = central.reduce((s, b) => s + b.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cSize, true); e.setUint32(16, off, true);
    const all = [...parts, ...central, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((s, b) => s + b.length, 0));
    let p = 0; all.forEach(b => { out.set(b, p); p += b.length; });
    return out;
  }
  const xEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F⁦-⁩]/g, '');
  const colName = i => { let s = ''; i++; while (i) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };
  /* Cell styles (index → look):
     1 title band · 2 subtitle · 3 table header · 4 text · 5 text zebra · 6 money · 7 money zebra · 8 count · 9 count zebra
     10 date · 11 date zebra · 12 total label · 13 total money · 14 KPI label · 15 KPI value · 16 note · 17 percent · 18 percent zebra
     19 money in (green) · 20 money in zebra · 21 money out (red) · 22 money out zebra · 23 section heading · 24 KPI value (main) · 25 KPI label (main) · 26 total count */
  function xlStyles(cur, rtl) {
    const q = xEsc(cur), H = rtl ? 'right' : 'left';
    /* In Arabic the cell reads right to left, so the currency falls after the number; the mark keeps the minus in front of it. */
    const neg = rtl ? '&quot;\u200E-&quot;' : '-';
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00 &quot;${q}&quot;;[Red]${neg}#,##0.00 &quot;${q}&quot;;&quot;—&quot;"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/><numFmt numFmtId="166" formatCode="0%"/></numFmts>
<fonts count="11"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="18"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><sz val="10"/><color rgb="FF5B6078"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FF1F2A4D"/><name val="Arial"/></font><font><b/><sz val="16"/><color rgb="FF1F2A4D"/><name val="Arial"/></font><font><i/><sz val="10"/><color rgb="FF6B5A24"/><name val="Arial"/></font><font><sz val="11"/><color rgb="FF12703F"/><name val="Arial"/></font><font><sz val="11"/><color rgb="FFB3261E"/><name val="Arial"/></font><font><b/><sz val="13"/><color rgb="FF1F2A4D"/><name val="Arial"/></font><font><b/><sz val="16"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts>
<fills count="9"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F2A4D"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF141C36"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF5F6FB"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE1E5F2"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9ECF6"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF7F8FE"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF8E6"/></patternFill></fill></fills>
<borders count="4"><border/><border><left style="thin"><color rgb="FFDDD9D0"/></left><right style="thin"><color rgb="FFDDD9D0"/></right><top style="thin"><color rgb="FFDDD9D0"/></top><bottom style="thin"><color rgb="FFDDD9D0"/></bottom></border><border><left style="thin"><color rgb="FFDDD9D0"/></left><right style="thin"><color rgb="FFDDD9D0"/></right><top style="medium"><color rgb="FF1F2A4D"/></top><bottom style="medium"><color rgb="FF1F2A4D"/></bottom></border><border><bottom style="medium"><color rgb="FF1F2A4D"/></bottom></border></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="27"><xf/>
<xf fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf fontId="2" fillId="6" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf fontId="3" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf borderId="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${H}" vertical="center" wrapText="1" indent="1"/></xf>
<xf fillId="4" borderId="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${H}" vertical="center" wrapText="1" indent="1"/></xf>
<xf numFmtId="164" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="164" fillId="4" borderId="1" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf borderId="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf fillId="4" borderId="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="165" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="165" fillId="4" borderId="1" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf fontId="4" fillId="5" borderId="2" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${H}" vertical="center" indent="1"/></xf>
<xf numFmtId="164" fontId="4" fillId="5" borderId="2" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf fontId="2" fillId="7" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="5" fillId="7" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf fontId="6" fillId="8" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="${H}" vertical="center" wrapText="1" indent="1"/></xf>
<xf numFmtId="166" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="166" fillId="4" borderId="1" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="164" fontId="7" borderId="1" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="164" fontId="7" fillId="4" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="164" fontId="8" borderId="1" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="164" fontId="8" fillId="4" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf fontId="9" borderId="3" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${H}" vertical="center"/></xf>
<xf numFmtId="164" fontId="10" fillId="2" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf fontId="3" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf fontId="4" fillId="5" borderId="2" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    return xml.replace(/<alignment /g, `<alignment readingOrder="${rtl ? 2 : 1}" `);
  }
  /* One worksheet, filled row by row. Money is passed in minor units and written as real numbers; dates become real Excel dates. */
  function xlSheet(o) {
    const rows = [], merges = [], cfs = [], T = o.T;
    let filter = '', freeze = 0;
    const serial = s => { const [y, m, d] = String(s).split('-').map(Number); return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5; };
    const cell = (c, ci, ri) => {
      const r = `${colName(ci)}${ri}`;
      if (c == null) return '';
      if (c.f) return `<c r="${r}" s="${c.s || 0}"><f>${xEsc(c.f)}</f>${c.v != null ? `<v>${c.v}</v>` : ''}</c>`;
      if (c.v === '' || c.v == null) return c.s ? `<c r="${r}" s="${c.s}"/>` : '';
      if (c.d) return `<c r="${r}" s="${c.s}"><v>${serial(c.v)}</v></c>`;
      if (typeof c.v === 'number') return `<c r="${r}" s="${c.s || 6}"><v>${c.v}</v></c>`;
      return `<c r="${r}" s="${c.s === undefined ? 4 : c.s}" t="inlineStr"><is><t xml:space="preserve">${xEsc(c.own ? c.v : T(c.v))}</t></is></c>`;
    };
    const api = {
      row(cells, h) { rows.push({ cells, h }); return rows.length; },
      merge(a, b) { merges.push(`${a}:${b}`); },
      bar(ref, color) { cfs.push(`<conditionalFormatting sqref="${ref}"><cfRule type="dataBar" priority="${cfs.length + 1}"><dataBar><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="${color || 'FFB4C0E8'}"/></dataBar></cfRule></conditionalFormatting>`); },
      filter(ref) { filter = ref; },
      freeze(n) { freeze = n; },
      get next() { return rows.length + 1; },
      /* A titled table: header row, zebra body, optional total row with SUM formulas. kinds: t text, m money, in, out, n count, d date, p percent. */
      table(head, kinds, body, total) {
        const top = rows.length + 1;
        /* Columns grow to what's in them (English runs longer), and a row gets taller only when a text still wraps. */
        const len = v => String(v == null ? '' : v).length, isText = k => k === 't' || k === 'u';
        head.forEach((h, ci) => {
          const longest = isText(kinds[ci]) ? Math.max(0, ...body.map(r => len(kinds[ci] === 'u' ? r[ci] : T(String(r[ci] == null ? '' : r[ci]))))) : 0;
          o.widths[ci] = Math.max(o.widths[ci], Math.min(24, len(T(h)) * 1.15 + 3), Math.min(38, longest + 4));
        });
        const lines = r => Math.max(1, ...r.map((v, ci) => isText(kinds[ci]) ? Math.ceil((len(kinds[ci] === 'u' ? v : T(String(v == null ? '' : v))) + 3) / o.widths[ci]) : 1));
        api.row(head.map(h => ({ v: h, s: 3 })), 26);
        body.forEach((r, i) => {
          const z = i % 2 === 1;
          api.row(r.map((v, ci) => {
            const k = kinds[ci];
            if (v === null || v === undefined || v === '') return { v: '', s: ({ t: 4, n: 8, d: 10, p: 17, m: 6, mn: 6, in: 19, out: 21, u: 4 }[k] || 4) + (z ? 1 : 0) };
            if (k === 'm' || k === 'mn') return { v: v / 100, s: z ? 7 : 6 };
            if (k === 'in') return { v: v / 100, s: z ? 20 : 19 };
            if (k === 'out') return { v: v / 100, s: z ? 22 : 21 };
            if (k === 'n') return { v: Number(v), s: z ? 9 : 8 };
            if (k === 'p') return { v: Number(v), s: z ? 18 : 17 };
            if (k === 'd') return { v, d: true, s: z ? 11 : 10 };
            return { v: String(v), s: z ? 5 : 4, own: k === 'u' };
          }), 6 + 15 * lines(r));
        });
        const first = top + 1, last = top + body.length;
        if (total && body.length) {
          api.row(kinds.map((k, ci) => {
            if (ci === 0) return { v: total, s: 12 };
            const col = colName(ci), f = `SUM(${col}${first}:${col}${last})`;
            if (k === 'm' || k === 'in' || k === 'out') return { f, v: sum(body, r => Number(r[ci]) || 0) / 100, s: 13 };
            if (k === 'n') return { f, v: sum(body, r => Number(r[ci]) || 0), s: 26 };
            return { v: '', s: 12 };
          }), 24);
        }
        return { top, first, last };
      },
      xml() {
        const w = o.widths;
        return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><tabColor rgb="${o.tab || 'FF1F2A4D'}"/><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView ${o.rtl ? 'rightToLeft="1" ' : ''}showGridLines="0" workbookViewId="0" zoomScale="110">${freeze ? `<pane ySplit="${freeze}" topLeftCell="A${freeze + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>${w.map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${x}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r, i) => `<row r="${i + 1}"${r.h ? ` ht="${r.h}" customHeight="1"` : ''}>${r.cells.map((c, ci) => cell(c, ci, i + 1)).join('')}</row>`).join('')}</sheetData>${filter ? `<autoFilter ref="${filter}"/>` : ''}${merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}${cfs.join('')}<printOptions horizontalCentered="1"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${o.landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
      }
    };
    /* Title band and the line under it, across all the columns. */
    const lastCol = colName(o.widths.length - 1);
    api.row([{ v: o.title, s: 1 }, ...o.widths.slice(1).map(() => ({ v: '', s: 1 }))], 36); api.merge('A1', `${lastCol}1`);
    api.row([{ v: o.sub, s: 2 }, ...o.widths.slice(1).map(() => ({ v: '', s: 2 }))], 20); api.merge('A2', `${lastCol}2`);
    api.row([], 8);
    return api;
  }
  function reportXlsx(R, L) {
    const T = repT(L), rtl = L !== 'en', own = repOwn(T);
    /* Excel prints emoji as black outlines, so the names go without them. */
    const nm = s => own(String(s || '').replace(/^(?:\p{Extended_Pictographic}[\uFE0F\u200D]*)+\s*/u, ''));
    const cur = T(sym());
    const sub = `اظبطها · ${R.title} · اتعمل ${isoDate(today())}`;
    const sheets = [];
    const add = (name, sh) => sheets.push([T(name), sh.xml()]);

    /* 1. Summary: six boxes, what «صافي الفترة» means, the biggest categories and the accounts. */
    {
      const s = xlSheet({ T, rtl, title: `ملخص ${R.title}`, sub, widths: [30, 18, 24, 20, 24, 20], tab: 'FF1F2A4D' });
      const kpiRows = (items) => {
        const r1 = s.next, cells1 = [], cells2 = [];
        items.forEach(([label, v, main]) => { cells1.push({ v: label, s: main ? 25 : 14 }, { v: '', s: main ? 25 : 14 }); cells2.push({ v: v / 100, s: main ? 24 : 15 }, { v: '', s: main ? 24 : 15 }); });
        s.row(cells1, 22); s.row(cells2, 34);
        items.forEach((_, i) => { const a = colName(i * 2), b = colName(i * 2 + 1); s.merge(`${a}${r1}`, `${b}${r1}`); s.merge(`${a}${r1 + 1}`, `${b}${r1 + 1}`); });
      };
      kpiRows([['الدخل', R.income], ['المصاريف', R.spent], ['الالتزامات اللي اتدفعت', R.comT]]);
      s.row([], 6);
      kpiRows([['صافي الفترة', R.net, true], ['الفلوس اللي معاك فعلاً', R.mine], ['ليك عند الناس − عليك', R.owedToMe - R.iOwe]]);
      s.row([], 6);
      const nr = s.next; s.row([{ v: NET_NOTE, s: 16 }, ...[1, 2, 3, 4, 5].map(() => ({ v: '', s: 16 }))], 34); s.merge(`A${nr}`, `F${nr}`);
      const nr2 = s.next; s.row([{ v: `${MINE_NOTE}${R.comHidden ? ' الالتزامات مش محسوبة في المصاريف في التطبيق، فهي ظاهرة لوحدها.' : ''}`, s: 16 }, ...[1, 2, 3, 4, 5].map(() => ({ v: '', s: 16 }))], 30); s.merge(`A${nr2}`, `F${nr2}`);
      s.row([], 10);
      s.row([{ v: 'أكبر بنود الصرف', s: 23 }, { v: '', s: 23 }, { v: '', s: 23 }, { v: '', s: 23 }], 24);
      const top = R.byCat.slice(0, 8);
      const t1 = s.table(['البند', 'المرات', 'المبلغ', 'النسبة'], ['u', 'n', 'm', 'p'], top.map(g => [nm(g.name), g.count, g.total, R.spent ? g.total / R.spent : 0]));
      if (top.length) s.bar(`C${t1.first}:C${t1.last}`);
      s.row([], 10);
      s.row([{ v: 'الحسابات دلوقتي', s: 23 }, ...[1, 2, 3, 4].map(() => ({ v: '', s: 23 }))], 24);
      s.table(['الحساب', 'الرصيد', 'أمانات ناس فيه', 'بتاعك', 'النوع'], ['u', 'm', 'm', 'm', 't'], R.accs.map(a => [nm(a.name) + (a.hidden ? ' · ' + T('مش محسوب بره') : ''), a.balance, a.held, a.own, a.kind]), 'الإجمالي');
      add('ملخص', s);
    }
    /* Savings funds, each with what went in, what came out, what was borrowed from it and what's still owed to it. */
    if (R.funds.length) {
      const s = xlSheet({ T, rtl, title: 'صناديق التحويش', sub, widths: [24, 15, 15, 16, 16, 16, 16, 16], tab: 'FF00897B' });
      s.table(['الصندوق', 'شهريًا', 'الهدف', 'اتحط فيه', 'اتسحب منه', 'اتسلف منه', 'عليك له', 'الرصيد'], ['u', 'm', 'm', 'in', 'm', 'm', 'out', 'm'], R.funds.map(f => [nm(f.name), f.monthly, f.target, f.put, f.took, f.lent, f.owed, f.total]), 'الإجمالي');
      s.row([], 8);
      const r = s.next; s.row([{ v: `«اتسلف منه» = اللي خدته من الصندوق كدين. «عليك له» = اللي لسه مارجّعتوش. لو رجّعته الرصيد هيبقى ${moneyText(R.savings + sum(R.funds, f => f.owed)).replace(/[⁦-⁩]/g, '')}.`, s: 16 }, ...[1, 2, 3, 4, 5, 6, 7].map(() => ({ v: '', s: 16 }))], 30); s.merge(`A${r}`, `H${r}`);
      add('الصناديق', s);
    }
    /* 2. Every entry, money in and money out in their own columns. */
    {
      const s = xlSheet({ T, rtl, title: 'كل العمليات', sub, widths: [13, 14, 18, 34, 26, 16, 16, 16], tab: 'FF2D6CB5', landscape: true });
      const accN = id => own((Store.get(id) || {}).name);
      const t = s.table(['التاريخ', 'النوع', 'البند', 'ملاحظة', 'الحساب', 'دخل', 'خرج', 'تحويل'], ['d', 't', 'u', 'u', 'u', 'in', 'out', 'm'],
        R.rows.map(x => { const sg = txSign(x), tr = x.kind === 'transfer'; return [x.date, TX_KIND(x), x.catId ? own(catOf(x.catId).name) : '', own(x.note), tr ? `${accN(x.accountId)} ${rtl ? "←" : "→"} ${accN(x.toAccountId)}` : accN(x.accountId), sg > 0 ? x.amount : '', sg < 0 ? x.amount : '', tr ? x.amount : '']; }), 'الإجمالي');
      s.freeze(t.top); if (R.rows.length) s.filter(`A${t.top}:H${t.last}`);
      add('العمليات', s);
    }
    /* 3. Spending and income by category, with bars. */
    {
      const s = xlSheet({ T, rtl, title: 'المصاريف حسب البند', sub, widths: [26, 10, 18, 12], tab: 'FFC0504D' });
      const t = s.table(['البند', 'المرات', 'المبلغ', 'النسبة'], ['u', 'n', 'm', 'p'], R.byCat.map(g => [nm(g.name), g.count, g.total, R.spent ? g.total / R.spent : 0]), 'الإجمالي');
      if (R.byCat.length) s.bar(`C${t.first}:C${t.last}`, 'FFFFB39E');
      s.row([], 12);
      s.row([{ v: 'الدخل', s: 23 }, { v: '', s: 23 }, { v: '', s: 23 }, { v: '', s: 23 }], 24);
      const t2 = s.table(['البند', 'المرات', 'المبلغ', 'النسبة'], ['u', 'n', 'in', 'p'], R.incCat.map(g => [nm(g.name), g.count, g.total, R.income ? g.total / R.income : 0]), 'الإجمالي');
      if (R.incCat.length) s.bar(`C${t2.first}:C${t2.last}`, 'FFA8DDBF');
      add('البنود', s);
    }
    /* 4. Commitments: what was paid in the period and what's still running. */
    {
      const s = xlSheet({ T, rtl, title: 'الالتزامات', sub, widths: [24, 12, 18, 16, 14, 16], tab: 'FFE0A100' });
      const names = [...new Set([...R.comBy.map(g => g.name), ...R.commits.map(x => x.c.name)])];
      s.table(['الالتزام', 'النوع', 'اتدفع في الفترة', 'القسط', 'الجاي', 'الباقي'], ['u', 't', 'm', 'mn', 'd', 't'], names.map(name => {
        const g = R.comBy.find(x => x.name === name), x = R.commits.find(y => y.c.name === name);
        return [own(name), x ? (COM_KINDS[x.c.kind] || x.c.kind || '') : g ? g.kind : '', g ? g.total : 0, x ? x.c.amount : '', x && x.n ? x.n.date : '', x && x.n && x.n.left !== null ? `${x.n.left}/${x.c.totalCount}` : x && x.n ? 'مستمر' : 'خلص'];
      }), 'الإجمالي');
      add('الالتزامات', s);
    }
    /* 5. People: debts and amanat, each in its own column. */
    {
      const s = xlSheet({ T, rtl, title: 'الديون والأمانات', sub, widths: [22, 16, 16, 16, 16], tab: 'FF7E57C2' });
      s.table(['الشخص', 'دين ليا', 'دين عليا', 'أمانتي عنده', 'أمانته عندي'], ['u', 'in', 'out', 'm', 'm'], R.people.map(P => [P.name, P.lent, P.borrowed, P.given, P.held]), 'الإجمالي');
      add('الديون والأمانات', s);
    }
    const files = [
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr/><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map(([name], i) => `<sheet name="${xEsc(name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${sheets.some(([, x]) => x.includes('<autoFilter')) ? `<definedNames>${sheets.map(([name, x], i) => { const m = x.match(/<autoFilter ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/); return m ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xEsc(name.slice(0, 31))}'!$${m[1]}$${m[2]}:$${m[3]}$${m[4]}</definedName>` : ''; }).join('')}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', xlStyles(cur, rtl)],
      ...sheets.map(([, x], i) => [`xl/worksheets/sheet${i + 1}.xml`, x])
    ];
    return zipStore(files);
  }
  /* Every export asks which language the file should be in, whatever the app's language is. */
  function reportLang(action, scope) {
    const b = (lang, flag, label, sub) => `<button class="item" data-a="${action}" data-scope="${esc(scope || '')}" data-lang="${lang}"><span class="ico">${flag}</span><span class="grow"><span class="t" style="display:block" data-raw>${label}</span><span class="s" style="display:block" data-raw>${sub}</span></span><span class="chev" aria-hidden="true">‹</span></button>`;
    openSheet(action === 'reportPdf' ? 'تقرير PDF' : 'ملف Excel', `<p class="muted small" style="margin-top:0">التقرير يطلع بأنهي لغة؟</p><div class="list">${b('ar', '🇪🇬', 'عربي', 'من اليمين للشمال')}${b('en', '🇬🇧', 'English', 'Left to right')}</div>`);
  }
  function shareBytes(name, bytes, mime) {
    if (Native && Native.shareBase64) {
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return Native.shareBase64(name, btoa(bin), mime);
    }
    if (webShareFile(name, new Blob([bytes], { type: mime }))) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: mime }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  function pendingSms() {
    if (!Native) return [];
    try { return JSON.parse(Native.smsPending() || '[]'); } catch (e) { return []; }
  }
  /* Bank messages aren't forgotten once handled: each one stays in the history with what was done with it. */
  const smsLogs = () => Store.all('smslog').sort((a, b) => (b.at || 0) - (a.at || 0));
  function smsLog(m, what, ref) {
    if (!m || !m.body) return;
    const old = Store.all('smslog').find(x => x.smsId === m.id);
    Store.put({ ...(old || { type: 'smslog', smsId: m.id }), sender: m.sender, body: m.body, ts: m.ts || null, what, ref: ref || null, at: Date.now() });
    /* Keep the newest 400. */
    smsLogs().slice(400).forEach(x => Store.del(x.id));
  }
  function smsDone(id, what, ref) {
    if (!id) return;
    const m = pendingSms().find(x => x.id === id) || (smsLogs().find(x => x.smsId === id) && { ...smsLogs().find(x => x.smsId === id), id });
    smsLog(m, what, ref);
    if (Native && Native.smsDismiss) Native.smsDismiss(id);
  }
  /* A message from the waiting list, or one from the history being recorded again. */
  const smsById = id => pendingSms().find(x => x.id === id) || (() => { const l = smsLogs().find(x => x.smsId === id); return l ? { id, sender: l.sender, body: l.body, ts: l.ts } : null; })();
  const SMS_WHAT = { expense: ['💸', 'اتسجلت مصروف'], income: ['💰', 'اتسجلت دخل'], transfer: ['🔁', 'اتسجلت تحويل'], debt: ['🤝', 'اتسجلت دين'], repay: ['✅', 'اتسجلت سداد'], amana: ['🔐', 'اتسجلت أمانة'], drop: ['🙈', 'اتجاهلت'], mute: ['🔕', 'الراسل اتكتم'] };
  /* ---------- reminders: the phone shows them at the chosen time even when the app is closed ---------- */
  const REM_DEFAULT = { on: true, hour: 20, minute: 0, mode: 'daily', every: 2, days: [0, 1, 2, 3, 4, 5, 6], lead: 1, log: true, commit: true, gameya: true, debt: true, recurring: true };
  const remCfg = () => ({ ...REM_DEFAULT, on: Store.device().reminders !== false, ...(Store.device().rem || {}) });
  const timeText = (h, m) => `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'الصبح' : h < 17 ? 'الضهر' : 'بالليل'}`;
  let lastReminders = '';
  function pushReminders(force) {
    if (!Native) return;
    const r = remCfg(), list = [];
    if (r.on) {
      Store.all('commitment').forEach(c => {
        const n = commitmentNext(c), p = gameyaPayout(c);
        if (r.commit && n) list.push({ name: c.name, date: n.date, amount: moneyText(c.amount) });
        if (r.gameya && p) p.all.filter(x => !['received', 'past'].includes(x.status)).forEach(x => list.push({ name: (x.got ? 'فاضلك تقبض من ' : 'دورك تقبض من ') + c.name, date: x.date, amount: moneyText(x.left) }));
      });
      /* Each recurring entry on its day: one that posts itself says it was recorded, one that waits asks for the OK. */
      if (r.recurring) Store.all('recurring').forEach(x => {
        const due = recurringDue(x).dates;
        const date = x.confirm && due.length ? due[0] : recurringNext(x);
        if (!date) return;
        list.push({ name: (x.confirm ? 'مستنية تأكيدك: ' : 'هتتسجل لوحدها: ') + recurringName(x), date, amount: moneyText(x.amount) });
      });
      const fp = fundPlan(), fd = planDue();
      if (r.commit && fp.mode === 'ask' && fd.total) list.push({ name: 'توزيع التحويش على الصناديق', date: fd.dates[0] || dayInMonth(fp.nextMonth, fp.day), amount: moneyText(fd.total) });
      if (r.debt) Store.all('debt').forEach(d => {
        const rem = debtRemaining(d);
        if (d.due && rem > 0) list.push({ name: d.dir === 'lent' ? `ليك عند ${d.person}` : `عليك لـ ${d.person}`, date: d.due, amount: moneyText(rem) });
      });
    }
    const items = JSON.stringify(list), cfg = JSON.stringify(r);
    if (!force && items + cfg === lastReminders) return;
    lastReminders = items + cfg;
    Native.setReminders(items);
    if (Native.setReminderConfig) Native.setReminderConfig(cfg);
  }

  function remindersForm() {
    const r = remCfg();
    const blocked = Native && Native.notificationsAllowed && !Native.notificationsAllowed();
    const days = [[6, 'سبت'], [0, 'حد'], [1, 'اتنين'], [2, 'تلات'], [3, 'أربع'], [4, 'خميس'], [5, 'جمعة']];
    return `<div>
      <form class="stack remform" data-f="saveReminders">
        ${blocked ? '<div class="notice bad" style="margin:0"><span>🔕</span><span class="grow">إشعارات التطبيق مقفولة من الموبايل. <button type="button" data-a="allowNotify">افتحها</button></span></div>' : ''}
        <label class="check"><input type="checkbox" name="on" ${r.on ? 'checked' : ''}>التنبيهات شغالة</label>
        <div class="two"><label class="f">الساعة كام؟<input type="time" name="time" value="${String(r.hour).padStart(2, '0')}:${String(r.minute).padStart(2, '0')}" required></label>
        <label class="f">فكرني قبل الميعاد بـ<select name="lead">${[[0, 'في نفس اليوم'], [1, 'يوم'], [2, 'يومين'], [3, '3 أيام']].map(([v, t]) => `<option value="${v}" ${r.lead === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
        <div class="segs" role="radiogroup" aria-label="كل قد إيه">${[['daily', 'كل يوم'], ['every', 'كل كام يوم'], ['days', 'أيام معينة']].map(([k, t]) => `<label><input type="radio" name="mode" value="${k}" ${r.mode === k ? 'checked' : ''}>${t}</label>`).join('')}</div>
        <label class="f" data-mode="every">كل كام يوم؟<input name="every" inputmode="numeric" data-nocalc value="${esc(r.every)}"></label>
        <div class="chips daychips" data-mode="days" aria-label="الأيام">${days.map(([v, t]) => `<label class="chip"><input type="checkbox" name="day" value="${v}" ${r.days.includes(v) ? 'checked' : ''}>${t}</label>`).join('')}</div>
        <div class="muted small bold">فكرني بـ</div>
        <label class="check"><input type="checkbox" name="commit" ${r.commit ? 'checked' : ''}>الالتزامات والأقساط</label>
        <label class="check"><input type="checkbox" name="gameya" ${r.gameya ? 'checked' : ''}>قبض الجمعيات</label>
        <label class="check"><input type="checkbox" name="recurring" ${r.recurring ? 'checked' : ''}>العمليات المتكررة</label>
        <label class="check"><input type="checkbox" name="debt" ${r.debt ? 'checked' : ''}>مواعيد سداد الديون</label>
        <label class="check"><input type="checkbox" name="log" ${r.log ? 'checked' : ''}>تسجيل مصاريف اليوم</label>
        <div class="btnrow"><button type="button" class="btn ghost" data-a="testNotify">جرّب دلوقتي</button><button class="btn">احفظ</button></div>
      </form></div>`;
  }
  /* Speaking into one field (a note): the words land in that field as they're heard, added after what's already there. */
  let voiceTarget = null;
  /* When listening carries on after a pause, the phone sometimes starts the new part with the end of the last one
     («جبنا اكل» + «جبنا اكل بـ920»): that overlap is written once. */
  const joinHeard = (base, text) => {
    const a = String(base || '').trim().split(/\s+/).filter(Boolean), b = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!a.length) return b.join(' ');
    for (let k = Math.min(a.length, b.length, 8); k >= 1; k--) {
      const tail = a.slice(-k).join(' '), head = b.slice(0, k).join(' ');
      if (tail === head && (k > 1 || /\d/.test(head))) return [...a, ...b.slice(k)].join(' ');
    }
    if (b.length > 1 && a.join(' ').endsWith(b.join(' '))) return a.join(' ');
    return [...a, ...b].join(' ');
  };
  const dictateWrite = text => {
    const t = voiceTarget;
    if (!t || !document.body.contains(t.input)) { voiceTarget = null; return false; }
    t.input.value = joinHeard(t.base, text);
    t.input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  };
  const dictateEnd = () => {
    if (!voiceTarget) return;
    const t = voiceTarget;
    voiceTarget = null;
    t.btn.classList.remove('rec');
    const label = t.btn.querySelector('span');
    if (label && t.btn.classList.contains('vo-mic-big')) label.textContent = 'اضغط وكمّل الحكاية';
    t.input.placeholder = t.ph || '';
    t.input.dispatchEvent(new Event('dictate-end'));
  };
  function enhanceNotes(root) {
    root.querySelectorAll('input[name="note"]').forEach(input => {
      if (input.dataset.dictate || input.closest('.dictate-wrap')) return;
      input.dataset.dictate = '1';
      const wrap = document.createElement('span');
      wrap.className = 'dictate-wrap';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dictate-btn';
      b.dataset.a = 'dictate';
      b.setAttribute('aria-label', 'اكتب الملاحظة بصوتك');
      b.innerHTML = '🎙';
      wrap.appendChild(b);
    });
  }

  /* If the phone's speech service never answers, the mic must not stay red forever. */
  let voiceWait = 0;
  const speechApi = () => window.SpeechRecognition || window.webkitSpeechRecognition;
  let webRec = null, webMicOk = false;
  const webMic = Native || location.port === '47123' ? null : {
    voiceAvailable: () => !!speechApi(),
    startVoice() {
      webMic.drop();
      const rec = new (speechApi())(), N = window.AppNative;
      let text = '', err = null;
      rec.lang = 'ar-EG';
      rec.interimResults = true;
      rec.onstart = () => { if (rec === webRec) N.onVoiceState('listening'); };
      rec.onresult = e => { if (rec !== webRec) return; webMicOk = true; text = [...e.results].map(x => x[0].transcript.trim()).filter(Boolean).join(' '); if (text) N.onVoicePartial(text); };
      rec.onerror = e => { err = e.error; };
      rec.onend = () => {
        if (rec !== webRec) return;
        webRec = null;
        if (text) return N.onVoice(text);
        /* A browser that won't listen again without a tap (iPhone) just ends what was being dictated. */
        const no = webMicOk ? 7 : null;
        N.onVoiceError({ 'not-allowed': no || 'webperm', 'service-not-allowed': no || 'webnone', 'language-not-supported': 'webnone', 'audio-capture': 3, network: 'webnet' }[err] || 7);
      };
      webRec = rec;
      try { rec.start(); } catch (e) { webRec = null; N.onVoiceError('webnone'); }
    },
    stopVoice() { if (webRec) webRec.stop(); },
    drop() { const r = webRec; webRec = null; if (r) r.abort(); }
  };
  const Mic = Native || webMic;
  const voiceWatch = on => { clearTimeout(voiceWait); if (on) voiceWait = setTimeout(() => window.AppNative.onVoiceError('silent'), 20000); };
  window.AppNative = {
    onVoiceState(state) {
      voiceWatch(false);
      if (voiceTarget) { voiceTarget.input.placeholder = state === 'listening' ? 'اتكلم دلوقتي…' : state === 'thinking' ? 'بكتب اللي قلته…' : voiceTarget.ph || ''; return; }
      const box = document.getElementById('smartText');
      if (box && state === 'listening') box.placeholder = 'اتكلم دلوقتي… مثلاً: دفعت مية جنيه بنزين';
      if (box && state === 'thinking') box.placeholder = 'بفهم اللي قلته…';
    },
    onVoicePartial(text) {
      voiceWatch(false);
      if (voiceTarget) { dictateWrite(text); return; }
      const box = document.getElementById('smartText');
      if (box) box.value = text;
    },
    onVoice(text) {
      voiceWatch(false);
      if (voiceTarget) {
        dictateWrite(text);
        /* The phone stops listening at every pause. For a long story, carry on until the user taps the mic again. */
        if (voiceTarget && voiceTarget.keep && !voiceTarget.stopped && Mic && Mic.startVoice) {
          voiceTarget.base = voiceTarget.input.value.trim();
          voiceTarget.misses = 0;
          voiceWatch(true); Mic.startVoice();
          return;
        }
        dictateEnd(); return;
      }
      const mic = document.getElementById('micBtn');
      if (mic) mic.classList.remove('rec');
      const box = document.getElementById('smartText');
      if (box) box.placeholder = 'دفعت مية بنزين، أو الصق رسالة البنك';
      const form = sheetRoot.querySelector('form');
      if (form) form.dispatchEvent(new CustomEvent('voice-result', { detail: text }));
    },
    onVoiceError(code, tried) {
      voiceWatch(false);
      if (code === 'silent' && webMic) webMic.drop();
      if (code === 'silent' && Native && Native.stopVoice) Native.stopVoice();
      const t = voiceTarget;
      if (t && t.keep && (code === 6 || code === 7)) {
        /* Silence while telling a story: keep listening a little longer, and end quietly once the user stops or goes quiet. */
        if (!t.stopped && (t.misses = (t.misses || 0) + 1) <= 3 && Mic && Mic.startVoice) { voiceWatch(true); Mic.startVoice(); return; }
        dictateEnd();
        return;
      }
      dictateEnd();
      const mic = document.getElementById('micBtn');
      if (mic) mic.classList.remove('rec');
      const box = document.getElementById('smartText');
      if (box) box.placeholder = 'دفعت مية بنزين، أو الصق رسالة البنك';
      /* No internet, or the speech service has no Arabic: offline it needs Arabic downloaded on the phone once. */
      const online = Native && Native.online ? Native.online() : navigator.onLine;
      if ((!online && [1, 2, 4, 11, 12, 13].includes(code)) || code === 12 || code === 13) {
        const why = online ? 'خدمة الكلام اللي على موبايلك محتاجة العربي يتنزّل عليها.' : 'مفيش نت دلوقتي، والعربي لسه مش متنزّل على موبايلك.';
        confirmBox(why + ' نزّله مرة واحدة وانت على النت، وبعدها المايك هيشتغل من غير نت على طول.', 'نزّل العربي').then(ok => { if (ok && Native && Native.downloadSpeech) Native.downloadSpeech(); });
        return;
      }
      /* Android SpeechRecognizer error codes, explained in plain words. */
      const msg = code === 'perm' || code === 9 ? 'محتاج إذن الميكروفون عشان أسمعك. اسمح بيه من إعدادات التطبيق.'
        : code === 6 || code === 7 ? 'ما سمعتش حاجة واضحة. قرّب الموبايل واتكلم تاني.'
        : code === 1 || code === 2 || code === 4 || code === 12 || code === 13 ? 'النت ضعيف دلوقتي. دوس على المايك تاني.'
        : code === 3 ? 'فيه تطبيق تاني ماسك المايك (مكالمة أو تسجيل). اقفله ودوس تاني.'
        : code === 8 ? 'خدمة الصوت مشغولة، استنى ثانية وجرّب تاني.'
        : code === 'webperm' ? 'اسمح للموقع يستخدم المايك من إعدادات المتصفح، ودوس تاني.'
        : code === 'webnet' ? 'المايك على الموقع محتاج نت. جرّب تاني.'
        : code === 'webnone' ? 'المايك مش شغال في المتصفح ده. افتح الرابط من Chrome أو Safari، أو استخدم مايك الكيبورد.'
        : code === 'silent' ? 'المايك ما ردّش المرة دي. دوس عليه تاني.'
        : code === 'none' ? 'الموبايل ده مفيهوش خدمة تعرّف على الكلام. استخدم مايك الكيبورد في خانة الكتابة.'
        : 'المايك وقف فجأة. دوس عليه تاني.';
      if (typeof code === 'number') Store.setDevice({ voiceErr: `كود ${code}${tried ? ' · ' + tried : ''}` });
      toast(msg, 5000);
    },
    onSmsPermission(granted) {
      if (!granted) toast('الإذن اترفض. لو الاختيار مقفول، افتح معلومات التطبيق وفعّل الإعدادات المقيّدة.', 5000);
      render();
    },
    onSpeechDownload(ok) { toast(ok ? 'اختار العربي ونزّله. بعد ما يخلص المايك هيشتغل من غير نت.' : 'من «التعرّف على الكلام» اختار جوجل، وبعدين اللغات ← العربي ← نزّله أوفلاين.', 7000); },
    onShareError() { toast('مش قادر أجهز الملف. اتأكد إن فيه مساحة فاضية.', 4000); },
    onPause: pauseApp,
    onResume: resumeApp
  };

  /* ---------- actions ---------- */
  const go = to => { location.hash = '#/' + to; };
  const A = {
    closeSheet,
    overlayClose(d, el, e) { if (e.target === el) closeSheet(); },
    go: d => go(d.to),
    goBack: () => history.back(),
    addTx: () => txSheet(),
    newTransfer: () => txSheet({ kind: 'transfer' }),
    editTx: d => {
      const t = Store.get(d.id);
      if (!t) return;
      /* A repayment spread over several opens as the one repayment it was. */
      const back = (t.kind === 'debt' || t.kind === 'amana') && payOfTx(t), whole = back && batchOf(Store.get(t.amanaId || t.debtId), payIdOf(back));
      if (whole && whole.parts.length > 1) return payBatchSheet(Store.get(t.amanaId || t.debtId), payIdOf(back));
      const held = t.source === 'move' && Store.get(t.amanaId || t.debtId), mv = held && movesOf(held).find(m => m.txId === t.id);
      if (mv) return moveBatchSheet(held, mv);
      if (t.kind === 'debt' || t.debtId) { const loan = Store.get(t.debtId); if (loan) debtDetail(loan); return; }
      if (t.kind === 'amana' || t.amanaId) { const am = Store.get(t.amanaId); if (am) amanaDetail(am); return; }
      txSheet(t);
    },
    async delTx(d) {
      const t = Store.get(d.id);
      const neg = t ? wouldGoNegative(t.id, null) : [];
      if (!t || !await confirmBox('تحذف العملية دي؟' + (neg.length ? ` تحذير: رصيد ${neg.join('، ')} هيبقى بالسالب.` : ''), 'احذف', true)) return;
      if (t.commitmentId) {
        const c = Store.get(t.commitmentId);
        if (c) { c.paidLog = (c.paidLog || []).filter(x => x.txId !== t.id); Store.put(c); pushReminders(); }
      }
      if (t.outingId) {
        const o = Store.get(t.outingId);
        if (o) { o.noTx = true; o.txId = null; Store.put(o); }
      }
      if (t.payoutOf) {
        const c = Store.get(t.payoutOf);
        if (c) { Store.put({ ...c, payoutTx: c.payoutTx === t.id ? null : c.payoutTx, payouts: (c.payouts || []).filter(x => x.txId !== t.id) }); pushReminders(); }
      }
      if (t.photoId) Store.del(t.photoId);
      Store.del(d.id);
      closeSheet(); render();
    },
    calc: (d, el) => openCalc(el.previousElementSibling),
    calDay: d => { S.calDay = d.d; render(); },
    addOnDay: () => txSheet({ date: S.calDay }),
    txTag: d => { S.txTag = S.txTag === d.id ? '' : d.id; render(); },
    filterSheet,
    clearFilter() { S.filter = { kind: '', account: '', min: 0, max: 0, all: false }; closeSheet(); render(); },
    clearAll() { S.filter = { ...S.filter, all: false }; render(); },
    nwSel: d => { S.nwSel = Number(d.n); render(); },
    newRecurring: () => recurringSheet(),
    editRecurring: d => recurringSheet(Store.get(d.id)),
    useTpl(d) { const x = Store.get(d.id), form = sheetRoot.querySelector('form'); if (x && form) fillFromTemplate(form, x); },
    useTplFromList(d) { const x = Store.get(d.id); if (x) txSheet({ kind: x.kind, amount: x.amount, catId: x.catId, accountId: x.accountId, note: x.note }); },
    delTpl(d) { Store.del(d.id); render(); },
    dupTx(d) {
      const t = Store.get(d.id);
      if (t) txSheet({ kind: t.kind, amount: t.amount, catId: t.catId, accountId: t.accountId, toAccountId: t.toAccountId, note: t.note, date: today() });
    },
    pickPhoto() { document.getElementById('photoPicker').click(); },
    removePhoto() {
      const form = sheetRoot.querySelector('form');
      form._newPhoto = null;
      form._removePhoto = !!form.dataset.photo;
      document.getElementById('photoRow').innerHTML = photoRow('');
    },
    viewPhoto() {
      const src = document.querySelector('#photoRow img').src;
      const o = document.createElement('div');
      o.className = 'overlay photo-view';
      const img = new Image();
      img.src = src;
      img.alt = 'صورة الإيصال';
      o.appendChild(img);
      o.addEventListener('click', () => o.remove());
      document.body.appendChild(o);
    },
    setPin() {
      openSheet('الرقم السري', `<form data-f="savePin"><label class="f">رقم سري من 4 لـ 6 أرقام<input name="pin" type="password" inputmode="numeric" data-nocalc autocomplete="off" required></label><label class="f">اكتبه تاني<input name="pin2" type="password" inputmode="numeric" data-nocalc autocomplete="off" required></label><p class="muted small">لو نسيته، مفيش طريقة ترجعه غير مسح بيانات التطبيق، فخد نسخة احتياطية الأول.</p><button class="btn block">فعّل القفل</button></form>`);
    },
    async removePin() {
      if (!await confirmBox('تشيل قفل التطبيق؟', 'شيل', true)) return;
      await Store.setDevice({ pinHash: null, pinSalt: null, pinLen: null });
      render();
    },
    periodShift: d => { S.offset = Math.min(0, S.offset + Number(d.n)); render(); },
    setOffset: d => { S.offset = Number(d.n); render(); },
    txCat: d => { S.txCat = d.id; render(); },
    openCat: d => { S.txCat = d.id; go('txs'); },
    gotPayout(d) { const c = Store.get(d.id); if (c) payoutSheet(c); },
    async undoPayout(d) {
      const c = Store.get(d.id);
      if (!c) return;
      const last = payoutEntries(c).pop();
      if (!last) return;
      const acc = last.accountId && Store.get(last.accountId);
      const warn = acc && balanceOf(acc.id) - last.amount < 0 ? ` تحذير: رصيد ${acc.name} هيبقى بالسالب.` : '';
      if (!await confirmBox(`ترجّع آخر قبض (${moneyText(last.amount)})؟ هيتشال من الدخل.` + warn, 'رجّعه', true)) return;
      if (last.txId) Store.del(last.txId);
      Store.put({ ...c, payoutTx: null, payouts: c.payoutTx ? [] : (c.payouts || []).filter(x => x.id !== last.id) });
      pushReminders(); closeSheet(); render();
    },
    dictate(d, el) {
      const input = el.parentElement.querySelector('input, textarea');
      if (!input) return;
      /* Tapping again while listening stops, keeping what was heard. */
      if (voiceTarget && voiceTarget.btn === el) { if (Mic && Mic.stopVoice) Mic.stopVoice(); return; }
      if (!Mic || !Mic.voiceAvailable || !Mic.voiceAvailable()) { input.focus(); toast('دوس على مايك الكيبورد واتكلم، والكلام هيتكتب في الملاحظة', 3500); return; }
      dictateEnd();
      voiceTarget = { input, btn: el, base: input.value.trim(), ph: input.placeholder };
      el.classList.add('rec');
      voiceWatch(true);
      Mic.startVoice();
    },
    voice(d, el) {
      /* Tapping the mic while it's listening stops it, and whatever was heard is used. */
      if (el.classList.contains('rec') && Mic && Mic.stopVoice) { Mic.stopVoice(); return; }
      if (Mic && Mic.voiceAvailable()) { el.classList.add('rec'); voiceWatch(true); Mic.startVoice(); }
      else { const b = document.getElementById('smartText'); if (b) b.focus(); toast('دوس على مايك الكيبورد واتكلم، والتطبيق هيفهم الجملة', 3500); }
    },
    /* The report: PDF goes through the phone's print screen («حفظ كـ PDF»), Excel is shared as a file. */
    reportPdf(d) {
      if (!d.lang) return reportLang('reportPdf', d.scope);
      if (sheetOpen) return closeSheet(() => A.reportPdf(d));
      const R = reportData(d.scope), html = reportHtml(R, d.lang), title = `ezbotha-${R.all ? 'all' : R.p.start}${d.lang === 'en' ? '-en' : ''}`;
      if (Native && Native.printHtml) return Native.printHtml(html, title);
      const w = window.open('', '_blank');
      if (!w) return toast('مقدرتش أفتح التقرير');
      w.document.write(html); w.document.close();
      setTimeout(() => w.print(), 400);
    },
    reportXlsx(d) {
      if (!d.lang) return reportLang('reportXlsx', d.scope);
      if (sheetOpen) return closeSheet(() => A.reportXlsx(d));
      const R = reportData(d.scope);
      shareBytes(`ezbotha-${R.all ? 'all' : R.p.start}${d.lang === 'en' ? '-en' : ''}.xlsx`, reportXlsx(R, d.lang), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    },
    exportCsv(d) {
      const p = curP(), everything = d.scope === 'all';
      const q = v => { let s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
      const rows = [['التاريخ', 'النوع', 'البند', 'المبلغ', 'الحساب', 'ملاحظة'].map(q).join(',')];
      allTx().filter(t => everything || inPeriod(t.date, p)).sort((a, b) => (a.date > b.date ? 1 : -1)).forEach(t => {
        rows.push([t.date, { expense: 'مصروف', income: 'دخل', transfer: 'تحويل', debt: 'دين', amana: 'أمانة' }[t.kind], t.catId ? catOf(t.catId).name : '', (t.amount / 100).toFixed(2), (Store.get(t.accountId) || {}).name || '', t.note || ''].map(q).join(','));
      });
      shareFile(`daftar-${everything ? 'all' : p.start}.csv`, '﻿' + rows.join('\r\n'));
    },
    toggleShop(d) { const s = Store.get(d.id); if (!s) return; s.done = !s.done; Store.put(s); render(); },
    delShop(d) { Store.del(d.id); render(); },
    async clearShop() { if (!await confirmBox('تمسح اللي اتشترى؟', 'امسح', true)) return; Store.all('shop').filter(s => s.done).forEach(s => Store.del(s.id)); render(); },
    shareShop() { shareText('🛒 ناقصني:\n' + Store.all('shop').filter(s => !s.done).map(s => '• ' + s.name).join('\n')); },
    shopToTx() {
      const done = Store.all('shop').filter(s => s.done);
      txSheet({ kind: 'expense', catId: 'groceries', note: done.map(s => s.name).join('، ').slice(0, 120), shopIds: done.map(s => s.id) });
    },
    newCommitment: () => commitmentSheet({ kind: S.comKindTab || 'subscription' }),
    comKindTab: d => { S.comKindTab = d.v; S.selC = new Set(); render(); },
    editCommitment: d => commitmentSheet(Store.get(d.id)),
    selC(d) { S.selC.has(d.id) ? S.selC.delete(d.id) : S.selC.add(d.id); render(); },
    paySelected() {
      const ids = [...S.selC];
      /* All or nothing: add up per account first, so a partial payment can't happen silently. */
      const need = {};
      ids.forEach(id => {
        const c = Store.get(id);
        const acc = c && commitmentNext(c) && c.accountId;
        if (acc) need[acc] = (need[acc] || 0) + c.amount;
      });
      for (const acc of Object.keys(need)) {
        const short = noFunds(acc, need[acc]);
        if (short) return toast(`${short}، ومطلوب ${moneyText(need[acc])}`, 4500);
      }
      ids.forEach(id => {
        const c = Store.get(id), n = c && commitmentNext(c);
        if (!n) return;
        const tx = Store.put({ type: 'tx', kind: 'expense', amount: c.amount, catId: c.catId || 'other', accountId: c.accountId || null, date: today(), note: c.name, source: 'commitment', commitmentId: c.id });
        c.paidLog = [...(c.paidLog || []), { month: n.month, txId: tx.id }];
        Store.put(c);
      });
      S.selC.clear();
      pushReminders();
      toast(`اتسدد ${ids.length} ✓`);
      render();
    },
    undoPay(d) {
      const c = Store.get(d.id);
      if (!c || !(c.paidLog || []).length) return;
      const last = c.paidLog[c.paidLog.length - 1];
      c.paidLog = c.paidLog.slice(0, -1);
      if (last.txId) Store.del(last.txId);
      Store.put(c); pushReminders(); closeSheet(); render();
    },
    newAccount: () => accountSheet(),
    editAccount: d => accountSheet(Store.get(d.id)),
    newDebt: () => debtSheet(),
    settle: d => settleChooser(d.key, d.mode),
    settleSelf: d => crossSettleSheet(d.key, d.mode),
    /* New with this person: a debt either way, or an amana either way. */
    personNew(d) {
      const P = personState(d.key), name = P ? P.name : '';
      const b = (k, ico, t, sub) => `<button class="pick-big" data-a="personNewKind" data-key="${esc(d.key)}" data-k="${k}"><span>${ico}</span><b>${t}</b><small>${sub}</small></button>`;
      openSheet(d.mode === 'a' ? `أمانة جديدة مع ${name}` : `دين جديد مع ${name}`, `<div class="pick-grid">${d.mode === 'a'
        ? b('held', '🔐', 'أمانته عندي', 'ساب معايا فلوس') + b('given', '📤', 'أمانتي عنده', 'سبت معاه فلوسي')
        : b('lent', '↗️', 'ليا', 'سلّفته فلوس') + b('borrowed', '↙️', 'عليا', 'أخدت منه فلوس')}</div>`);
    },
    personNewKind(d) {
      const P = personState(d.key), name = P ? P.name : '';
      if (d.k === 'lent' || d.k === 'borrowed') debtSheet({ person: name, dir: d.k });
      else amanaSheet({ person: name, dir: d.k });
    },
    personAmanaBack(d) {
      const P = personState(d.key);
      const open = P ? P.ams.filter(a => amanaLeft(a) > 0) : [];
      if (!open.length) return toast('مفيش أمانات مفتوحة معاه');
      const dirs = [...new Set(open.map(a => amanaDir(a)))];
      if (dirs.length === 1) return amanaBackSheet(d.key, dirs[0]);
      return openSheet('أنهي ناحية؟', `<div class="stack">${dirs.map(dir => `<button class="card pad choice" data-a="amanaBackDir" data-key="${esc(d.key)}" data-dir="${dir}"><b>${dir === 'given' ? '📤 أمانتي رجعتلي منه' : '🔐 رجّعتله من أمانته'}</b><span class="muted small" style="display:block">${dir === 'given' ? 'أمانتك عنده' : 'أمانته عندك'} ${money(sum(open.filter(a => amanaDir(a) === dir), a => amanaLeft(a)))}</span></button>`).join('')}</div>`);
      openSheet('أنهي أمانة؟', `<div class="list">${open.map(a => `<button class="item" data-a="amanaOpen" data-id="${esc(a.id)}"><span class="ico">${amanaDir(a) === 'given' ? '📤' : '🔐'}</span><span class="grow"><span class="t" style="display:block">${amanaDir(a) === 'given' ? 'أمانتي عنده' : 'أمانته عندي'}</span><span class="s" style="display:block">${esc(dateLabel(a.date))}</span></span><span class="amt">${money(amanaLeft(a))}</span></button>`).join('')}</div>`);
    },
    addTurn(d, el) { const box = el.closest('form').querySelector('[data-turns]'); box.insertAdjacentHTML('beforeend', turnField('')); const inp = box.lastElementChild.querySelector('input'); inp.focus(); inp.dispatchEvent(new Event('input', { bubbles: true })); },
    delTurn(d, el) { const form = el.closest('form'); if (form.querySelectorAll('input[name="turn"]').length < 2) return; el.closest('.turn-row').remove(); form.dispatchEvent(new Event('input')); },
    /* All the home notices in one sheet; a button in one closes the sheet first, then does its thing. */
    txSearchToggle() {
      if (S.txSearch || S.txQuery) { S.txSearch = false; S.txQuery = ''; render(); return; }
      S.txSearch = true; render();
      const box = app.querySelector('input[data-input="txQuery"]');
      if (box) box.focus();
    },
    txViewToggle() { S.txView = S.txView === 'cal' ? 'list' : 'cal'; render(); },
    showNotices() {
      const list = S.noticeList || [];
      if (!list.length) return;
      openSheet('التنبيهات', `<div class="stack notices-sheet">${list.join('')}</div>`, root => {
        root.addEventListener('click', e => {
          const b = e.target.closest('.notices-sheet [data-a]');
          if (!b) return;
          e.stopPropagation();
          const fn = A[b.dataset.a];
          closeSheet(() => fn && fn({ ...b.dataset }, b, e));
        }, true);
      });
    },
    settleThird: d => thirdPartySheet({ [d.dir]: d.name, mode: d.mode }),
    settleAny: () => thirdPartySheet({}),
    swapThird() {
      const form = sheetRoot.querySelector('form[data-f="saveThirdParty"]');
      if (!form) return;
      const a = form.elements.payer.value;
      form.elements.payer.value = form.elements.payee.value;
      form.elements.payee.value = a;
      form._paint();
    },
    payPerson: d => pickDebtToPay(d.key),
    payDebt: d => debtPaySheet(Store.get(d.id)),
    smsStop(d) {
      pendingSms().filter(m => senderKey(m.sender) === senderKey(d.s)).forEach(m => smsLog(m, 'mute'));
      Native.smsMute(d.s); smsChanged(d.s, 'اتوقف ✓ رسايله مش هتتقرا');
    },
    smsBack(d) {
      Native.smsUnmute(d.s);
      /* One that was read by itself goes back to that; one the user typed in has to be added to be read. */
      if (Native.smsWatch && !readJson(Native.smsSenders()).some(s => senderKey(s.sender) === senderKey(d.s))) return watchSender(d.s);
      smsChanged(d.s, 'هيتقرا تاني ✓');
    },
    smsAdd: d => smsAddSheet(d && d.tab),
    smsWatch: d => watchSender(d.s),
    smsScan() {
      const n = scanSms(true);
      toast(n > 0 ? `لقيت ${n === 1 ? 'رسالة' : n + ' رسايل'} مستنية تأكيدك` : n < 0 ? 'محتاج إذن قراية الرسايل الأول' : 'مفيش رسايل بنك جديدة', 3500);
      render();
    },
    smsAllowRead() { if (Native && Native.requestSmsRead) Native.requestSmsRead(); },
    smsAppSettings() { if (Native && Native.openAppSettings) Native.openAppSettings(); },
    commitLog: d => { const c = Store.get(d.id); if (c) commitmentLog(c); },
    payOne: d => { const c = Store.get(d.id); if (c) payCommitmentSheet(c); },
    comTab: d => { S.comTab = d.v; S.selC.clear(); render(); },
    comStatus: d => { S.comStatus = d.v; render(); },
    comKind: d => { S.comKind = d.v; render(); },
    addCatInline(d) {
      const row = sheetRoot.querySelector(`[data-newcat-for="${d.kind}"]`);
      row.hidden = false;
      row.querySelector('input').focus();
    },
    saveCatInline(d) {
      const row = sheetRoot.querySelector(`[data-newcat-for="${d.kind}"]`), input = row.querySelector('input');
      const name = input.value.trim();
      if (!name) return input.focus();
      const grid = sheetRoot.querySelector(`.catgrid[data-kinds="${d.kind}"]`);
      const existing = cats(d.kind).find(c => personKey(c.name) === personKey(name));
      const c = existing || Store.put({ type: 'category', kind: d.kind, name, emoji: '📌', order: Date.now() % 100000 });
      let radio = grid.querySelector(`input[value="${CSS.escape(c.id)}"]`);
      if (!radio) {
        const label = document.createElement('label');
        label.innerHTML = `<input type="radio" name="cat_${d.kind}" value="${esc(c.id)}"><span>${esc(c.emoji)}</span><span>${esc(c.name)}</span>`;
        grid.insertBefore(label, grid.querySelector('.catadd'));
        radio = label.querySelector('input');
      }
      radio.checked = true;
      input.value = '';
      row.hidden = true;
      if (!existing) toast('اتضاف البند ✓');
    },
    testNotify() {
      if (!Native || !Native.testNotification) return toast('التجربة بتشتغل من التطبيق على الموبايل');
      pushReminders(true);
      Native.requestNotifications();
      Native.testNotification();
      toast('بعتلك تنبيه. لو ما وصلش، افتح إشعارات التطبيق من الإعدادات.', 4000);
    },
    allowNotify() {
      if (!Native) return;
      Native.requestNotifications();
      setTimeout(() => { if (Native.notificationsAllowed && !Native.notificationsAllowed() && Native.openNotificationSettings) Native.openNotificationSettings(); }, 1500);
    },
    debtFilter: d => { S.debtFilter = S.debtFilter === d.f ? 'all' : d.f; render(); },
    newDebtFor(d) {
      const p = peopleSummary().find(x => x.key === d.key);
      debtSheet({ person: p ? p.name : '', dir: d.dir });
    },
    pickName(d, el) {
      const form = el.closest('form');
      form.elements[d.field].value = d.name;
      form.elements[d.field].dispatchEvent(new Event('input', { bubbles: true }));
      if (form.elements.amount) form.elements.amount.focus();
    },
    openPicker: (d, el) => openPicker(el.previousElementSibling),
    renamePerson(d) {
      const p = personState(d.key);
      if (!p) return;
      openSheet('الاسم', `<form data-f="renamePerson" data-key="${esc(d.key)}"><label class="f">الاسم<input name="name" value="${esc(p.name)}" required autocomplete="off"></label><p class="muted small">هيتغير في كل الديون والأمانات اللي معاه.</p><button class="btn block">احفظ</button></form>
        <label class="check" style="margin-top:14px"><input type="checkbox" data-c="personSuggest" data-key="${esc(d.key)}" ${hiddenPeople().has(d.key) ? '' : 'checked'}><span class="grow">يظهر في الاقتراحات وانا بكتب<span class="muted small" style="display:block;font-weight:500">شيلها لو ده دين استثنائي ومش عايز اسمه يطلعلك</span></span></label>`);
    },
    editDebt: d => { const x = Store.get(d.id); if (x) debtDetail(x); },
    editDebtForm: d => { const x = Store.get(d.id); if (!x) return; if (x.fundId) selfLoanSheet(x.fundId, x); else debtSheet(x); },
    fillRem() {
      const input = sheetRoot.querySelector('form[data-f="saveDebtPay"]').elements.amount;
      input.value = inputAmount(Number(input.dataset.max) || 0);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    },
    async delPay(d) {
      const loan = Store.get(d.id);
      if (!loan) return;
      const p = (loan.payments || []).find(x => (x.id || x.date + ':' + x.amount) === d.p);
      if (!p) return;
      if (p.moveId) {
        const mv = Store.get(p.moveId);
        const err = mv && fundMoveProblem(loan.fundId, mv, 0, mv.accountId);
        if (err) return toast(err, 4500);
      }
      const goesNegative = loan.dir === 'lent' && p.txId && Store.get(p.accountId) && balanceOf(p.accountId) - p.amount < 0;
      const warn = goesNegative ? ` تحذير: رصيد ${Store.get(p.accountId).name} هيبقى بالسالب.` : '';
      if (!await confirmBox('تحذف السداد ده؟ المبلغ هيرجع للباقي، ورصيد الحساب هيترجع زي ما كان.' + warn, 'احذف', true)) return;
      if (p.txId) Store.del(p.txId);
      if (p.moveId) Store.del(p.moveId);
      const next = syncMoves(Store.put({ ...loan, payments: loan.payments.filter(x => x !== p) }));
      render();
      debtDetail(next);
    },
    async delDebt(d) {
      const loan = Store.get(d.id);
      if (!loan) return;
      /* Undoing money that came in can push an account below zero if it was spent since: say so before deleting. */
      const effect = {};
      [[loan.accountId, loan.txId || loan.moveId, loan.dir === 'lent' ? 'out' : 'in', loan.amount], ...(loan.payments || []).map(p => [p.accountId, p.txId || p.moveId, loan.dir === 'lent' ? 'in' : 'out', p.amount])]
        .forEach(([acc, linked, flow, amt]) => { if (acc && linked) effect[acc] = (effect[acc] || 0) + (flow === 'in' ? -amt : amt); });
      movesOf(loan).filter(m => m.txId).forEach(m => { const n = moveAmount(loan, m); if (m.from) effect[m.from] = (effect[m.from] || 0) + n; if (m.to) effect[m.to] = (effect[m.to] || 0) - n; });
      const negative = Object.keys(effect).filter(id => Store.get(id) && balanceOf(id) + effect[id] < 0).map(id => Store.get(id).name);
      const warn = negative.length ? ` تحذير: رصيد ${negative.join('، ')} هيبقى بالسالب.` : '';
      if (!await confirmBox('تحذف الدين وكل سجل السداد بتاعه؟ رصيد الحسابات هيرجع زي ما كان قبلها.' + warn, 'احذف', true)) return;
      if (loan.txId) Store.del(loan.txId);
      if (loan.moveId) Store.del(loan.moveId);
      (loan.payments || []).forEach(p => { if (p.txId) Store.del(p.txId); if (p.moveId) Store.del(p.moveId); });
      dropMoves(loan);
      /* A debt that came from an outing: the outing forgets it, so editing the outing later doesn't bring it back. */
      const out = loan.outingId && Store.get(loan.outingId);
      if (out && out.debts) {
        const links = { ...out.debts }, skip = new Set(out.skipDebts || []);
        Object.keys(links).forEach(k => { if (links[k] === loan.id) { delete links[k]; skip.add(k); } });
        Store.put({ ...out, debts: links, skipDebts: [...skip] });
      }
      Store.del(d.id);
      closeSheet(); render();
    },
    newFund: () => fundSheet(),
    editFund: d => fundSheet(Store.get(d.id)),
    fundMove: d => fundMoveSheet(d.id),
    fundLog: d => fundLog(d.id),
    fundPlan: () => fundPlanSheet(),
    confirmRecurring: d => { const r = Store.get(d.id); if (r) recurringConfirmSheet(r); },
    async recSeen() { await Store.setDevice({ recSeen: Date.now() }); render(); },
    async skipRecurring(d) {
      const r = Store.get(d.id), due = r && recurringDue(r).dates;
      if (!due || !due.length) return closeSheet();
      if (!await confirmBox(`تفوّت «${recurringName(r)}» بتاعة ${dateLabel(due[0])}؟ مش هتتسجل المرة دي.`, 'فوّتها')) return;
      Store.put({ ...r, ...afterRecurring(r, due[0]) });
      pushReminders(); closeSheet(); render();
    },
    distribute: () => distributeSheet(),
    async skipDistribution() {
      const due = planDue();
      if (!due.dates.length) return closeSheet();
      if (!await confirmBox(`تفوّت توزيع شهر ${monthLabel(due.dates[0].slice(0, 7))}؟ مش هيتحط حاجة في الصناديق الشهر ده.`, 'فوّته')) return;
      setPlan({ nextMonth: shiftMonth(due.dates[0].slice(0, 7), 1) });
      pushReminders(); closeSheet(); render();
    },
    selfLoan: d => selfLoanSheet(d.id),
    editFundMove(d) { const m = Store.get(d.id); if (m) fundMoveSheet(m.fundId, m); },
    async delFundMove(d) {
      const m = Store.get(d.id);
      if (!m) return;
      const err = fundMoveProblem(m.fundId, m, 0, m.accountId);
      if (err) return toast(err, 4500);
      if (!await confirmBox('تلغي الحركة دي؟ الصندوق والحساب هيرجعوا زي ما كانوا قبلها.', 'الغيها', true)) return;
      Store.del(m.id);
      toast('اتلغت ✓');
      render();
      fundLog(m.fundId);
    },
    async delFund(d) {
      const loans = Store.all('debt').filter(x => x.fundId === d.id);
      if (loans.some(x => debtRemaining(x) > 0)) return toast('عليك دين للصندوق ده. سددها أو احذفها الأول.', 4000);
      if (!await confirmBox('تحذف الصندوق وكل حركاته؟', 'احذف', true)) return;
      loans.forEach(x => Store.del(x.id));
      Store.all('fundmove').filter(m => m.fundId === d.id).forEach(m => Store.del(m.id));
      Store.del(d.id); closeSheet(); render();
    },
    newCat: () => catSheet(),
    editCat: d => catSheet(Store.get(d.id)),
    async delRecord(d) {
      if (!await confirmBox(d.msg || 'تحذف؟', 'احذف', true)) return;
      const wasOpenAccount = S.route === 'account' && S.param === d.id;
      Store.del(d.id);
      if (wasOpenAccount) closeSheet(() => location.replace('#/accounts'));
      else { closeSheet(); render(); }
      pushReminders();
    },
    debtsTo(d) { S.debtFilter = d.f; go('debts'); },
    /* The accounts filter is stored on each account, so it stays after the app is closed. */
    accToggle(d) {
      const a = Store.get(d.id);
      if (!a) return;
      const counted = accounts().filter(x => !x.hideTotal && x.id !== a.id);
      if (!a.hideTotal && !counted.length) return toast('لازم حساب واحد على الأقل يفضل محسوب');
      Store.put({ ...a, hideTotal: !a.hideTotal });
      render();
    },
    smsMore() { S.smsHistN = (S.smsHistN || 15) + 30; render(); },
    voiceOuting: () => voiceOutingSheet(''),
    voMic(d, el) {
      const ta = sheetRoot.querySelector('[data-vo-text]');
      if (!ta) return;
      if (voiceTarget && voiceTarget.btn === el) { voiceTarget.stopped = true; if (Mic && Mic.stopVoice) Mic.stopVoice(); return; }
      if (!Mic || !Mic.voiceAvailable || !Mic.voiceAvailable()) { ta.focus(); toast('دوس على مايك الكيبورد واحكي، والكلام هيتكتب هنا', 3500); return; }
      dictateEnd();
      /* keep: listens through pauses until the user taps again. */
      voiceTarget = { input: ta, btn: el, base: ta.value.trim(), ph: ta.placeholder, keep: true };
      el.classList.add('rec');
      el.querySelector('span').textContent = 'بسمعك… اضغط تاني لما تخلص';
      voiceWatch(true);
      Mic.startVoice();
    },
    voAnswer() {
      const ans = sheetRoot.querySelector('[data-vo-answer]');
      const s = ans ? ans.value.trim() : '';
      if (!s || !VO) return;
      const first = (sheetRoot.querySelector('.vo-q') || {}).dataset || {};
      const n = Parse.norm(s);
      const q = first.q;
      /* A short answer is shaped by the question; a full sentence is taken as it is. */
      const words = n.split(/\s+/).length;
      const text = q === 'people' && words <= 5 && !/\d/.test(n) ? (/^(مع|انا)/.test(n) ? s : 'مع ' + s)
        : q === 'payer' && words <= 2 ? (/(دفع|حاسب|عزم)/.test(n) ? s : /^(انا|ana)$/.test(n) ? 'انا دفعت' : s + ' دفع الحساب')
          : q === 'account' && words <= 3 ? (/^من /.test(n) ? s : 'من ' + s)
            : s;
      /* Like a conversation: say back what changed; if nothing did, say so and keep the story clean. */
      const before = voSnap(voState()), oldText = VO.text;
      voAddText(text);
      const after = voSnap(voState());
      const said = voDiff(before, after);
      if (said.length) toast('✓ ' + said.join('، '), 3500);
      else {
        VO.text = oldText;
        const ta = sheetRoot.querySelector('[data-vo-text]');
        if (ta) ta.value = VO.text;
        voPaint();
        const box = sheetRoot.querySelector('[data-vo-answer]');
        if (box) box.value = s;
        toast('مفهمتش ده. قوله بطريقة تانية، زي «سامي ماكلش بيتزا»، أو صلّحه في الحكاية فوق', 4500);
      }
    },
    voSet(d) { VO.over[d.f] = d.v; voPaint(); },
    voStatus(d) { VO.over.status[d.k] = d.v; voPaint(); },
    voStatusAll(d) { voState().people.forEach(p => { if (!VO.over.status[p.key]) VO.over.status[p.key] = d.v; }); voPaint(); },
    voAddName(d) { VO.over.alone = false; voAddText('مع ' + d.n); },
    voAlone() { VO.over.alone = true; voPaint(); },
    voRemove(d) { VO.over.removed.push(d.k); voPaint(); },
    voDropItem(d) { (VO.over.dropItems = VO.over.dropItems || []).push(d.k); voPaint(); },
    voCreate() {
      if (!VO) return;
      const st = voState();
      if (voQuestions(st).length) return voPaint();
      const { o } = voOuting(st);
      Store.put(o);
      saveOuting(o);
      VO = null;
      closeSheet(() => go('outing/' + o.id));
      toast('اتعملت الخروجة ✓ راجعها وعدّل أي حاجة', 3500);
    },
    accFilter() {
      openSheet('محسوب في المجموع', `<p class="muted small" style="margin-top:0">شيل العلامة من أي حساب مش عايزه يدخل في «الفلوس اللي معاك». اختيارك بيفضل محفوظ.</p>
        <div class="list">${accounts().map(a => `<label class="item check" style="margin:0"><input type="checkbox" data-c="accInTotalQuiet" data-id="${esc(a.id)}" ${a.hideTotal ? '' : 'checked'}><span class="ico">${kindInfo(a.kind)[0]}</span><span class="grow t">${esc(a.name)}</span></label>`).join('')}</div>
        <button class="btn block" style="margin-top:12px" data-a="closeSheetBtn">تمام</button>`);
    },
    closeSheetBtn() { closeSheet(); },
    noop() {},
    tileTap(d) {
      if (S.justDragged) return;
      if (d.tile.startsWith('g:')) { S.homeFolder = d.tile.slice(2); tilesHold(); render(); return; }
      if (S.homeEdit) return;
      S.homeFolder = null;
      go(d.tile);
    },
    tilesDone() { flushGroupName(); S.homeEdit = false; if (!S.homeFolder) tilesRelease(); render(); },
    tileRemove(d) {
      const id = d.tileX, L = homeLayout(), at = tileFind(L, id);
      if (!at || TILE_FIXED.has(id)) return;
      at.arr.splice(at.i, 1);
      L.items = L.items.flatMap(x => !isGroup(x) ? [x] : x.items.length > 1 ? [x] : x.items);
      L.hidden = [...new Set([...(L.hidden || []), id])];
      saveLayout(L);
      toast(`اتشالت «${TILE_DEF[id][1]}». ترجّعها من ＋ ضيف`, 3000);
      render();
    },
    tileAdd() {
      const L = homeLayout(), used = new Set(L.items.flatMap(x => isGroup(x) ? x.items : [x]));
      const free = Object.keys(TILE_DEF).filter(k => !used.has(k));
      if (!free.length) return toast('كل الأيقونات ظاهرة على الرئيسية');
      openSheet('ضيف أيقونة للرئيسية', `<div class="tiles pick-tiles">${free.map(k => `<button class="tile" data-a="tilePut" data-k="${k}"><span class="e">${TILE_DEF[k][0]}</span>${TILE_DEF[k][1]}</button>`).join('')}</div>`);
    },
    tilePut(d) {
      const L = homeLayout();
      if (tileFind(L, d.k)) return closeSheet();
      if (S.homeFolder) { const g = L.items.find(x => isGroup(x) && x.g === S.homeFolder); if (g) g.items.push(d.k); else L.items.push(d.k); }
      else L.items.push(d.k);
      L.hidden = (L.hidden || []).filter(k => k !== d.k);
      saveLayout(L);
      closeSheet(); render();
    },
    folderClose() { flushGroupName(); S.homeFolder = null; if (!S.homeEdit) tilesRelease(); render(); },
    newAmana: () => amanaSheet(),
    recLog: d => { const r = Store.get(d.id); if (r) recLogSheet(r); },
    payBatch: d => { const r = Store.get(d.id); if (r) payBatchSheet(r, d.p); },
    async delPayBatch(d) {
      const rec = Store.get(d.id), g = rec && batchOf(rec, d.p);
      if (!g) return;
      const { r, p } = g.parts[0], moved = sum(g.parts.filter(x => x.p.txId), x => x.p.amount);
      const low = payMine(r) && moved && Store.get(p.accountId) && balanceOf(p.accountId) - moved < 0;
      if (!await confirmBox(`تلغي ${moneyText(g.amount)} كلها؟ المبلغ هيرجع للباقي، ورصيد الحساب هيترجع زي ما كان.` + (low ? ` تحذير: رصيد ${Store.get(p.accountId).name} هيبقى بالسالب.` : ''), 'احذف', true)) return;
      g.parts.forEach(x => {
        if (x.p.txId) Store.del(x.p.txId);
        const cur = Store.get(x.r.id), f = cur.type === 'debt' ? 'payments' : 'returns';
        syncMoves(Store.put({ ...cur, [f]: paysOf(cur).filter(y => payIdOf(y) !== payIdOf(x.p)) }));
      });
      closeSheet(); toast('اتلغى ✓'); render();
    },
    amanaOpen: d => { const a = Store.get(d.id); if (a) amanaDetail(a); },
    editAmana: d => { const a = Store.get(d.id); if (a) amanaSheet(a); },
    async delAmana(d) {
      const a = Store.get(d.id);
      if (!a || !await confirmBox(`تحذف أمانة ${a.person} وكل حركاتها من الحساب؟`, 'احذف', true)) return;
      if (a.txId) Store.del(a.txId);
      (a.returns || []).forEach(r => { if (r.txId) Store.del(r.txId); });
      dropMoves(a);
      Store.del(a.id); closeSheet(); toast('اتحذفت'); render();
    },
    delAmanaReturn(d) {
      const a = Store.get(d.id);
      if (!a) return;
      const r = (a.returns || []).find(x => x.id === d.r);
      if (r && r.txId) Store.del(r.txId);
      const saved = syncMoves(Store.put({ ...a, returns: (a.returns || []).filter(x => x.id !== d.r) }));
      amanaDetail(saved); render();
    },
    accAllIn() { accounts().filter(a => a.hideTotal).forEach(a => Store.put({ ...a, hideTotal: false })); render(); },
    newOuting() {
      openSheet('خروجة جديدة', `<button type="button" class="vo-mic-big" data-a="voiceOuting" style="margin-bottom:6px">🎙<span>احكيها بصوتك وأنا أقسّمها</span></button>
        <p class="muted small" style="margin:0 0 12px;text-align:center">أو اعملها بإيدك:</p><form data-f="createOuting"><label class="f">اسم الخروجة<input name="title" required placeholder="عشا مع الشلة" autocomplete="off"></label>
        <div class="two"><label class="f">خدمة %<input name="servicePct" inputmode="decimal" value="0"></label><label class="f">ضريبة %<input name="taxPct" inputmode="decimal" value="0"></label></div><button class="btn block">يلا</button></form>`);
    },
    outDelPerson(d) {
      const o = Store.get(d.id);
      o.people = o.people.filter(p => p.id !== d.p);
      (o.items || []).forEach(i => { if (i.people) i.people = i.people.filter(x => x !== d.p); });
      saveOuting(o); render();
    },
    outDelItem(d) { const o = Store.get(d.id); o.items = o.items.filter(i => i.id !== d.i); saveOuting(o); render(); },
    outToggle(d) {
      const o = Store.get(d.id), it = o.items.find(i => i.id === d.i);
      let cur = it.people && it.people.length ? it.people : o.people.map(p => p.id);
      cur = cur.includes(d.p) ? cur.filter(x => x !== d.p) : [...cur, d.p];
      if (!cur.length) return toast('لازم حد واحد على الأقل');
      it.people = cur;
      saveOuting(o); render();
    },
    outPaid(d) { const o = Store.get(d.id), p = o.people.find(x => x.id === d.p); p.paid = !p.paid; Store.put(o); render(); },
    outPayer(d) { const o = Store.get(d.id); if (!o) return; o.payer = d.p; saveOuting(o); render(); },
    shareOuting: d => shareText(outingText(Store.get(d.id))),
    async delOuting(d) {
      if (!await confirmBox('تحذف الخروجة ونصيبك من المصاريف وديونها؟ الدين اللي اتسدد منه حاجة هيفضل في الديون.', 'احذف', true)) return;
      const o = Store.get(d.id);
      if (o.txId) Store.del(o.txId);
      Object.values(o.debts || {}).forEach(id => dropOutingDebt(Store.get(id)));
      Store.del(d.id); history.back();
    },
    exportBackup() { shareFile(`ezbotha-backup-${today()}.txt`, Store.exportData()); Store.setDevice({ lastBackup: Date.now() }); render(); },
    importFile() { document.getElementById('importer').click(); },
    syncAuth: d => syncAuthSheet(d.m),
    syncSheet: () => syncSheet(),
    syncNow: async () => { const st = await syncE.syncNow(); if (st.error) toast(st.error === 'offline' ? SYNC_ERR.offline : 'المزامنة وقفت: ' + st.error, 4000); else toast('✓ متزامن'); },
    syncForgot() {
      const email = (sheetRoot.querySelector('input[name=email]') || {}).value || '';
      openSheet('نسيت كلمة السر', `<form data-f="syncForgot" class="stack"><label class="f">الإيميل<input name="email" type="email" required dir="ltr" value="${esc(email)}"></label><button class="btn block">${window.DAFTARI_SYNC.codes ? 'ابعتلي كود' : 'ابعتلي لينك'}</button></form>`);
    },
    async syncResend(d) {
      try { if (d.k === 'recovery') await syncE.forgot(d.e); else await syncE.resend(d.e); toast('اتبعت كود جديد'); } catch (e) { toast(syncErr(e), 4000); }
    },
    async syncJoin(d) {
      if (d.c !== 'merge' && !await confirmBox(d.c === 'server' ? 'بيانات الجهاز ده هتتمسح وتتبدل باللي على الحساب. متأكد؟' : 'اللي على الحساب هيتمسح ويترفع مكانه اللي على الجهاز ده. متأكد؟', 'أيوه', true)) return;
      closeSheet(); S.syncJoining = false;
      toast('⏳ بيزامن…');
      try { await syncE.firstJoin(d.c); afterRemote(); toast('✓ المزامنة شغالة', 3000); } catch (e) { toast(syncErr(e), 4000); }
    },
    syncPw() {
      openSheet('غيّر كلمة السر', `<form data-f="syncPw" class="stack"><label class="f">كلمة السر الحالية<input name="old" type="password" required autocomplete="current-password" dir="ltr"></label>
        <label class="f">الجديدة<input name="password" type="password" required minlength="8" autocomplete="new-password" dir="ltr"></label>
        <label class="f">اكتبها تاني<input name="password2" type="password" required autocomplete="new-password" dir="ltr"></label><button class="btn block">غيّر</button></form>`);
    },
    syncOut() {
      openSheet('اطلع من الحساب', `<div class="stack"><p class="small" style="margin:0">المزامنة هتقف على الجهاز ده. ${syncE.status().pending ? `<b>${syncE.status().pending} تغيير لسه ما اترفعش وهيفضل على الجهاز ده بس.</b>` : 'كل حاجة مترفعة.'}</p>
        <button class="btn block" data-a="syncOutGo" data-w="0">اطلع وسيب البيانات على الجهاز ده</button>
        <button class="btn danger block" data-a="syncOutGo" data-w="1">اطلع وامسح البيانات من الجهاز ده</button></div>`);
    },
    async syncOutGo(d) {
      if (d.w === '1' && !await confirmBox('كل البيانات هتتمسح من الجهاز ده (اللي على الحساب هيفضل). متأكد؟', 'امسح', true)) return;
      const bell = syncE.shareState().bell;
      if (bell) { try { await syncE.rpc('daftari_bell_off', { hash: await Share._crypto.sha(bell) }); } catch (e) { } if (Native && Native.shareBell) Native.shareBell('', '', '', '0'); }
      await syncE.signOut(d.w === '1');
      closeSheet();
      if (d.w === '1') { location.hash = ''; location.reload(); return; }
      toast('طلعت من الحساب'); render();
    },
    syncRestore(d) { if (syncE.restoreConflict(Number(d.i))) { toast('✓ رجعت القيمة التانية'); render(); } },
    syncClearConf() { syncE.dismissConflicts(); render(); },
    async wipe() {
      if (!await confirmBox('هيتمسح كل حاجة من الموبايل ده ومفيش رجوع. متأكد؟', 'امسح كله', true)) return;
      await Store.wipe();
      location.hash = '';
      location.reload();
    },
    welcomeLocal() { S.welcomeForm = true; render(); window.scrollTo(0, 0); },
    welcomeBack() { S.welcomeForm = false; render(); },
    voiceInfo() { const v = Store.device().voiceErr; if (v) toast(v, 9000); },
    smsInbox() {
      const items = pendingSms();
      if (!items.length) return;
      openSheet('رسايل البنك', `<div class="stack">${items.map(m => {
        const r = Parse.parseEntry(m.body, cats(), today());
        return `<div class="card pad" style="background:var(--sunk);box-shadow:none"><div class="between"><span class="bold">${esc(m.sender)}</span><span class="amt">${r.amount ? money(r.amount) : ''}</span></div><p class="small muted" style="margin:6px 0 10px">${esc(m.body)}</p><div class="sms-actions"><button class="btn sm" data-a="smsUse" data-id="${esc(m.id)}">سجّله</button><button class="btn sm ghost" data-a="smsDebt" data-id="${esc(m.id)}">دين</button><button class="btn sm ghost" data-a="smsRepay" data-id="${esc(m.id)}">سداد</button><button class="btn sm ghost" data-a="smsAmana" data-id="${esc(m.id)}">أمانة</button><button class="btn sm ghost" data-a="smsCommit" data-id="${esc(m.id)}">التزام</button><button class="btn sm ghost" data-a="smsDrop" data-id="${esc(m.id)}">تجاهل</button>${m.sender === 'رسالة شاركتها' ? '' : `<button class="btn sm ghost" data-a="smsMute" data-id="${esc(m.id)}" data-s="${esc(m.sender)}">اكتم الراسل</button>`}</div></div>`;
      }).join('')}</div>`);
    },
    smsUse(d) {
      const m = smsById(d.id);
      if (!m) return;
      const r = Parse.parseEntry(m.body, cats(), today());
      /* The day the bank wrote, else the day the message arrived, so confirming it later keeps the real date. */
      const got = m.ts ? new Date(m.ts) : null;
      const arrived = got ? Logic.ymd(got.getFullYear(), got.getMonth() + 1, got.getDate()) : null;
      let date = r.date || arrived || today();
      /* A written date like 11/07 can mean either order; take the reading closest to when the message came, and if
         neither is within a week of it, trust the day it arrived. */
      if (r.date && arrived) {
        const [y, mo, dd] = r.date.split('-');
        const swapped = Number(dd) <= 12 ? `${y}-${dd}-${mo}` : null;
        const gap = x => Math.abs(daysBetween(x, arrived));
        const best = swapped && gap(swapped) < gap(r.date) ? swapped : r.date;
        date = gap(best) <= 7 ? best : arrived;
      }
      if (d.asDebt) return debtSheet({ dir: r.kind === 'income' ? 'borrowed' : 'lent', amount: r.amount, date, note: r.note, smsId: m.id });
      if (d.asAmana) return amanaFrom({ flow: r.kind === 'income' ? 'in' : 'out', amount: r.amount, date, note: r.note, smsId: m.id });
      if (d.asCommit) return commitFrom({ flow: r.kind === 'income' ? 'in' : 'out', amount: r.amount, date, note: r.note, smsId: m.id });
      if (d.asRepay) return repaySheet({ flow: r.kind === 'income' ? 'in' : 'out', amount: r.amount, date, note: r.note, smsId: m.id });
      txSheet({ kind: r.kind, amount: r.amount, catId: r.catId, note: r.note, date, source: 'sms', smsId: m.id });
    },
    /* A bank message that is really a debt: money that went to someone (ليا) or came from someone (عليا). */
    smsDebt: d => A.smsUse({ id: d.id, asDebt: true }),
    /* A bank message that pays off a debt: money out = I paid what I owe, money in = someone paid back. */
    smsRepay: d => A.smsUse({ id: d.id, asRepay: true }),
    smsAmana: d => A.smsUse({ id: d.id, asAmana: true }),
    smsCommit: d => A.smsUse({ id: d.id, asCommit: true }),
    commitPickPay: d => { const c = Store.get(d.id); if (c) payCommitmentSheet(c, commitPre || {}); },
    commitPickPayout: d => { const c = Store.get(d.id); if (c) payoutSheet(c, commitPre || {}); },
    /* A message already recorded as something else that was really an amana: move it over. */
    smsLogAmana(d) {
      const l = smsLogs().find(x => x.smsId === d.id), ref = l && l.ref && Store.get(l.ref);
      if (!ref) return;
      if (ref.type === 'debt') return A.debtToAmana({ id: ref.id });
      amanaFrom({ flow: ref.kind === 'income' ? 'in' : 'out', amount: ref.amount, date: ref.date, note: ref.note || '', accountId: ref.accountId || null, smsId: d.id, fromTx: ref.id });
    },
    amanaRetPerson: d => amanaBackSheet(d.key, d.dir, amanaPre || {}),
    amanaBackDir: d => amanaBackSheet(d.key, d.dir),
    amanaRetPick: d => { const a = Store.get(d.id); if (a) amanaDetail(a, amanaPre || {}); },
    /* What's typed in the entry form (new or already saved) is really an amana: in = someone left it with you, out = you gave it back. */
    txToAmana(d) {
      const form = sheetRoot.querySelector('form[data-f="saveTx"]');
      if (!form) return;
      const kind = form.elements.kind.value;
      if (kind === 'transfer') return toast('اختار مصروف أو دخل الأول، وبعدها سجّلها أمانة');
      /* Like debts: income = money came in (someone left it with me, or mine came back); expense = money went out. */
      amanaFrom({ mode: d.mode || '', flow: kind === 'income' ? 'in' : 'out', amount: minorOf(form.elements.amount.value) || null, date: form.elements.date.value || today(), note: form.elements.note.value.trim(), accountId: form.elements.account.value || null, smsId: form.dataset.sms || '', fromTx: form.dataset.id || '' });
    },
    /* Everything recorded with this person in the same direction moves together: a repayment entered «من المجموع»
       sits on whichever debt it paid, so moving one debt alone would leave its repayments behind. */
    async debtToAmana(d) {
      const loan = Store.get(d.id);
      if (!loan) return;
      const movable = x => !x.fundId && !x.outingId && !(x.payments || []).some(p => p.settle || p.moveId);
      const group = personDebts(personKey(loan.person)).filter(x => x.dir === loan.dir && movable(x));
      const list = group.some(x => x.id === loan.id) ? group : [loan];
      const total = sum(list, x => x.amount), paid = sum(list, x => sum(x.payments || [], p => p.amount));
      const what = loan.dir === 'lent' ? `اللي ليك عند ${loan.person}` : `اللي عليك لـ ${loan.person}`;
      const msg = `تحوّل ${list.length > 1 ? `كل ${what} (${list.length} مرات، ${moneyText(total)})` : `${what} (${moneyText(total)})`} وتخليها ${loan.dir === 'lent' ? 'أمانة ليك عنده' : 'أمانة عندك ليه'}؟`
        + (paid ? ` اللي اتسدد (${moneyText(paid)}) هيتنقل معاه إنه رجع، والباقي ${moneyText(total - paid)}.` : '')
        + (loan.dir === 'lent' ? '' : ' ومش هتتحسب من فلوسك.');
      if (!await confirmBox(msg, 'حوّلها')) return;
      const made = list.map(x => debtToAmana(x));
      toast(list.length > 1 ? `اتنقلوا ${list.length} للأمانات بسجلهم ✓` : 'اتنقلت للأمانات ✓', 3500);
      if (made.length > 1) { if (sheetOpen) closeSheet(() => go('amanat')); else go('amanat'); } else { render(); amanaDetail(made[0]); }
    },
    /* What you borrowed from one fund, as one row; with more than one loan, pick which to repay (oldest first). */
    fundDebts(d) {
      const ds = Store.all('debt').filter(x => x.fundId === d.id && debtRemaining(x) > 0).sort(byOldest);
      if (!ds.length) return;
      if (ds.length === 1) return A.editDebt({ id: ds[0].id });
      openSheet('عليك للصندوق', `<p class="muted small" style="margin-top:0">سدد الأقدم الأول.</p><div class="list">${ds.reverse().map(x => `<button class="item" data-a="editDebt" data-id="${esc(x.id)}"><span class="ico">🤝</span><span class="grow"><span class="t" style="display:block">${esc(dateLabel(x.date))}</span>${x.note ? `<span class="s" style="display:block">${esc(x.note)}</span>` : ''}</span><span class="amt">${money(debtRemaining(x))}</span></button>`).join('')}</div>`);
    },
    async amanaUsedDebt(d) {
      const u = amanaUsed().find(x => x.acc.id === d.id);
      if (!u) return render();
      if (!await confirmBox(`رصيد ${u.acc.name} ${moneyText(u.bal)}، وفيه أمانات ${moneyText(u.held)}. يعني صرفت ${moneyText(u.short)} من أمانة ${usedNames(u)}.\n\nالأمانة لما تتصرف بتبقى دين عليك لصاحبها لازم ترجعه. أسجّل ${moneyText(u.short)} دين عليك (عليا)، والأمانة تقل بنفس المبلغ؟`, 'سجّلها دين')) return;
      let left = u.short;
      const day = today();
      u.list.forEach(a => {
        const take = Math.min(left, amanaLeft(a));
        if (take <= 0) return;
        left -= take;
        Store.put({ ...a, returns: [...(a.returns || []), { id: Store.uid('ret'), date: day, amount: take, accountId: null, txId: null, at: d.id, settle: true, used: true }] });
        Store.put({ type: 'debt', dir: 'borrowed', person: a.person, amount: take, date: day, accountId: null, txId: null, note: 'من أمانة اتصرفت', fromAmana: a.id, payments: [] });
      });
      toast(`اتسجلت دين عليك ${moneyText(u.short)} ✓`, 3500);
      if (sheetOpen) closeSheet(); render();
    },
    /* The shortfall wasn't spent: the amana itself went to another account. */
    amanaUsedMoved(d) {
      const u = amanaUsed().find(x => x.acc.id === d.id);
      if (!u) return render();
      const keys = [...new Set(u.list.map(a => personKey(a.person)))];
      if (keys.length === 1) return A.personMove({ key: keys[0], mode: 'a', from: u.acc.id, amount: u.short });
      openSheet('أمانة مين اللي نقلتها؟', `<div class="list">${keys.map(k => { const l = u.list.filter(a => personKey(a.person) === k), n = heldIn(l, new Set([u.acc.id])); return `<button class="item" data-a="personMove" data-key="${esc(k)}" data-mode="a" data-from="${esc(u.acc.id)}" data-amount="${Math.min(n, u.short)}"><span class="ico">🔐</span><span class="grow"><span class="t" style="display:block">${raw(l[0].person)}</span></span><span class="amt">${money(n)}</span></button>`; }).join('')}</div>`);
    },
    /* Everything I hold for a person, moved by amount. A given «from» means it was already moved and only the place is wrong. */
    personMove(d) {
      const P = personState(d.key);
      if (P) moveSheet([...(d.mode === 'a' ? P.ams : P.debts)], d.from ? { from: d.from, amount: Number(d.amount), fix: true } : {});
    },
    moveHeld(d) { const r = Store.get(d.id); if (r) moveSheet([r]); },
    moveBatch(d) { const r = Store.get(d.id), m = movesOf(r).find(x => x.id === d.m); if (m) moveBatchSheet(r, m); },
    async delMove(d) {
      const r = Store.get(d.id), m = movesOf(r).find(x => x.id === d.m);
      if (!m) return;
      const g = moveBatch(r, m), moved = sum(g.filter(x => x.m.txId), x => moveAmount(x.r, x.m));
      const low = moved && m.to && Store.get(m.to) && balanceOf(m.to) - moved < 0;
      if (!await confirmBox(`تلغي النقل ده؟ هترجع في ${placeName(r, m.from)}.` + (low ? ` تحذير: رصيد ${Store.get(m.to).name} هيبقى بالسالب.` : ''), 'الغيه', true)) return;
      g.forEach(x => {
        if (x.m.txId) Store.del(x.m.txId);
        const next = { ...x.r, moves: movesOf(x.r).filter(y => y.id !== x.m.id) };
        if (!next.moves.length) delete next.moves;
        Store.put(next);
      });
      closeSheet(); toast('اتلغى ✓'); render();
    },
    async amanaToDebt(d) {
      const a = Store.get(d.id);
      if (!a) return;
      const dir = amanaDir(a);
      const list = amanat().filter(x => amanaDir(x) === dir && personKey(x.person) === personKey(a.person));
      const total = sum(list, x => x.amount), back = sum(list, x => sum(x.returns || [], r => r.amount));
      const what = dir === 'given' ? `دين ليك عند ${a.person} (ليا)` : `دين عليك لـ ${a.person} (عليا)`;
      if (!await confirmBox(`تحوّل ${list.length > 1 ? `كل أمانات ${a.person} (${list.length} مرات، ${moneyText(total)})` : `الأمانة (${moneyText(total)})`} وتخليها ${what}؟${back ? ` اللي رجع (${moneyText(back)}) هيتنقل إنه اتسدد.` : ''}`, 'حوّلها')) return;
      const made = list.map(x => amanaToDebt(x));
      toast(list.length > 1 ? `اتنقلوا ${list.length} للديون بسجلهم ✓` : 'اتنقلت للديون ✓', 3500);
      if (made.length > 1) { closeSheet(() => go('person/' + encodeURIComponent(personKey(a.person)))); } else { render(); debtDetail(made[0]); }
    },
    amanaFilter(d) { S.amanaFilter = S.amanaFilter === d.f ? 'all' : d.f; render(); },
    amanaNewPick() { const p = amanaPre || {}; amanaFrom({ ...p, mode: 'new' }); },
    repayPick: d => repayPre && personPaySheet(d.key, repayPre.flow === 'in' ? 'lent' : 'borrowed', repayPre),
    repayAsDebt() {
      const p = repayPre;
      if (!p) return;
      debtSheet({ dir: p.flow === 'in' ? 'borrowed' : 'lent', amount: p.amount, date: p.date, note: p.note, smsId: p.smsId || '', fromTx: p.fromTx || '', ...(p.accountId !== undefined ? { accountId: p.accountId } : {}) });
    },
    txToRepay() {
      const form = sheetRoot.querySelector('form[data-f="saveTx"]');
      if (!form) return;
      const kind = form.elements.kind.value;
      if (kind === 'transfer') return toast('اختار مصروف أو دخل الأول، وبعدها سجّلها سداد');
      repaySheet({
        flow: kind === 'income' ? 'in' : 'out',
        amount: minorOf(form.elements.amount.value) || null,
        date: form.elements.date.value || today(),
        note: form.elements.note.value.trim(),
        accountId: form.elements.account.value || null,
        smsId: form.dataset.sms || '',
        fromTx: form.dataset.id || ''
      });
    },
    /* Turns what's typed in the entry form into a commitment payment (paid out) or a gameya pot (received). */
    txToCommit() {
      const form = sheetRoot.querySelector('form[data-f="saveTx"]');
      if (!form) return;
      const kind = form.elements.kind.value;
      if (kind === 'transfer') return toast('اختار مصروف أو دخل الأول، وبعدها سجّلها التزام');
      commitFrom({
        flow: kind === 'income' ? 'in' : 'out',
        amount: minorOf(form.elements.amount.value) || null,
        date: form.elements.date.value || today(),
        note: form.elements.note.value.trim(),
        accountId: form.elements.account.value || null,
        smsId: form.dataset.sms || '',
        fromTx: form.dataset.id || ''
      });
    },
    commitPickKind: d => commitFrom({ ...(commitPre || {}), kind: d.kind }),
    /* Turns what's typed in the entry form into a new debt instead: paid out = ليا, received = عليا. */
    txToDebt() {
      const form = sheetRoot.querySelector('form[data-f="saveTx"]');
      if (!form) return;
      const kind = form.elements.kind.value;
      if (kind === 'transfer') return toast('اختار مصروف أو دخل الأول، وبعدها سجّلها دين');
      debtSheet({
        dir: kind === 'income' ? 'borrowed' : 'lent',
        amount: minorOf(form.elements.amount.value) || null,
        date: form.elements.date.value || today(),
        note: form.elements.note.value.trim(),
        accountId: form.elements.account.value || null,
        smsId: form.dataset.sms || '',
        fromTx: form.dataset.id || ''
      });
    },
    smsDrop(d) { smsDone(d.id, 'drop'); if (sheetOpen) { pendingSms().length ? A.smsInbox() : closeSheet(); } render(); },
    smsMute(d) { pendingSms().filter(m => m.sender === d.s).forEach(m => smsLog(m, 'mute')); Native.smsMute(d.s); toast('مش هيتقرا منه تاني'); if (sheetOpen) { pendingSms().length ? A.smsInbox() : closeSheet(); } render(); }
  };

  /* ---------- form submits ---------- */
  const F = {
    async syncAuth(v, form) {
      const up = form.dataset.m === 'up';
      if (up && v.password !== v.password2) return toast('كلمتين السر مش زي بعض');
      if (v.password.length < 8) return toast(SYNC_ERR.weak_password);
      const btn = form.querySelector('button.btn'); btn.disabled = true; btn.textContent = '⏳';
      try {
        if (up) {
          const r = await syncE.signUp(v.email, v.password);
          if (r.verify) return syncCodeSheet(v.email.trim().toLowerCase(), 'signup', v.password);
          return afterLogin(r);
        }
        afterLogin(await syncE.signIn(v.email, v.password));
      } catch (e) {
        btn.disabled = false; btn.textContent = up ? 'اعمل الحساب' : 'ادخل';
        if (e.code === 'email_not_confirmed') { await syncE.resend(v.email).catch(() => {}); return syncCodeSheet(v.email.trim().toLowerCase(), 'signup', v.password); }
        toast(syncErr(e), 4500);
      }
    },
    async syncCode(v, form) {
      const email = form.dataset.e, kind = form.dataset.k;
      const btn = form.querySelector('button.btn'); btn.disabled = true;
      try {
        if (kind === 'recovery') {
          if (v.password !== v.password2) { btn.disabled = false; return toast('كلمتين السر مش زي بعض'); }
          if (v.password.length < 8) { btn.disabled = false; return toast(SYNC_ERR.weak_password); }
          await syncE.resetWith(email, v.code, v.password);
          closeSheet(); toast('✓ كلمة السر اتغيرت. بيرفع بياناتك…');
          await syncE.syncNow(); afterRemote(); toast('✓ المزامنة شغالة', 3000);
          return;
        }
        const r = await syncE.verify(email, v.code, S.syncPw);
        S.syncPw = '';
        afterLogin(r);
      } catch (e) { btn.disabled = false; toast(syncErr(e), 4500); }
    },
    async syncForgot(v) {
      try {
        await syncE.forgot(v.email);
        if (window.DAFTARI_SYNC.codes) return syncCodeSheet(v.email.trim().toLowerCase(), 'recovery');
        openSheet('نسيت كلمة السر', `<div class="stack"><p class="small" style="margin:0">بعتنا لينك على <b dir="ltr">${esc(v.email.trim().toLowerCase())}</b>. افتحه من أي جهاز، هيفتح صفحة التطبيق على النت تكتب فيها كلمة سر جديدة. بعد كده ارجع هنا وادخل بيها.</p><p class="xs muted" style="margin:0">لو مش لاقيه، بص في الـ Spam.</p><button class="btn block" data-a="syncAuth" data-m="in">ادخل بكلمة السر الجديدة</button></div>`);
      } catch (e) { toast(syncErr(e), 4500); }
    },
    async syncNewPw(v, form) {
      if (v.password !== v.password2) return toast('كلمتين السر مش زي بعض');
      if (v.password.length < 8) return toast(SYNC_ERR.weak_password);
      const r = S.syncRecovery; if (!r) return closeSheet();
      const btn = form.querySelector('button.btn'); btn.disabled = true; btn.textContent = '⏳';
      try {
        await syncE.resetWith(r.email, r.session, v.password);
        S.syncRecovery = null; closeSheet();
        await syncE.syncNow(); afterRemote();
        toast('✓ كلمة السر اتغيرت. ادخل بيها على أجهزتك التانية', 5000);
      } catch (e) { btn.disabled = false; btn.textContent = 'غيّر كلمة السر'; toast(e.code === 'bad_jwt' || e.status === 401 ? 'اللينك ده خلص وقته. اطلب لينك جديد' : syncErr(e), 5000); }
    },
    async syncPw(v, form) {
      if (v.password !== v.password2) return toast('كلمتين السر مش زي بعض');
      if (v.password.length < 8) return toast(SYNC_ERR.weak_password);
      const btn = form.querySelector('button.btn'); btn.disabled = true;
      try { await syncE.changePassword(v.old, v.password); closeSheet(); toast('✓ كلمة السر اتغيرت'); }
      catch (e) { btn.disabled = false; toast(e.name === 'OperationError' ? 'كلمة السر الحالية غلط' : syncErr(e), 4500); }
    },
    createHousehold(v) {
      const budget = v.budget ? minorOf(v.budget) : 0;
      if (budget === null) return toast('الميزانية لازم تكون رقم');
      const cash = v.cash ? minorOf(v.cash) : 0;
      if (cash === null) return toast('الكاش لازم يكون رقم');
      createHousehold({ ...v, budget, cash });
      go('home'); render();
    },
    async saveTx(v, form) {
      const amount = minorOf(v.amount);
      if (!amount || amount <= 0) { toast('اكتب المبلغ'); form.elements.amount.focus(); return; }
      const id = form.dataset.id;
      const base = id ? Store.get(id) : { type: 'tx', source: form.dataset.source || 'manual' };
      const rec = { ...base, kind: v.kind, amount, date: v.date, note: v.note.trim() };
      if (v.kind === 'transfer') {
        if (!v.fromAcc || v.fromAcc === v.toAcc) return toast('اختار حسابين مختلفين');
        const short = noFunds(v.fromAcc, amount, id || undefined);
        if (short) return toast(short, 4000);
        const target = Store.get(v.toAcc);
        if (target && isLiability(target.kind)) {
          const due = Math.max(0, -balanceOf(v.toAcc, id || undefined));
          if (amount > due) return toast(due ? `الباقي على ${target.name} ${moneyText(due)} بس` : `مفيش حاجة باقية على ${target.name}`, 4000);
        }
        Object.assign(rec, { accountId: v.fromAcc, toAccountId: v.toAcc, catId: null});
      } else {
        if (v.kind === 'expense') {
          /* Fixing the note on an old expense shouldn't be refused, so only new or bigger spending is checked. */
          const acct = v.account || null;
          const spendsMore = !id || base.kind !== 'expense' || (base.accountId || null) !== acct || amount > base.amount;
          const short = spendsMore ? noFunds(acct, amount, id || undefined) : null;
          if (short) return toast(short, 4000);
        }
        Object.assign(rec, { catId: v['cat_' + v.kind] || (v.kind === 'income' ? 'otherin' : 'other'), accountId: v.account || null, toAccountId: null});
      }
      /* Lowering or moving an old income can leave an account below zero: say so first. */
      if (id) {
        const neg = wouldGoNegative(id, rec);
        if (neg.length && !await confirmBox(`بالتعديل ده رصيد ${neg.join('، ')} هيبقى بالسالب. تحفظ برضه؟`, 'احفظ')) return;
      }
      if (form._newPhoto || form._removePhoto) {
        if (form.dataset.photo) Store.del(form.dataset.photo);
        rec.photoId = form._newPhoto ? Store.put({ type: 'photo', data: form._newPhoto }).id : null;
      }
      const savedTx = Store.put(rec);
      if (v.saveTpl && v.kind !== 'transfer') Store.put({ type: 'template', name: rec.note || catOf(rec.catId).name, kind: rec.kind, amount, catId: rec.catId, accountId: rec.accountId, note: rec.note });
      if (v.repeat) Store.put({ type: 'recurring', kind: rec.kind, amount, catId: rec.catId, accountId: rec.accountId, toAccountId: rec.toAccountId || null, note: rec.note, day: Number(rec.date.slice(8)), nextMonth: shiftMonth(monthKey(rec.date), 1) });
      smsDone(form.dataset.sms, rec.kind, savedTx.id);
      (form.dataset.shop ? form.dataset.shop.split(',') : []).forEach(sid => Store.del(sid));
      closeSheet();
      budgetAlert(rec);
      render();
    },
    addShop(v, form) { Store.put({ type: 'shop', name: v.name.trim() }); form.reset(); render(); const i = app.querySelector('.shop-add input'); if (i) i.focus(); },
    saveRecurring(v, form) {
      const amount = minorOf(v.amount);
      if (!amount) return toast('اكتب المبلغ');
      const rs = readSched(form, 'day');
      if (rs.err) return toast(rs.err);
      const day = rs.day || Number(Parse.digits(v.day || '')) || 1;
      const c = catOf(v.catId);
      const old = form.dataset.id ? Store.get(form.dataset.id) : null;
      const sched = { ...rs.sched, day };
      /* A new rule, or a changed schedule, starts at its next date from today; otherwise its place is kept. */
      const key = x => JSON.stringify(Logic.schedOf(x));
      const fresh = !old || key(old) !== key(sched);
      const s = Logic.schedOf(sched);
      const nextDate = fresh ? Logic.nextOn(s, s.anchor && s.anchor > today() ? s.anchor : today()) : recurringNext(old);
      const base = { ...(old || { type: 'recurring' }), ...sched, nextDate, nextMonth: nextDate ? nextDate.slice(0, 7) : null };
      if (v.kind === 'transfer') {
        if (!v.fromAcc || !v.toAcc || v.fromAcc === v.toAcc) return toast('اختار حسابين مختلفين');
        Store.put({ ...base, kind: 'transfer', amount, day, catId: null, accountId: v.fromAcc, toAccountId: v.toAcc, note: v.note.trim(), confirm: v.mode === 'confirm' });
        closeSheet(); runRecurring(); pushReminders(); render();
        return;
      }
      Store.put({ ...base, kind: v.kind, amount, day, catId: c.id ? v.catId : (v.kind === 'income' ? 'otherin' : 'other'), accountId: v.accountId || null, toAccountId: null, note: v.note.trim(), confirm: v.mode === 'confirm' });
      pushReminders();
      closeSheet(); runRecurring(); render();
    },
    saveFilter(v) {
      const min = v.min ? minorOf(v.min) : 0, max = v.max ? minorOf(v.max) : 0;
      if (min === null || max === null) return toast('المبلغ لازم يكون رقم');
      S.filter = { kind: v.kind, account: v.account, min, max, all: !!v.all };
      closeSheet(); render();
    },
    async savePin(v) {
      const pin = Parse.digits(v.pin);
      if (!/^\d{4,6}$/.test(pin)) return toast('الرقم السري من 4 لـ 6 أرقام');
      if (pin !== Parse.digits(v.pin2)) return toast('الرقمين مش زي بعض');
      const salt = crypto.getRandomValues(new Uint32Array(4)).join('-');
      await Store.setDevice({ pinHash: await hashPin(pin, salt), pinSalt: salt, pinLen: pin.length });
      closeSheet(); toast('القفل اتفعل ✓'); render();
    },
    saveCommitment(v, form) {
      const amount = minorOf(v.amount);
      if (!amount) return toast('اكتب المبلغ');
      const gameya = v.kind === 'gameya';
      const rs = readSched(form, 'dueDay', v.startMonth);
      if (rs.err) return toast(rs.err);
      const sched = gameya ? { freq: 'month', every: 1, wdays: [] } : rs.sched;
      const monthly = sched.freq === 'month';
      if (monthly && !/^\d{4}-\d{2}$/.test(v.startMonth)) return toast('اختار شهر البداية');
      const total = Number(Parse.digits(v.totalCount)) || 0;
      const turns = [...form.querySelectorAll('input[name="turn"]')].map(el => Number(Parse.digits(el.value)) || 0);
      if (gameya) {
        if (total < 2) return toast('اكتب عدد شهور الجمعية');
        if (turns.some(t => t < 1 || t > total)) return toast(`الدور لازم يكون من 1 لـ ${total}`);
        if (new Set(turns).size !== turns.length) return toast('نفس الدور متكرر');
      }
      const partsIn = [...form.querySelectorAll('select[name="part"]')].map(el => Number(el.value) || 1);
      const pairs = turns.map((t, i) => ({ t, p: partsIn[i] || 1 })).sort((a, b) => a.t - b.t);
      const shares = sum(pairs, x => x.p) || 1;
      /* A gameya's amount is what you pay each month for all your shares; one whole share's part is kept too. */
      const share = gameya ? amount : null;
      const old = form.dataset.id ? Store.get(form.dataset.id) : null;
      const base = old || { type: 'commitment', fromMonth: monthKey(today()), paidLog: [] };
      const dueDay = rs.day || Number(base.dueDay) || 1;
      /* Weekly and every-few-days ones start on a date; instalments before the day it was added count as settled. */
      const startDate = monthly ? null : sched.anchor;
      const plain = monthly && sched.every === 1;
      Store.put({ ...base, name: v.name.trim(), kind: v.kind, amount: gameya ? Math.round(amount * shares) : amount, share, turns: gameya ? pairs.map(x => x.t) : null, parts: gameya ? pairs.map(x => x.p) : null, dueDay, catId: v.catId,
        freq: sched.freq, every: sched.every, wdays: sched.wdays, startDate,
        startMonth: monthly ? v.startMonth : monthKey(startDate),
        fromDate: plain ? base.fromDate || null : (base.fromDate || today()),
        totalCount: total || null, turn: gameya ? pairs[0].t : null, accountId: v.accountId || null, ...(v.with !== undefined ? { with: v.with || null, ...(v.with && base.sh === 'off' ? { sh: undefined } : {}) } : {}) });
      pushReminders(); closeSheet(); render();
    },
    saveAccount(v, form) {
      const open = v.opening ? minorOf(v.opening) : 0;
      if (open === null) return toast('الرصيد لازم يكون رقم');
      const base = form.dataset.id ? Store.get(form.dataset.id) : { type: 'account', order: accounts().length, opening: 0 };
      /* The field holds today's balance: shift the starting balance by the difference so recorded transactions stay as they are. */
      const wanted = isLiability(v.kind) ? -open : open;
      const now = base.id ? balanceOf(base.id) : 0;
      Store.put({ ...base, name: v.name.trim(), kind: v.kind, opening: (Number(base.opening) || 0) + wanted - now });
      closeSheet(); render();
    },
    saveAmana(v, form) {
      const base = form.dataset.id ? Store.get(form.dataset.id) : null;
      const amount = minorOf(v.amount), person = String(v.person || '').trim();
      if (!person) return toast('اكتب اسم صاحبها');
      if (!amount) return toast('اكتب المبلغ');
      const back = sum((base && base.returns) || [], r => r.amount);
      if (amount < back) return toast(`رجّعت منها ${moneyText(back)} قبل كده، فالمبلغ مينفعش يقل عن كده`, 4000);
      const locked = base && ((base.returns || []).length || movesOf(base).length);
      if (movesOf(base).some(m => m.date < v.date)) return toast('اتنقلت من حساب لحساب قبل التاريخ ده. غيّر التاريخ.', 4000);
      const accountId = locked ? base.accountId : (v.accountId || null);
      const dir = locked ? amanaDir(base) : (v.dir === 'given' ? 'given' : 'held');
      if (dir === 'given' && accountId && !form.dataset.from) { const short = noFunds(accountId, amount, base && base.txId); if (short) return toast(short, 4000); }
      const rec = putAmana(base, { dir, person, amount, date: v.date || today(), accountId, note: String(v.note || '').trim() });
      if (form.dataset.from && Store.get(form.dataset.from)) Store.del(form.dataset.from);
      smsDone(form.dataset.sms, 'amana', rec.id);
      amanaPre = null;
      closeSheet(); toast(shSaved(person, dir === 'given' ? 'اتسجلت ✓ فلوسك عند ' + person : 'اتسجلت الأمانة ✓ ومش هتتحسب من فلوسك'), 3500); render();
    },
    /* The money of a debt or an amana goes from one of my accounts to another, and it's still owed to the same person. */
    moveHeld(v, form) {
      const recs = String(form.dataset.ids).split(',').map(id => Store.get(id)).filter(r => r && canMove(r)).sort(byOldest);
      if (!recs.length) return closeSheet();
      const from = v.from || null, to = v.to || null, fix = !!v.fix, r0 = recs[0];
      if (to === from) return toast('اختار حساب تاني غير اللي هي فيه');
      const take = allocRead(form, r => partAt(r, from));
      if (!take) return;
      const amount = sum(take, x => x.n);
      if (!v.date || v.date > today()) return toast('التاريخ مينفعش يكون في المستقبل');
      const src = from && Store.get(from) ? from : null;
      if (!fix && src) { const short = noFunds(src, amount); if (short) return toast(`${short}. لو نقلتها قبل كده علّم على «محسوبة هناك أصلًا»`, 5000); }
      if (fix && to && r0.type === 'amana') {
        const free = balanceOf(to) - amanaHeld(new Set([to]));
        if (free < amount) return toast(`اللي بتاعك في ${Store.get(to).name} ${moneyText(Math.max(0, free))} بس، يعني الأمانة مش كلها هناك`, 5000);
      }
      const b = Store.uid('mb');
      take.forEach(({ r, n }) => {
        const date = v.date < r.date ? r.date : v.date;
        const link = { source: 'move', batch: b, [r.type === 'debt' ? 'debtId' : 'amanaId']: r.id, amount: n, date, note: r.person };
        const txId = fix || (!src && !to) ? null
          : src && to ? Store.put({ type: 'tx', kind: 'transfer', ...link, accountId: src, toAccountId: to }).id
          : Store.put({ type: 'tx', kind: r.type, role: 'move', ...link, flow: to ? 'in' : 'out', accountId: to || src }).id;
        Store.put({ ...r, moves: [...movesOf(r), { id: Store.uid('mv'), b, date, from, to, fk: placeKind(from), tk: placeKind(to), amt: n, txId, ...noteOf(v) }] });
      });
      closeSheet(); toast(`${moneyText(amount)} بقت في ${placeName(r0, to)} ✓`, 3000); render();
    },
    moveNote(v, form) {
      const r = Store.get(form.dataset.id), m = movesOf(r).find(x => x.id === form.dataset.m);
      if (!m) return closeSheet();
      moveBatch(r, m).forEach(x => Store.put({ ...x.r, moves: movesOf(x.r).map(y => { if (y.id !== x.m.id) return y; const z = { ...y, ...noteOf(v) }; if (!noteOf(v).note) delete z.note; return z; }) }));
      closeSheet(); toast('اتحفظت ✓'); render();
    },
    payNote(v, form) {
      const rec = Store.get(form.dataset.id), g = rec && batchOf(rec, form.dataset.p), note = String(v.note || '').trim();
      if (!g) return closeSheet();
      g.parts.forEach(x => {
        const cur = Store.get(x.r.id), f = cur.type === 'debt' ? 'payments' : 'returns';
        Store.put({ ...cur, [f]: paysOf(cur).map(y => { if (payIdOf(y) !== payIdOf(x.p)) return y; const z = { ...y, note }; if (!note) delete z.note; return z; }) });
      });
      closeSheet(); toast('اتحفظت ✓'); render();
    },
    returnAmanaAll(v, form) {
      const key = form.dataset.key, dir = form.dataset.dir, given = dir === 'given';
      const list = amanat().filter(a => personKey(a.person) === key && amanaDir(a) === dir && amanaLeft(a) > 0).sort(byOldest);
      if (!list.length) return closeSheet();
      const take = allocRead(form, amanaLeft);
      if (!take) return;
      const total = sum(list, a => amanaLeft(a)), amount = sum(take, x => x.n);
      const date = v.date && v.date <= today() ? v.date : today();
      const accountId = v.accountId || null;
      if (!given && accountId && !form.dataset.from) { const short = noFunds(accountId, amount); if (short) return toast(short, 4000); }
      take.forEach(({ r: a, n: t }) => {
        const day = date < a.date ? a.date : date;
        const txId = accountId ? Store.put({ type: 'tx', kind: 'amana', role: 'return', amanaId: a.id, source: 'amana', flow: given ? 'in' : 'out', amount: t, accountId, date: day, note: a.person }).id : null;
        Store.put({ ...a, returns: [...(a.returns || []), { id: Store.uid('ret'), date: day, amount: t, accountId, txId, ...noteOf(v) }] });
      });
      if (form.dataset.from && Store.get(form.dataset.from)) Store.del(form.dataset.from);
      smsDone(form.dataset.sms, 'amana', take[0].r.id);
      amanaPre = null;
      closeSheet();
      toast(amount === total ? 'رجعت كلها ✓' : `اتسجل ✓ فاضل ${given ? 'عنده' : 'عندك'} ${moneyText(total - amount)}`, 3500);
      render();
    },
    returnAmana(v, form) {
      const a = Store.get(form.dataset.id);
      if (!a) return closeSheet();
      const amount = minorOf(v.amount), left = amanaLeft(a);
      if (!amount) return toast('اكتب المبلغ');
      if (amount > left) return toast(`الباقي عندك ${moneyText(left)} بس`);
      const date = v.date && v.date <= today() ? (v.date < a.date ? a.date : v.date) : today();
      const accountId = v.accountId || null;
      const given = amanaDir(a) === 'given';
      if (!given && accountId && !form.dataset.from) { const short = noFunds(accountId, amount); if (short) return toast(short, 4000); }
      const txId = accountId ? Store.put({ type: 'tx', kind: 'amana', role: 'return', amanaId: a.id, source: 'amana', flow: given ? 'in' : 'out', amount, accountId, date, note: a.person }).id : null;
      Store.put({ ...a, returns: [...(a.returns || []), { id: Store.uid('ret'), date, amount, accountId, txId, ...noteOf(v) }] });
      if (form.dataset.from && Store.get(form.dataset.from)) Store.del(form.dataset.from);
      smsDone(form.dataset.sms, 'amana', a.id);
      amanaPre = null;
      closeSheet(); toast(amount === left ? 'رجعت الأمانة كلها ✓' : `اتسجل ✓ فاضل ${given ? 'عنده' : 'عندك'} ${moneyText(left - amount)}`, 3500); render();
    },
    saveDebt(v, form) {
      const amount = minorOf(v.amount);
      if (!amount) return toast('اكتب المبلغ');
      const base = form.dataset.id ? Store.get(form.dataset.id) : { id: Store.uid('debt'), type: 'debt', payments: [] };
      const moved = movesOf(base).length > 0;
      const dir = base.payments.length || moved ? base.dir : v.dir;
      const date = v.date || today();
      if (movesOf(base).some(m => m.date < date)) return toast('اتنقلت من حساب لحساب قبل التاريخ ده. غيّر التاريخ.', 4000);
      const paid = sum(base.payments, p => p.amount);
      if (amount < paid) return toast(`اتسدد منها ${moneyText(paid)}، فمينفعش تبقى أقل من كده`, 4000);
      if (date > today()) return toast('التاريخ مينفعش يكون في المستقبل');
      if (base.payments.some(p => p.date < date)) return toast('في سداد قبل التاريخ ده. غيّر التاريخ أو احذف السداد.', 4000);
      if (dir === 'lent' && !form.dataset.from) {
        const short = noFunds(v.accountId, amount, base.txId);
        if (short) return toast(short, 4000);
      }
      const person = v.person.trim();
      if (v.due && v.due < date) return toast('ميعاد السداد لازم يكون بعد تاريخ الدين');
      const rec = { ...base, dir, dtype: v.dtype || null, person, amount, date, due: v.due || null, note: v.note.trim(), accountId: (moved ? base.accountId : v.accountId) || null };
      const flow = dir === 'lent' ? 'out' : 'in';
      if (rec.accountId) {
        const t = (base.txId && Store.get(base.txId)) || { type: 'tx', kind: 'debt', role: 'open', debtId: rec.id, source: 'debt' };
        rec.txId = Store.put({ ...t, flow, amount, accountId: rec.accountId, date, note: person }).id;
      } else {
        if (base.txId) Store.del(base.txId);
        rec.txId = null;
      }
      rec.payments.forEach(p => { const t = p.txId && Store.get(p.txId); if (t && t.note !== person) Store.put({ ...t, note: person }); });
      syncMoves(Store.put(rec));
      /* Converted from an entry being edited: the entry goes, the debt takes its place. */
      if (form.dataset.from && Store.get(form.dataset.from)) Store.del(form.dataset.from);
      smsDone(form.dataset.sms, 'debt', rec.id);
      closeSheet(); toast(shSaved(person, 'اتسجلت ✓'), 3000); render();
    },
    renamePerson(v, form) {
      const name = v.name.trim();
      if (!name) return toast('اكتب الاسم');
      const key = form.dataset.key, newKey = personKey(name);
      /* Renaming onto an existing name merges both into one person, which is what the user means. */
      const fr = friendByKey(key);
      if (fr) Store.put({ ...fr, name });
      personDebts(key).forEach(x => Store.put({ ...x, person: name }));
      amanat().filter(a => personKey(a.person) === key).forEach(a => {
        Store.put({ ...a, person: name });
        [a.txId, ...(a.returns || []).map(r => r.txId), ...movesOf(a).map(m => m.txId)].forEach(id => { const t = id && Store.get(id); if (t) Store.put({ ...t, note: name }); });
      });
      Store.all('tx').filter(t => t.debtId && personDebts(newKey).some(x => x.id === t.debtId) && t.note !== name).forEach(t => Store.put({ ...t, note: name }));
      closeSheet(() => { location.replace('#/person/' + encodeURIComponent(newKey)); });
      toast('اتغير ✓');
    },
    payCommitment(v, form) {
      const c = Store.get(form.dataset.id), n = c && commitmentNext(c);
      if (!n) return closeSheet();
      const amount = minorOf(v.amount);
      if (!amount) return toast('اكتب المبلغ');
      const short = form.dataset.sms || form.dataset.from ? null : noFunds(v.accountId, amount);
      if (short) return toast(short, 4000);
      if (!v.date || v.date > today()) return toast('التاريخ مينفعش يكون في المستقبل');
      const tx = Store.put({ type: 'tx', kind: 'expense', amount, catId: c.catId || 'other', accountId: v.accountId || null, date: v.date, note: c.name, source: 'commitment', commitmentId: c.id, ...(form.dataset.sms ? { smsId: form.dataset.sms } : {}) });
      Store.put({ ...c, paidLog: [...(c.paidLog || []), { month: n.month, txId: tx.id }] });
      if (form.dataset.from && Store.get(form.dataset.from)) Store.del(form.dataset.from);
      smsDone(form.dataset.sms, 'expense', tx.id);
      commitPre = null;
      S.selC.delete(c.id);
      closeSheet();
      toast(`اتسدد ${c.name} ✓`);
      render();
    },
    async saveReminders(v, form) {
      const [h, m] = String(v.time || '20:00').split(':').map(Number);
      const days = [...form.querySelectorAll('input[name="day"]:checked')].map(x => Number(x.value));
      const every = Number(Parse.digits(v.every)) || 0;
      if (v.mode === 'days' && !days.length) return toast('اختار يوم واحد على الأقل');
      if (v.mode === 'every' && (every < 1 || every > 30)) return toast('كل كام يوم: من 1 لـ 30');
      const rem = { on: !!v.on, hour: h || 0, minute: m || 0, mode: v.mode || 'daily', every: every || 2, days: days.length ? days : REM_DEFAULT.days, lead: Number(v.lead) || 0, log: !!v.log, commit: !!v.commit, gameya: !!v.gameya, debt: !!v.debt, recurring: !!v.recurring, anchor: today() };
      await Store.setDevice({ rem, reminders: rem.on });
      pushReminders(true);
      if (rem.on && Native) Native.requestNotifications();
      toast(rem.on ? `اتحفظ ✓ التذكير الساعة ${timeText(rem.hour, rem.minute)}` : 'اتحفظ ✓ التنبيهات مقفولة', 3500);
      render();
    },
    saveSelfLoan(v, form) {
      const fundId = form.dataset.fund, f = Store.get(fundId);
      if (!f) return closeSheet();
      const amount = minorOf(v.amount);
      if (!amount) return toast('اكتب المبلغ');
      if (!v.accountId) return toast('اختار الحساب اللي الفلوس هتدخله');
      if (v.date > today()) return toast('التاريخ مينفعش يكون في المستقبل');
      const base = form.dataset.id ? Store.get(form.dataset.id) : { id: Store.uid('debt'), type: 'debt', dir: 'borrowed', fundId, payments: [] };
      const old = base.moveId ? Store.get(base.moveId) : null;
      const paid = sum(base.payments, p => p.amount);
      if (amount < paid) return toast(`اتسدد منها ${moneyText(paid)}، فمينفعش تبقى أقل من كده`, 4000);
      if (base.payments.some(p => p.date < v.date)) return toast('في سداد قبل التاريخ ده. غيّر التاريخ أو احذف السداد.', 4000);
      const left = fundTotal(fundId, old && old.id);
      if (amount > left) return toast(left > 0 ? `في الصندوق ${moneyText(left)} بس` : 'مفيش فلوس في الصندوق', 4000);
      /* Moving a loan to another account takes its money back out of the old one. */
      if (old && old.accountId !== v.accountId) {
        const oldAcc = Store.get(old.accountId);
        if (oldAcc && !isLiability(oldAcc.kind) && balanceOf(oldAcc.id) + old.amount < 0) return toast(`مفيش فلوس كفاية في ${oldAcc.name} عشان تنقل الدين منه`, 4000);
      } else if (old && balanceOf(old.accountId) + old.amount + amount < 0) {
        return toast(`مفيش فلوس كفاية في ${Store.get(old.accountId).name} عشان تقلل الدين`, 4000);
      }
      const move = Store.put({ ...(old || { type: 'fundmove', fundId, debtId: base.id }), amount: -amount, accountId: v.accountId, date: v.date, note: 'دين من التحويش' });
      Store.put({ ...base, person: f.name, amount, date: v.date, note: v.note.trim(), accountId: v.accountId, moveId: move.id });
      closeSheet(); toast('اتسجلت ✓ وظهرت عليا في الديون', 3500); render();
    },
    saveThirdParty(v, form) {
      const amount = minorOf(v.amount);
      const known = n => { const p = n.trim() && personState(personKey(n)); return p ? p.name : n.trim(); };
      const payer = known(v.payer || ''), payee = known(v.payee || '');
      if (!payer || !payee) return toast('اكتب الاسمين');
      if (personKey(payer) === personKey(payee)) return toast('لازم يبقوا شخصين مختلفين');
      if (!amount) return toast('اكتب المبلغ');
      if (!v.date || v.date > today()) return toast('التاريخ مينفعش يكون في المستقبل');
      const note = v.note.trim() || `${payer} دفع لـ ${payee} عني`, mode = form.dataset.mode || 'd';
      applyPersonEffect(payer, amount, v.date, note, payee, v.fp || mode);
      applyPersonEffect(payee, -amount, v.date, note, payer, v.fq || mode);
      closeSheet();
      toast(`اتسجلت التسوية ✓ ${payer} دفع لـ ${payee} ${moneyText(amount)}`, 4000);
      render();
    },
    /* Cancels what they have of mine against what I have of theirs, with no money moving. Whatever is left stays where it was. */
    settleCross(v, form) {
      const key = form.dataset.key, P = personState(key);
      if (!P) return closeSheet();
      const cut = Math.min(P.mine, P.theirs);
      if (!cut) return closeSheet();
      const mode = form.dataset.mode || 'd', day = today();
      applySteps(takePlan(sideOf(key, true), cut, v.fm || mode).steps, day);
      applySteps(takePlan(sideOf(key, false), cut, v.ft || mode).steps, day);
      closeSheet();
      const net = P.mine - P.theirs;
      toast(net ? `اتسوّت ✓ ${netWords(net)}` : 'اتسوّت ✓ خالصين 🎉', 4000);
      render();
    },
    settlePerson(v, form) {
      const key = form.dataset.key;
      const mine = openDebtsOf(key, 'lent'), theirs = openDebtsOf(key, 'borrowed');
      const a = sum(mine, x => debtRemaining(x)), b = sum(theirs, x => debtRemaining(x));
      if (!a || !b) return closeSheet();
      const day = today();
      [...mine, ...theirs].forEach(x => recordDebtPayment(x, debtRemaining(x), null, x.date > day ? x.date : day, { settle: true }));
      const net = a - b;
      if (net) Store.put({ type: 'debt', dir: net > 0 ? 'lent' : 'borrowed', person: mine[0].person, amount: Math.abs(net), date: day, note: v.note.trim(), accountId: null, payments: [], fromSettlement: true });
      closeSheet();
      toast(net ? `اتسوّت ✓ ${net > 0 ? 'ليا' : 'عليا'} ${moneyText(Math.abs(net))}` : 'اتسوّت ✓ خالصين 🎉', 4000);
      render();
    },
    savePersonPay(v, form) {
      const key = form.dataset.key, dir = v.dir;
      const rows = [...form.querySelectorAll('.alloc-row')].reverse().map(r => ({ d: Store.get(r.querySelector('[data-debt]').dataset.debt), on: r.querySelector('[data-debt]').checked, amount: minorOf(r.querySelector('.alloc-amt').value) || 0 }))
        .filter(r => r.d && r.on && r.amount > 0);
      const total = sum(rows, r => r.amount);
      if (!total) return toast('اكتب المبلغ');
      const over = rows.find(r => r.amount > debtRemaining(r.d));
      if (over) return toast(`الدين اللي من يوم ${dateLabel(over.d.date)} باقي فيه ${moneyText(debtRemaining(over.d))} بس`, 4000);
      if (!v.date || v.date > today()) return toast('التاريخ مينفعش يكون في المستقبل');
      const early = rows.find(r => v.date < r.d.date);
      if (early) return toast(`تاريخ السداد قبل تاريخ الدين اللي من يوم ${dateLabel(early.d.date)}`, 4000);
      /* Paid more than was owed (or got more back): the difference becomes a new debt the other way, if left ticked. */
      const pre = Number(form.dataset.pre) || 0;
      const extra = pre && v.extraDebt ? Math.max(0, pre - total) : 0;
      if (dir === 'borrowed' && !form.dataset.from) {
        const short = noFunds(v.accountId, total + extra);
        if (short) return toast(short, 4000);
      }
      const name = rows[0].d.person;
      if (form.dataset.from && Store.get(form.dataset.from)) Store.del(form.dataset.from);
      rows.forEach(r => recordDebtPayment(r.d, r.amount, v.accountId || null, v.date, noteOf(v)));
      if (extra) putDebt(null, { dir: dir === 'borrowed' ? 'lent' : 'borrowed', person: name, amount: extra, date: v.date, accountId: v.accountId || null, note: form.dataset.note || 'زيادة عن السداد' });
      smsDone(form.dataset.sms, 'repay', rows[0].d.id);
      const left = sum(openDebtsOf(key, dir), x => debtRemaining(x));
      closeSheet();
      const extraText = extra ? ` · والزيادة ${moneyText(extra)} ${dir === 'borrowed' ? 'بقت ليا' : 'بقت عليا'}` : '';
      toast((left ? `اتسجل ${moneyText(total)} على ${rows.length === 1 ? 'دين واحد' : rows.length === 2 ? 'دينين' : rows.length + ' ديون'} ✓ الباقي ${moneyText(left)}` : `اتسجل ${moneyText(total)} ✓ خالصين 🎉`) + extraText, 4500);
      render();
    },
    saveDebtPay(v, form) {
      const d = Store.get(form.dataset.id);
      if (!d) return closeSheet();
      const amount = minorOf(v.amount), rem = debtRemaining(d);
      if (!amount) return toast('اكتب المبلغ');
      if (amount > rem) return toast(`الباقي ${moneyText(rem)} بس، مينفعش تسدد أكتر منه`, 4000);
      if (d.fundId) {
        if (!v.accountId) return toast('اختار الحساب اللي هتسدد منه');
        const short = noFunds(v.accountId, amount);
        if (short) return toast(short, 4000);
        if (v.date > today() || v.date < d.date) return toast('تاريخ السداد لازم يكون بين تاريخ الدين والنهارده', 4000);
        const mv = Store.put({ type: 'fundmove', fundId: d.fundId, debtId: d.id, amount, accountId: v.accountId, date: v.date, note: 'سداد دين' });
        const after = Store.put({ ...d, payments: [...d.payments, { id: Store.uid('pay'), date: v.date, amount, accountId: v.accountId, moveId: mv.id, ...noteOf(v) }] });
        toast(debtRemaining(after) === 0 ? 'رجّعت الدين كله للصندوق 🎉' : `اتسجل ✓ الباقي ${moneyText(debtRemaining(after))}`);
        if (form.dataset.quick) { closeSheet(); render(); } else { render(); debtDetail(after); }
        return;
      }
      if (d.dir === 'borrowed') {
        const short = noFunds(v.accountId, amount);
        if (short) return toast(short, 4000);
      }
      if (v.date > today() || v.date < d.date) return toast('تاريخ السداد لازم يكون بين تاريخ الدين والنهارده', 4000);
      const accountId = v.accountId || null;
      const txId = accountId ? Store.put({ type: 'tx', kind: 'debt', role: 'pay', debtId: d.id, source: 'debt', flow: d.dir === 'lent' ? 'in' : 'out', amount, accountId, date: v.date, note: d.person }).id : null;
      const next = Store.put({ ...d, payments: [...(d.payments || []), { id: Store.uid('pay'), date: v.date, amount, accountId, txId, ...noteOf(v) }] });
      toast(debtRemaining(next) === 0 ? 'اتسددت بالكامل 🎉' : `اتسجل ✓ الباقي ${moneyText(debtRemaining(next))}`);
      /* A quick payment from a list goes back to that list; inside the debt's page it stays there. */
      if (form.dataset.quick) { closeSheet(); render(); } else { render(); debtDetail(next); }
    },
    confirmRecurring(v, form) {
      const r = Store.get(form.dataset.id);
      if (!r) return closeSheet();
      const amount = minorOf(v.amount);
      if (!amount) return toast('اكتب المبلغ');
      if (!v.date || v.date > today()) return toast('التاريخ مينفعش يكون في المستقبل');
      const tr = r.kind === 'transfer';
      if (tr && (!v.accountId || !v.toAccountId || v.accountId === v.toAccountId)) return toast('اختار حسابين مختلفين');
      if (r.kind !== 'income') { const short = noFunds(v.accountId, amount); if (short) return toast(short, 4000); }
      Store.put(tr
        ? { type: 'tx', kind: 'transfer', amount, catId: null, accountId: v.accountId, toAccountId: v.toAccountId, date: v.date, note: r.note || '', source: 'recurring', recurringId: r.id }
        : { type: 'tx', kind: r.kind, amount, catId: r.catId, accountId: v.accountId || null, date: v.date, note: r.note || '', source: 'recurring', recurringId: r.id });
      Store.put({ ...r, ...afterRecurring(r, form.dataset.due) });
      pushReminders(); closeSheet();
      toast('اتسجلت ✓');
      render();
    },
    saveFundPlan(v, form) {
      const day = Number(Parse.digits(v.day || ''));
      const rows = Store.all('fund').map(f => ({ f, m: v['m_' + f.id] ? minorOf(v['m_' + f.id]) : 0 }));
      if (rows.some(r => r.m === null)) return toast('المبالغ لازم تكون أرقام');
      if (v.mode !== 'off') {
        if (!v.accountId) return toast('اختار الحساب اللي بيتاخد منه التحويش');
        if (!(day >= 1 && day <= 31)) return toast('اليوم من 1 لـ 31');
        if (!rows.some(r => r.m > 0)) return toast('اكتب مبلغ لصندوق واحد على الأقل');
      }
      rows.forEach(r => { if ((Number(r.f.monthly) || 0) !== r.m) Store.put({ ...r.f, monthly: r.m }); });
      const p = fundPlan(), thisMonth = monthKey(today());
      /* A new plan, or a new day, starts from the next date that hasn't passed yet. */
      const fresh = !p.nextMonth || p.day !== day || p.mode === 'off' || !p.mode;
      const nextMonth = fresh ? (dayInMonth(thisMonth, day || 1) >= today() ? thisMonth : shiftMonth(thisMonth, 1)) : p.nextMonth;
      setPlan({ accountId: v.accountId || null, day: day || p.day || null, mode: v.mode, nextMonth });
      closeSheet(); runRecurring(); pushReminders(); render();
    },
    saveDistribution(v, form) {
      const due = planDue();
      if (!due.dates.length) return closeSheet();
      const rows = planFunds().map(f => ({ fundId: f.id, amount: minorOf(v['d_' + f.id] || '') || 0 }));
      const total = sum(rows, r => r.amount);
      if (!total) return toast('اكتب مبلغ لصندوق واحد على الأقل');
      const short = noFunds(v.accountId, total);
      if (short) return toast(short, 4000);
      if (!v.date || v.date > today()) return toast('التاريخ مينفعش يكون في المستقبل');
      postDistribution(v.date, rows, v.accountId);
      setPlan({ nextMonth: shiftMonth(due.dates[0].slice(0, 7), 1) });
      pushReminders(); closeSheet();
      toast(`اتوزع ${moneyText(total)} على الصناديق ✓`);
      render();
    },
    savePayout(v, form) {
      const c = Store.get(form.dataset.id), p = c && gameyaPayout(c);
      if (!p) return closeSheet();
      const amount = minorOf(v.amount);
      if (!amount) return toast('اكتب المبلغ');
      if (amount > p.left) return toast(`فاضل ${moneyText(p.left)} بس`);
      if (!v.date || v.date > today()) return toast('التاريخ مينفعش يكون في المستقبل');
      const tx = Store.put({ type: 'tx', kind: 'income', amount, catId: 'otherin', accountId: v.accountId || null, date: v.date, note: 'قبض ' + c.name, source: 'commitment', payoutOf: c.id, ...(form.dataset.sms ? { smsId: form.dataset.sms } : {}) });
      if (form.dataset.from && Store.get(form.dataset.from)) Store.del(form.dataset.from);
      smsDone(form.dataset.sms, 'income', tx.id);
      commitPre = null;
      /* An old single payout becomes the first entry of the list. */
      const prev = c.payoutTx ? payoutEntries(c).map(x => ({ id: Store.uid('po'), ...x })) : (c.payouts || []);
      Store.put({ ...c, payoutTx: null, payouts: [...prev, { id: Store.uid('po'), txId: tx.id, amount, date: v.date, accountId: v.accountId || null }] });
      pushReminders();
      closeSheet();
      const left = p.left - amount;
      toast(left ? `اتسجل ✓ فاضل ${moneyText(left)} تقبضهم` : 'اتسجل في الدخل ✓ قبضت كله 🎉', 4000);
      render();
    },
    saveFund(v, form) {
      const target = v.target ? minorOf(v.target) : 0, monthly = v.monthly ? minorOf(v.monthly) : 0;
      if (target === null || monthly === null) return toast('المبلغ لازم يكون رقم');
      const base = form.dataset.id ? Store.get(form.dataset.id) : { type: 'fund' };
      const saved = Store.put({ ...base, name: v.name.trim(), emoji: v.emoji.trim() || '🎯', target, monthly });
      if (monthly && !fundPlan().mode) toast('عشان يتوزع عليه كل شهر، ظبّط «التوزيع الشهري» فوق', 4000);
      pushReminders();
      Store.all('debt').filter(x => x.fundId === saved.id && x.person !== saved.name).forEach(x => Store.put({ ...x, person: saved.name }));
      closeSheet(); render();
    },
    saveFundMove(v, form) {
      const amount = minorOf(v.amount);
      if (!amount) return toast('اكتب المبلغ');
      if (v.dir === 'loan') return F.saveSelfLoan(v, { dataset: { fund: form.dataset.id, id: '' } });
      const old = form.dataset.move ? Store.get(form.dataset.move) : null;
      const signed = amount * Number(v.dir);
      const err = fundMoveProblem(form.dataset.id, old, signed, v.accountId);
      if (err) return toast(err, 4000);
      if (v.date > today()) return toast('التاريخ مينفعش يكون في المستقبل');
      Store.put({ ...(old || { type: 'fundmove', fundId: form.dataset.id }), amount: signed, accountId: v.accountId || null, date: v.date, note: v.note.trim() });
      toast('اتسجل ✓');
      render();
      if (old) fundLog(form.dataset.id); else closeSheet();
    },
    saveCat(v, form) {
      const base = form.dataset.id ? Store.get(form.dataset.id) : { type: 'category', kind: v.kind, order: Date.now() % 100000 };
      const name = v.name.trim().replace(/\s+/g, ' ');
      if (!name) return toast('اكتب اسم البند');
      /* Two items with the same name can't be told apart when recording, so a name is used once per kind. */
      const same = name !== String(base.name || "").trim().replace(/\s+/g, ' ') && cats(base.kind).find(c => c.id !== base.id && c.name.trim().replace(/\s+/g, ' ') === name);
      if (same) return toast(`«${name}» موجود قبل كده في البنود`);
      Store.put({ ...base, name, emoji: v.emoji.trim() || '📌' });
      closeSheet(); render();
    },
    saveBudget(v) {
      const monthly = v.monthly ? minorOf(v.monthly) : 0;
      if (monthly === null) return toast('الميزانية لازم تكون رقم');
      const updates = [];
      for (const c of cats('expense')) {
        const raw = v['cat_' + c.id];
        const b = raw ? minorOf(raw) : 0;
        if (b === null) return toast(`ميزانية ${c.name} لازم تكون رقم`);
        if ((Number(c.budget) || 0) !== b) updates.push({ ...c, budget: b });
      }
      const catSum = sum(cats('expense').map(c => updates.find(u => u.id === c.id) || c), c => c.budget);
      Store.put({ ...hh(), monthlyBudget: Math.max(monthly, catSum) });
      if (updates.length) Store.putMany(updates);
      toast('اتحفظت ✓'); render();
    },
    saveHousehold(v) {
      Store.put({ ...hh(), currency: v.currency, startDay: Number(v.startDay) || 1 });
      toast('اتحفظ ✓'); render();
    },
    createOuting(v) {
      const o = Store.put({ type: 'outing', title: v.title.trim(), date: today(), servicePct: Math.min(100, Number(Parse.digits(v.servicePct)) || 0), taxPct: Math.min(100, Number(Parse.digits(v.taxPct)) || 0), people: [{ id: 'me', name: 'أنا', paid: true }], items: [], payer: 'me', toDebts: true, debts: {} });
      closeSheet(() => go('outing/' + o.id));
    },
    outAddPerson(v, form) {
      const o = Store.get(form.dataset.id);
      o.people.push({ id: Store.uid('p'), name: v.name.trim(), paid: false });
      (o.items || []).forEach(i => { if (i.people && i.people.length) i.people.push(o.people[o.people.length - 1].id); });
      saveOuting(o); render();
    },
    outAddItem(v, form) {
      const o = Store.get(form.dataset.id);
      const price = minorOf(v.price), qty = Math.max(1, Number(Parse.digits(v.qty)) || 1);
      if (!price) return toast('اكتب السعر');
      o.items = [...(o.items || []), { id: Store.uid('i'), name: v.name.trim(), qty, price, people: [] }];
      saveOuting(o); render();
    }
  };

  /* ---------- change handlers ---------- */
  const C = {
    setLang(el) { if (window.I18N) { I18N.set(el.value); location.reload(); } },
    setCommitOut(el) { Store.put({ ...hh(), commitOut: !el.checked }); toast(el.checked ? 'الالتزامات هتتحسب من المصاريف' : 'الالتزامات مش هتتحسب من المصاريف'); render(); },
    setTheme(el) { Store.setDevice({ theme: el.value }); applyTheme(el.value); },
    setTxView(el) { S.txView = el.value; render(); },
    setAccTab(el) { S.accTab = el.value; render(); },
    setComTab(el) { S.comTab = el.value; S.selC.clear(); render(); },
    accInTotal(el) {
      const a = Store.get(el.dataset.id);
      if (!a) return;
      Store.put({ ...a, hideTotal: !el.checked });
      toast(el.checked ? 'بقى محسوب في الإجمالي ✓' : 'اتشال من إجماليات الحسابات، وكل حاجة فيه لسه ظاهرة جواه', 3500);
      render();
    },
    accInTotalQuiet(el) {
      const a = Store.get(el.dataset.id);
      if (!a) return;
      if (!el.checked && !accounts().some(x => x.id !== a.id && !x.hideTotal)) { el.checked = true; return toast('لازم حساب واحد على الأقل يفضل محسوب'); }
      Store.put({ ...a, hideTotal: !el.checked });
      render();
    },
    setDebtFilter(el) { S.debtFilter = el.value; render(); },
    setAmanaFilter(el) { S.amanaFilter = el.value; render(); },
    renameGroup(el) {
      const L = homeLayout(), g = L.items.find(x => isGroup(x) && x.g === el.dataset.g);
      if (!g) return;
      g.name = el.value.trim() || 'جروب';
      saveLayout(L);
    },
    personSuggest(el) {
      const h = hh(), list = new Set(h.hiddenPeople || []);
      if (el.checked) list.delete(el.dataset.key); else list.add(el.dataset.key);
      Store.put({ ...h, hiddenPeople: [...list] });
      toast(el.checked ? 'هيظهر في الاقتراحات ✓' : 'مش هيظهر في الاقتراحات');
      render();
    },
    setSms(el) { if (Native) Native.setSmsEnabled(el.checked); setTimeout(render, 300); },
    outPct(el) {
      const o = Store.get(el.dataset.id);
      o[el.dataset.field] = Math.min(100, Math.max(0, Number(Parse.digits(el.value)) || 0));
      saveOuting(o); render();
    },
    outDebts(el) {
      const o = Store.get(el.dataset.id);
      if (!o) return;
      o.toDebts = el.checked;
      if (el.checked) o.skipDebts = [];
      saveOuting(o);
      toast(el.checked ? 'اتسجل في الديون ✓' : 'اتشال من الديون (اللي اتسدد منه حاجة فضل)', 3500);
      render();
    },
    outAcc(el) {
      const o = Store.get(el.dataset.id);
      o.accountId = el.value || null;
      saveOuting(o); render();
    }
  };

  function applyTheme(t) {
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
  }

  /* ---------- routing & render ---------- */
  const TABS = ['home', 'txs', 'reports', 'more'];
  function renderNav(show) {
    nav.hidden = !show;
    if (!show) return;
    const a = (r, ic, t) => `<a href="#/${r}" class="${S.route === r ? 'on' : ''}" ${S.route === r ? 'aria-current="page"' : ''}><span class="ni" aria-hidden="true">${ic}</span><span>${t}</span></a>`;
    nav.innerHTML = `<div class="in"><div class="brand"><img class="nav-logo" src="icons/icon-192.png" alt="">اظبطها</div>${a('home', '🏠', 'الرئيسية')}${a('txs', '🧾', 'المصاريف')}<button class="add" data-a="addTx" aria-label="سجّل عملية">+<span class="lbl">سجّل عملية</span></button>${a('reports', '📊', 'التقارير')}${a('more', '🗂', 'المزيد')}</div>`;
  }

  /* Swiping sideways moves between the page's tabs, wrapping around at both ends. In right-to-left order, a swipe
     toward the right goes to the next tab (the one on the left), and a swipe toward the left goes back. */
  (() => {
    let sx = 0, sy = 0, st = 0, ok = false;
    const skip = el => el.closest('#sheet-root, .sheet, .chips, .kindtabs, .tiles, .cal-grid, input, textarea, select, [data-noswipe]') || [...(function* up(n) { while (n && n !== document.body) { yield n; n = n.parentElement; } })(el)].some(n => n.scrollWidth > n.clientWidth + 4 && /(auto|scroll)/.test(getComputedStyle(n).overflowX));
    document.addEventListener('touchstart', e => {
      ok = e.touches.length === 1 && !sheetOpen && !S.homeEdit && !skip(e.target);
      if (!ok) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
    }, { passive: true });
    document.addEventListener('touchend', e => {
      if (!ok) return;
      ok = false;
      const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.6 || Date.now() - st > 700) return;
      /* The page's main tabs: the first tab bar on it. */
      const bar = app.querySelector('.segs[role="radiogroup"], .segs[role="tablist"], .kindtabs');
      if (!bar) return;
      const opts = bar.classList.contains('kindtabs') ? [...bar.querySelectorAll('button')] : [...bar.querySelectorAll('input[type="radio"]')];
      if (opts.length < 2) return;
      const cur = Math.max(0, opts.findIndex(o => o.checked || o.classList.contains('on')));
      const next = opts[(cur + (dx > 0 ? 1 : -1) + opts.length) % opts.length];
      app.dataset.swipe = dx > 0 ? 'next' : 'prev';
      if (next.tagName === 'BUTTON') next.click();
      else { next.checked = true; next.dispatchEvent(new Event('change', { bubbles: true })); }
      setTimeout(() => { delete app.dataset.swipe; }, 260);
    }, { passive: true });
  })();

  function parseRoute() {
    const raw = location.hash.replace(/^#\/?/, '') || 'home';
    const [r, ...rest] = raw.split('/');
    S.route = V[r] ? r : 'home';
    S.param = rest.join('/');
  }

  function render() {
    if (!Store.household()) { renderNav(false); app.innerHTML = viewWelcome(); decorateCalc(app); return; }
    parseRoute();
    if (S.route !== 'home') { S.homeEdit = false; S.homeFolder = null; }
    const key = S.route + '/' + S.param;
    const y = window.scrollY;
    const focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.input : null;
    app.innerHTML = V[S.route](S.param);
    decorateCalc(app);
    renderNav(true);
    pushReminders();
    window.scrollTo(0, key === S.lastRoute ? y : 0);
    S.lastRoute = key;
    if (focus) {
      const el = app.querySelector(`[data-input="${focus}"]`);
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }
  }

  /* ---------- events ---------- */
  /* Folded sections remember being open across re-renders (saving a setting re-draws the page). */
  document.addEventListener('toggle', e => {
    const el = e.target;
    if (!el.dataset || !el.dataset.keep) return;
    S.open = S.open || new Set();
    if (el.open) S.open.add(el.dataset.keep); else S.open.delete(el.dataset.keep);
  }, true);
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-a]');
    if (!el) return;
    const fn = A[el.dataset.a];
    if (!fn) return;
    if (el.dataset.a === 'overlayClose') { fn(el.dataset, el, e); return; }
    e.preventDefault();
    fn(el.dataset, el, e);
  });
  document.addEventListener('submit', e => {
    const form = e.target.closest('form[data-f]');
    if (!form) return;
    e.preventDefault();
    const v = {};
    new FormData(form).forEach((val, key) => { v[key] = typeof val === 'string' ? val : ''; });
    F[form.dataset.f](v, form);
  });
  document.addEventListener('change', e => {
    const fn = C[e.target.dataset && e.target.dataset.c];
    if (fn) fn(e.target);
  });
  document.addEventListener('input', e => {
    const key = e.target.dataset && e.target.dataset.input;
    if (key === 'txQuery' || key === 'comQuery') { S[key] = e.target.value; render(); }
  });
  window.addEventListener('hashchange', () => { S.selC.clear(); render(); });

  const importer = document.createElement('input');
  importer.type = 'file'; importer.id = 'importer'; importer.hidden = true;
  document.body.appendChild(importer);
  importer.addEventListener('change', async () => {
    const f = importer.files[0];
    importer.value = '';
    if (!f) return;
    try {
      const r = await Store.importData(await f.text());
      toast(`تمام: ${r.added} جديد و${r.updated} متحدث`, 3500);
      pushReminders();
      render();
    } catch (err) { toast(err.message, 4000); }
  });

  const photoPicker = document.createElement('input');
  photoPicker.type = 'file'; photoPicker.id = 'photoPicker'; photoPicker.accept = 'image/*'; photoPicker.hidden = true;
  document.body.appendChild(photoPicker);
  photoPicker.addEventListener('change', async () => {
    const f = photoPicker.files[0];
    photoPicker.value = '';
    const form = sheetRoot.querySelector('form[data-f="saveTx"]');
    if (!f || !form) return;
    try {
      form._newPhoto = await shrinkPhoto(f);
      form._removePhoto = false;
      document.getElementById('photoRow').innerHTML = photoRow(form._newPhoto);
    } catch (err) { toast('مش قادر أفتح الصورة دي. جرّب صورة تانية.', 3500); }
  });


  /* ---------- shared with another user: debts, amanat and commitments both sides agree on (js/share.js) ---------- */
  let shareE = null;
  const liveFriends = () => (shareE && shareE.ready() ? shareE.friends().filter(f => shareE.live(f)) : []);
  const friendByKey = key => (shareE && shareE.ready() ? shareE.friends().find(f => personKey(f.name) === key) : null) || null;
  const payKey = p => p.id || p.date + ':' + p.amount;
  const COM_SHARED = ['name', 'kind', 'amount', 'share', 'turns', 'parts', 'turn', 'dueDay', 'freq', 'every', 'wdays', 'startDate', 'startMonth', 'fromMonth', 'fromDate', 'totalCount', 'prePaid'];
  const shareHost = {
    /* Only this and the kind of account (places, below) ever leave: no account names, no balances, no other people's names. */
    view(r) {
      const pays = list => (list || []).map(p => ({ id: payKey(p), date: p.date, amount: p.amount, s: p.settle || p.used ? 1 : 0 })).sort((a, b) => (a.id < b.id ? -1 : 1));
      if (r.type === 'debt') return { k: 'debt', dir: r.dir, amount: r.amount, date: r.date, due: r.due || null, dtype: r.dtype || null, note: r.note || '', pays: pays(r.payments) };
      if (r.type === 'amana') return { k: 'amana', dir: amanaDir(r), amount: r.amount, date: r.date, due: null, dtype: null, note: r.note || '', pays: pays(r.returns) };
      const v = { k: 'commitment' };
      COM_SHARED.forEach(f => { v[f] = r[f] === undefined || r[f] === '' ? null : r[f]; });
      v.pays = (r.paidLog || []).map(p => ({ month: p.month, who: p.by === 'them' ? 'them' : 'me' })).sort((a, b) => (a.month < b.month ? -1 : 1));
      return v;
    },
    flip(v) {
      if (!v || v.deleted) return v;
      if (v.k === 'commitment') return { ...v, pays: v.pays.map(p => ({ ...p, who: p.who === 'me' ? 'them' : 'me' })) };
      return { ...v, dir: { lent: 'borrowed', borrowed: 'lent', given: 'held', held: 'given' }[v.dir] };
    },
    /* Where what I hold for this friend is, by the kind of account only, with its moves. */
    places(f, agreed) {
      const out = {};
      [...Store.all('debt'), ...amanat()].filter(r => r.sh && r.sh.startsWith(f.link + ':') && isHolder(r) && !r.fundId && agreed(r.sh) && (leftOf(r) > 0 || movesOf(r).length)).forEach(r => {
        out[r.sh.slice(37)] = { at: leftOf(r) > 0 ? placeKind(placeOf(r)) : (movesOf(r).slice(-1)[0] || { tk: placeKind(r.accountId) }).tk, mv: movesOf(r).slice(-20).map(m => ({ i: m.id, f: m.fk, t: m.tk, d: m.date, n: moveAmount(r, m), b: m.b || '' })) };
        /* In more than one kind of account: how much in each. */
        const kinds = {};
        placesOf(r).forEach(([id, n]) => { const k = placeKind(id); kinds[k] = (kinds[k] || 0) + n; });
        if (Object.keys(kinds).length > 1) out[r.sh.slice(37)].pl = Object.keys(kinds).map(k => ({ k, n: kinds[k] }));
      });
      return out;
    },
    linkOf(r) {
      if (r.type === 'commitment') return r.with ? shareE.friends().find(f => f.link === r.with) || null : null;
      return r.fundId ? null : friendByKey(personKey(r.person));
    },
    isOpen: r => (r.type === 'debt' ? debtRemaining(r) : r.type === 'amana' ? amanaLeft(r) : 1) > 0,
    /* The same debt already written on both phones: mine takes the shared one's place, keeping its account and money moves. */
    adopt(key, rec, v) {
      const left = [...(rec.type === 'debt' ? rec.payments : rec.returns) || []];
      const list = [], ids = new Map();
      v.pays.forEach(p => { const i = left.findIndex(x => x.amount === p.amount); if (i >= 0) { const old = left.splice(i, 1)[0]; ids.set(payIdOf(old), p.id); list.push({ ...old, id: p.id, date: p.date }); } });
      if (movesOf(rec).length) rec = { ...rec, moves: rec.moves.map(m => ({ ...m, paid: (m.paid || []).map(x => ids.get(x) || x) })) };
      /* Payments only I had stay for a moment: approving then takes the shared version, which removes them properly. */
      return Store.put({ ...rec, sh: key, [rec.type === 'debt' ? 'payments' : 'returns']: [...list, ...left] });
    },
    apply(key, v, rec, ctx) {
      const sid = key.slice(37);
      if (v.deleted) { if (rec) dropShared(rec); return; }
      if (v.k === 'commitment') {
        const had = new Map(((rec && rec.paidLog) || []).map(p => [p.month, p])), want = new Set(v.pays.map(p => p.month));
        had.forEach((p, m) => { if (!want.has(m) && p.txId) Store.del(p.txId); });
        const paidLog = [...((rec && rec.paidLog) || []).filter(p => want.has(p.month)), ...v.pays.filter(p => !had.has(p.month)).map(p => ({ month: p.month, txId: null, ...(p.who === 'them' ? { by: 'them' } : {}) }))];
        const fields = {}; COM_SHARED.forEach(f => { fields[f] = v[f]; });
        Store.put({ ...(rec || { id: 'commitment_s' + sid, type: 'commitment', catId: 'other', accountId: null }), ...fields, paidLog, sh: key, with: ctx.friend.link });
        return;
      }
      if (rec && rec.type !== v.k) rec = v.k === 'amana' ? debtToAmana(rec) : amanaToDebt(rec);
      const isD = v.k === 'debt', base = rec || { id: v.k + '_s' + sid, type: v.k, accountId: ctx.accountId || null, [isD ? 'payments' : 'returns']: [] };
      const person = base.person || ctx.friend.name;
      const had = new Map(((isD ? base.payments : base.returns) || []).map(p => [payKey(p), p])), want = new Set(v.pays.map(p => p.id));
      had.forEach((p, id) => { if (!want.has(id) && p.txId) Store.del(p.txId); });
      const mine = v.dir === 'lent' || v.dir === 'given';
      const list = v.pays.map(p => {
        const old = had.get(p.id);
        if (old) {
          const t = old.txId && Store.get(old.txId);
          if (t && (t.amount !== p.amount || t.date !== p.date)) Store.put({ ...t, amount: p.amount, date: p.date });
          return { ...old, id: p.id, date: p.date, amount: p.amount };
        }
        const accountId = (!p.s && ctx.accountId) || null;
        const link = isD ? { kind: 'debt', role: 'pay', debtId: base.id, source: 'debt' } : { kind: 'amana', role: 'return', amanaId: base.id, source: 'amana' };
        const txId = accountId ? Store.put({ type: 'tx', ...link, flow: mine ? 'in' : 'out', amount: p.amount, accountId, date: p.date, note: person }).id : null;
        return { id: p.id, date: p.date, amount: p.amount, accountId, txId, ...(p.s ? { settle: true } : {}) };
      });
      /* The side that holds the money changed: where it was no longer says anything. */
      if (mine && movesOf(base).length) { dropMoves(base); delete base.moves; }
      const fields = { dir: v.dir, person, amount: v.amount, date: v.date, note: v.note, accountId: base.accountId || null, sh: key };
      if (isD) putDebt(base, { ...fields, due: v.due, dtype: v.dtype, payments: list });
      else putAmana(base, { ...fields, returns: list });
    },
    news(rows) {
      const say = { ask: w => `🤝 @${w} عمل تعديل مستني موافقتك`, yes: w => `✓ @${w} وافق على تعديلك`, no: w => `✕ @${w} ما وافقش على التعديل`, 'link-on': w => `🔗 @${w} وافق على الربط`, 'link-wait': w => `👋 @${w} عايز يتربط بيك` };
      const r = rows[rows.length - 1];
      if (r.what === 'move') { if (document.visibilityState === 'visible') toast(`🔁 @${r.who} نقل ${r.mv.n ? moneyText(r.mv.n) + ' من ' : ''}فلوسك ${moveWords(r.mv)}`, 4500); return; }
      if (document.visibilityState === 'visible' && say[r.what]) toast(say[r.what](r.who), 4000);
    },
    changed() { afterRemote(); },
    /* The phone's background check: it gets a random key that can only ask «any news?», never the account's login. */
    seen(seq) {
      if (!Native || !Native.shareBell) return;
      const s = syncE.shareState(), c = window.DAFTARI_SYNC;
      if (s.bell) { if (/^https:/.test(c.url)) Native.shareBell(c.url, c.key, s.bell, String(seq)); return; }
      const t = [...crypto.getRandomValues(new Uint8Array(32))].map(x => x.toString(16).padStart(2, '0')).join('');
      Share._crypto.sha(t).then(h => syncE.rpc('daftari_bell_set', { hash: h })).then(() => { s.bell = t; syncE.saveState(); shareHost.seen(seq); Native.requestNotifications(); }).catch(() => {});
    }
  };
  function dropShared(rec) {
    if (rec.type !== 'commitment') [rec, ...(rec.payments || rec.returns || []), ...movesOf(rec)].forEach(p => { if (p.txId) Store.del(p.txId); });
    Store.del(rec.id);
  }
  const SH_TAG = { wait: ['warn', '⏳ لسه ما وافقش'], no: ['bad', '✕ ما وافقش'], ask: ['warn', '❗ مستني موافقتك'], ok: ['', '🔗 مشترك'] };
  const shState = r => (shareE ? shareE.stateOf(r) : '');
  const shTag = r => { const t = SH_TAG[shState(r)]; return t ? ` <span class="tag ${t[0]}">${t[1]}</span>` : ''; };
  /* Where a shared record stands, on its own page, with what can be done about it. */
  function shLine(r) {
    const s = shState(r);
    if (!s) return '';
    const f = shareE.friendOf(r.sh), who = f ? `<bdi dir="ltr">@${esc(f.username)}</bdi>` : '', it = shareE.item(r.sh) || {};
    const b = (a, t) => `<button type="button" class="linkbtn" data-a="${a}" data-key="${esc(r.sh)}">${t}</button>`;
    if (s === 'ok') return `<div class="sh-line"><span>🔗</span><span class="grow">متفق عليه مع ${who}. أي تعديل هيوصله يوافق عليه.</span></div>`;
    if (s === 'ask') return `<div class="sh-line warn"><span>❗</span><span class="grow">${who} عدّل فيه ومستني موافقتك. ${b('shareOpen', 'راجعه')}</span></div>`;
    if (s === 'wait') return `<div class="sh-line warn"><span>⏳</span><span class="grow">محسوب عندك، و${who} لسه ما وافقش. ${it.S ? b('shareRevert', 'الغي التعديل') : b('sharePrivate', 'خلّيه عندي بس')}</span></div>`;
    return `<div class="sh-line bad"><span>✕</span><span class="grow">${who} ما وافقش، فالرقم عنده غير اللي عندك. ${it.S ? b('shareRevert', 'رجّعه زي ما كان') : b('sharePrivate', 'خلّيه عندي بس')} ${b('shareAgain', 'ابعته تاني')}</span></div>`;
  }
  const shSaved = (person, t) => { const f = friendByKey(personKey(person)); return f && shareE.live(f) ? `اتسجل ✓ وراح لـ @${f.username} يوافق عليه` : t; };

  /* What changed, in plain words, from my side. */
  const SH_KIND = { debt: 'دين', amana: 'أمانة', commitment: 'التزام' };
  const SH_DIR = { lent: ['good', 'ليا'], borrowed: ['bad', 'عليا'], given: ['good', 'أمانتي عنده'], held: ['bad', 'أمانته عندي'] };
  function shareDiff(S0, P) {
    const rows = [], was = S0 && !S0.deleted ? S0 : null;
    const add = (k, v) => rows.push([k, v]);
    if (P.deleted) return rows;
    const ch = (f, k, show) => { const a = was ? was[f] : null, b = P[f]; if (was ? Sync.stable(a) !== Sync.stable(b) : b) add(k, was ? `<s class="muted">${a ? show(a) : 'مفيش'}</s> ${window.I18N && I18N.lang === 'en' ? '→' : '←'} <b>${b ? show(b) : 'مفيش'}</b>` : `<b>${show(b)}</b>`); };
    if (was && was.k !== P.k) add('النوع', `<b>بقى ${SH_KIND[P.k]}</b>`);
    if (P.k === 'commitment') {
      ch('name', 'الاسم', x => raw(x)); ch('kind', 'النوع', x => esc(COM_KINDS[x] || x)); ch('amount', 'المبلغ', x => money(x));
      ch('dueDay', 'يوم السداد', x => esc(x)); ch('totalCount', 'العدد', x => esc(x)); ch('startMonth', 'بدايته', x => esc(monthLabel(x)));
      if (was && ['freq', 'every', 'wdays', 'startDate', 'turns', 'parts', 'share', 'turn'].some(f => Sync.stable(was[f]) !== Sync.stable(P[f]))) add('المواعيد', '<b>اتغيرت</b>');
    } else {
      if (was && was.k === P.k) ch('dir', 'الاتجاه', x => SH_DIR[x][1]);
      ch('amount', 'المبلغ', x => money(x)); ch('date', 'التاريخ', x => esc(dateLabel(x))); ch('due', 'ميعاد السداد', x => esc(dateLabel(x)));
      ch('dtype', 'النوع', x => esc(debtTypeName(x))); ch('note', 'ملاحظة', x => raw(x));
    }
    const id = p => p.id || p.month, a = new Set(((was && was.pays) || []).map(id)), b = new Set(P.pays.map(id));
    const payT = p => p.month ? `<b>${esc(instName(null, p.month))}</b>${p.who === 'them' ? ' · دفعها هو' : ''}` : `<b>${money(p.amount)}</b> · ${esc(dateLabel(p.date))}${p.s ? ' · تسوية' : ''}`;
    P.pays.filter(p => !a.has(id(p))).forEach(p => add(P.k === 'amana' ? 'رجوع' : 'سداد', payT(p)));
    ((was && was.pays) || []).filter(p => !b.has(id(p))).forEach(p => add(P.k === 'amana' ? 'شال رجوع' : 'شال سداد', `<s>${payT(p)}</s>`));
    return rows;
  }
  const shareTitle = it => {
    const P = it.P, S0 = it.S && !it.S.deleted ? it.S : null, v = P.deleted ? S0 : P;
    if (!v) return '';
    const what = v.k === 'commitment' ? `${SH_KIND.commitment} «${raw(v.name)}»` : `${SH_KIND[v.k]} ${money(v.amount)}`;
    if (P.deleted) return `حذف ${what}`;
    if (!S0) return `${v.k === 'amana' ? 'جديدة' : 'جديد'}: ${what}`;
    return P.pays.length > S0.pays.length ? `${P.k === 'amana' ? 'رجوع من' : 'سداد في'} ${what}` : `تعديل ${what}`;
  };
  /* My own records that look like the new one being offered (both of us had written it down before linking). */
  function shareTwins(it) {
    const v = it.P, f = shareE.friendOf(it.key);
    if (it.S || v.deleted || v.k === 'commitment') return [];
    const amts = list => (list || []).map(p => p.amount).sort((a, b) => a - b).join();
    return Store.all(v.k).filter(r => !r.fundId && (!r.sh || r.sh === 'off' || (r.sh !== it.key && !(shareE.item(r.sh) || {}).S)) && personKey(r.person) === personKey(f.name) && (v.k === 'debt' ? r.dir : amanaDir(r)) === v.dir)
      .map(r => ({ r, exact: r.amount === v.amount && amts(r.payments || r.returns) === amts(v.pays) })).sort((a, b) => b.exact - a.exact);
  }
  function shareSheet(key) {
    const it = shareE.item(key), f = shareE.friendOf(key);
    if (!it || !f || it.state !== 'wait' || it.mine || !it.P) { toast('الطلب ده اتغير أو اتلغى'); return closeSheet(); }
    const P = it.P, v = P.deleted ? it.S : P, rec = shareE.local(key);
    const old = new Set(((it.S && it.S.pays) || []).map(p => p.id));
    const openMove = !it.S && !rec;
    const moved = v.k !== 'commitment' && !P.deleted && (openMove || P.pays.some(p => !old.has(p.id) && !p.s));
    const mine = v.dir === 'lent' || v.dir === 'given';
    /* A new loan moves one way and its repayment the other: the label follows the money. */
    const out = openMove ? mine : !mine;
    const twins = shareTwins(it);
    openSheet('محتاج موافقتك', `<form data-f="shareYes" data-key="${esc(key)}" data-seq="${it.seq}" data-out="${moved && out ? 1 : ''}">
      <div class="sh-head"><span class="avatar">${esc(String(f.name).trim().charAt(0))}</span><span class="grow"><b>${raw(f.name)}</b><span class="muted small" style="display:block"><bdi dir="ltr">@${esc(f.username)}</bdi></span></span>${v.dir ? `<span class="tag ${SH_DIR[v.dir][0]}">${SH_DIR[v.dir][1]}</span>` : ''}</div>
      <h2 class="sh-title">${shareTitle(it)}</h2>
      ${P.deleted ? '<p class="muted small">لو وافقت هيتمسح من عندك بكل سجله. لو ما وافقتش هيفضل عندك زي ما هو.</p>' : `<div class="info-grid">${shareDiff(it.S, P).map(([k, x]) => `<span class="muted">${k}</span><span>${x}</span>`).join('')}</div>`}
      ${twins.length ? `<label class="f">مسجله عندك قبل كده؟<select name="twin">${twins.map(t => `<option value="${esc(t.r.id)}" ${t === twins[0] && t.exact ? 'selected' : ''}>أيوه، هو ده: ${esc(moneyText(t.r.amount))} · ${esc(dateLabel(t.r.date))}</option>`).join('')}<option value="" ${twins[0].exact ? '' : 'selected'}>لأ، ده جديد</option></select></label><p class="muted small" data-twin-hint style="margin:0">اللي عندك هياخد نفس أرقامه، ومش هيتسجل مرتين.</p>` : ''}
      ${moved ? `<label class="f" data-acc>${out ? 'طلعت من حساب' : 'دخلت حساب'}<select name="accountId"><option value="">من غير حساب</option>${debtAccOpts((rec && rec.accountId) || '')}</select></label>` : ''}
      <div class="btnrow" style="margin-top:14px"><button class="btn">✓ موافق</button><button type="button" class="btn danger" data-a="shareNo" data-key="${esc(key)}">✕ مش موافق</button></div></form>`, root => {
      const t = root.querySelector('select[name="twin"]'), a = root.querySelector('[data-acc]'), h = root.querySelector('[data-twin-hint]');
      if (t) { const p = () => { if (a) a.hidden = !!t.value; h.hidden = !t.value; }; t.addEventListener('change', p); p(); }
    });
  }
  const SHARE_ERR = { 'username-taken': 'الاسم ده متاخد. جرّب اسم تاني', 'bad-username': 'الاسم بالإنجليزي: من 3 لـ 20 حرف أو رقم، ويبدأ بحرف', 'no-such-user': 'مفيش حد بالاسم ده. اتأكد منه', 'that-is-you': 'ده اسمك انت 🙂', refused: 'رفض الربط قبل كده. لو غيّر رأيه يبعتلك هو', 'too-many': 'طلبات كتير مستنية. استنى لما يردوا', stale: 'الطلب ده اتغير', offline: 'مفيش نت دلوقتي' };
  const shareErr = e => toast(SHARE_ERR[e.code === 'offline' ? 'offline' : e.message] || 'معرفتش أكمّل. جرّب تاني', 4000);
  V.shared = () => {
    const top = (x = '') => topbar('مشترك مع غيري', true, x);
    if (!syncE || !syncE.signedIn()) return `${top()}<section class="card sh-intro"><div class="sh-big">🤝</div><h2>انت وصاحبك على نفس الرقم</h2>
      <p>اربط الديون والأمانات والالتزامات مع أي حد عنده التطبيق. أي تعديل من واحد، التاني يوصله ويوافق عليه.</p>
      <p class="muted small">محتاج حساب الأول، عشان توصلوا لبعض.</p><button class="btn block" data-a="syncAuth">اعمل حساب أو ادخل</button></section>`;
    if (!shareE.ready() || shareE.lost() || S.shareRename) {
      const cur = S.shareRename ? shareE.username() : '';
      return `${top()}<section class="card sh-intro"><div class="sh-big">@</div><h2>${cur ? 'غيّر اسم المستخدم' : 'اختار اسم المستخدم بتاعك'}</h2>
      <p>${shareE.lost() ? 'حسابك اتفتح بمفتاح جديد، فالربط القديم وقف. أكّد اسمك واربط الناس تاني، واللي مسجل عندك زي ما هو.' : 'زي إنستاباي: تديه لصاحبك فيلاقيك بيه. محدش يقدر يشوف حاجة من عندك غير اللي تشاركه معاه.'}</p>
      <form data-f="shareSetup" class="stack"><div class="sh-user" dir="ltr"><span>@</span><input name="username" value="${esc(cur)}" required minlength="3" maxlength="20" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="ahmed.ali" aria-label="اسم المستخدم"></div>
      <button class="btn block">احفظ</button>${cur ? '<button type="button" class="btn ghost block" data-a="shareRenameOff">رجوع</button>' : ''}</form></section>`;
    }
    const wait = shareE.waiting(), req = shareE.requests(), no = shareE.refused(), ppl = shareE.friends();
    const dirT = it => { const v = it.P.deleted ? it.S : it.P; return v && v.dir ? ` · ${SH_DIR[v.dir][1]}` : ''; };
    const row = (it, a, ico) => `<button class="item" data-a="${a}" data-key="${esc(it.key)}"><span class="ico">${ico}</span><span class="grow"><span class="t" style="display:block">${shareTitle(it)}</span><span class="s" style="display:block">${raw(shareE.friendOf(it.key).name)}${dirT(it)}</span></span><span class="chev" aria-hidden="true">‹</span></button>`;
    const stT = f => { const s = shareE.linkState(f); return shareE.live(f) ? '<span class="tag good">🔗 مربوط</span>' : s === 'wait' ? '<span class="tag warn">⏳ لسه ما وافقش على الربط</span>' : s === 'no' ? '<span class="tag bad">رفض الربط</span>' : '<span class="tag">الربط واقف</span>'; };
    return `${top(`<button class="iconbtn" data-a="shareAdd" aria-label="اربط حد">${svg('plus')}</button>`)}
      <section class="sh-me"><div class="grow"><div class="small">اسمك</div><b dir="ltr">@${esc(shareE.username())}</b></div><button class="btn sm" data-a="shareName">ابعته لحد</button><button class="iconbtn" data-a="shareRename" aria-label="غيّر الاسم">✏️</button></section>
      ${req.length ? `<div class="section"><div class="section-head"><h2>عايزين يتربطوا بيك</h2></div><div class="list">${req.map(l => `<div class="item"><span class="ico">👋</span><span class="grow"><span class="t" style="display:block"><bdi dir="ltr">@${esc(l.username)}</bdi></span></span><button class="btn sm" data-a="shareReq" data-id="${esc(l.id)}">رد عليه</button></div>`).join('')}</div></div>` : ''}
      ${wait.length ? `<div class="section"><div class="section-head"><h2>محتاج موافقتك (${wait.length})</h2>${wait.length > 1 ? '<button class="linkbtn" data-a="shareYesAll">وافق على الكل</button>' : ''}</div><div class="list">${wait.map(it => row(it, 'shareOpen', '❗')).join('')}</div></div>` : ''}
      ${no.length ? `<div class="section"><div class="section-head"><h2>ما وافقوش عليه</h2></div><div class="list">${no.map(it => row(it, 'shareRefused', '✕')).join('')}</div></div>` : ''}
      ${ppl.length ? `<div class="section"><div class="section-head"><h2>الناس</h2></div><div class="list">${ppl.map(f => `<button class="item" data-a="shareFriend" data-id="${esc(f.link)}"><span class="avatar" style="width:40px;height:40px;font-size:16px;margin:0" aria-hidden="true">${esc(String(f.name).trim().charAt(0))}</span><span class="grow"><span class="t" style="display:block">${raw(f.name)}</span><span class="s" style="display:block"><bdi dir="ltr">@${esc(f.username)}</bdi> ${nameless(f) ? '<span class="tag warn">مفيش حاجة باسمه عندك</span>' : stT(f)}</span></span><span class="chev" aria-hidden="true">‹</span></button>`).join('')}</div></div>`
        : `<div class="section card empty"><b>لسه مش مربوط بحد</b>خد اسم المستخدم من صاحبك واربطه، وكل دين بينكم يبقى متفق عليه من الاتنين.<br><button class="btn" data-a="shareAdd">＋ اربط حد</button></div>`}`;
  };
  /* Whoever already holds this name; a stopped or refused link gives the name up. */
  function linkedAs(name) {
    const f = friendByKey(personKey(name));
    if (!f || ['on', 'wait'].includes(shareE.linkState(f))) return f;
    Store.del(f.id);
    return null;
  }
  function shareAddSheet(name, username, reqId) {
    const names = allNames().filter(n => { const f = friendByKey(personKey(n)); return !f || !shareE.live(f); });
    openSheet(reqId ? 'طلب ربط' : 'اربط حد', `<form data-f="${reqId ? 'shareAccept' : 'shareAsk'}" data-id="${esc(reqId || '')}" class="stack">
      ${reqId ? `<p style="margin:0"><b><bdi dir="ltr">@${esc(username)}</bdi></b> عايز يربط الديون والأمانات والالتزامات معاك. وافق لو تعرفه.</p>`
        : `<label class="f">اسم المستخدم بتاعه<span class="sh-user" dir="ltr"><span>@</span><input name="username" value="${esc(username || '')}" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="ahmed.ali"></span></label>`}
      <label class="f">اسمه عندك<input name="name" value="${esc(name || '')}" required autocomplete="off" placeholder="زي ما مسجله في الديون"></label>${nameChips(names, 'name')}
      <p class="muted small" style="margin:0">هيشوف المبلغ والتاريخ والملاحظة والسداد بتاع اللي بينكم، ونوع الحساب اللي فلوسه فيه (كاش أو بنك). مش هيشوف اسم الحساب ولا رصيده ولا أي حاجة تانية. والديون والأمانات المفتوحة باسمه هتروحله يوافق عليها.</p>
      <button class="btn block">${reqId ? '✓ موافق' : 'ابعت طلب ربط'}</button>${reqId ? `<button type="button" class="btn danger block" data-a="shareReqNo" data-id="${esc(reqId)}">✕ ارفض</button>` : ''}</form>`, root => attachNameFilter(root.querySelector('form'), 'name'));
  }
  /* Open items with this person from before linking, not shared yet. */
  const shareable = f => [...Store.all('debt').filter(d => !d.fundId && debtRemaining(d) > 0), ...amanat().filter(a => amanaLeft(a) > 0)].filter(r => (!r.sh || r.sh === 'off') && personKey(r.person) === personKey(f.name));
  function shareFriendSheet(f) {
    const live = shareE.live(f), open = live ? shareable(f) : [];
    const lost = nameless(f);
    openSheet(f.name, `<div class="stack"><p style="margin:0"><bdi dir="ltr">@${esc(f.username)}</bdi> ${live ? '<span class="tag good">🔗 مربوط</span>' : ''}</p>
      ${lost ? `<form data-f="shareFriendName" data-id="${esc(f.link)}" class="stack"><div class="notice" style="margin:0"><span>⚠️</span><span class="grow">مفيش عندك ديون ولا أمانات باسم «${raw(f.name)}»، فمفيش حاجة هتوصله. لو مسجله باسم تاني اكتبه هنا:</span></div><label class="f">اسمه عندك<input name="name" required autocomplete="off" placeholder="زي ما مسجله في الديون"></label>${nameChips(allNames().filter(n => !friendByKey(personKey(n))), 'name')}<button class="btn block">اربطه بالاسم ده</button></form>` : ''}
      ${live ? '<p class="muted small" style="margin:0">أي دين أو أمانة جديدة معاه بتروحله لوحدها يوافق عليها. والالتزام بتختار «مشترك مع» وانت بتسجله.</p>' : shareE.linkState(f) === 'wait' ? '<p class="muted small" style="margin:0">طلبك وصله. أول ما يوافق هتبدأوا.</p>' : ''}
      ${open.length ? `<button class="btn block" data-a="shareSendOpen" data-id="${esc(f.link)}">ابعتله اللي مفتوح بينكم (${open.length})</button>` : ''}
      ${shareE.linkState(f) === 'off' ? `<button class="btn block" data-a="shareAdd" data-name="${esc(f.name)}" data-user="${esc(f.username)}">اربطه تاني</button>` : ''}
      ${personState(personKey(f.name)) ? `<button class="btn ghost block" data-a="sharePerson" data-key="${esc(personKey(f.name))}">افتح صفحته</button>` : ''}
      <button class="btn danger block" data-a="shareUnlink" data-id="${esc(f.link)}">${live ? 'فك الربط' : 'شيله من هنا'}</button></div>`, root => { const n = root.querySelector('form[data-f="shareFriendName"]'); if (n) attachNameFilter(n, 'name'); });
  }
  /* On the debts and amanat pages: what the other side sent and waits for my answer, and what of mine they never got. */
  function shareOnPage(type) {
    if (!shareE || !shareE.ready()) return '';
    const wait = shareE.waiting().filter(it => ((it.P.deleted ? it.S : it.P) || {}).k === type);
    const rows = wait.map(it => { const v = it.P.deleted ? it.S : it.P; return `<button class="item" data-a="shareOpen" data-key="${esc(it.key)}"><span class="ico">❗</span><span class="grow"><span class="t" style="display:block">${raw(shareE.friendOf(it.key).name)} <span class="tag ${SH_DIR[v.dir][0]}">${SH_DIR[v.dir][1]}</span></span><span class="s" style="display:block">${shareTitle(it)}</span></span><span class="chev" aria-hidden="true">‹</span></button>`; });
    const unsent = liveFriends().map(f => ({ f, n: shareable(f).filter(r => r.type === type && r.sh !== 'off').length })).filter(x => x.n);
    return `${wait.length ? `<div class="section"><div class="section-head"><h2>مستنية موافقتك (${wait.length})</h2></div><div class="list">${rows.join('')}</div></div>` : ''}${unsent.map(({ f, n }) => `<div class="notice info"><span>🔗</span><span class="grow">${raw(f.name)} مش شايف ${type === 'amana' ? 'الأمانات' : 'الديون'} اللي اتسجلت قبل الربط (${n}). <button data-a="shareSendOpen" data-id="${esc(f.link)}">ابعتهاله</button></span></div>`).join('')}`;
  }
  /* Linked under a name that nothing is recorded under: the two never meet, so it's said. */
  const nameless = f => shareE.live(f) && !personState(personKey(f.name)) && allNames().length > 0;
  const shareAct = async (fn, done) => { try { await fn(); } catch (e) { return shareErr(e); } closeSheet(); if (done) toast(done, 3500); render(); syncE.schedule(300); };
  Object.assign(A, {
    shareOpen: d => shareSheet(d.key),
    shareNo: d => shareAct(async () => { const r = await shareE.answer(d.key, false); if (!r.ok) throw new Error('stale'); }, 'تمام، هيوصله إنك ما وافقتش'),
    async shareYesAll() {
      /* One that may already be written here needs a look: approving it blindly could record it twice. */
      const all = shareE.waiting(), list = all.filter(it => { const t = shareTwins(it); return !t.length || t[0].exact; });
      if (!list.length) return toast('دول شبه حاجات مسجلة عندك. افتح كل واحد واختار', 4000);
      if (!await confirmBox(`توافق على ${list.length === 1 ? 'الطلب ده' : list.length === 2 ? 'الطلبين' : `الـ${list.length} طلبات`} مرة واحدة؟ هيتسجل من غير حساب، ورصيد حساباتك مش هيتغير.`, 'وافق')) return;
      let n = 0;
      try { for (const it of list) { const tw = shareTwins(it)[0]; if ((await shareE.answer(it.key, true, tw && tw.exact ? { same: tw.r } : {})).ok) n++; } } catch (e) { shareErr(e); }
      toast(n === list.length && all.length > n ? 'وافقت ✓ والباقي شبه حاجات عندك، افتحه واختار' : n === list.length ? 'وافقت على الكل ✓' : `وافقت على ${n} من ${list.length}`, 3000); render(); syncE.schedule(300);
    },
    shareRefused(d) {
      const r = shareE.local(d.key), it = shareE.item(d.key), b = (a, c, t) => `<button class="btn ${c} block" data-a="${a}" data-key="${esc(d.key)}">${t}</button>`;
      if (!it || !it.P) return render();
      openSheet('ما وافقش', `<div class="stack"><h2 class="sh-title">${shareTitle(it)}</h2><p class="muted small" style="margin:0">${it.P.deleted ? 'انت حذفته من عندك، بس هو لسه عنده.' : 'الرقم عندك بقى غير اللي عنده. كلمه، وبعدين اختار:'}</p>
        ${it.S ? b('shareRevert', '', 'رجّعه زي ما كنا متفقين') : r ? b('sharePrivate', '', 'خلّيه عندي بس') : ''}${b('shareAgain', 'ghost', 'ابعته تاني')}</div>`);
    },
    shareRevert: d => shareAct(() => shareE.revert(d.key), 'رجع زي ما كان ✓'),
    shareAgain: d => shareAct(() => shareE.again(d.key), 'اتبعت تاني ✓'),
    sharePrivate: d => shareAct(() => shareE.keepPrivate(d.key), 'بقى عندك بس ✓'),
    shareAdd: d => shareAddSheet((d && d.name) || '', (d && d.user) || ''),
    shareReq(d) {
      const l = shareE.requests().find(x => x.id === d.id);
      if (l) shareAddSheet('', l.username, l.id);
    },
    shareReqNo: d => shareAct(() => shareE.answerLink(d.id, false), 'اترفض'),
    shareName() { shareText(`أنا على «اظبطها» باسم @${shareE.username()}\nنزّل التطبيق واربطني، ونبقى احنا الاتنين على نفس الرقم:\nhttps://ibarhim3zazy.github.io/daftar/`); },
    shareRename() { S.shareRename = true; render(); },
    shareRenameOff() { S.shareRename = false; render(); },
    shareFriend(d) { const f = shareE.friends().find(x => x.link === d.id); if (f) shareFriendSheet(f); },
    sharePerson(d) { closeSheet(() => { location.hash = '#/person/' + encodeURIComponent(d.key); }); },
    shareSendOpen: d => shareAct(() => shareE.send(shareable(shareE.friends().find(x => x.link === d.id))), 'اتبعتوا ✓ مستنيين موافقته'),
    async shareUnlink(d) {
      const f = shareE.friends().find(x => x.link === d.id);
      if (!f || !await confirmBox(`تفك الربط مع ${f.name}؟ كل واحد هيفضل عنده اللي مسجله، بس التعديلات مش هتوصل للتاني.`, 'فك الربط', true)) return;
      shareAct(() => shareE.unlink(d.id), 'اتفك الربط');
    },
    /* The person page's 🔗: their link when there is one, else start one. */
    sharePersonLink(d) {
      const f = friendByKey(d.key), P = personState(d.key);
      if (f) return shareFriendSheet(f);
      if (!shareE || !shareE.ready()) { location.hash = '#/shared'; return; }
      shareAddSheet(P ? P.name : '');
    }
  });
  Object.assign(F, {
    async shareSetup(v) {
      if (S.shareBusy) return;
      S.shareBusy = true;
      try {
        /* Made on another device: its key comes with the account's records. */
        if (!shareE.me() && (await shareE.profile()).username) await syncE.syncNow();
        await shareE.setup(v.username);
        S.shareRename = false;
        toast('✓ بقى اسمك @' + shareE.username(), 3500);
        syncE.schedule(200);
      } catch (e) { shareErr(e); }
      S.shareBusy = false; render();
    },
    async shareAsk(v) {
      const other = linkedAs(v.name);
      if (other) return toast(`${other.name} مربوط بـ @${other.username} فعلاً`, 4000);
      try { await shareE.ask(v.username, v.name.trim()); } catch (e) { return shareErr(e); }
      closeSheet(); toast('طلب الربط اتبعت ✓ مستنيين موافقته', 3500); render(); syncE.schedule(300);
    },
    shareFriendName(v, form) {
      const f = shareE.friends().find(x => x.link === form.dataset.id), name = v.name.trim(), other = linkedAs(name);
      if (!f || !name) return;
      if (other && other.id !== f.id) return toast(`${other.name} مربوط بـ @${other.username} فعلاً. اكتب اسم تاني`, 4000);
      Store.put({ ...f, name, old: true });
      closeSheet(); toast('تمام ✓ اللي مفتوح بينكم هيروحله يوافق عليه', 3500); render(); syncE.schedule(200);
    },
    async shareAccept(v, form) {
      const other = linkedAs(v.name);
      if (other) return toast(`${other.name} مربوط بـ @${other.username} فعلاً. اكتب اسم تاني`, 4000);
      let l;
      try { l = await shareE.answerLink(form.dataset.id, true, v.name.trim()); } catch (e) { return shareErr(e); }
      closeSheet(); render(); syncE.schedule(200);
      const f = shareE.friends().find(x => x.link === l.id);
      toast('✓ اتربطتوا', 3000);
      if (f && nameless(f)) setTimeout(() => { if (!sheetOpen) shareFriendSheet(f); }, 600);
    },
    async shareYes(v, form) {
      const it = shareE.item(form.dataset.key);
      if (!it || String(it.seq) !== form.dataset.seq) { toast('الطلب اتغير. راجعه تاني', 3500); return shareSheet(form.dataset.key); }
      const same = v.twin ? Store.get(v.twin) : null;
      if (!same && form.dataset.out && v.accountId) {
        const old = new Set(((it.S && it.S.pays) || []).map(p => p.id));
        const amt = it.S || shareE.local(it.key) ? sum(it.P.pays.filter(p => !old.has(p.id) && !p.s), p => p.amount) : it.P.amount;
        const short = noFunds(v.accountId, amt);
        if (short) return toast(short, 4000);
      }
      const btn = form.querySelector('.btnrow .btn'); btn.disabled = true;
      try {
        const r = await shareE.answer(it.key, true, same ? { same } : { accountId: v.accountId || null });
        if (!r.ok) { toast('الطلب اتغير. راجعه تاني', 3500); closeSheet(); return render(); }
      } catch (e) { btn.disabled = false; return shareErr(e); }
      closeSheet(); toast('وافقت ✓ واتسجل عندك', 3000); pushReminders(); render(); syncE.schedule(300);
    }
  });

  Store.onError(() => toast('حصلت مشكلة في الحفظ على الموبايل. اتأكد إن فيه مساحة فاضية.', 5000));

  Store.load().then(() => {
    applyTheme(Store.device().theme);
    showLock();
    startSync();
    scanSms();
    render();
    window.__ready = true;
    /* With sync on, what other devices did comes in first (a few seconds at most), so repeating bills aren't posted twice. */
    const first = syncE && syncE.signedIn() ? Promise.race([syncE.syncNow(), new Promise(r => setTimeout(r, 4000))]) : Promise.resolve();
    if (S.syncLinkErr) { toast(S.syncLinkErr, 6000); S.syncLinkErr = ''; }
    if (S.syncRecovery) syncNewPwSheet();
    first.then(() => {
      if (Store.household()) runRecurring();
      if (!sheetOpen && !calcEl) render();
      pushReminders();
      quickAdd();
    });
  }).catch(() => {
    app.innerHTML = '<div class="card empty"><b>مش قادر أفتح قاعدة البيانات</b>جرّب تقفل التطبيق وتفتحه تاني.</div>';
  });
})();
