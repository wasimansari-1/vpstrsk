/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        fadeYellow: {
          50: '#FEFCE8',
          100: '#FEF9C3',
          200: '#FEF08A',
          border: '#FDE047',
          text: '#854D0E',
        },
        fadeRed: {
          50: '#FFF1F2',
          100: '#FFE4E6',
          200: '#FECDD3',
          border: '#FDA4AF',
          text: '#9F1239',
        },
      },
    },
  },
  plugins: [],
};
