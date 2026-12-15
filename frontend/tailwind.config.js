/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        base: "#090E17",
        panel: "#101824",
        panel2: "#0D1522",
        cardline: "#1B2637",
        accent: "#3B82F6",
        accent2: "#60A5FA",
        ok: "#22C55E",
        warn: "#F59E0B",
        crit: "#EF4444",
        muted: "#8A99B0",
        subtle: "#556274",
      },
      fontFamily: {
        display: ["'Space Grotesk'", "sans-serif"],
        sans: ["'DM Sans'", "sans-serif"],
      },
      boxShadow: {
        soft: "0 4px 24px rgba(0, 0, 0, 0.35)",
      },
    },
  },
  plugins: [],
};
