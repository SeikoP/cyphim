/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    screens: {
      xs: "360px",
      sm: "640px",
      md: "768px",
      lg: "1024px",
      xl: "1280px",
      "2xl": "1536px"
    },
    extend: {
      fontFamily: {
        sora: ["Sora", "Manrope", "sans-serif"],
        jakarta: ["Plus Jakarta Sans", "Manrope", "sans-serif"],
        "badge-tech": ["JetBrains Mono", "ui-monospace", "monospace"]
      },
      colors: {
        cinema: {
          bg: "#090c14",
          bgSoft: "#111827",
          surface: "#141d2dcc",
          surfaceStrong: "#1b2538f2",
          border: "#d6e2ff29",
          text: "#f8fafc",
          muted: "#94a3b8",
          accent: "rgb(var(--cp-accent-strong-rgb) / <alpha-value>)",
          accentSoft: "rgb(var(--cp-accent-soft-rgb) / <alpha-value>)",
          amber: "rgb(var(--cp-accent-2-rgb) / <alpha-value>)"
        }
      },
      boxShadow: {
        soft: "0 20px 45px -30px rgba(0, 0, 0, 0.55)",
        panel: "0 24px 60px -36px rgba(2, 6, 23, 0.92)"
      },
      keyframes: {
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" }
        },
        fadeUp: {
          "0%": { opacity: "0", transform: "translateY(10px)" },
          "100%": { opacity: "1", transform: "translateY(0)" }
        }
      },
      animation: {
        shimmer: "shimmer 1.8s linear infinite",
        "fade-up": "fadeUp 0.42s ease-out both"
      }
    }
  },
  plugins: []
};
