import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#07090F',
        glass: 'rgba(15, 20, 34, 0.58)',
        'glass-border': 'rgba(255, 255, 255, 0.14)',
        cyan: {
          glow: '#38BDF8',
        },
        violet: {
          glow: '#8B5CF6',
        },
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        glass: '0 8px 32px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
        'cyan-glow': '0 0 24px rgba(56, 189, 248, 0.28)',
        'violet-glow': '0 0 24px rgba(139, 92, 246, 0.28)',
      },
    },
  },
  plugins: [],
} satisfies Config;
