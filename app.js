import * as db from './db.js';
import * as vision from './vision.js';
import * as timer from './timer.js';
import * as text from './text.js';
import { CATALOG } from './catalog.js';
import { TASTE, BITTER, BODY, canBitter, advise, why } from './advise.js';

const $ = id => document.getElementById(id);
const view = $('view'), cam = $('camera'), sheet = $('sheet'), video = $('video');

// قيم مبدئية عامة لكل نوع، تتعدل على ذوقك أو على تعليمات العلبة
const TYPES = {
  black:  { name: 'أسود',   liquor: '#a8431a', temp: 95,  seconds: 180 },
  green:  { name: 'أخضر',   liquor: '#b5bd4c', temp: 80,  seconds: 120 },
  white:  { name: 'أبيض',   liquor: '#dcc170', temp: 85,  seconds: 240 },
  oolong: { name: 'أولونغ', liquor: '#cc8529', temp: 90,  seconds: 180 },
  puerh:  { name: 'بو-إير', liquor: '#5a2415', temp: 95,  seconds: 180 },
  herbal: { name: 'أعشاب',  liquor: '#c2452f', temp: 100, seconds: 300 },
  iced:   { name: 'آيس تي', liquor: '#d9822b', temp: 95,  seconds: 240 },
  other:  { name: 'غيره',   liquor: '#b5793a' }
};
let teas = [], seen = null; // seen: آخر نتيجة تعرف {id, how, ranked, photo, code}

// ---------- أدوات ----------
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'class') n.className = v;
    else if (k === 'style') n.style.cssText = v;
    else if (k in n && k !== 'list') n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.flat().filter(x => x != null && x !== false));
  return n;
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const go = h => { location.hash = h; };
const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const { latin, fold } = text;
const show = (...kids) => view.replaceChildren(...kids.filter(Boolean));
const num = s => { const t = latin(s); if (!t) return null; const n = Number(t); return Number.isFinite(n) && n >= 0 ? n : NaN; };

const typeOf = t => TYPES[t.type] ?? TYPES.other;
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3500); }
const find = id => teas.find(t => t.id === id);
const lookup = id => find(id) ?? CATALOG.find(t => t.id === id);
const byCode = c => teas.find(t => t.codes.includes(c));
const thumb = t => t.photos[0] ? el('img', { class: 'thumb', src: t.photos[0].src, alt: '' }) : el('span', { class: 'dot', style: `--liquor:${typeOf(t).liquor}` });
const summary = t => [t.grams != null && `${t.grams} جم`, t.temp != null && `\u2066${t.temp}°C\u2069`, t.seconds && clock(t.seconds * 1000)].filter(Boolean).join(' · ') || typeOf(t).name;
const row = (t, onclick, note) => el('li', {}, el('button', { class: 'row', onclick }, thumb(t), el('span', {}, el('b', {}, t.name), el('small', {}, summary(t)), note ? el('small', { class: 'made' }, note) : null)));
const count = (t, n) => { if (t.builtin) return; t.made = Math.max(0, (t.made ?? 0) + n); db.putTea(t).catch(console.warn); };
const reload = async () => { teas = (await db.allTeas()).sort((a, b) => a.name.localeCompare(b.name, 'ar')); };

// ---------- الرئيسية ----------
function home() {
  const list = el('div');
  const q = el('input', { type: 'search', placeholder: 'اكتب اسم الشاهي', 'aria-label': 'اكتب اسم الشاهي', autocomplete: 'off', oninput: fill });
  function fill() {
    const words = fold(q.value).split(/\s+/).filter(Boolean);
    const has = t => { const base = CATALOG.find(c => c.id === t.base); const s = fold([t.name, typeOf(t).name, ...(t.names ?? base?.names ?? [])].join(' ')); return words.every(w => s.includes(w)); };
    const rows = l => el('ul', { class: 'list' }, l.map(t => row(t, () => { seen = null; go(`tea/${t.id}`); })));
    // الأنواع الجاهزة ما تطلع إلا إذا كتبت اسمها
    const mine = teas.filter(has), bases = new Set(teas.map(t => t.base)), rest = words.length ? CATALOG.filter(c => !bases.has(c.id) && has(c)).slice(0, 5) : [];
    // الأكثر استخدامًا: ينحسب كل ما بدأت التايمر وما لغيته
    const top = words.length ? [] : mine.filter(t => t.made > 0).sort((a, b) => b.made - a.made).slice(0, 3);
    const others = mine.filter(t => !top.includes(t));
    list.replaceChildren(...[
      top.length ? el('h2', {}, 'أكثر شاهي تسويه') : null,
      top.length ? el('ul', { class: 'list top' }, top.map(t => row(t, () => { seen = null; go(`tea/${t.id}`); }, times(t.made)))) : null,
      others.length ? el('h2', {}, top.length ? 'باقي شاهيك' : 'شاهيك') : null, others.length ? rows(others) : null,
      rest.length ? el('h2', {}, 'مو عندك، بس أعرف قيمه المقترحة') : null, rest.length ? rows(rest) : null,
      !words.length && !mine.length ? el('div', { class: 'empty' }, el('b', {}, 'ما عندك شاهي للحين'), el('p', {}, 'سجّل شاهيك مرة وحدة، وبعدها يطلع لك هنا.'),
        el('button', { style: 'margin-top:20px', onclick: () => newTea() }, 'أضف أول شاهي')) : null,
      words.length && !mine.length && !rest.length ? el('div', { class: 'empty' }, el('p', {}, `ما لقيت شاهي باسم «${q.value.trim()}»`),
        el('button', { class: 'quiet', onclick: () => newTea({ name: q.value.trim() }) }, 'أضفه')) : null].filter(Boolean));
  }
  fill();
  const icon = el('span', { style: 'display:contents' });
  icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  show(
    el('div', { class: 'bar' }, el('button', { class: 'quiet', onclick: () => go('settings') }, 'الإعدادات'), el('button', { class: 'quiet', onclick: () => newTea() }, '+ إضافة شاهي')),
    el('img', { class: 'logo', src: 'logo.svg', alt: '', width: 190, height: 190 }),
    el('h1', { class: 'brand' }, 'شاهي'),
    el('button', { class: 'scan primary', onclick: recognise }, icon, 'صوّر الشاهي'),
    el('button', { class: 'wide', style: 'margin-bottom:12px', onclick: () => startAsk() }, 'اقترح لي وصفة'),
    q, list);
}
const times = n => n === 1 ? 'سويته مرة' : n === 2 ? 'سويته مرتين' : n <= 10 ? `سويته ${n} مرات` : `سويته ${n} مرة`;

