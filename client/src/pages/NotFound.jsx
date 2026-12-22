import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Brand from '../components/ui/Brand';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 text-center">
      <Brand size="lg" layout="col" />
      <span className="tassel-tick h-4" aria-hidden="true" />
      <p className="font-display text-6xl font-semibold tracking-tight text-ink">404</p>
      <div>
        <h1 className="text-xl font-semibold text-ink">We could not find that page</h1>
        <p className="mt-1.5 text-sm text-muted">The link may be old, or the address may have a typo in it.</p>
      </div>
      <Link
        to="/"
        className="focus-ring inline-flex items-center gap-2 rounded-[10px] bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to the dashboard
      </Link>
    </div>
  );
}
