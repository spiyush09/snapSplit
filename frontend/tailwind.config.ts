import type { Config } from 'tailwindcss';

// Colours map to the CSS variables in src/index.css.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        surface: 'var(--surface)',
        'surface-2': 'var(--surface-2)',
        line: 'var(--border)',
        ink: 'var(--text)',
        sub: 'var(--text-2)',
        mute: 'var(--text-3)',
        accent: { DEFAULT: 'var(--accent)', press: 'var(--accent-press)' },
        'on-accent': 'var(--on-accent)',
        danger: 'var(--danger)',
        success: 'var(--success)',
        coral: 'var(--coral)',
        teal: 'var(--teal)',
        sky: 'var(--sky)',
      },
      fontFamily: {
        sans: ['"Space Grotesk"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      borderRadius: { chip: '8px', btn: '12px', card: '12px' },
      maxWidth: { app: '480px' },
    },
  },
  plugins: [],
} satisfies Config;
