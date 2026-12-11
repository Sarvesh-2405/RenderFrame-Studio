import type { Config } from "tailwindcss";
import path from "path";

const config: Config = {
  content: [
    path.join(__dirname, "app/**/*.{js,ts,jsx,tsx,mdx}").replace(/\\/g, "/"),
    path.join(__dirname, "components/**/*.{js,ts,jsx,tsx,mdx}").replace(/\\/g, "/"),
    path.join(__dirname, "hooks/**/*.{js,ts,jsx,tsx,mdx}").replace(/\\/g, "/"),
  ],
  theme: {
    extend: {
      colors: {
        studio: {
          bg: "#090D16",
          panel: "#111827",
          panelSecondary: "#151E2E",
          panelHover: "#1c263a",
          border: "#253247",
          borderLight: "#334155",
          primary: "#2F8CFF",
          primaryHover: "#2570cc",
          accent: "#FF8A1F",
          accentHover: "#e67713",
          text: "#F5F7FA",
          textSecondary: "#94A3B8",
          textMuted: "#64748B",
          success: "#22C55E",
          error: "#EF4444",
          warning: "#F59E0B",
        },
      },
      fontFamily: {
        sans: ["Inter", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["JetBrains Mono", "Fira Code", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