// ---------- الإعدادات ----------
const VERSION = 12; // مع رقم shahi-app في sw.js
function settings() {
  show(
    el('div', { class: 'bar' }, el('h1', {}, 'الإعدادات'), el('button', { class: 'quiet', onclick: () => go('') }, 'رجوع')),
    el('h2', {}, 'النسخة الاحتياطية'),
    el('p', { class: 'soft' }, 'شاهيك محفوظ في هذا الجهاز فقط. احفظ نسخة كل فترة، وإذا غيرت جوالك أو حذفت التطبيق ترجعه منها.'),
    teas.length ? el('button', { class: 'wide', style: 'margin-top:16px', onclick: exportAll }, 'حفظ نسخة') : null,
    el('label', { class: 'filepick wide', style: 'margin-top:10px' }, 'استرجاع نسخة', el('input', { type: 'file', accept: '.json,application/json', onchange: importAll })),
    el('h2', {}, 'يرن والجوال مقفل'),
    el('p', { class: 'soft' }, 'للآيفون، تسويها مرة وحدة:'),
    el('ol', { class: 'steps' }, ...[
      'افتح تطبيق الاختصارات واضغط +',
      'سمّ الاختصار: شاهي',
      'أضف إجراء «بدء المؤقت» (Start Timer)',
      'اضغط على رقم المدة واختر «مدخل الاختصار» (Shortcut Input)',
      'غيّر الوحدة إلى ثواني واحفظ'
    ].map(s => el('li', {}, s))),
    el('p', { class: 'soft' }, 'بعدها ابدأ النقع، واضغط «رن والجوال مقفل». إذا وقفت أو لغيت من هنا، أوقف تايمر الجوال بنفسك.'),
    el('p', { class: 'soft', style: 'margin-top:28px' }, `نسخة التطبيق: ${VERSION}`));
}

