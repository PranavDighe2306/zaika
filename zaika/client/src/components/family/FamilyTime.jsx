import { useState } from 'react';

const COLORS = [['#e23b2e', '#8f170f'], ['#1f9d4c', '#0d5a29'], ['#f2b705', '#94690a'], ['#1b7fd1', '#0b4677']];
const GAMES = { ludo: '🎲 Ludo', snakes: '🐍 Snakes & Ladders', dots: '🔲 Dots & Boxes' };
const PIPS = ['', '4', '0 8', '0 4 8', '0 2 6 8', '0 2 4 6 8', '0 2 3 5 6 8'];
const d6 = () => 1 + Math.floor(Math.random() * 6);
const WOOD = 'rounded-2xl border-8 border-[#7a4a22] bg-[#fdf6e3] shadow-[inset_0_0_12px_rgba(0,0,0,.35),0_12px_24px_-8px_rgba(0,0,0,.6)] w-full';

function Die({ value, color, onRoll, disabled }) {
  return (
    <button type="button" onClick={onRoll} disabled={disabled} aria-label={`Roll dice, last ${value}`}
      className="grid h-20 w-20 grid-cols-3 gap-1 rounded-2xl border-4 bg-gradient-to-br from-white to-gray-300 p-2 shadow-[0_6px_0_rgba(0,0,0,.4)] active:translate-y-1 disabled:opacity-60" style={{ borderColor: color }}>
      {Array.from({ length: 9 }, (_, i) => <span key={i} className={PIPS[value].split(' ').includes(String(i)) ? 'rounded-full bg-gray-900' : ''} />)}
    </button>
  );
}

/** A raised playing piece. */
const Piece = ({ x, y, c, r, ...rest }) => (
  <g {...rest}>
    <ellipse cx={x} cy={y + r * 0.7} rx={r} ry={r * 0.45} fill="rgba(0,0,0,.35)" />
    <circle cx={x} cy={y} r={r} fill={COLORS[c][1]} />
    <circle cx={x} cy={y - r * 0.25} r={r * 0.8} fill={COLORS[c][0]} stroke="#fff" strokeWidth={r * 0.12} />
    <circle cx={x - r * 0.25} cy={y - r * 0.5} r={r * 0.2} fill="#fff" opacity=".8" />
  </g>
);

const LADDERS = { 4: 25, 13: 46, 33: 49, 42: 63, 50: 69, 62: 81, 74: 92 };
const SNAKES = { 27: 5, 40: 3, 43: 18, 54: 31, 66: 45, 76: 58, 89: 53, 99: 41 };
const at = (n) => { const row = Math.floor((n - 1) / 10); const col = (n - 1) % 10; return [(row % 2 ? 9 - col : col) * 100 + 50, (9 - row) * 100 + 50]; };

function Snakes({ players, add, win, say }) {
  const [pos, setPos] = useState(players.map(() => 0));
  const [turn, setTurn] = useState(0);
  const [die, setDie] = useState(1);

  function roll() {
    const d = d6();
    setDie(d);
    let to = pos[turn] + d > 100 ? pos[turn] : pos[turn] + d;
    let note = `${players[turn].name} rolled ${d}.`;
    if (LADDERS[to]) { to = LADDERS[to]; note += ' Up the ladder! +10'; add(turn, 10); }
    else if (SNAKES[to]) { to = SNAKES[to]; note += ' Oh no, a snake!'; }
    setPos(pos.map((p, i) => (i === turn ? to : p)));
    say(note);
    if (to === 100) win(turn);
    else if (d !== 6) setTurn((turn + 1) % players.length);
  }

  return (
    <>
      <svg viewBox="0 0 1000 1000" className={WOOD} role="img" aria-label="Snakes and ladders board">
        {Array.from({ length: 100 }, (_, i) => {
          const [x, y] = at(i + 1);
          return (
            <g key={i}>
              <rect x={x - 50} y={y - 50} width="100" height="100" fill={['#ffe08a', '#a8dcf0', '#ffb3a7', '#bfe6a8', '#e3c4f0'][i % 5]} />
              <text x={x - 42} y={y - 22} fontSize="26" fontWeight="700" fill="#4a2c14">{i + 1}</text>
            </g>
          );
        })}
        {Object.entries(LADDERS).map(([a, b]) => {
          const [x1, y1] = at(+a); const [x2, y2] = at(b);
          return (
            <g key={a} stroke="#8a5a2b" strokeWidth="11" strokeLinecap="round">
              <line x1={x1 - 22} y1={y1} x2={x2 - 22} y2={y2} /><line x1={x1 + 22} y1={y1} x2={x2 + 22} y2={y2} />
              {[1, 2, 3, 4, 5, 6].map((k) => { const x = x1 + ((x2 - x1) * k) / 7; const y = y1 + ((y2 - y1) * k) / 7; return <line key={k} x1={x - 22} y1={y} x2={x + 22} y2={y} strokeWidth="7" />; })}
            </g>
          );
        })}
        {Object.entries(SNAKES).map(([a, b], i) => {
          const [x1, y1] = at(+a); const [x2, y2] = at(b);
          const path = `M${x1} ${y1} C${x1 + 140} ${y1 + (y2 - y1) / 3}, ${x2 - 140} ${y1 + ((y2 - y1) * 2) / 3}, ${x2} ${y2}`;
          const c = COLORS[i % 4];
          return (
            <g key={a} fill="none" strokeLinecap="round">
              <path d={path} stroke={c[1]} strokeWidth="30" /><path d={path} stroke={c[0]} strokeWidth="20" /><path d={path} stroke="#fff" strokeWidth="7" strokeDasharray="4 26" opacity=".7" />
              <circle cx={x1} cy={y1} r="27" fill={c[0]} stroke={c[1]} strokeWidth="6" />
              {[-10, 10].map((dx) => <circle key={dx} cx={x1 + dx} cy={y1 - 7} r="6" fill="#111" stroke="#fff" strokeWidth="3" />)}
            </g>
          );
        })}
        {pos.map((p, i) => { const [x, y] = p ? at(p) : [50, 950]; return <Piece key={i} x={x + (i % 2) * 34 - 17} y={y + (i > 1 ? 18 : -6)} c={i} r={22} />; })}
      </svg>
      <Turn player={players[turn]} c={turn}><Die value={die} color={COLORS[turn][0]} onRoll={roll} /></Turn>
    </>
  );
}

