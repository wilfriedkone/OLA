import type { Config } from 'tailwindcss';

/** Couleurs de la charte OLA CLUB (docs/03-charte-graphique.md). */
export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ola: {
          // Identité OLA CLUB : couleurs du logo OLA (bleu profond + orange).
          brand: '#1F4A9E',
          'brand-dark': '#163675',
          'brand-soft': '#E6EDF8',
          accent: '#F38B23',
          'accent-soft': '#FEEBD8',
          'accent-text': '#A4520A',
          ink: '#14213D',
          muted: '#4C5770',
          ground: '#F3F6FB',
          line: '#D9DFEA',
          red: '#B3261E',
          'red-soft': '#FBE9E7',
          // États : vert = validé / actif ; bleu ciel = information.
          success: '#1E8A4C',
          'success-soft': '#E3F3E9',
          info: '#0E7FB8',
          'info-soft': '#E1F1FA',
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