// ---------- اقتراح وصفة ----------
// يسأل عن الطعم ويبني وصفة. ask.keep: صور وباركود من صفحة الإضافة عشان ما تضيع
let ask = {};
function startAsk(a = {}) { ask = { taste: null, bitter: null, body: null, ...a }; if (location.hash === '#suggest') route(); else go('suggest'); }
const BASE_GRAMS = { black: 2, green: 2, white: 2.5, oolong: 2.5, puerh: 2.5, herbal: 2 };
const byType = (type, name) => ({ id: null, name: name || `شاهي ${TYPES[type].name}`, type, grams: BASE_GRAMS[type], ml: 200, temp: TYPES[type].temp, seconds: TYPES[type].seconds, notes: '' });
const askKeep = () => ({ photos: ask.keep?.photos ?? [], codes: ask.keep?.codes ?? [] });
function suggestPage() {
  const pick = t => { Object.assign(ask, { tea: t, taste: null, bitter: null, body: null }); route(); };
  const bar = el('div', { class: 'bar' }, el('h1', {}, 'اقتراح وصفة'), el('button', { class: 'quiet', onclick: () => go('') }, 'إغلاق'));
  if (!ask.tea) {
    const out = el('div');
    const q = el('input', { type: 'search', value: ask.name ?? '', placeholder: 'مثلًا: سيلفر نيدل', 'aria-label': 'اسم الشاهي', autocomplete: 'off', oninput: () => { ask.name = q.value; fill(); } });
    const rows = l => el('ul', { class: 'list' }, l.map(t => row(t, () => pick(t))));
    const fill = () => {
      const typed = q.value.trim(), words = fold(typed).split(/\s+/).filter(Boolean);
      if (!words.length) return out.replaceChildren(el('h2', {}, `أو اختر من ${CATALOG.length} نوع`), ...Object.entries(TYPES).map(([k, v]) => [v.name, CATALOG.filter(c => c.type === k), k]).filter(x => x[1].length)
        .map(([n, l, k]) => el('details', { class: 'group' }, el('summary', {}, `${k === 'other' ? 'أصفر' : n} (${l.length})`), rows(l))));
      let hits = CATALOG.filter(c => { const s = fold([c.name, ...c.names].join(' ')); return words.every(w => s.includes(w)); });
      if (!hits.length) hits = text.matchText(typed, []).map(r => r.tea);
      out.replaceChildren(...[
        hits.length ? rows(hits.slice(0, 12)) : el('p', { class: 'soft', style: 'margin-top:16px' }, `«${typed}» مو عندي بالاسم. اختر نوعه وأبني لك الوصفة عليه.`),
        hits.length ? el('h2', {}, 'مو منها؟ اختر النوع') : null,
        el('div', { class: 'chips', style: 'margin-top:12px' }, Object.keys(BASE_GRAMS).map(k => el('button', { onclick: () => pick(byType(k, typed)) }, TYPES[k].name)))
      ].filter(Boolean));
    };
    show(bar, el('p', { class: 'soft', style: 'margin-bottom:12px' }, 'وش الشاهي اللي عندك؟'), q, out);
    return fill();
  }
  const t = ask.tea, body = el('div', { class: 'ask' });
  const question = (key, title, opts) => el('section', {}, el('h2', {}, title), el('div', { class: `chips${opts.length > 3 ? ' pairs' : ''}`, role: 'group', 'aria-label': title }, opts.map(([v, label]) =>
    el('button', { 'aria-pressed': String(ask[key] === v), onclick: () => { ask[key] = v; draw(); } }, label))));
  function draw() {
    const steps = [['taste', 'وش تبي يطلع فيه أكثر؟', TASTE], canBitter(t) ? ['bitter', 'كيف تبي المرارة؟', BITTER] : null, ['body', 'كم تبيه قوي؟', BODY]].filter(Boolean);
    const next = steps.findIndex(([k]) => !ask[k]), kids = steps.slice(0, next < 0 ? steps.length : next + 1).map(s => question(...s));
    if (next < 0) kids.push(result());
    body.replaceChildren(...kids);
    if (body.childElementCount > 1) body.lastElementChild.scrollIntoView({ block: next < 0 ? 'start' : 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  }
  function result() {
    const r = advise(t, ask), fact = (k, v, u) => el('div', {}, el('dt', {}, k), el('dd', {}, v == null ? '—' : String(v), el('span', {}, ` ${u}`)));
    const same = t.id ? teas.find(x => x.base === t.id) : teas.find(x => fold(x.name) === fold(t.name));
    const label = TASTE.find(x => x[0] === ask.taste)[1];
    let busy = false;
    const save = async rec => {
      if (busy) return; busy = true;
      try { await db.putTea(rec); await reload(); } catch { busy = false; return toast('ما انحفظ. تأكد من مساحة الجهاز وجرب مرة ثانية'); }
      navigator.storage?.persist?.().catch(() => {});
      delete amounts[rec.id]; seen = null; ask = {};
      location.replace(`#tea/${rec.id}`); toast('انضاف لقائمتك');
      fillVectors().catch(() => {});
    };
    const add = () => save({ id: uid(), name: same ? `${t.name} - ${label}` : t.name, type: t.type, ...r, notes: t.notes, ...askKeep(), base: t.id, made: 0 });
    return el('section', { class: 'result' },
      el('h2', {}, 'اقتراحي لك'),
      el('dl', { class: 'facts' }, fact('الشاهي', r.grams, 'جم'), fact('الموية', r.ml, 'مل'), fact('الحرارة', r.temp, '\u2066°C\u2069'), fact('وقت النقع', r.seconds ? clock(r.seconds * 1000) : null, '')),
      el('ul', { class: 'why' }, why(t, r, ask).map(x => el('li', {}, x))),
      el('p', { class: 'soft' }, `المعتاد له: ${summary(t)}. الاقتراح نقطة بداية، ذوقه وعدّل عليه.`),
      same ? el('p', { class: 'soft' }, `عندك «${same.name}» بوصفة ${summary(same)}. الإضافة ما تغيرها.`) : null,
      el('button', { class: 'primary wide', onclick: add }, same ? 'أضفه كشاهي ثاني' : 'أضفه لقائمتي'),
      el('button', { class: 'wide', onclick: () => newTea({ name: t.name, type: t.type, base: t.id, ...askKeep() }) }, 'ألغِ الاقتراح، بحط وصفتي'));
  }
  show(bar, el('div', { class: 'who' }, thumb({ ...t, photos: [] }), el('div', {}, el('h1', {}, t.name), t.notes ? el('p', { class: 'soft' }, t.notes) : null)),
    el('button', { class: 'quiet', style: 'padding-inline:0', onclick: () => { ask.tea = null; route(); } }, 'غيّر الشاهي'), body);
  draw();
}

// ---------- صفحة الشاهي والتايمر ----------
let paint = null;
function teaPage(id) {
  const t = lookup(id);
  if (!t) return go('');
  const shot = seen?.id === id ? seen : null;
  const adopt = () => newTea({ ...t, base: t.id, photos: shot?.photo ? [asPhoto(shot.photo)] : [], codes: shot?.code && !byCode(shot.code) ? [shot.code] : [] });
  const fact = (k, v, u) => el('div', {}, el('dt', {}, k), el('dd', {}, v == null ? '—' : String(v), v == null ? null : el('span', {}, ` ${u}`)));
  const box = el('section', { 'aria-label': 'التايمر' });
  box.innerHTML = `<svg class="cup" viewBox="0 0 200 200" aria-hidden="true"><circle class="track" cx="100" cy="100" r="94" fill="none" stroke-width="5"/><circle class="prog" cx="100" cy="100" r="94" fill="none" stroke-width="5" stroke-linecap="round" pathLength="100" stroke-dasharray="0 200" transform="rotate(-90 100 100)"/><circle class="rim" cx="100" cy="100" r="82"/><circle class="tea" cx="100" cy="100" r="70"/></svg><div class="time" role="timer"></div><p class="state"></p>`;
  box.style.setProperty('--liquor', typeOf(t).liquor);
  const btns = el('div', { class: 'two' }), phoneBtn = phoneButton();
  let mode;
  const act = fn => () => { fn(); mode = null; refresh(); };
  const cancel = () => { timer.stop(); count(t, -1); };
  paint = () => {
    const mine = timer.current()?.id === id, ms = mine ? timer.left() : (t.seconds ?? 0) * 1000;
    const total = mine ? timer.current().total : ms, p = mine && total ? Math.min(1, 1 - ms / total) : 0;
    const pre = mine ? timer.countdown() : 0;
    const now = !t.seconds && !mine ? 'none' : !mine ? 'idle' : pre ? 'ready' : ms <= 0 ? 'done' : timer.current().paused != null ? 'paused' : 'run';
    box.querySelector('.time').textContent = pre || clock(ms);
    box.querySelector('.prog').setAttribute('stroke-dasharray', `${p * 100} 200`);
    box.querySelector('.tea').style.setProperty('--steep', `${Math.round(p * 100)}%`);
    box.querySelector('.state').textContent = { none: 'ما حطيت وقت لهذا الشاهي', idle: '', ready: 'جهّز الموية، وصب مع الصوت', run: `منقوع من ${clock(Math.floor((total - ms) / 1000) * 1000)}`, paused: 'موقف مؤقتًا', done: ms < -1000 ? `صفّ الشاهي، زايد عليه ${clock(Math.floor(-ms / 1000) * 1000)}` : 'خلص النقع، صفّ الشاهي الحين' }[now];
    box.classList.toggle('done', now === 'done');
    if (now === mode) return;
    mode = now;
    phoneBtn.hidden = now !== 'run';
    const b = (label, fn, cls) => el('button', { class: cls ?? '', onclick: act(fn) }, label);
    btns.className = now === 'run' || now === 'paused' ? 'two' : '';
    btns.replaceChildren(...{
      none: [], idle: [b('ابدأ', () => { if (!timer.current() || timer.left() <= 0 || confirm(`تايمر «${timer.current().name}» شغال. توقفه وتبدأ هذا؟`)) { timer.start(t); count(t, 1); } }, 'primary wide')],
      ready: [b('إلغاء', cancel, 'wide')],
      run: [b('إيقاف مؤقت', timer.pause), b('إلغاء', cancel)],
      paused: [b('كمّل', timer.resume, 'primary'), b('إلغاء', cancel)],
      done: [b('تمام', timer.stop, 'primary wide')]
    }[now]);
  };
  show(
    el('div', { class: 'bar' }, el('button', { class: 'quiet', onclick: () => go('') }, 'رجوع'), t.builtin ? null : el('button', { class: 'quiet', onclick: () => go(`edit/${id}`) }, 'تعديل')),
    shot ? el('div', { class: 'found' }, { code: 'تعرفت عليه من الباركود', shape: 'تعرفت عليه من شكله', text: 'تعرفت عليه من الاسم المكتوب' }[shot.how],
      el('button', { class: 'quiet', onclick: () => choose(shot) }, 'مو هذا؟')) : null,
    el('div', { class: 'who' }, thumb(t), el('div', {}, el('h1', {}, t.name), el('p', { class: 'soft' }, typeOf(t).name))),
    ...recipe(t, fact),
    box, btns, IPHONE ? phoneBtn : askNotify(),
    t.notes ? el('h2', {}, t.builtin ? 'عن الشاهي' : 'ملاحظات') : null, t.notes ? el('p', { class: 'notes' }, t.notes) : null,
    t.builtin ? el('p', { class: 'soft', style: 'margin:16px 0 12px' }, 'القيم مقترحة وعامة. إذا على العلبة تعليمات فهي أولى.') : null,
    t.builtin ? el('button', { class: 'wide', style: 'margin-bottom:10px', onclick: () => startAsk({ tea: t, keep: { photos: shot?.photo ? [asPhoto(shot.photo)] : [], codes: shot?.code && !byCode(shot.code) ? [shot.code] : [] } }) }, 'اقترح لي وصفة على ذوقي') : null,
    t.builtin ? el('button', { class: 'wide', onclick: adopt }, 'أضفه لشاهيك وعدّل القيم') : null);
  paint();
}

// ---------- تايمر الآيفون ----------
// اختصار باسم «شاهي» يستقبل الثواني الباقية ويشغل تايمر الجوال، فيرن والجوال مقفل
const IPHONE = /iPhone|iPad/.test(navigator.userAgent);
const phoneLink = seconds => `shortcuts://run-shortcut?name=${encodeURIComponent('شاهي')}&input=text&text=${seconds}`;
const phoneButton = () => el('button', { class: 'wide phone', hidden: true, onclick: () => {
  const s = Math.round(timer.left() / 1000);
  if (s > 0) location.href = phoneLink(s);
} }, 'رن والجوال مقفل');

// ---------- التنبيه ----------
// يطلع إذا كنت برا التطبيق وهو لسا شغال في الخلفية
function askNotify() {
  if (!('Notification' in window) || Notification.permission !== 'default') return null;
  const b = el('button', { class: 'quiet wide', onclick: async () => {
    const p = await Notification.requestPermission();
    b.remove();
    toast(p === 'granted' ? 'تفعّل التنبيه' : 'التنبيه مقفل. تقدر تسمح له من إعدادات الجهاز');
  } }, 'نبّهني إذا خلص النقع');
  return b;
}
timer.onDone(async s => {
  if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification('صفّ الشاهي الحين', { body: `خلص نقع «${s.name}»`, icon: 'icon-180.png', tag: 'shahi', data: `#tea/${s.id}`, lang: 'ar', dir: 'rtl' });
  } catch (e) { console.warn(e); }
});

// ---------- الريشيو ----------
// الوزن يتغير مع الموية بنفس نسبة وصفتك، والوصفة المحفوظة ما تتغير
const amounts = {}; // كمية الموية المختارة لكل شاهي لين يتسكر التطبيق
const scale = (t, ml) => Math.round(t.grams * ml / t.ml * 10) / 10;
function recipe(t, fact) {
  const facts = el('dl', { class: 'facts' });
  const draw = ml => facts.replaceChildren(fact('الشاهي', ml === t.ml ? t.grams : scale(t, ml), 'جم'), fact('الموية', ml, 'مل'), fact('الحرارة', t.temp, '\u2066°C\u2069'), fact('وقت النقع', t.seconds ? clock(t.seconds * 1000) : null, ''));
  if (!t.grams || !t.ml) { draw(t.ml); return [facts]; }
  const chips = [1, 2, 3].map(x => el('button', { onclick: () => { other.value = ''; pick(t.ml * x); } }, `${t.ml * x} مل`));
  const other = el('input', { inputMode: 'decimal', autocomplete: 'off', placeholder: 'كمية ثانية بالمل', 'aria-label': 'كمية ثانية بالمل', oninput: () => {
    const v = num(other.value);
    if (v === null) pick(t.ml); else if (v > 0 && v <= 10000) pick(v);
  } });
  const note = el('p', { class: 'soft' });
  function pick(ml) {
    amounts[t.id] = ml; draw(ml);
    chips.forEach((c, i) => c.setAttribute('aria-pressed', String(t.ml * (i + 1) === ml)));
    note.textContent = ml === t.ml ? 'هذي وصفتك الأساسية' : `محسوبة على وصفتك: ${t.grams} جم لكل ${t.ml} مل`;
  }
  const now = amounts[t.id] ?? t.ml;
  if (now % t.ml || now / t.ml > 3) other.value = now;
  pick(now);
  return [facts, el('section', { class: 'ratio' }, el('b', {}, 'كم موية بتسوي؟'), el('div', { class: 'chips' }, chips), other, note)];
}

// ---------- إضافة وتعديل ----------
let draft = null;
function newTea(d = {}) { draft = d; if (location.hash === '#new') route(); else go('new'); }
function form(id) {
  const t = id ? find(id) : null;
  if (id && !t) return go('');
  const d = t ?? draft ?? {}; draft = null;
  let photos = [...(d.photos ?? [])], codes = [...(d.codes ?? [])], busy = false;
  const f = (label, props, tag = 'input') => { const i = el(tag, props); return [el('label', { class: 'f' }, label, i), i]; };
  const n = v => ({ inputMode: 'decimal', autocomplete: 'off', value: v ?? '' });
  const [nameL, name] = f('اسم الشاهي', { value: d.name ?? '', required: true, maxLength: 120, autocomplete: 'off' });
  const type = el('select', { onchange: () => {
    const p = TYPES[type.value]; // يعبي الفاضي فقط
    if (p.temp && !temp.value) setTemp(p.temp);
    if (p.seconds && !min.value && !sec.value) { min.value = Math.floor(p.seconds / 60); sec.value = p.seconds % 60; }
  } }, el('option', { value: '' }, 'اختر النوع'), Object.entries(TYPES).map(([k, v]) => el('option', { value: k }, v.name)));
  type.value = d.type ?? '';
  const [gL, grams] = f('وزن الشاهي (جم)', n(d.grams)), [mL, ml] = f('الموية (مل)', n(d.ml ?? (t ? '' : 200))), [tL, temp] = f('الحرارة', n(d.temp));
  // الحرارة تنحفظ دايمًا سيليزيوس، وتنكتب بأي وحدة. فوق 100 ما يصير إلا فهرنهايت فيتحول لحاله
  let unit = 'C', typed = false, auto = false;
  const toC = x => Math.round((x - 32) * 5 / 9), toF = x => Math.round(x * 9 / 5 + 32);
  const tempC = () => { const x = num(temp.value); return x == null || Number.isNaN(x) || unit === 'C' ? x : toC(x); };
  const setTemp = c => { temp.value = c == null ? '' : unit === 'F' ? toF(c) : c; typed = false; drawUnit(); };
  const units = el('div', { class: 'units', role: 'group', 'aria-label': 'وحدة الحرارة' }, ['C', 'F'].map(u =>
    el('button', { type: 'button', 'aria-label': u === 'C' ? 'سيليزيوس' : 'فهرنهايت', onclick: () => {
      if (u === unit) return;
      const c = tempC(); // الرقم اللي كتبته يبقى مثل ما هو، والمعبّى من قبل يتحول
      unit = u; auto = false;
      if (typed || c == null || Number.isNaN(c)) drawUnit(); else setTemp(c);
    } }, `°${u}`)));
  const asC = el('p', { class: 'soft', role: 'status' });
  function drawUnit() {
    [...units.children].forEach((b, i) => b.setAttribute('aria-pressed', String('CF'[i] === unit)));
    const c = tempC();
    asC.textContent = unit === 'F' && c != null && !Number.isNaN(c) ? `تنحفظ \u2066${c}°C\u2069` : '';
  }
  temp.addEventListener('input', () => {
    typed = true;
    const x = num(temp.value);
    if (unit === 'C' && x > 100) { unit = 'F'; auto = true; }
    else if (auto && !(x > 100)) { unit = 'C'; auto = false; }
    drawUnit();
  });
  drawUnit();
  const [minL, min] = f('دقايق', n(d.seconds != null ? Math.floor(d.seconds / 60) : '')), [secL, sec] = f('ثواني', n(d.seconds != null ? d.seconds % 60 : ''));
  const [notesL, notes] = f('ملاحظات', { value: d.notes ?? '', maxLength: 4000 }, 'textarea');
  const pics = el('div'), code = el('div'), hint = el('p', { class: 'soft', role: 'status' });
  let base = d.base ?? null, mlTouched = !!t || d.ml != null;
  ml.addEventListener('input', () => mlTouched = true);
  // إذا الاسم معروف يعبي القيم المقترحة في الخانات الفاضية
  function suggest(raw, fillName) {
    const hit = text.matchText(raw, [])[0];
    if (!hit || hit.score < .85) { if (!fillName) { base = null; hint.textContent = ''; } return false; }
    const c = hit.tea;
    base = c.id;
    if (fillName && !name.value.trim()) name.value = c.name;
    if (!type.value) type.value = c.type;
    if (!grams.value) grams.value = c.grams;
    if (!mlTouched) ml.value = c.ml;
    if (!temp.value) setTemp(c.temp);
    if (c.seconds && !min.value && !sec.value) { min.value = Math.floor(c.seconds / 60); sec.value = c.seconds % 60; }
    hint.textContent = `عبيت لك القيم المقترحة لـ«${c.name}» في الخانات الفاضية. عدّلها على ذوقك.`;
    return true;
  }
  name.addEventListener('change', () => name.value.trim() && suggest(name.value));
  async function readName(shot) {
    if (name.value.trim()) return;
    hint.textContent = 'أقرأ الاسم من الصورة…';
    let ok = false;
    try { ok = suggest(await text.readText(shot), true); } catch {}
    if (!ok) hint.textContent = name.value.trim() ? '' : 'ما قدرت أقرأ الاسم من الصورة. اكتبه أنت.';
  }
  // يصور التعليمات اللي على العلبة ويعبي الخانات منها
  const recipeOut = el('div', { role: 'status' });
  const recipeBtn = el('button', { type: 'button', class: 'wide', onclick: () => openCam('recipe', async shot => {
    recipeBtn.disabled = true; recipeOut.replaceChildren(el('p', { class: 'soft' }, 'أقرأ الوصفة…'));
    try {
      const r = await text.readRecipe(shot), got = [], miss = [];
      const put = (label, ok, fn, shown) => { if (ok) { fn(); got.push(`${label} ${shown}`); } else miss.push(label); };
      put('الوزن', r.grams != null, () => grams.value = r.grams, `${r.grams} جم`);
      put('الموية', r.ml != null, () => { ml.value = r.ml; mlTouched = true; }, `${r.ml} مل`);
      put('الحرارة', r.temp != null, () => { unit = r.unit; auto = false; temp.value = r.temp; typed = true; drawUnit(); }, `\u2066${r.temp}°${r.unit}\u2069`);
      put('الوقت', r.seconds != null, () => { min.value = Math.floor(r.seconds / 60); sec.value = r.seconds % 60; }, clock((r.seconds ?? 0) * 1000));
      if (!name.value.trim()) suggest(r.raw, true);
      const names = { grams: 'الوزن', temp: 'الحرارة', time: 'الوقت' };
      recipeOut.replaceChildren(...[
        el('p', {}, got.length ? `قريت: ${got.join('، ')}. راجعها قبل الحفظ.` : 'ما لقيت وصفة في الصورة. قرّب من التعليمات وخلها واضحة، أو اكتبها أنت.'),
        got.length && miss.length ? el('p', { class: 'soft' }, `ما لقيت: ${miss.join('، ')}.`) : null,
        ...r.ranges.map(([k, a, b]) => el('p', { class: 'soft' }, `${names[k]} مكتوب من ${a} إلى ${b}، حطيت لك الأقل.`)),
        r.grams == null && r.spoons != null ? el('p', { class: 'soft' }, `الوزن مكتوب بالملعقة (${r.spoons})، والملعقة تختلف من شاهي لشاهي. وزنها واكتب الجرام.`) : null,
        r.raw.trim() ? el('details', {}, el('summary', {}, 'النص اللي قريته'), el('p', { class: 'notes', dir: 'auto' }, r.raw.trim())) : null
      ].filter(Boolean));
    } catch (e) { console.warn(e); recipeOut.replaceChildren(el('p', { class: 'soft' }, 'ما قدرت أقرأ الوصفة. أول مرة تحتاج إنترنت، تأكد منه وجرب مرة ثانية.')); }
    recipeBtn.disabled = false;
  }) }, 'صوّر الوصفة المكتوبة');
  function drawPics() {
    pics.replaceChildren(el('div', { class: 'photos' }, photos.map(p => el('figure', {}, el('img', { src: p.src, alt: 'صورة الشاهي' }),
      el('button', { type: 'button', 'aria-label': 'حذف الصورة', onclick: () => { photos = photos.filter(x => x !== p); drawPics(); } }, '×')))),
      el('button', { type: 'button', class: 'wide', onclick: () => openCam('photo', c => { photos.push(asPhoto(c)); drawPics(); if (!t) readName(c); }) }, photos.length ? 'أضف صورة ثانية' : 'صوّر العلبة أو الورق'));
  }
  function drawCode() {
    code.replaceChildren(...codes.map(c => el('div', { class: 'chip' }, el('span', { dir: 'ltr' }, c), el('button', { type: 'button', class: 'quiet danger', onclick: () => { codes = codes.filter(x => x !== c); drawCode(); } }, 'حذف'))),
      el('button', { type: 'button', class: 'quiet', onclick: () => openCam('code', c => {
        const other = byCode(c);
        if (other && other.id !== id) return toast(`هذا الباركود مربوط بـ«${other.name}»`);
        if (!codes.includes(c)) codes.push(c); drawCode();
      }) }, 'اربط باركود (اختياري)'));
  }
  drawPics(); drawCode();
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const v = [grams, ml, temp, min, sec].map(i => num(i.value));
    const bad = [grams, ml, temp, min, sec][v.findIndex(Number.isNaN)];
    if (bad) { bad.focus(); return toast('اكتب رقم صحيح هنا'); }
    if (!name.value.trim()) { name.focus(); return toast('اكتب اسم الشاهي'); }
    v[2] = tempC();
    if (v[2] != null && (v[2] > 100 || v[2] < 0)) { temp.focus(); return toast(unit === 'F' ? 'الحرارة لازم تكون بين 32 و212 فهرنهايت' : 'الحرارة ما تتعدى 100'); }
    const seconds = Math.round((v[3] ?? 0) * 60 + (v[4] ?? 0));
    if (seconds > 86400) { min.focus(); return toast('الوقت طويل، أقصى شي 24 ساعة'); }
    busy = true;
    if (t) delete amounts[t.id];
    const rec = { id: t?.id ?? uid(), name: name.value.trim(), type: type.value || 'other', grams: v[0], ml: v[1], temp: v[2], seconds: seconds || null, notes: notes.value.trim(), photos, codes, base, made: t?.made ?? 0 };
    try { await db.putTea(rec); await reload(); } catch { busy = false; return toast('ما انحفظ. تأكد من مساحة الجهاز وجرب مرة ثانية'); }
    navigator.storage?.persist?.().catch(() => {});
    seen = null;
    location.replace(`#tea/${rec.id}`);
    toast('انحفظ');
    fillVectors().catch(() => {});
  }
  show(
    el('div', { class: 'bar' }, el('h1', {}, t ? 'تعديل الشاهي' : 'شاهي جديد'), el('button', { class: 'quiet', onclick: () => go(t ? `tea/${id}` : '') }, 'إلغاء')),
    el('form', { onsubmit: submit, noValidate: true },
      el('div', {}, el('b', {}, 'صور العلبة والورق'), el('p', { class: 'soft' }, 'صوّر العلبة، وصوّر الورق نفسه من قريب إذا تبيه يتعرف عليه بدون علبة.'), pics),
      el('div', {}, el('b', {}, 'الوصفة اللي على العلبة'), el('p', { class: 'soft' }, 'صوّر التعليمات، وأعبي لك الوزن والموية والحرارة والوقت.'), recipeBtn, recipeOut),
      el('div', {}, nameL, hint, t ? null : el('button', { type: 'button', class: 'quiet', style: 'padding-inline:0', onclick: () => {
        const hit = text.matchText(name.value, [])[0];
        startAsk({ name: name.value.trim(), tea: hit?.score >= .85 ? hit.tea : null, keep: { photos, codes } });
      } }, 'اقترح لي وصفة على ذوقي')), el('label', { class: 'f' }, 'النوع', type), el('p', { class: 'soft' }, 'اختيار النوع يعبي الحرارة والوقت بقيم مبدئية، عدّلها على ذوقك.'),
      el('div', { class: 'two' }, gL, mL), el('div', {}, tL, units, asC), el('div', {}, el('b', {}, 'وقت النقع'), el('p', { class: 'soft' }, 'كم يقعد الشاهي في الموية قبل ما تصفيه.'), el('div', { class: 'two' }, minL, secL)),
      notesL, code, el('button', { class: 'primary' }, 'حفظ'),
      t ? el('button', { type: 'button', class: 'quiet danger', onclick: async () => {
        if (!confirm(`تحذف «${t.name}» نهائيًا؟`)) return;
        try { await db.deleteTea(id); await reload(); } catch { return toast('ما انحذف، جرب مرة ثانية'); }
        if (timer.current()?.id === id) timer.stop();
        location.replace('#');
      } }, 'حذف الشاهي') : null));
}
const asPhoto = canvas => ({ id: uid(), src: vision.square(canvas, 480).toDataURL('image/jpeg', .85), vec: null, hist: null });

