/** Indian FSSAI-style marker: green dot = vegetarian, red dot = non-vegetarian. */
export default function VegMark({ veg }) {
  const color = veg ? '#2F8F4E' : '#B3261E';
  return (
    <span
      role="img"
      aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'}
      className="inline-grid h-4 w-4 shrink-0 place-items-center rounded-[3px] border-[1.5px] bg-white"
      style={{ borderColor: color }}
    >
      <span className="h-2 w-2 rounded-full" style={{ background: color }} />
    </span>
  );
}