const turnCell = ([x, y], k) => (k ? turnCell([14 - y, x], k - 1) : [x, y]);
const ARM = [[1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0], [7, 0], [8, 0]];
const TRACK = [0, 1, 2, 3].flatMap((k) => ARM.map((c) => turnCell(c, k)));
const YARD = [[1.5, 1.5], [3.5, 1.5], [1.5, 3.5], [3.5, 3.5]];
const DONE = 56;

function Ludo({ players, seats, pieces, add, win, say }) {
  const [pos, setPos] = useState(players.map(() => Array(pieces).fill(-1)));
  const [turn, setTurn] = useState(0);
  const [die, setDie] = useState(1);
  const [rolled, setRolled] = useState(false);
  const legal = (p, d) => (p < 0 ? d === 6 : p + d <= DONE);
  const trackIndex = (i, p) => (13 * seats[i] + p) % 52;
  const next = () => setTurn((t) => (t + 1) % players.length);

  function move(j, d) {
    const board = pos.map((a) => [...a]);
    const p = board[turn][j] < 0 ? 0 : board[turn][j] + d;
    board[turn][j] = p;
    let again = d === 6;
    if (p <= 50 && trackIndex(turn, p) % 13 !== 0 && trackIndex(turn, p) % 13 !== 8) {
      board.forEach((a, i) => a.forEach((q, k) => {
        if (i !== turn && q >= 0 && q <= 50 && trackIndex(i, q) === trackIndex(turn, p)) {
          board[i][k] = -1; again = true; add(turn, 20); say(`${players[turn].name} captured a piece! +20`);
        }
      }));
    }
    if (p === DONE) { again = true; add(turn, 30); say(`${players[turn].name} brought a piece home! +30`); }
    setPos(board);
    setRolled(false);
    if (board[turn].every((q) => q === DONE)) win(turn);
    else if (!again) next();
  }

  function roll() {
    const d = d6();
    setDie(d);
    const can = pos[turn].map((p, j) => (legal(p, d) ? j : -1)).filter((j) => j >= 0);
    say(`${players[turn].name} rolled ${d}.${can.length ? '' : d === 6 ? ' No move, roll again.' : ' No move.'}`);
    if (!can.length) { if (d !== 6) next(); return; }
    if (can.every((j) => pos[turn][j] === pos[turn][can[0]])) move(can[0], d);
    else setRolled(true);
  }

  const place = (i, j) => {
    const p = pos[i][j];
    if (p < 0) return turnCell(YARD[j], seats[i]);
    if (p === DONE) return turnCell([6, 7], seats[i]);
    return p > 50 ? turnCell([p - 50, 7], seats[i]) : TRACK[trackIndex(i, p)];
  };

  return (
    <>
      <svg viewBox="0 0 15 15" className={WOOD} aria-label="Ludo board">
        {[0, 1, 2, 3].map((k) => {
          const [x, y] = [[0, 0], [9, 0], [9, 9], [0, 9]][k];
          return (
            <g key={k}>
              <rect x={x} y={y} width="6" height="6" fill={COLORS[k][0]} /><rect x={x + 1} y={y + 1} width="4" height="4" rx=".5" fill="#fdf6e3" />
              {YARD.map((c) => { const [cx, cy] = turnCell(c, k); return <circle key={String(c)} cx={cx + 0.5} cy={cy + 0.5} r=".55" fill={COLORS[k][0]} opacity=".35" />; })}
              <path d={['M6 6L7.5 7.5L6 9z', 'M6 6L9 6L7.5 7.5z', 'M9 6L9 9L7.5 7.5z', 'M6 9L7.5 7.5L9 9z'][k]} fill={COLORS[k][0]} />
            </g>
          );
        })}
        {TRACK.map(([x, y], i) => (
          <g key={i}>
            <rect x={x} y={y} width="1" height="1" fill={i % 13 === 0 ? COLORS[i / 13][0] : '#fff'} stroke="#7a4a22" strokeWidth=".04" />
            {i % 13 === 8 && <text x={x + 0.5} y={y + 0.8} fontSize=".8" textAnchor="middle" fill="#999">★</text>}
          </g>
        ))}
        {[0, 1, 2, 3].flatMap((k) => [1, 2, 3, 4, 5].map((n) => { const [x, y] = turnCell([n, 7], k); return <rect key={`${k}-${n}`} x={x} y={y} width="1" height="1" fill={COLORS[k][0]} stroke="#7a4a22" strokeWidth=".04" />; }))}
        {pos.flatMap((a, i) => a.map((p, j) => {
          const [x, y] = place(i, j);
          const can = rolled && i === turn && legal(p, die);
          return (
            <g key={`${i}-${j}`} {...(can ? { role: 'button', tabIndex: 0, 'aria-label': `Move piece ${j + 1}`, onClick: () => move(j, die), onKeyDown: (e) => e.key === 'Enter' && move(j, die), style: { cursor: 'pointer' } } : {})}>
              <Piece x={x + 0.5 + (p >= 0 ? i * 0.1 - 0.15 : 0)} y={y + 0.5 - (p >= 0 ? j * 0.08 : 0)} c={seats[i]} r={0.36} />
              {can && <circle cx={x + 0.5} cy={y + 0.5} r=".65" fill="transparent" stroke="#111" strokeWidth=".1" strokeDasharray=".2 .15" />}
            </g>
          );
        }))}
      </svg>
      <Turn player={players[turn]} c={seats[turn]} hint={rolled ? 'Tap a marked piece.' : ''}><Die value={die} color={COLORS[seats[turn]][0]} onRoll={roll} disabled={rolled} /></Turn>
    </>
  );
}