// يجهز بصمة كل صورة ما لها بصمة (بعد الحفظ أو الاسترجاع)
let filling = null;
function fillVectors() {
  return filling ??= (async () => {
    for (const t of teas) {
      const todo = t.photos.filter(p => !p.vec);
      for (const p of todo) Object.assign(p, await vision.describe(vision.square(await vision.loadImage(p.src), 480)));
      if (todo.length && find(t.id) === t) await db.putTea(t);
    }
  })().finally(() => filling = null);
}

// ---------- الكاميرا ----------
let stream, camRun = 0, camMode, camDone;
const say = m => { $('cam-status').textContent = m; };
async function openCam(mode, done) {
  camMode = mode; camDone = done;
  const run = ++camRun;
  $('cam-title').textContent = { find: 'صوّر الاسم أو العلبة أو الورق', photo: 'صوّر العلبة أو الورق', recipe: 'صوّر التعليمات المكتوبة', code: 'وجّه الكاميرا على الباركود' }[mode];
  $('shutter').hidden = mode === 'code'; $('shutter').disabled = true;
  say('أفتح الكاميرا…');
  if (!cam.open) cam.showModal();
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    if (run !== camRun) return s.getTracks().forEach(t => t.stop());
    stream = s; video.srcObject = s; await video.play();
  } catch {
    if (run === camRun) say('ما قدرت أفتح الكاميرا. اسمح لها من إعدادات المتصفح، أو اختر صورة من «من الصور».');
    return;
  }
  if (run !== camRun) return;
  $('shutter').disabled = false;
  say({ find: 'قرّب من الاسم المكتوب، أو خلّ العلبة أو الورق يعبي المربع', photo: 'خلّ العلبة أو الورق يعبي المربع', recipe: 'خلّ التعليمات تعبي المربع، والكتابة واضحة وبدون لمعة', code: 'قرّب الباركود لين يوضح' }[mode]);
  if (mode !== 'photo' && mode !== 'recipe') scan(run);
}
function closeCam() {
  camRun++; stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null;
  if (cam.open) cam.close();
}
const finish = v => { const d = camDone; closeCam(); d(v); };
const wait = ms => new Promise(r => setTimeout(r, ms));

