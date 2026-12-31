// قراءة الاسم المكتوب ومطابقته مع شاهيك ومع القاعدة، داخل الجهاز
import { CATALOG } from './catalog.js';
const TS = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist';

export const latin = s => String(s).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6f0).replace(/[٫,]/g, '.').trim();
export const fold = s => latin(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u0655\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ئؤء]/g, '');
// الأسماء الصينية تنكتب بأكثر من شكل: هونغ/هونج/هونق
const loose = s => fold(s).replace(/[غقگ]/g, 'ج').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const tight = s => s.replace(/ /g, '');
// كلمة "شاي" لحالها ما تميز شي، فما تدخل في المقارنة
const core = s => loose(s).split(' ').filter(w => !/^(شاي|شاهي|الشاي|tea)$/.test(w)).join(' ') || loose(s);

// الوصفة المكتوبة على العلبة: وزن وموية وحرارة ووقت. اللي ما ينقرأ يرجع null
const RANGE = String.raw`(\d+(?:\.\d+)?)(?:\s*(?:-|–|—|~|to|الى|الي|حتى)\s*(\d+(?:\.\d+)?))?\s*`;
export function parseRecipe(raw) {
  const s = fold(String(raw).replace(/½/g, '.5').replace(/[–—]/g, '-').replace(/[º˚]/g, '°')).replace(/[ \t]+/g, ' ')
    .replace(/(\d)\s?m[)|1\]](?![\p{L}\d])/gu, '$1ml')            // 200m) هي 200ml
    .replace(/(?<![\d.])(\d{1,2}|\d\.\d)9(?= ?(?:per|\/|لكل) ?\d)/g, '$1g'); // 2.59 per هي 2.5g per
  const all = (unit, flags = 'gu') => [...s.matchAll(new RegExp(String.raw`(?<![\d.])` + RANGE + unit, flags))].map(m => ({ lo: +m[1], hi: m[2] ? +m[2] : null, at: m.index, end: m.index + m[0].length }));
  const end = String.raw`(?![\p{L}])`;
  const first = (list, ok) => list.find(x => x.lo > 0 && ok(x)) ?? null;
  const net = x => /(net|wt|weight|صافي|الصافي)[^\d]{0,14}$/.test(s.slice(Math.max(0, x.at - 24), x.at)); // وزن العلبة نفسها
  // الحرارة: علامة الدرجة تنقرأ أحيانًا 0 أو o، فـ 1750F هي 175
  const deg = String.raw`\s?[°*'"o]{0,2}\s?`;
  const temps = (letter, max) => all(deg + letter + end).map(x => {
    const fix = v => v > max && v % 10 === 0 ? v / 10 : v;
    return { ...x, lo: fix(x.lo), hi: x.hi && fix(x.hi) };
  });
  const c = first(temps('(?:c|celsius|م|درجه|سيليزيوس)', 100), x => x.lo >= 40 && x.lo <= 100);
  const f = first(temps('(?:درجه )?(?:f|fahrenheit|ف|فهرنهايت)', 212), x => x.lo >= 104 && x.lo <= 212);
  const grams = first(all(String.raw`(?:g|gr|gm|gms|grams?|جم|جرام|غرام|غ|جرامات|غرامات)` + end), x => x.lo <= 50 && !net(x));
  const ml = first(all(String.raw`(?:ml|mls|milliliters?|مل|ملل|مليلتر)` + end), x => x.lo >= 30 && x.lo <= 5000);
  const oz = first(all(String.raw`(?:fl\.? ?)?(?:oz|ounces?|اونصه)` + end), x => x.lo >= 4 && x.lo <= 64 && !net(x));
  const litre = first(all(String.raw`(?:l|liters?|litres?|لتر)` + end), x => x.lo <= 5);
  const min = first(all(String.raw`(?:m|mins?|minutes?|دقيقه|دقائق|دقايق|دقاق|د)\.?` + end), x => x.lo <= 60);
  const sec = first(all(String.raw`(?:s|secs?|seconds?|ثانيه|ثواني|ثوان|ث)\.?` + end), x => x.lo >= 5 && x.lo <= 600);
  const hour = first(all(String.raw`(?:h|hrs?|hours?|ساعه|ساعات)` + end), x => x.lo <= 24);
  const clock = s.match(/(?<!\d)(\d{1,2}):([0-5]\d)\s*(?:min|دق)/);
  const out = { grams: grams?.lo ?? null, ml: null, temp: null, unit: null, seconds: null, spoons: null, ranges: [] };
  if (ml) out.ml = ml.lo; else if (oz) out.ml = Math.round(oz.lo * 29.57 / 10) * 10; else if (litre) out.ml = litre.lo * 1000;
  if (c) Object.assign(out, { temp: c.lo, unit: 'C' }); else if (f) Object.assign(out, { temp: f.lo, unit: 'F' });
  if (clock) out.seconds = +clock[1] * 60 + +clock[2];
  else if (min && sec && sec.at >= min.end && sec.at - min.end < 6) out.seconds = min.lo * 60 + sec.lo; // دقيقة و30 ثانية
  else if (min && (!sec || min.at < sec.at)) out.seconds = Math.round(min.lo * 60);
  else if (sec) out.seconds = sec.lo;
  else if (hour) out.seconds = hour.lo * 3600;
  const used = { grams, temp: c ?? f, time: clock ? null : out.seconds == null ? null : (min && (!sec || min.at < sec.at) ? min : sec ?? hour) };
  for (const [k, x] of Object.entries(used)) if (x?.hi > x?.lo) out.ranges.push([k, x.lo, x.hi]);
  out.spoons = first(all(String.raw`(?:tsp|teaspoons?|tbsp|tablespoons?|ملعقه|ملاعق)` + end), x => x.lo <= 10)?.lo ?? null;
  return out;
}

