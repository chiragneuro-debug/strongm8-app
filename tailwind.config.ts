import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#111318",
        paper: "#fafaf9",
        accent: "#2f6b4f",
      },
    },
  },
  plugins: [],
};
export default config;