async function scan(run) {
  let last = null, hits = 0, ready = false;
  if (camMode === 'find') setTimeout(() => run === camRun && say('ما تأكدت منه للحين. اضغط زر التصوير وأعطيك أقرب الاحتمالات.'), 9000);
  if (camMode === 'find') {
    if (hasPhotos()) prepare().then(() => ready = true).catch(() => run === camRun && toast('التعرف على الشكل يحتاج إنترنت أول مرة'));
    scanText(run);
  }
  while (run === camRun) {
    try {
      const code = await vision.readCode(vision.square(video, 1000));
      if (run !== camRun) return;
      if (code && camMode === 'code') return finish(code);
      if (code && byCode(code)) return finish({ id: byCode(code).id, how: 'code', code, ranked: [] });
    } catch { if (run === camRun && camMode === 'code') say('قراءة الباركود تحتاج إنترنت أول مرة. تأكد من الاتصال وافتح الكاميرا من جديد.'); }
    if (run === camRun && ready) try {
      const shot = vision.square(video, 480), ranked = vision.rank(await vision.describe(shot), teas);
      if (run !== camRun) return;
      const id = vision.isSure(ranked) ? ranked[0].tea.id : null;
      hits = id && id === last ? hits + 1 : id ? 1 : 0; last = id;
      if (hits >= 3) return finish({ id, how: 'shape', ranked, photo: shot }); // ثلاث لقطات متتالية متفقة
    } catch (e) { console.warn(e); }
    await wait(250);
  }
}
const prepare = async () => { await vision.loadEmbedder(); await fillVectors(); };
const hasPhotos = () => teas.some(t => t.photos.length);

