import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

/**
 * Avarice 2.O design tokens.
 *
 * Source of truth: new_design.md (Fabric.vc design system).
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
        sans: ["Ralegrotesk Regular", "Arial", "sans-serif"],
      },
      fontSize: {
        // new_design.md typography scale (base 16px / 22px line height).
        xs: ["11.01px", { lineHeight: "16px" }],
        sm: ["11.62px", { lineHeight: "17px" }],
        base: ["16px", { lineHeight: "22px" }],
        md: ["12px", { lineHeight: "18px" }],
        lg: ["14px", { lineHeight: "21px" }],
        xl: ["16px", { lineHeight: "22px" }],
        "2xl": ["17.42px", { lineHeight: "23px" }],
        "3xl": ["17.73px", { lineHeight: "24px" }],
        "4xl": ["18px", { lineHeight: "24px" }],
        // Display extension for the public landing surface; keeps marketing
        // hierarchy while product pages stay on the base scale.
        "5xl": ["28px", { lineHeight: "34px" }],
        "6xl": ["40px", { lineHeight: "46px" }],
      },
      colors: {
        // shadcn/ui semantic surface tokens (mapped in src/index.css).
        // Channel syntax keeps Tailwind opacity modifiers working.
        border: "rgb(var(--border-rgb) / <alpha-value>)",
        input: "rgb(var(--input-rgb) / <alpha-value>)",
        ring: "rgb(var(--ring-rgb) / <alpha-value>)",
        background: "rgb(var(--background-rgb) / <alpha-value>)",
        foreground: "rgb(var(--foreground-rgb) / <alpha-value>)",
        primary: {
          DEFAULT: "rgb(var(--primary-rgb) / <alpha-value>)",
          foreground: "rgb(var(--primary-foreground-rgb) / <alpha-value>)",
        },
        secondary: {
          DEFAULT: "rgb(var(--secondary-rgb) / <alpha-value>)",
          foreground: "rgb(var(--secondary-foreground-rgb) / <alpha-value>)",
        },
        destructive: {
          DEFAULT: "rgb(var(--destructive-rgb) / <alpha-value>)",
          foreground: "rgb(var(--destructive-foreground-rgb) / <alpha-value>)",
        },
        success: {
          DEFAULT: "rgb(var(--success-rgb) / <alpha-value>)",
          foreground: "rgb(var(--success-foreground-rgb) / <alpha-value>)",
        },
        warning: {
          DEFAULT: "rgb(var(--warning-rgb) / <alpha-value>)",
          foreground: "rgb(var(--warning-foreground-rgb) / <alpha-value>)",
        },
        chart: {
          1: "var(--chart-1)",
          2: "var(--chart-2)",
          3: "var(--chart-3)",
          4: "var(--chart-4)",
          5: "var(--chart-5)",
        },
        muted: {
          DEFAULT: "rgb(var(--muted-rgb) / <alpha-value>)",
          foreground: "rgb(var(--muted-foreground-rgb) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "rgb(var(--accent-rgb) / <alpha-value>)",
          foreground: "rgb(var(--accent-foreground-rgb) / <alpha-value>)",
        },
        popover: {
          DEFAULT: "rgb(var(--popover-rgb) / <alpha-value>)",
          foreground: "rgb(var(--popover-foreground-rgb) / <alpha-value>)",
        },
        card: {
          DEFAULT: "rgb(var(--card-rgb) / <alpha-value>)",
          foreground: "rgb(var(--card-foreground-rgb) / <alpha-value>)",
        },
        // Direct brand tokens from new_design.md.
        ink: {
          primary: "rgb(var(--color-text-primary-rgb) / <alpha-value>)",
          secondary: "rgb(var(--color-text-secondary-rgb) / <alpha-value>)",
          tertiary: "rgb(var(--color-text-tertiary-rgb) / <alpha-value>)",
          inverse: "rgb(var(--color-text-inverse-rgb) / <alpha-value>)",
        },
        surface: {
          muted: "rgb(var(--color-surface-muted-rgb) / <alpha-value>)",
          base: "rgb(var(--color-surface-base-rgb) / <alpha-value>)",
          raised: "rgb(var(--color-surface-raised-rgb) / <alpha-value>)",
          strong: "rgb(var(--color-surface-strong-rgb) / <alpha-value>)",
        },
        brand: {
          accent: "rgb(var(--color-accent-rgb) / <alpha-value>)",
          danger: "rgb(var(--color-danger-rgb) / <alpha-value>)",
        },
      },
      spacing: {
        // new_design.md spacing scale: 5px, 8px, 9px, 10px, 12px, 14px, 15px, 16px.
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
