// Short two-note alert for staff and kitchen screens.
// Browsers only allow sound after the person has tapped or typed on the page, so audio is unlocked on first interaction.
let ctx = null;
let lastPlayed = 0;

function unlock() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  ctx ??= new AudioCtx();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}

window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);

export function playChime() {
  if (!ctx || ctx.state !== 'running' || Date.now() - lastPlayed < 1000) return;
  lastPlayed = Date.now();
  [880, 1175].forEach((frequency, i) => {
    const start = ctx.currentTime + i * 0.22;
    const tone = ctx.createOscillator();
    const volume = ctx.createGain();
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0.5, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
    tone.connect(volume).connect(ctx.destination);
    tone.start(start);
    tone.stop(start + 0.4);
  });
}