// يقرأ الاسم المكتوب باستمرار، بالتوازي مع الشكل والباركود
async function scanText(run) {
  while (run === camRun) {
    try {
      const shot = vision.square(video, 1200), ranked = text.matchText(await text.readText(shot), teas);
      if (run !== camRun) return;
      if (text.sureText(ranked, .9)) return finish({ id: ranked[0].tea.id, how: 'text', ranked, photo: vision.square(shot, 480) });
    } catch (e) {
      console.warn(e);
      if (run === camRun) toast('قراءة الاسم تحتاج إنترنت أول مرة');
      return;
    }
    await wait(200);
  }
}

async function analyse(src) {
  const shot = vision.square(src, 480), res = { id: null, photo: shot, ranked: [], code: null };
  try { res.code = await vision.readCode(vision.square(src, 1400)); } catch {}
  if (res.code && byCode(res.code)) return { ...res, id: byCode(res.code).id, how: 'code' };
  let shape = [], words = [];
  try { words = text.matchText(await text.readText(vision.square(src, 1600)), teas); }
  catch { toast('قراءة الاسم ما اشتغلت. تأكد من الإنترنت، أو اكتب الاسم.'); }
  if (hasPhotos()) try { await prepare(); shape = vision.rank(await vision.describe(shot), teas); }
  catch { toast('التعرف على الشكل ما اشتغل. تأكد من الإنترنت، أو اكتب الاسم.'); }
  // المكتوب أدق من الشكل إذا انقرأ
  res.ranked = [...words, ...shape.filter(s => s.score > .4 && !words.some(w => w.tea.id === s.tea.id))];
  if (text.sureText(words)) Object.assign(res, { id: words[0].tea.id, how: 'text' });
  else if (!words.length && vision.isSure(shape)) Object.assign(res, { id: shape[0].tea.id, how: 'shape' });
  return res;
}
async function take(src) {
  if (camMode === 'photo') return finish(vision.square(src, 1400));
  if (camMode === 'recipe') return finish(src === video ? vision.square(src, 2000) : vision.whole(src, 2200));
  const run = ++camRun, mode = camMode; // يوقف المسح التلقائي
  $('shutter').disabled = true; say('أتعرف عليها…');
  if (mode === 'code') {
    let c = null; try { c = await vision.readCode(vision.square(src, 1400)); } catch {}
    if (run !== camRun) return;
    if (c) return finish(c);
    say('ما لقيت باركود في الصورة. جرب صورة أوضح.');
    return stream && scan(run);
  }
  const res = await analyse(src);
  if (run === camRun) finish(res);
}
$('shutter').onclick = () => take(video);
$('cam-close').onclick = closeCam;
cam.addEventListener('cancel', e => { e.preventDefault(); closeCam(); });
$('cam-file').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const url = URL.createObjectURL(file);
  try { await take(await vision.loadImage(url)); } catch { toast('ما قدرت أفتح الصورة'); } finally { URL.revokeObjectURL(url); }
};

