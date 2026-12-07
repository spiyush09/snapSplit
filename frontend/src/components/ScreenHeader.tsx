import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconButton } from './Button';

const TOTAL_STEPS = 4;

/** Back button + screen title + step indicator ("2 / 4"). */
export function ScreenHeader({
  title,
  step,
  back,
  right,
}: {
  title: ReactNode;
  step?: number;
  back?: string;
  right?: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <header className="mb-6 pt-3">
      <div className="flex h-12 items-center justify-between">
        {back ? (
          <IconButton label="Back" onClick={() => navigate(back)} className="-ml-3">
            <ArrowLeft size={20} strokeWidth={1.75} />
          </IconButton>
        ) : (
          <Wordmark />
        )}
        {step !== undefined && (
          <span className="num text-sm text-mute">
            <span aria-hidden>
              {step} / {TOTAL_STEPS}
            </span>
            <span className="sr-only">
              Step {step} of {TOTAL_STEPS}
            </span>
          </span>
        )}
      </div>
      <div className="mt-3 flex items-end justify-between gap-4">
        <h1 className="h2">{title}</h1>
        {right}
      </div>
    </header>
  );
}

/** "snapsplit" in Space Grotesk 700, lowercase, the dot of the i a small yellow square. */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-baseline text-xl font-bold tracking-[-0.02em] text-ink ${className}`} role="img" aria-label="snapsplit">
      <span aria-hidden>snapspl</span>
      <span aria-hidden className="relative">
        ı
        <span className="absolute left-1/2 top-[0.2em] h-[0.2em] w-[0.2em] -translate-x-1/2 bg-accent" />
      </span>
      <span aria-hidden>t</span>
    </span>
  );
}
