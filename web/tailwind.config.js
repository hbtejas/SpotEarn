/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: '1rem', screens: { '2xl': '1280px' } },
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' },
        secondary: { DEFAULT: 'hsl(var(--secondary))', foreground: 'hsl(var(--secondary-foreground))' },
        destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: 'hsl(var(--destructive-foreground))' },
        muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
        accent: { DEFAULT: 'hsl(var(--accent))', foreground: 'hsl(var(--accent-foreground))' },
        card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
        popover: { DEFAULT: 'hsl(var(--popover))', foreground: 'hsl(var(--popover-foreground))' },
        success: '#496D21',
        warning: '#E96C2F',
        danger: '#E96C2F',
        brand: { blue: '#3333CC', green: '#496D21', periwinkle: '#556ADC', orange: '#E96C2F', soft: '#E8EFFC' },
      },
      borderRadius: { sm: '4px', md: '6px', lg: '8px', xl: '16px', '2xl': '20px', pill: '12px' },
      fontFamily: { sans: ['"Season Mix"', '"Matter"', 'Inter', '"Noto Sans Devanagari"', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      boxShadow: {
        card: '0 1px 2px rgba(31,31,31,.03), inset 0 1px 0 rgba(255,255,255,.9)',
        lift: '0 7px 24px rgba(70,100,60,.16), inset 0 1px 0 rgba(255,255,255,.9)',
        outline: 'inset 0 0 0 1px rgba(30,32,51,.14)',
      },
      keyframes: {
        pulseDot: { '0%,100%': { opacity: '1', transform: 'scale(1)' }, '50%': { opacity: '.55', transform: 'scale(1.6)' } },
        marquee: { from: { transform: 'translateX(0)' }, to: { transform: 'translateX(-50%)' } },
      },
      animation: { 'pulse-dot': 'pulseDot 1.8s ease-in-out infinite', marquee: 'marquee 28s linear infinite' },
    },
  },
  plugins: [require('tailwindcss-animate')],
};
