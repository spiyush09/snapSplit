import { Check, UsersRound } from 'lucide-react';
import { Avatar } from './Avatar';

export function PersonChip({ label, person, selected, onToggle, ariaLabel }: {
  label: string;
  person?: { name: string; index: number };
  selected: boolean;
  onToggle: () => void;
  ariaLabel: string;
}) {
  const GroupIcon = selected ? Check : UsersRound;
  return (
    <button type="button" onClick={onToggle} aria-pressed={selected}
      aria-label={ariaLabel} className="assign-chip" title={label}>
      {person ? <Avatar {...person} selected={selected} /> : <GroupIcon size={16} aria-hidden />}
      <span className="truncate">{label}</span>
    </button>
  );
}
