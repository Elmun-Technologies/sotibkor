import type { Config } from "tailwindcss";

/**
 * Rang CSS o'zgaruvchidan keladi (light/dark tema). Oddiy `"var(--x)"` satri
 * bilan Tailwind 3 opacity modifikatorlarini (`bg-ink/40`, `border-foreground/40`)
 * jimgina tashlab yuboradi — CSS umuman generatsiya bo'lmaydi. Funksiya ko'rinishi
 * opacity'ni `color-mix` orqali qo'llaydi.
 */
function themeColor(cssVar: string): string {
  const fn = ({ opacityValue }: { opacityValue?: string }) =>
    // Modifikatorsiz klasslarda Tailwind `var(--tw-*-opacity)` beradi — u holda
    // oddiy var() qoldiramiz (color-mix'ni qo'llamaydigan eski brauzerlar uchun).
    opacityValue === undefined ||
    opacityValue === "1" ||
    opacityValue.startsWith("var(")
      ? `var(${cssVar})`
      : `color-mix(in srgb, var(${cssVar}) calc(${opacityValue} * 100%), transparent)`;
  // Tailwind funksiya qiymatini qo'llaydi, lekin Config turida u yo'q.
  return fn as unknown as string;
}

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: themeColor("--bg"),
        surface: themeColor("--surface"),
        surface2: themeColor("--surface-2"),
        foreground: themeColor("--fg"),
        muted: themeColor("--muted"),
        faint: themeColor("--faint"),
        border: themeColor("--border"),
        hair: themeColor("--hair"),
        ink: themeColor("--ink"),
        onink: themeColor("--on-ink"),
        accent: themeColor("--accent"),
        good: themeColor("--good"),
        warn: themeColor("--warn"),
        bad: themeColor("--bad"),
        live: themeColor("--live"),
        neon: themeColor("--fg"),
        neon2: themeColor("--accent"),
      },
      borderRadius: {
        card: "var(--r-card)",
        lg2: "var(--r-lg)",
      },
      boxShadow: {
        card: "var(--shadow-card)",
        soft: "var(--shadow-soft)",
      },
      fontFamily: {
        sans: ["var(--font-text)", "Arial", "Helvetica", "sans-serif"],
        display: ["var(--font-display)", "var(--font-text)", "Arial", "sans-serif"],
        mono: ["var(--font-data)", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};
export default config;
