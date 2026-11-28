/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Semantic JustPark/CRED hybrid palette. Legacy aliases are kept
        // during the migration so existing screens inherit the theme.
        canvas: '#F0F9F2',
        ink: '#F0F9F2',
        surface: '#FFFFFF',
        panel: '#FFFFFF',
        panel2: '#FFFFFF',
        tint: '#E3F6E6',
        accent: '#1FA637',
        'accent-contrast': '#000000',
        yellow: { DEFAULT: '#000000', soft: '#000000', dark: '#000000' },
        muted: '#384250',
        'ink-2': '#384250',
        'ink-3': '#999999',
        line: '#E6E6E6',
        'line-soft': '#EFEFEF',
        'on-dark': '#FFFFFF',
        disabled: '#CCCCCC',
        // Remap neutral utilities for the light editorial canvas.
        white: '#000000',
        black: '#000000',
        emerald: { 200: '#1FA637', 300: '#1FA637', 400: '#1FA637', 500: '#1FA637' },
        sky: { 300: '#384250', 500: '#384250' },
        red: { 200: '#000000', 300: '#000000', 400: '#000000', 500: '#000000' },
      },
      borderRadius: {
        none: '0px',
        sm: '5px',
        DEFAULT: '5px',
        md: '5px',
        lg: '8px',
        xl: '8px',
        '2xl': '15px',
        '3xl': '19px',
        card: '16px',
        full: '15px',
      },
      fontFamily: {
        display: ['Poppins', 'Nunito Sans', 'Times New Roman', 'sans-serif'],
        body: ['Nunito Sans', 'Poppins', 'Times New Roman', 'sans-serif'],
        editorial: ['Times New Roman', 'Georgia', 'serif'],
      },
      boxShadow: {
        none: 'none',
        glow: 'none',
        sm: '0 2px 4px rgba(0, 0, 0, 0.2)',
        DEFAULT: '0 2px 4px rgba(0, 0, 0, 0.2)',
        md: '0 2px 4px rgba(0, 0, 0, 0.2)',
        lg: '0 2px 4px rgba(0, 0, 0, 0.2)',
        xl: '0 2px 4px rgba(0, 0, 0, 0.2)',
      },
      keyframes: {
        pulseDot: {
          '0%,100%': { transform: 'scale(1)', boxShadow: '0 0 0 4px rgba(31,166,55,.18)' },
          '50%': { transform: 'scale(1.12)', boxShadow: '0 0 0 10px rgba(31,166,55,.06)' },
        },
        float: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-6px)' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        marquee: { '0%': { transform: 'translateX(0)' }, '100%': { transform: 'translateX(-50%)' } },
      },
      animation: {
        pulseDot: 'pulseDot 2s ease-in-out infinite',
        float: 'float 5s ease-in-out infinite',
        marquee: 'marquee 32s linear infinite',
      },
    },
  },
  plugins: [],
};
