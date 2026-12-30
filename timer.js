// مؤقت واحد شغال: ينحسب من وقت النهاية، فما يتأخر لو نامت الصفحة أو انعاد فتحها
const KEY = 'shahi-timer';
let state = null, audio, lock, alarm;
try { state = JSON.parse(localStorage.getItem(KEY)); } catch {}

const save = () => state ? localStorage.setItem(KEY, JSON.stringify(state)) : localStorage.removeItem(KEY);
export const current = () => state;
export const left = () => !state ? 0 : (state.paused ?? state.end - Date.now());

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

function chime() {
  navigator.vibrate?.([300, 150, 300]);
  if (!audio) return;
  if (audio.state !== 'running') audio.resume().catch(() => {});
  [880, 1108, 1318].forEach((f, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * .22;
    o.frequency.value = f; o.connect(g).connect(audio.destination);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.5, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .6);
    o.start(t); o.stop(t + .65);
  });
}
const quiet = () => { clearInterval(alarm); alarm = null; };

export function start(tea) {
  quiet(); unlockAudio(); stayAwake();
  state = { id: tea.id, name: tea.name, total: tea.seconds * 1000, end: Date.now() + tea.seconds * 1000 };
  save();
}
export function pause() { state.paused = Math.max(0, left()); save(); sleepOk(); }
export function resume() { unlockAudio(); stayAwake(); state.end = Date.now() + state.paused; delete state.paused; save(); }
export function stop() { quiet(); sleepOk(); state = null; save(); }

export function tick() {
  if (state && !state.paused && left() <= 0 && !alarm) { chime(); alarm = setInterval(chime, 2000); }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state && state.paused == null) { stayAwake(); audio?.resume().catch(() => {}); }
});
