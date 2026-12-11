import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

/**
 * Avarice 2.O design tokens.
 *
 * Source of truth: download.md (design.md).
 * Do not add one-off colors, radii, spacing, or motion values in components.
 * Every value below is exposed as a semantic token.
 */
const config: Config = {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: { "2xl": "1400px" },
    },
    extend: {
      fontFamily: {
        sans: ["Figtree", "Arial", "sans-serif"],
      },
      fontSize: {
        // download.md typography scale (line heights derived from 24px base).
        xs: ["12.5px", { lineHeight: "18.75px" }],
        sm: ["13px", { lineHeight: "19.5px" }],
        base: ["16px", { lineHeight: "24px" }],
        md: ["13.5px", { lineHeight: "20.25px" }],
        lg: ["14px", { lineHeight: "21px" }],
        xl: ["14.5px", { lineHeight: "21.75px" }],
        "2xl": ["15px", { lineHeight: "22.5px" }],
        "3xl": ["15.5px", { lineHeight: "23.25px" }],
        "4xl": ["16px", { lineHeight: "24px" }],
      },
      colors: {
        // shadcn/ui semantic surface tokens (mapped in src/index.css).
        border: "var(--border)",
        input: "var(--input)",
        ring: "var(--ring)",
        background: "var(--background)",
        foreground: "var(--foreground)",
        primary: {
          DEFAULT: "var(--primary)",
          foreground: "var(--primary-foreground)",
        },
        secondary: {
          DEFAULT: "var(--secondary)",
          foreground: "var(--secondary-foreground)",
        },
        destructive: {
          DEFAULT: "var(--destructive)",
          foreground: "var(--destructive-foreground)",
        },
        success: {
          DEFAULT: "var(--success)",
          foreground: "var(--success-foreground)",
        },
        warning: {
          DEFAULT: "var(--warning)",
          foreground: "var(--warning-foreground)",
        },
        chart: {
          1: "var(--chart-1)",
          2: "var(--chart-2)",
          3: "var(--chart-3)",
          4: "var(--chart-4)",
          5: "var(--chart-5)",
        },
        muted: {
          DEFAULT: "var(--muted)",
          foreground: "var(--muted-foreground)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          foreground: "var(--accent-foreground)",
        },
        popover: {
          DEFAULT: "var(--popover)",
          foreground: "var(--popover-foreground)",
        },
        card: {
          DEFAULT: "var(--card)",
          foreground: "var(--card-foreground)",
        },
        // Direct brand tokens from download.md.
        ink: {
          primary: "var(--color-text-primary)",
          secondary: "var(--color-text-secondary)",
          tertiary: "var(--color-text-tertiary)",
        },
        surface: {
          muted: "var(--color-surface-muted)",
          base: "var(--color-surface-base)",
          raised: "var(--color-surface-raised)",
        },
        brand: {
          accent: "var(--color-accent)",
          danger: "var(--color-danger)",
        },
      },
      spacing: {
        // download.md spacing scale: 1px, 3px, 4px, 4.4px, 5.4px, 8px, 10px, 11px.
        "space-1": "var(--space-1)",
        "space-2": "var(--space-2)",
        "space-3": "var(--space-3)",
        "space-4": "var(--space-4)",
        "space-5": "var(--space-5)",
        "space-6": "var(--space-6)",
        "space-7": "var(--space-7)",
        "space-8": "var(--space-8)",
      },
      borderRadius: {
        xs: "var(--radius-xs)",
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
        "2xl": "var(--radius-2xl)",
        step7: "var(--radius-step7)",
        step8: "var(--radius-step8)",
      },
      boxShadow: {
        "1": "var(--shadow-1)",
        brand: "var(--shadow-1)",
      },
      transitionDuration: {
        instant: "var(--motion-instant)",
        fast: "var(--motion-fast)",
        normal: "var(--motion-normal)",
        slow: "var(--motion-slow)",
        slower: "var(--motion-slower)",
        step6: "var(--motion-step6)",
        step7: "var(--motion-step7)",
        step8: "var(--motion-step8)",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
      },
      animation: {
        "fade-in": "fade-in var(--motion-normal) ease-out",
      },
    },
  },
  plugins: [animate],
};

export default config;
