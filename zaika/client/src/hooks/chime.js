// Short two-note alert for staff and kitchen screens.
// Browsers only allow sound after the person has tapped or typed on the page, so audio is unlocked on first interaction.
let ctx = null;
let lastPlayed = 0;
let speechReady = false;

function unlock() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  ctx ??= new AudioCtx();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  // Some phones only speak later if the first speech request came from a tap.
  if (!speechReady && window.speechSynthesis) {
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(''));
    speechReady = true;
  }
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

/** Chime, then read each message aloud. Silent until the page has been tapped. */
export function announce(messages) {
  if (!messages.length || !ctx || ctx.state !== 'running') return;
  playChime();
  if (!window.speechSynthesis) return;
  setTimeout(() => messages.forEach((text) => {
    const words = new SpeechSynthesisUtterance(text.replace(/\s*\(#\d+\)/, ''));
    words.lang = 'en-IN';
    window.speechSynthesis.speak(words);
  }), 700);
}
