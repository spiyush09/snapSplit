import { Coffee, CookingPot, Croissant, IceCreamBowl, Pizza, Sandwich, Soup, Utensils, Wine } from 'lucide-react';

const dishIcons = [
  { pattern: /coffee|tea\b|chai|latte|espresso/i, icon: Coffee, color: '#ffe4c9' },
  { pattern: /sandwich|burger|wrap/i, icon: Sandwich, color: '#d9efc7' },
  { pattern: /brownie|cake|ice cream|dessert|kulfi/i, icon: IceCreamBowl, color: '#fbd9e7' },
  { pattern: /pizza/i, icon: Pizza, color: '#ffe1bc' },
  { pattern: /naan|bread|roti|toast|croissant/i, icon: Croissant, color: '#ffebaf' },
  { pattern: /juice|soda|lassi|water|drink|cola|shake/i, icon: Wine, color: '#d5edff' },
  { pattern: /paneer|tikka|curry|chicken|dal\b|masala/i, icon: CookingPot, color: '#ffd8c9' },
  { pattern: /rice|soup|noodle|pasta|biryani/i, icon: Soup, color: '#e1dbff' },
];

export function DishIcon({ name }: { name: string }) {
  if (/fries/i.test(name)) {
    return <span className="dish-art" style={{ background: '#ffedac' }} aria-hidden>
      <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" viewBox="0 0 24 24">
        <path d="M5 10 3 5l3-1 2 6m1 1V2h3v10m1 0 2-9 3 1-2 7m1 0 2-5 2 1-2 5" />
        <path d="M4 10q8 5 16 0l-2 12H6z" fill="#ffedac" />
      </svg>
    </span>;
  }
  const { icon: Icon, color } = dishIcons.find(d => d.pattern.test(name)) ?? { icon: Utensils, color: '#e1ebff' };
  return <span className="dish-art" style={{ background: color }} aria-hidden><Icon size={22} /></span>;
}
