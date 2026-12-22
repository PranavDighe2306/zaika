/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Fraunces', 'Georgia', 'serif'],
        sans: ['"Instrument Sans"', 'system-ui', 'sans-serif'],
      },
      colors: {
        // Burnt orange accent
        ember: {
          50: '#FFF3EA', 100: '#FFE2CC', 200: '#FFC299', 300: '#F59A5C',
          400: '#E67424', 500: '#CC5500', 600: '#A84500', 700: '#833600', 800: '#5E2700',
        },
        // Customer surface (warm white / cream)
        cream: { DEFAULT: '#FBF6EC', deep: '#F1E8D6', card: '#FFFDF8', line: '#E8DCC4' },
        ink: { DEFAULT: '#1F1812', soft: '#5C5046', faint: '#8F8374' },
        // Dashboard surface (black / charcoal)
        coal: {
          950: '#090807', 900: '#100E0C', 800: '#171412', 700: '#1F1B18',
          600: '#2A2521', 500: '#3A332D', 400: '#6B6259', 300: '#9A9086', 200: '#C9BFB2',
        },
        // Table / order status colours
        status: {
          available: '#5FA777', occupied: '#CC5500', ordering: '#E8A33D',
          bill: '#D9534F', cleaning: '#7C8FB0',
        },
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(204,85,0,.35), 0 8px 32px -8px rgba(204,85,0,.45)',
        'glow-soft': '0 0 40px -12px rgba(204,85,0,.5)',
        paper: '0 1px 0 rgba(31,24,18,.04), 0 10px 30px -18px rgba(31,24,18,.35)',
      },
      keyframes: {
        pulseRing: {
          '0%': { transform: 'scale(1)', opacity: '.6' },
          '100%': { transform: 'scale(2.4)', opacity: '0' },
        },
      },
      animation: { 'pulse-ring': 'pulseRing 1.8s ease-out infinite' },
    },
  },
  plugins: [],
};
