import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        bg: {
          DEFAULT: "#0a0b0f",
          panel: "#13161b",
          panel2: "#181c22",
          border: "#252a31",
        },
        ink: {
          DEFAULT: "#e7eaee",
          dim: "#9aa3ad",
          dimmer: "#6b7480",
        },
        brand: {
          DEFAULT: "#7c8cff",
          hi: "#a4b0ff",
          deep: "#5563e8",
        },
        aurora: {
          violet: "#a371f7",
          cyan: "#2ecbe9",
          pink: "#db61a2",
        },
        ok: "#3fb950",
        warn: "#d29922",
        bad: "#f85149",
        idle: "#484f58",
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      borderRadius: {
        "4xl": "2rem",
      },
      boxShadow: {
        card: "0 1px 0 0 rgba(255,255,255,0.04), 0 8px 24px rgba(0,0,0,0.35)",
        glass: "0 8px 32px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.07)",
        glow: "0 0 0 1px rgba(124,140,255,0.18), 0 12px 48px -12px rgba(124,140,255,0.40)",
      },
      backdropBlur: {
        xs: "2px",
      },
      keyframes: {
        "pulse-soft": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.35" },
        },
        "fade-up": {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        aurora: {
          "0%, 100%": { transform: "translate3d(0,0,0) rotate(0deg)" },
          "33%": { transform: "translate3d(3%,-4%,0) rotate(4deg)" },
          "66%": { transform: "translate3d(-3%,3%,0) rotate(-3deg)" },
        },
        shimmer: {
          "100%": { transform: "translateX(100%)" },
        },
      },
      animation: {
        "pulse-soft": "pulse-soft 1.8s ease-in-out infinite",
        "fade-up": "fade-up 240ms ease-out both",
        aurora: "aurora 26s ease-in-out infinite",
        shimmer: "shimmer 2s infinite",
      },
    },
  },
  plugins: [],
};
export default config;
