import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="theme-dash grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <p className="font-display text-6xl font-bold text-ember-400">404</p>
        <p className="mt-2 text-coal-300">That page doesn't exist.</p>
        <Link to="/" className="btn btn-primary mt-6">Go to start</Link>
      </div>
    </div>
  );
}
