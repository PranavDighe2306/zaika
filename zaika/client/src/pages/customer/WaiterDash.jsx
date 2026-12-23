import { useEffect, useRef, useState } from 'react';

const W = 300;
const H = 400;
const LANES = [50, 150, 250];
const PLAYER_Y = 330;
const SNACKS = ['🥟', '🍨', '🥭', '🍪'];

/** What appears next: mostly snacks, some dangers, and now and then a reward. */
function nextThing() {
  const r = Math.random();
  const lane = Math.floor(Math.random() * 3);
  if (r < 0.06) return { lane, kind: 'board', icon: '🛹' };
  if (r < 0.13) return { lane, kind: 'star', icon: '⭐' };
  if (r < 0.34) return { lane, kind: 'danger', icon: '🪑' };
  if (r < 0.46) return { lane, kind: 'danger', icon: '👾', monster: true };
  return { lane, kind: 'snack', icon: SNACKS[Math.floor(Math.random() * SNACKS.length)] };
}

/** Three-lane runner: the waiter chases a runaway curry, grabs snacks and dodges chairs and monsters. */
export default function WaiterDash() {
  const canvas = useRef(null);
  const lane = useRef(1);
  const touchX = useRef(null);
  const [running, setRunning] = useState(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [over, setOver] = useState(false);

  const move = (step) => { lane.current = Math.min(2, Math.max(0, lane.current + step)); };

  useEffect(() => {
    const c = canvas.current.getContext('2d');
    let things = [];
    let points = 0;
    let time = 0;
    let wait = 0;
    let ride = 0; // seconds of skateboard left: nothing can trip the waiter
    let x = LANES[lane.current];
    let last = null;
    let frame;

    const emoji = (icon, ex, ey, size = 40) => { c.font = `${size}px sans-serif`; c.fillText(icon, ex, ey); };
    function draw() {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#f3e6d0';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#d9c3a0';
      for (const edge of [100, 200]) for (let y = (time * 200) % 50 - 50; y < H; y += 50) c.fillRect(edge - 2, y, 4, 24);
      things.forEach((t) => emoji(t.icon, LANES[t.lane], t.y));
      emoji('🍛', 150 + Math.sin(time * 2) * 100, 36);
      emoji('🤵', x, PLAYER_Y, 52);
      if (ride > 0) {
        emoji('🛹', x, PLAYER_Y + 36, 34);
        c.font = 'bold 14px sans-serif';
        c.fillStyle = '#5a3a1a';
        c.fillText(`Skateboard ${Math.ceil(ride)}s`, W / 2, H - 14);
      }
      c.fillStyle = '#c2410c';
      c.fillRect(8, 8, 116, 40);
      c.fillStyle = '#ffffff';
      c.font = 'bold 22px sans-serif';
      c.fillText(`Score ${points}`, 66, 29);
    }

    function tick(now) {
      const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.05);
      last = now;
      time += dt;
      wait -= dt;
      ride = Math.max(0, ride - dt);
      const speed = 160 + Math.min(time * 6, 220);
      if (wait <= 0) {
        things.push({ ...nextThing(), y: 60 });
        wait = 150 / speed;
      }
      x += (LANES[lane.current] - x) * Math.min(dt * 18, 1);
      for (const t of things) {
        t.y += speed * dt * (t.monster ? 1.3 : 1);
        // A monster runs faster and hops one lane, early enough to be dodged.
        if (t.monster && !t.hopped && t.y > 140) {
          t.hopped = true;
          t.lane = t.lane === 1 ? (Math.random() < 0.5 ? 0 : 2) : 1;
        }
        if (!t.done && t.lane === lane.current && Math.abs(t.y - PLAYER_Y) < 30) {
          if (t.kind === 'danger' && ride <= 0) {
            draw();
            c.fillStyle = 'rgba(30, 20, 10, 0.78)';
            c.fillRect(0, 0, W, H);
            c.fillStyle = '#ffffff';
            c.font = 'bold 40px sans-serif';
            c.fillText('GAME OVER', W / 2, H / 2 - 30);
            c.font = 'bold 26px sans-serif';
            c.fillStyle = '#ffd166';
            c.fillText(`Score: ${points}`, W / 2, H / 2 + 20);
            setBest((b) => Math.max(b, points));
            setOver(true);
            setRunning(false);
            return;
          }
          t.done = true;
          if (t.kind === 'board') ride = 6;
          if (t.kind !== 'danger') {
            points += t.kind === 'star' ? 5 : 1;
            setScore(points);
          }
        }
      }
      things = things.filter((t) => !t.done && t.y < H + 30);
      draw();
      frame = requestAnimationFrame(tick);
    }

    if (running) frame = requestAnimationFrame(tick);
    else if (!over) draw();
    return () => cancelAnimationFrame(frame);
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!running) return undefined;
    const key = (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      move(e.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [running]);

  function start() { lane.current = 1; setScore(0); setOver(false); setRunning(true); }

  return (
    <section className="card-light mt-3 p-4" aria-labelledby="dash-title">
      <h2 id="dash-title" className="font-display text-xl font-bold text-ink">Waiter Dash</h2>
      <p className="text-sm text-ink-soft" aria-live="polite">
        {over ? `Game over! Score: ${score}. Best: ${best}.` : `Dodge chairs and monsters. Score: ${score}`}
      </p>
      <p className="text-xs text-ink-soft">⭐ is 5 points. 🛹 lets you smash through for 6 seconds.</p>
      <canvas ref={canvas} width={W} height={H} className="mx-auto mt-3 w-full max-w-xs touch-none rounded-xl" aria-label="Waiter Dash game area"
        onPointerDown={(e) => { touchX.current = e.clientX; }}
        onPointerUp={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const swipe = e.clientX - touchX.current;
          // A swipe moves that way; a tap moves towards the side that was tapped.
          move(Math.abs(swipe) > 20 ? Math.sign(swipe) : e.clientX < box.left + box.width / 2 ? -1 : 1);
        }} />
      {running ? (
        <div className="mt-3 flex gap-2">
          <button type="button" className="btn btn-ghost-light flex-1" onClick={() => move(-1)}>← Left</button>
          <button type="button" className="btn btn-ghost-light flex-1" onClick={() => move(1)}>Right →</button>
        </div>
      ) : (
        <button type="button" className="btn btn-primary mt-3 w-full" onClick={start}>{over ? 'Play again' : 'Start'}</button>
      )}
    </section>
  );
}
