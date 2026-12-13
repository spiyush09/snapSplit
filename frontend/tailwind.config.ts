import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--page)',
        surface: 'var(--surface)',
        'surface-2': 'var(--raised)',
        line: 'var(--line)',
        ink: 'var(--text)',
        sub: 'var(--muted)',
        mute: 'var(--muted)',
        accent: 'var(--yellow)',
        'on-accent': 'var(--black)',
        danger: 'var(--danger)',
        success: 'var(--paid)',
      },
      fontFamily: {
        sans: ['Archivo', 'system-ui', 'sans-serif'],
      },
      borderRadius: { chip: '12px', btn: '999px', card: '22px' },
    },
  },
  plugins: [],
} satisfies Config;