function recognise() {
  openCam('find', r => { if (r.id) { seen = r; if (location.hash === `#tea/${r.id}`) route(); else go(`tea/${r.id}`); } else choose(r); });
}
// أقرب 3 إذا ما كان متأكد
function choose(r) {
  const list = r.ranked.filter(x => lookup(x.tea.id) && x.tea.id !== r.id).slice(0, 3);
  sheet.replaceChildren(
    el('h2', {}, list.length ? 'أي واحد منها؟' : 'ما تعرفت عليها'),
    list.length ? el('ul', { class: 'list' }, list.map(x => row(x.tea, () => { sheet.close(); seen = null; go(`tea/${x.tea.id}`); }))) : el('p', { class: 'soft' }, 'صوّر الاسم المكتوب من قريب، أو ابحث بالاسم. والورق لازم تكون مسجل صورته قبل.'),
    el('button', { class: 'wide', onclick: () => { sheet.close(); recognise(); } }, 'صوّر مرة ثانية'),
    el('button', { class: 'wide', onclick: () => {
      sheet.close();
      newTea({ photos: r.photo ? [asPhoto(r.photo)] : [], codes: r.code && !byCode(r.code) ? [r.code] : [] });
    } }, 'شاهي جديد، أضفه'),
    el('button', { class: 'wide quiet', onclick: () => sheet.close() }, 'إغلاق'));
  sheet.showModal();
}

