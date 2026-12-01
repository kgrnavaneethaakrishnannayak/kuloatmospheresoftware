/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        kulo: {
          navy: '#0F2942',
          ink: '#0F172A',
          slate: '#475569',
          muted: '#64748B',
          canvas: '#F4F6F8',
          surface: '#FFFFFF',
          border: '#DCE2E8',
          teal: '#0D9488',
          cyan: '#0891B2',
        },
      },
    },
  },
  plugins: [],
};
