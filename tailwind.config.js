/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'] },
      colors: {
        brand: {
          50: '#eef3f9', 100: '#d5e1ef', 200: '#aac2df', 300: '#7a9ec9',
          400: '#4f7bb1', 500: '#335f96', 600: '#264b7a', 700: '#1e3b61',
          800: '#172d4a', 900: '#0f1e33',
        },
      },
    },
  },
  plugins: [],
};
