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
          DEFAULT: "#0b0d10",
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
        },
        ok: "#3fb950",
        warn: "#d29922",
        bad: "#f85149",
        idle: "#484f58",
      },
      fontFamily: {
        sans: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      boxShadow: {
        card: "0 1px 0 0 rgba(255,255,255,0.04), 0 8px 24px rgba(0,0,0,0.35)",
      },
    },
  },
  plugins: [],
};
export default config;
