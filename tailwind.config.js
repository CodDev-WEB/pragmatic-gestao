import tokens from './src/design-system/tokens.json' with { type: 'json' };

/** Os valores vêm de src/design-system/tokens.json (fonte única, importável no Figma). */
const scale = (group) => Object.fromEntries(
  Object.entries(group).filter(([k]) => !k.startsWith('$')).map(([k, v]) => [k, v.$value]),
);
const fs = (k) => [tokens.font.size[k].$value, { lineHeight: tokens.font.size[k].lineHeight }];
const c = tokens.color;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: tokens.font.family.sans.$value,
        display: tokens.font.family.display.$value,
        mono: tokens.font.family.mono.$value,
      },
      fontSize: {
        xs: fs('12'), 13: fs('13'), sm: fs('14'), base: fs('16'), lg: fs('18'), xl: fs('20'), '2xl': fs('24'), '3xl': fs('30'),
      },
      borderRadius: { sm: tokens.radius.sm.$value, DEFAULT: tokens.radius.sm.$value, md: tokens.radius.md.$value, lg: tokens.radius.lg.$value, xl: tokens.radius.xl.$value },
      boxShadow: { xs: tokens.shadow.xs.$value, sm: tokens.shadow.sm.$value, overlay: tokens.shadow.overlay.$value, card: 'none', raised: tokens.shadow.sm.$value },
      zIndex: scale(tokens.z),
      spacing: { header: tokens.size.header.$value, sidebar: tokens.size.sidebar.$value },
      maxWidth: { content: tokens.size['content-max'].$value },
      transitionDuration: { fast: tokens.motion.duration.fast.$value, DEFAULT: tokens.motion.duration.base.$value },
      transitionTimingFunction: { DEFAULT: `cubic-bezier(${tokens.motion.easing.standard.$value.join(',')})` },
      colors: {
        control: 'var(--control)',
        line: 'var(--line)',
        canvas: 'var(--canvas)',
        brand: scale(c.brand),
        gold: scale(c.gold),
        // Os cinzas do projeto (slate) passam a ser os neutros da marca, puxados para o azul.
        slate: scale(c.neutral),
      },
    },
  },
  plugins: [],
};
