import * as db from './db.js';
import * as vision from './vision.js';
import * as timer from './timer.js';
import * as text from './text.js';
import { CATALOG } from './catalog.js';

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
const summary = t => [t.grams != null && `${t.grams} جم`, t.temp != null && `${t.temp}°`, t.seconds && clock(t.seconds * 1000)].filter(Boolean).join(' · ') || typeOf(t).name;
const row = (t, onclick) => el('li', {}, el('button', { class: 'row', onclick }, thumb(t), el('span', {}, el('b', {}, t.name), el('small', {}, summary(t)))));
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
    list.replaceChildren(...[
      mine.length ? el('h2', {}, 'شاهيك') : null, mine.length ? rows(mine) : null,
      rest.length ? el('h2', {}, 'مو عندك، بس أعرف قيمه المقترحة') : null, rest.length ? rows(rest) : null,
      !words.length && !mine.length ? el('div', { class: 'empty' }, el('b', {}, 'أضف أول شاهي عندك'), el('p', {}, 'صوّره أو اكتب اسمه، وإذا كان معروف أعبي لك الحرارة والوقت المقترح.'),
        el('button', { style: 'margin-top:20px', onclick: () => newTea() }, 'إضافة شاهي')) : null,
      words.length && !mine.length && !rest.length ? el('div', { class: 'empty' }, el('p', {}, `ما لقيت شاهي باسم «${q.value.trim()}»`),
        el('button', { class: 'quiet', onclick: () => newTea({ name: q.value.trim() }) }, 'أضفه')) : null].filter(Boolean));
  }
  fill();
  const icon = el('span', { style: 'display:contents' });
  icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  show(
    el('div', { class: 'bar' }, el('h1', {}, 'شاهي'), el('button', { class: 'quiet', onclick: () => newTea() }, 'إضافة شاهي')),
    el('button', { class: 'scan primary', onclick: recognise }, icon, 'صوّر الشاهي'),
    q, list,
    el('h2', {}, 'النسخة الاحتياطية'),
    el('p', { class: 'soft' }, 'بياناتك محفوظة في هذا الجهاز فقط. احفظ نسخة كل فترة.'),
    el('div', { class: 'bar' },
      teas.length ? el('button', { class: 'quiet', onclick: exportAll }, 'حفظ نسخة') : null,
      el('label', { class: 'quiet filepick' }, 'استرجاع نسخة', el('input', { type: 'file', accept: '.json,application/json', onchange: importAll }))));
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
  const btns = el('div', { class: 'two' });
  let mode;
  const act = fn => () => { fn(); mode = null; refresh(); };
  paint = () => {
    const mine = timer.current()?.id === id, ms = mine ? timer.left() : (t.seconds ?? 0) * 1000;
    const total = mine ? timer.current().total : ms, p = mine && total ? Math.min(1, 1 - ms / total) : 0;
    const now = !t.seconds && !mine ? 'none' : !mine ? 'idle' : ms <= 0 ? 'done' : timer.current().paused != null ? 'paused' : 'run';
    box.querySelector('.time').textContent = clock(ms);
    box.querySelector('.prog').setAttribute('stroke-dasharray', `${p * 100} 200`);
    box.querySelector('.tea').style.setProperty('--steep', `${Math.round(p * 100)}%`);
    box.querySelector('.state').textContent = { none: 'ما حطيت وقت لهذا الشاهي', idle: '', run: 'ينقع الحين، خل الشاشة مفتوحة', paused: 'موقف مؤقتًا', done: ms < -60000 ? `جاهز من ${Math.floor(-ms / 60000)} دقيقة` : 'الشاهي جاهز' }[now];
    box.classList.toggle('done', now === 'done');
    if (now === mode) return;
    mode = now;
    const b = (label, fn, cls) => el('button', { class: cls ?? '', onclick: act(fn) }, label);
    btns.className = now === 'run' || now === 'paused' ? 'two' : '';
    btns.replaceChildren(...{
      none: [], idle: [b('ابدأ', () => { if (!timer.current() || timer.left() <= 0 || confirm(`تايمر «${timer.current().name}» شغال. توقفه وتبدأ هذا؟`)) timer.start(t); }, 'primary wide')],
      run: [b('إيقاف مؤقت', timer.pause), b('إلغاء', timer.stop)],
      paused: [b('كمّل', timer.resume, 'primary'), b('إلغاء', timer.stop)],
      done: [b('تمام', timer.stop, 'primary wide')]
    }[now]);
  };
  show(
    el('div', { class: 'bar' }, el('button', { class: 'quiet', onclick: () => go('') }, 'رجوع'), t.builtin ? null : el('button', { class: 'quiet', onclick: () => go(`edit/${id}`) }, 'تعديل')),
    shot ? el('div', { class: 'found' }, { code: 'تعرفت عليه من الباركود', shape: 'تعرفت عليه من شكله', text: 'تعرفت عليه من الاسم المكتوب' }[shot.how],
      el('button', { class: 'quiet', onclick: () => choose(shot) }, 'مو هذا؟')) : null,
    el('h1', {}, t.name), el('p', { class: 'soft' }, typeOf(t).name),
    el('dl', { class: 'facts' }, fact('الشاهي', t.grams, 'جم'), fact('الموية', t.ml, 'مل'), fact('الحرارة', t.temp, '°م')),
    box, btns,
    t.notes ? el('h2', {}, t.builtin ? 'عن الشاهي' : 'ملاحظات') : null, t.notes ? el('p', { class: 'notes' }, t.notes) : null,
    t.builtin ? el('p', { class: 'soft', style: 'margin:16px 0 12px' }, 'القيم مقترحة وعامة. إذا على العلبة تعليمات فهي أولى.') : null,
    t.builtin ? el('button', { class: 'wide', onclick: adopt }, 'أضفه لشاهيك وعدّل القيم') : null);
  paint();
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
    if (p.temp && !temp.value) temp.value = p.temp;
    if (p.seconds && !min.value && !sec.value) { min.value = Math.floor(p.seconds / 60); sec.value = p.seconds % 60; }
  } }, el('option', { value: '' }, 'اختر النوع'), Object.entries(TYPES).map(([k, v]) => el('option', { value: k }, v.name)));
  type.value = d.type ?? '';
  const [gL, grams] = f('وزن الشاهي (جم)', n(d.grams)), [mL, ml] = f('الموية (مل)', n(d.ml ?? (t ? '' : 200))), [tL, temp] = f('الحرارة (°م)', n(d.temp));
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
    if (!temp.value) temp.value = c.temp;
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
    if (v[2] > 100) { temp.focus(); return toast('الحرارة ما تتعدى 100'); }
    const seconds = Math.round((v[3] ?? 0) * 60 + (v[4] ?? 0));
    if (seconds > 86400) { min.focus(); return toast('الوقت طويل، أقصى شي 24 ساعة'); }
    busy = true;
    const rec = { id: t?.id ?? uid(), name: name.value.trim(), type: type.value || 'other', grams: v[0], ml: v[1], temp: v[2], seconds: seconds || null, notes: notes.value.trim(), photos, codes, base };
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
      el('div', {}, nameL, hint), el('label', { class: 'f' }, 'النوع', type), el('p', { class: 'soft' }, 'اختيار النوع يعبي الحرارة والوقت بقيم مبدئية، عدّلها على ذوقك.'),
      el('div', { class: 'two' }, gL, mL), tL, el('div', {}, el('b', {}, 'وقت النقع'), el('div', { class: 'two' }, minL, secL)),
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
  $('cam-title').textContent = { find: 'صوّر الاسم أو العلبة أو الورق', photo: 'صوّر العلبة أو الورق', code: 'وجّه الكاميرا على الباركود' }[mode];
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
  say({ find: 'قرّب من الاسم المكتوب، أو خلّ العلبة أو الورق يعبي المربع', photo: 'خلّ العلبة أو الورق يعبي المربع', code: 'قرّب الباركود لين يوضح' }[mode]);
  if (mode !== 'photo') scan(run);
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
    notes: String(t.notes ?? '').slice(0, 4000), codes: (t.codes ?? []).map(String), base: CATALOG.some(c => c.id === t.base) ? t.base : null,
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
  route(); toast(`رجعت ${list.length} شاهي`);
  fillVectors().catch(() => {});
}

// ---------- التشغيل ----------
function route() {
  paint = null;
  const [page, id] = location.hash.slice(1).split('/');
  if (page === 'tea') teaPage(id); else if (page === 'edit') form(id); else if (page === 'new') form(); else home();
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
setInterval(refresh, 250);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);
try { await reload(); route(); fillVectors().catch(console.warn); }
catch { view.replaceChildren(el('p', { class: 'empty' }, 'ما قدرت أفتح بيانات التطبيق. أغلقه وافتحه من جديد، وتأكد إنك مو في التصفح الخاص.')); }
