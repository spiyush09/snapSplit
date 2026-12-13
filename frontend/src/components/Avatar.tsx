import { Check } from 'lucide-react';
import { initials } from '../lib/format';

const colors = ['#ded5ff', '#bdeedb', '#ffd7bc', '#cae5ff', '#ffe59b', '#ffcfe3'];

export function Avatar({ name, index, selected }: { name: string; index: number; selected?: boolean }) {
  return (
    <span className="split-avatar" style={{ backgroundColor: colors[index % colors.length] }} aria-hidden>
      {selected ? <Check size={15} /> : initials(name)}
    </span>
  );
}
