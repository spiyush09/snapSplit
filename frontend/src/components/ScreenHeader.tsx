import { ArrowLeft, Check, ReceiptIndianRupee } from 'lucide-react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import logo from '../assets/logo.png';
import { IconButton } from './Button';
import type { RoundingMode } from '../lib/types';
import { MoneyText } from './MoneyText';

const steps = ['Review', 'People', 'Assign', 'Summary'];

export function ScreenHeader({ title, subtitle, step, back }: {
  title: string;
  subtitle?: ReactNode;
  step?: number;
  back?: string;
}) {
  const navigate = useNavigate();
  return (
    <header className="flow-header">
      {back && <IconButton label="Back" onClick={() => navigate(back)}><ArrowLeft size={20} /></IconButton>}
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {step && (
        <ol className="flow-steps" aria-label="Bill split progress">
          {steps.map((label, i) => (
            <li key={label} aria-current={i + 1 === step ? 'step' : undefined}>
              <span>{i + 1 < step ? <Check size={14} aria-hidden /> : i + 1}</span>{label}
            </li>
          ))}
        </ol>
      )}
    </header>
  );
}

export function BillHeading({ name, amount, children, mode }: { name: string | null; amount: number; children: ReactNode; mode?: RoundingMode }) {
  return (
    <div className="bill-heading">
      <div>
        <p>{name || 'Bill total'}</p>
        <span data-testid="bill-total"><MoneyText paise={amount} mode={mode} /></span>
        <small>{children}</small>
      </div>
      <ReceiptIndianRupee size={64} aria-hidden />
    </div>
  );
}

export function Wordmark({ className = '', markHeight = 37 }: { className?: string; markHeight?: number }) {
  return (
    <span className={`inline-flex items-center gap-2 text-2xl font-extrabold tracking-[-0.055em] text-ink ${className}`}>
      <BrandMark height={markHeight} />
      snapsplit
    </span>
  );
}

function BrandMark({ height = 32 }: { height?: number }) {
  return <img src={logo} alt="" width={Math.round(height * 1470 / 1926)} height={height} />;
}
