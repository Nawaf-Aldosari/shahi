// مؤقت واحد شغال: ينحسب من وقت النهاية، فما يتأخر لو نامت الصفحة أو انعاد فتحها
const KEY = 'shahi-timer';
let state = null, audio, lock, alarm;
try { state = JSON.parse(localStorage.getItem(KEY)); } catch {}

const save = () => state ? localStorage.setItem(KEY, JSON.stringify(state)) : localStorage.removeItem(KEY);
export const current = () => state;
export const left = () => !state ? 0 : (state.paused ?? Math.min(state.total, state.end - Date.now()));
// العد التنازلي قبل البداية: 3، 2، 1، ثم 0 إذا بدأ
const LEAD = 3000;
export const countdown = () => !state || state.paused != null ? 0 : Math.max(0, Math.ceil((state.end - state.total - Date.now()) / 1000));

function unlockAudio() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // يرن حتى لو الجوال صامت (آيفون)
    audio ??= new AudioContext();
    audio.resume();
  } catch {}
}
async function stayAwake() {
  try { if (!lock || lock.released) lock = await navigator.wakeLock.request('screen'); } catch {}
}
function sleepOk() { lock?.release().catch(() => {}); lock = null; }

function play(notes, gap, length) {
  if (!audio) return;
  if (audio.state !== 'running') audio.resume().catch(() => {});
  notes.forEach((f, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * gap;
    o.frequency.value = f; o.connect(g).connect(audio.destination);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.5, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + length);
    o.start(t); o.stop(t + length + .05);
  });
}
// صوت النهاية: ثلاث نغمات تتكرر لين توقفه
function chime() { navigator.vibrate?.([300, 150, 300]); play([880, 1108, 1318], .22, .6); }
// صوت البداية: نغمة وحدة طويلة، صب الموية الحين
function pour() { navigator.vibrate?.(200); play([660], 0, 1); }
const quiet = () => { clearInterval(alarm); alarm = null; };

export function start(tea) {
  quiet(); unlockAudio(); stayAwake();
  state = { id: tea.id, name: tea.name, total: tea.seconds * 1000, end: Date.now() + LEAD + tea.seconds * 1000 };
  save();
}
export function pause() { state.paused = Math.max(0, left()); save(); sleepOk(); }
export function resume() { unlockAudio(); stayAwake(); state.end = Date.now() + state.paused; delete state.paused; save(); }
export function stop() { quiet(); sleepOk(); state = null; save(); }

let done = () => {};
export const onDone = fn => { done = fn; };
export function tick() {
  if (state && !state.poured && state.paused == null && !countdown()) {
    // ما يرن متأخر لو كانت الصفحة نايمة وقت البداية
    if (Date.now() - (state.end - state.total) < 1500) pour();
    state.poured = true; save();
  }
  if (state && !state.paused && left() <= 0 && !alarm) {
    chime(); alarm = setInterval(chime, 2000);
    if (!state.told) { state.told = true; save(); done(state); }
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state && state.paused == null) { stayAwake(); audio?.resume().catch(() => {}); }
});
