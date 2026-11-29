import type { Config } from "tailwindcss";

// StrongM8 palette (from the approved weekly-summary PDF format).
// Swap values here when the new brand lands. Every screen reads from these.
const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: "#2B4C7E", light: "#8FA7C7", dark: "#1F3A63", tint: "#EAF0F7" },
        amber: { DEFAULT: "#E08A3C", tint: "#FCF1E6" },
        ink: "#1C2630",
        muted: "#6B7585",
        line: "#E3E7ED",
        paper: "#F6F7F9",
        progressed: "#D9EAD3", // same light green as the program sheets
        done: { DEFAULT: "#3D7A45", tint: "#EEF6EB" }, // completed sessions
      },
      fontFamily: {
        sans: [
          "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};
export default config;