// ---------- النسخة الاحتياطية ----------
async function exportAll() {
  const clean = teas.map(t => ({ ...t, photos: t.photos.map(p => ({ id: p.id, src: p.src })) }));
  const name = `shahi-${new Date().toLocaleDateString('en-CA')}.json`;
  const file = new File([JSON.stringify({ app: 'shahi', version: 1, teas: clean })], name, { type: 'application/json' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = el('a', { href: URL.createObjectURL(file), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function cleanTea(t) {
  if (!t || typeof t.id !== 'string' || typeof t.name !== 'string' || !t.name.trim()) throw new Error('tea');
  const n = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
  return { id: t.id, name: t.name.slice(0, 120), type: Object.hasOwn(TYPES, t.type) ? t.type : 'other', grams: n(t.grams), ml: n(t.ml), temp: n(t.temp), seconds: n(t.seconds) || null,
    notes: String(t.notes ?? '').slice(0, 4000), codes: (t.codes ?? []).map(String), made: Math.floor(n(t.made) ?? 0), base: CATALOG.some(c => c.id === t.base) ? t.base : null,
    photos: (t.photos ?? []).filter(p => /^data:image\/(jpeg|png|webp);base64,/.test(p?.src)).map(p => ({ id: uid(), src: p.src, vec: null, hist: null })) };
}
async function importAll(e) {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  let list;
  try { const j = JSON.parse(await file.text()); if (j.app !== 'shahi') throw 0; list = j.teas.map(cleanTea); } catch { return toast('هذا الملف مو نسخة احتياطية من التطبيق'); }
  const same = list.filter(t => find(t.id)).length;
  if (same && !confirm(`${same} من الشاهي موجود عندك، ونسخة الملف بتحل محله. تكمل؟`)) return;
  try { await db.putTeas(list); await reload(); } catch { return toast('ما انحفظت النسخة. تأكد من مساحة الجهاز'); }
  go(''); route(); toast(`رجعت ${list.length} شاهي`);
  fillVectors().catch(() => {});
}

// ---------- التشغيل ----------
function route() {
  paint = null;
  const [page, id] = location.hash.slice(1).split('/');
  if (page === 'tea') teaPage(id); else if (page === 'edit') form(id); else if (page === 'new') form(); else if (page === 'settings') settings(); else if (page === 'suggest') suggestPage(); else home();
  scrollTo(0, 0); refresh();
}
function refresh() {
  timer.tick(); paint?.();
  const s = timer.current(), mini = $('mini');
  mini.hidden = !s || location.hash === `#tea/${s.id}`;
  if (!mini.hidden) mini.replaceChildren(el('span', {}, timer.left() <= 0 ? `${s.name} جاهز` : s.name), el('span', { dir: 'ltr' }, clock(timer.left())));
}
$('mini').onclick = () => { const s = timer.current(); if (lookup(s.id)) go(`tea/${s.id}`); else { timer.stop(); refresh(); } };
addEventListener('hashchange', route);
setInterval(refresh, 100);
// إذا نزلت نسخة جديدة يفتحها لحاله، بس وأنت في الرئيسية وما فيه تايمر شغال
if ('serviceWorker' in navigator) {
  let fresh = false;
  const had = !!navigator.serviceWorker.controller;
  const swap = () => { if (fresh && !location.hash.slice(1) && !cam.open && !sheet.open && !timer.current() && !document.querySelector('input[type=search]')?.value) { fresh = false; location.reload(); } };
  navigator.serviceWorker.addEventListener('controllerchange', () => { fresh = had; swap(); });
  addEventListener('hashchange', swap);
  navigator.serviceWorker.register('sw.js').then(reg => {
    addEventListener('visibilitychange', () => { if (!document.hidden) { reg.update().catch(() => {}); swap(); } });
  }).catch(console.warn);
}
try { await reload(); route(); fillVectors().catch(console.warn); }
catch { view.replaceChildren(el('p', { class: 'empty' }, 'ما قدرت أفتح بيانات التطبيق. أغلقه وافتحه من جديد، وتأكد إنك مو في التصفح الخاص.')); }
