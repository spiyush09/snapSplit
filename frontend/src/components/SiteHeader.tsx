import { useState } from 'react';
import { ArrowUpRight, Moon, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Wordmark } from './ScreenHeader';

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  function toggle() {
    if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.startViewTransition(applyTheme);
    } else {
      applyTheme();
    }
  }
  function applyTheme() {
    const theme = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    const pageColor = getComputedStyle(document.documentElement).getPropertyValue('--page').trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', pageColor);
    setDark(!dark);
    try { localStorage.setItem('snapsplit.theme', theme); } catch { /* Private browsing */ }
  }
  return (
    <button type="button" className="theme-toggle" aria-label={label} title={label} onClick={toggle}>
      {dark ? <Sun size={19} /> : <Moon size={18} />}
    </button>
  );
}

export function SiteHeader({ landing = false }: { landing?: boolean }) {
  return (
    <header className="site-header">
      <nav aria-label="Main navigation" className="site-container flex items-center justify-between gap-3">
        <Link to="/" aria-label="SnapSplit home" className="inline-flex min-h-11 items-center rounded-chip">
          <Wordmark />
        </Link>
        {landing && <div className="nav-links flex items-center gap-8 text-[15px] font-medium">
          <SectionLink id="how-it-works">How it works</SectionLink>
          <SectionLink id="features" className="hidden sm:block">Features</SectionLink>
        </div>}
        <div className="nav-tools">
          <ThemeToggle />
          <Link to="/start" className="nav-action">
            {landing ? 'Open app' : 'Split home'} <ArrowUpRight size={17} aria-hidden />
          </Link>
        </div>
      </nav>
    </header>
  );
}

export function SectionLink({ id, children, className }: { id: string; children: string; className?: string }) {
  return (
    <a
      href={`#${id}`}
      className={className}
      onClick={(event) => {
        if (import.meta.env.MODE !== 'artifact') return;
        const section = document.getElementById(id);
        if (!section) return;
        event.preventDefault();
        section.focus({ preventScroll: true });
        section.scrollIntoView();
      }}
    >
      {children}
    </a>
  );
}
