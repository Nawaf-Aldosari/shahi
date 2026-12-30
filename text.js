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

let loading;
export function loadReader() {
  return loading ??= (async () => {
    const T = (await import(`${TS}/tesseract.esm.min.js`)).default;
    const w = await T.createWorker(['ara', 'eng'], 1, { workerPath: `${TS}/worker.min.js` });
    await w.setParameters({ tessedit_pageseg_mode: '11' }); // نص متفرق مثل العلب
    return w;
  })().catch(e => { loading = null; throw e; });
}
export async function readText(canvas) {
  const w = await loadReader();
  return (await w.recognize(canvas)).data.text;
}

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
  const words = loose(raw), text = tight(words);
  if (text.length < 3) return [];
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