function Dots({ players, add, win, say }) {
  const [lines, setLines] = useState({});
  const [boxes, setBoxes] = useState({});
  const [turn, setTurn] = useState(0);
  const sides = (r, c) => [`h${r},${c}`, `h${r + 1},${c}`, `v${r},${c}`, `v${r},${c + 1}`];

  function draw(id) {
    if (lines[id]) return;
    const drawn = { ...lines, [id]: true };
    const owned = { ...boxes };
    let made = 0;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      if (!owned[`${r}${c}`] && sides(r, c).every((s) => drawn[s]) && sides(r, c).includes(id)) { owned[`${r}${c}`] = turn + 1; made++; }
    }
    setLines(drawn);
    setBoxes(owned);
    if (made) { add(turn, made * 10); say(`${players[turn].name} closed a box! +${made * 10}`); } else setTurn((turn + 1) % players.length);
    if (Object.keys(owned).length === 16) {
      const tally = players.map((_, i) => Object.values(owned).filter((o) => o === i + 1).length);
      win(tally.indexOf(Math.max(...tally)));
    }
  }

  const edge = (id, x1, y1, x2, y2) => (
    <g key={id} role="button" tabIndex={0} aria-label={`Line ${id}`} onClick={() => draw(id)} onKeyDown={(e) => e.key === 'Enter' && draw(id)} style={{ cursor: 'pointer' }}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={lines[id] ? '#5a3412' : '#e4d3b0'} strokeWidth="9" strokeLinecap="round" />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth="34" />
    </g>
  );

  return (
    <>
      <svg viewBox="-30 -30 460 460" className={WOOD} aria-label="Dots and boxes board">
        {Object.entries(boxes).map(([k, o]) => <rect key={k} x={k[1] * 100 + 8} y={k[0] * 100 + 8} width="84" height="84" rx="10" fill={COLORS[o - 1][0]} />)}
        {[0, 1, 2, 3, 4].flatMap((r) => [0, 1, 2, 3].map((c) => edge(`h${r},${c}`, c * 100 + 14, r * 100, c * 100 + 86, r * 100)))}
        {[0, 1, 2, 3].flatMap((r) => [0, 1, 2, 3, 4].map((c) => edge(`v${r},${c}`, c * 100, r * 100 + 14, c * 100, r * 100 + 86)))}
        {Array.from({ length: 25 }, (_, i) => <circle key={i} cx={(i % 5) * 100} cy={Math.floor(i / 5) * 100} r="12" fill="#3b220c" />)}
      </svg>
      <Turn player={players[turn]} c={turn} hint="Tap between two dots." />
    </>
  );
}