let loading;
export function loadReader() {
  return loading ??= (async () => {
    const T = (await import(`${TS}/tesseract.esm.min.js`)).default;
    const w = await T.createWorker(['ara', 'eng'], 1, { workerPath: `${TS}/worker.min.js` });
    await w.setParameters({ tessedit_pageseg_mode: '11' }); // نص متفرق مثل العلب
    return w;
  })().catch(e => { loading = null; throw e; });
}
let queue = Promise.resolve();
const inTurn = fn => { const p = queue.then(fn); queue = p.catch(() => {}); return p; }; // القارئ واحد، فالطلبات بالدور
export const readText = canvas => inTurn(async () => (await (await loadReader()).recognize(canvas)).data.text);
// سطور كاملة أول، وإذا نقص شي يقرأها كنص متفرق
export const readRecipe = canvas => inTurn(async () => {
  const w = await loadReader();
  let raw;
  try {
    await w.setParameters({ tessedit_pageseg_mode: '3' });
    raw = (await w.recognize(canvas)).data.text;
  } finally { await w.setParameters({ tessedit_pageseg_mode: '11' }); }
  const a = parseRecipe(raw);
  if (a.grams != null && a.ml != null && a.temp != null && a.seconds != null) return { ...a, raw };
  const more = (await w.recognize(canvas)).data.text, b = parseRecipe(more);
  if (a.temp == null) a.unit = b.unit;
  for (const k of ['grams', 'ml', 'temp', 'seconds', 'spoons']) if (a[k] == null && b[k] != null) {
    a[k] = b[k];
    a.ranges.push(...b.ranges.filter(r => r[0] === (k === 'seconds' ? 'time' : k)));
  }
  return { ...a, raw: raw.trim() || more };
});

// أقل فرق بين الاسم وأي جزء من النص المقروء (0 = مطابق)
function distance(name, text) {
  let prev = new Array(text.length + 1).fill(0);
  for (let i = 1; i <= name.length; i++) {
    const cur = [i];
    for (let j = 1; j <= text.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (name[i - 1] === text[j - 1] ? 0 : 1));
    prev = cur;
  }
  return Math.min(...prev);
}
function scoreName(name, words, text) {
  const n = tight(name);
  if (n.length < 2) return 0;
  if (/\p{Script=Han}/u.test(n)) return text.includes(n) ? 1 : 0;
  // الأسماء القصيرة لازم تطابق كلمات كاملة عشان ما تطلع بالصدفة
  if (n.length < 6) return ` ${words} `.includes(` ${name} `) ? 1 : 0;
  return 1 - distance(n, text) / n.length;
}

export function matchText(raw, teas) {
  const words = core(raw), text = tight(words);
  if (text.length < (/\p{Script=Han}/u.test(text) ? 2 : 3)) return [];
  const mine = teas.map(t => ({ tea: t, names: [t.name] }));
  const bases = new Set(teas.map(t => t.base).filter(Boolean));
  const all = [...mine, ...CATALOG.filter(c => !bases.has(c.id)).map(c => ({ tea: c, names: c.names }))];
  const out = [];
  for (const { tea, names } of all) {
    // شاهيك المأخوذ من القاعدة يتعرف عليه بكل أسمائه هناك
    const base = tea.base && CATALOG.find(c => c.id === tea.base);
    let best = { score: 0, len: 0 };
    for (const n of new Set([...names, ...(base?.names ?? [])].map(core))) {
      const score = scoreName(n, words, text), len = tight(n).length;
      if (score > best.score + .001 || (score > best.score - .001 && len > best.len)) best = { score, len };
    }
    if (best.score >= .66) out.push({ tea, ...best, generic: tea.generic ?? base?.generic ?? false });
  }
  // المحدد (دا هونغ باو) قبل العام (أولونغ)، وشاهيك قبل القاعدة
  const rankOf = r => r.score + (r.generic ? -.2 : 0) + (r.tea.builtin ? 0 : .03) + Math.min(r.len, 20) * .002;
  return out.sort((a, b) => rankOf(b) - rankOf(a));
}
export function sureText(r, min = .85) {
  const [a, ...rest] = r;
  if (!a || a.generic || a.score < min) return false;
  return !rest.some(b => !b.generic && b.score > a.score - .1 && !(a.tea.builtin !== true && b.tea.builtin));
}
