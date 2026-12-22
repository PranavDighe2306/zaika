/** Pick a spot at least 14% away from every existing table. */
export function findFreeSpot(tables) {
  for (const y of [25, 52, 80, 38, 66, 92]) {
    for (const x of [15, 38, 62, 85, 50, 27, 73]) {
      if (tables.every((t) => Math.hypot(t.pos_x - x, (t.pos_y - y) * 1.2) >= 14)) return { x, y };
    }
  }
  return { x: 50, y: 50 };
}