const Turn = ({ player, c, hint, children }) => (
  <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl p-3 text-white" style={{ background: COLORS[c][1] }}>
    <div><p className="text-xl font-bold">{player.name}’s turn</p><p className="text-sm">{hint}</p></div>
    {children}
  </div>
);

/** Full-screen pass-the-phone games for the whole table. Points are for fun and live only while this is open. */
export default function FamilyTime({ onClose }) {
  const [game, setGame] = useState(null);
  const [count, setCount] = useState(2);
  const [names, setNames] = useState(['', '', '', '']);
  const [pieces, setPieces] = useState(2);
  const [round, setRound] = useState(null);
  const [points, setPoints] = useState([0, 0, 0, 0]);
  const [winner, setWinner] = useState(null);
  const [note, setNote] = useState('');

  const add = (i, n) => setPoints((p) => p.map((v, k) => (k === i ? v + n : v)));
  const win = (i) => { add(i, 50); setWinner(i); };
  const seats = count === 2 ? [0, 2] : [0, 1, 2, 3].slice(0, count);
  const players = Array.from({ length: count }, (_, i) => ({ name: names[i].trim() || `Player ${i + 1}` }));
  const start = () => { setRound((r) => (r ?? 0) + 1); setWinner(null); setNote(''); };
  const back = () => { setRound(null); setGame(null); setWinner(null); setPoints([0, 0, 0, 0]); };
  const Board = { snakes: Snakes, ludo: Ludo, dots: Dots }[game];

  return (
    <div role="dialog" aria-modal="true" aria-label="Enjoy family time" className="fixed inset-0 z-50 overflow-y-auto bg-gradient-to-b from-[#3b1f5e] to-[#10163f] p-4 text-white">
      <div className="mx-auto max-w-md pb-10">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold">Enjoy Family Time</h2>
          <button type="button" className="rounded-full bg-white/15 px-4 py-2" onClick={round ? back : onClose}>{round ? 'Games' : 'Close'}</button>
        </div>

        {!round ? (
          <div className="mt-4 space-y-3">
            {Object.entries(GAMES).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={game === id} onClick={() => setGame(id)} className={`w-full rounded-2xl p-4 text-left text-xl font-bold ${game === id ? 'bg-ember-500' : 'bg-white/10'}`}>{label}</button>
            ))}
            <p className="pt-2 font-semibold">How many players?</p>
            <div className="flex gap-2">{[2, 3, 4].map((n) => <button key={n} type="button" aria-pressed={count === n} onClick={() => setCount(n)} className={`flex-1 rounded-xl py-3 font-bold ${count === n ? 'bg-ember-500' : 'bg-white/10'}`}>{n}</button>)}</div>
            {players.map((_, i) => <input key={i} aria-label={`Player ${i + 1} name`} placeholder={`Player ${i + 1} name`} maxLength={12} value={names[i]} onChange={(e) => setNames(names.map((v, k) => (k === i ? e.target.value : v)))} className="w-full rounded-xl border-l-8 bg-white px-3 py-3 text-gray-900" style={{ borderColor: COLORS[game === 'ludo' ? seats[i] : i][0] }} />)}
            {game === 'ludo' && <label className="flex items-center gap-2"><input type="checkbox" checked={pieces === 4} onChange={(e) => setPieces(e.target.checked ? 4 : 2)} /> Long game (4 pieces each)</label>}
            <button type="button" className="btn btn-primary w-full !py-3" disabled={!game} onClick={start}>Start game</button>
          </div>
        ) : (
          <div className="mt-3">
            <ul className="mb-3 grid grid-cols-2 gap-2">
              {players.map((p, i) => <li key={i} className="rounded-xl px-3 py-1.5 font-semibold" style={{ background: COLORS[game === 'ludo' ? seats[i] : i][1] }}>{p.name}: {points[i]} pts</li>)}
            </ul>
            <p className="mb-2 min-h-6 text-sm" aria-live="polite">{note}</p>
            {winner !== null && (
              <div className="mb-3 rounded-2xl bg-amber-300 p-4 text-center text-gray-900">
                <p className="text-4xl">🏆</p><p className="text-2xl font-bold">{players[winner].name} wins! +50</p>
                <button type="button" className="btn btn-primary mt-2" onClick={start}>Play again</button>
              </div>
            )}
            <div key={round} inert={winner !== null ? '' : undefined}>
              <Board players={players} seats={seats} pieces={pieces} add={add} win={win} say={setNote} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
