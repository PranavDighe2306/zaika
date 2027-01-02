import { useAuth } from '../../context/AuthContext.jsx';

// Paste a video link (for example an unlisted YouTube link) into "video" once you have recorded it.
const GUIDES = [
  { roles: ['waiter', 'kitchen', 'manager', 'admin'], title: 'Taking an order', video: '', steps: ['Keep Floor open and tap the screen once so you can hear alerts.', 'Open Orders and tap Accept.', 'When you hear “ready to serve”, take the food to that table.'] },
  { roles: ['waiter', 'kitchen', 'manager', 'admin'], title: 'Kitchen screen', video: '', steps: ['Open Kitchen.', 'Tap Start when you begin a dish, then mark it ready.'] },
  { roles: ['waiter', 'kitchen', 'manager', 'admin'], title: 'Billing', video: '', steps: ['Open Billing and generate the bill.', 'Check the money has arrived.', 'Record cash or UPI.'] },
  { roles: ['waiter', 'kitchen', 'manager', 'admin'], title: 'Queue, bookings and sold out', video: '', steps: ['Open Bookings.', 'Tap Seat when a waiting group gets a table.', 'Mark a dish sold out when it runs out.'] },
  { roles: ['manager', 'admin'], title: 'Menu and tables', video: '', steps: ['Open Menu to add dishes, prices and Marathi names.', 'Open Floor & tables to add tables and assign waiters.'] },
  { roles: ['manager', 'admin'], title: 'Daily money report', video: '', steps: ['Open Analytics.', 'Pick a date under Daily report and tap Download.'] },
  { roles: ['admin'], title: 'Team', video: '', steps: ['Open Team to add Staff or a Manager.', 'Deactivate, then Remove, anyone who leaves.'] },
];

export default function HelpPage() {
  const { membership } = useAuth();
  return (
    <div>
      <h1 className="font-display text-3xl font-bold text-cream">Tutorials</h1>
      <div className="mt-4 space-y-3">
        {GUIDES.filter((g) => g.roles.includes(membership.role)).map((g) => (
          <details key={g.title} className="rounded-2xl border border-coal-600 bg-coal-800 p-4 text-cream">
            <summary className="cursor-pointer font-semibold">{g.title}</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-coal-200">{g.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            {g.video ? <a className="btn btn-primary mt-3" href={g.video} target="_blank" rel="noreferrer">▶ Watch video</a> : <p className="mt-2 text-sm text-coal-400">Video not added yet.</p>}
          </details>
        ))}
      </div>
    </div>
  );
}
