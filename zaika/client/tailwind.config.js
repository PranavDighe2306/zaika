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
        // Warm tomato-to-saffron accent
        ember: {
          50: '#FFF1EA', 100: '#FFDCCB', 200: '#FFB894', 300: '#FA8C5A',
          400: '#E8602C', 500: '#C8421B', 600: '#A93214', 700: '#86250F', 800: '#5F1A0B',
        },
        // High-contrast accent, kept for the main ordering buttons
        leaf: { DEFAULT: '#17694A', hover: '#1E7F5A', press: '#10503A' },
        // Customer surface (soft cream, so food photos stand out)
        cream: { DEFAULT: '#FFF8EE', deep: '#F8E8D2', card: '#FFFEFB', line: '#EDD9BB' },
        ink: { DEFAULT: '#2B1A12', soft: '#664F40', faint: '#927C6B' },
        // Dashboard surface (earthy cocoa)
        coal: {
          950: '#120B08', 900: '#1A100C', 800: '#221611', 700: '#2B1D16',
          600: '#3A2920', 500: '#4C382C', 400: '#7D6757', 300: '#B09A88', 200: '#DCCBB9',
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
