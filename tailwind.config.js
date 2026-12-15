/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['Marcellus', 'Georgia', 'Times New Roman', 'serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(2, 33, 53, 0.04), 0 1px 3px rgba(2, 33, 53, 0.06)',
        raised: '0 4px 12px -2px rgba(2, 33, 53, 0.08), 0 2px 4px -2px rgba(2, 33, 53, 0.06)',
        overlay: '0 24px 48px -12px rgba(2, 33, 53, 0.25)',
      },
      zIndex: { header: '30', drawer: '40', modal: '50', toast: '60' },
      colors: {
        control: 'var(--control)',
        line: 'var(--line)',
        canvas: 'var(--canvas)',
        brand: {
          // Azul-marinho da identidade PRAGMATIC (900 = #022135, fundo da capa oficial)
          50: '#eef4f8', 100: '#d6e3ec', 200: '#adc6d8', 300: '#7fa3bd',
          400: '#4f7d9e', 500: '#2d5f82', 600: '#1b4a6b', 700: '#103a57',
          800: '#082c45', 900: '#022135', 950: '#011827',
        },
        gold: {
          // Dourado do símbolo (300 = #dcb484). Em fundo branco só como detalhe;
          // texto dourado sobre branco usa 600+ (4,64:1) ou 700 (6,58:1).
          50: '#fbf6ee', 100: '#f5e9d6', 200: '#ecd6b3', 300: '#dcb484',
          400: '#cf9e62', 500: '#b98545', 600: '#9a6b33', 700: '#7c552a',
          800: '#5f4122', 900: '#46301a',
        },
      },
    },
  },
  plugins: [],
};
