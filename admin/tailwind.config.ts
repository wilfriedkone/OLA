import type { Config } from 'tailwindcss';

/** Couleurs de la charte OLA STATION (docs/03-charte-graphique.md). */
export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ola: {
          green: '#0B5D4B',
          'green-dark': '#07402F',
          'green-soft': '#E3F0EB',
          amber: '#F2A516',
          'amber-soft': '#FDF3DC',
          ink: '#13201A',
          muted: '#4A5A52',
          ground: '#F4F5F0',
          line: '#DCE1D9',
          red: '#B3261E',
          'red-soft': '#FBE9E7',
          blue: '#2B6CB0',
          'blue-soft': '#E3EDF8',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Segoe UI', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-inter)', 'Segoe UI', 'sans-serif'],
      },
    },
  },
  plugins: [],
} satisfies Config;
