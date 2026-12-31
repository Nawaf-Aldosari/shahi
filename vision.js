// التعرف على العلبة: كله داخل الجهاز، الصور ما تنرسل لأي مكان.
// المكتبات والنموذج تنحمل مرة وحدة وتنحفظ (sw.js).
// لا ترفع نسخة tasks-vision: نسخة 1.5.0 فيها إرسال سجلات استخدام لـGoogle، وهذي ما فيها.
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_embedder/mobilenet_v3_small/float32/1/mobilenet_v3_small.tflite';
const ZX = 'https://cdn.jsdelivr.net/npm/zxing-wasm@3.1.9/dist/iife/reader/index.js';

// عتبات الثقة: عدّلها هنا إذا صار يفتح الغلط (ارفعها) أو ما يتعرف (نزّلها)
export const LIMITS = { sure: 0.80, margin: 0.05 };

const lazy = fn => { let p; return () => p ??= fn().catch(e => { p = null; throw e; }); };

export const loadEmbedder = lazy(async () => {
  const { FilesetResolver, ImageEmbedder } = await import(`${MP}/vision_bundle.mjs`);
  const files = await FilesetResolver.forVisionTasks(`${MP}/wasm`);
  return ImageEmbedder.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' }, runningMode: 'IMAGE', l2Normalize: true
  });
});

export const loadBarcode = lazy(() => new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = ZX; s.crossOrigin = 'anonymous';
  s.onload = () => ok(window.ZXingWASM);
  s.onerror = () => { s.remove(); no(new Error('barcode library')); };
  document.head.append(s);
}));

// يقص المربع الأوسط من فيديو أو صورة
export function square(src, size) {
  const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
  const side = Math.min(w, h), c = document.createElement('canvas');
  c.width = c.height = Math.min(size, side);
  c.getContext('2d', { willReadFrequently: true }).drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, c.width, c.height);
  return c;
}

// الصورة كاملة بدون قص
export function whole(src, size) {
  const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height, k = Math.min(1, size / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c;
}

// توزيع الألوان: يفرّق بين علب نفس الشركة إذا اختلف لونها
function colors(canvas) {
  const n = 48, data = square(canvas, n).getContext('2d').getImageData(0, 0, Math.min(n, canvas.width), Math.min(n, canvas.height)).data;
  const hist = new Float32Array(28);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    if (max < .15 || d / max < .22) { hist[24 + Math.min(3, Math.floor(max * 4))]++; continue; }
    const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 2;
    const lo = Math.floor(h), f = h - lo, row = max > .55 ? 12 : 0; // نوزع بين خانتين عشان فرق الإضاءة
    hist[row + lo % 12] += 1 - f; hist[row + (lo + 1) % 12] += f;
  }
  const total = data.length / 4;
  return hist.map(v => v / total);
}

export async function describe(canvas) {
  const em = await loadEmbedder();
  const vec = Float32Array.from(em.embed(canvas).embeddings[0].floatEmbedding);
  return { vec, hist: colors(canvas) };
}

export function similarity(a, b) {
  let dot = 0, inter = 0;
  for (let i = 0; i < a.vec.length; i++) dot += a.vec[i] * b.vec[i];
  for (let i = 0; i < a.hist.length; i++) inter += Math.min(a.hist[i], b.hist[i]);
  return .75 * dot + .25 * inter;
}

// يرتب الشاهي من الأقرب للأبعد (أفضل صورة لكل شاهي)
export function rank(q, teas) {
  return teas.map(tea => ({
    tea, score: Math.max(-1, ...tea.photos.filter(p => p.vec).map(p => similarity(q, p)))
  })).filter(r => r.score > -1).sort((a, b) => b.score - a.score);
}

export const isSure = r => !!r[0] && r[0].score >= LIMITS.sure && (!r[1] || r[0].score - r[1].score >= LIMITS.margin);

export async function readCode(canvas) {
  const zx = await loadBarcode();
  const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  const found = await zx.readBarcodes(data, { formats: ['AllRetail', 'Code128', 'QRCode', 'DataMatrix'], tryHarder: true, maxNumberOfSymbols: 1 });
  return found.find(f => f.text)?.text ?? null;
}

export function loadImage(src) {
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('image')); i.src = src; });
}
