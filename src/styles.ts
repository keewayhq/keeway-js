import { BRAND_TEAL, BRAND_TEAL_LIGHT, type Theme } from "./constants";

interface ThemeTokens {
  bg: string;
  fg: string;
  border: string;
  hover: string;
  pressed: string;
  icon: string;
  disabledBg: string;
  disabledFg: string;
  disabledBorder: string;
  tagline: string;
}

const TAGLINE_GREY = "#6B7178";

export const THEME_TOKENS: Record<Theme, ThemeTokens> = {
  black: {
    bg: "#111418",
    fg: "#FFFFFF",
    border: "#111418",
    hover: "#262B33",
    pressed: "#000000",
    icon: BRAND_TEAL_LIGHT,
    disabledBg: "#A3A7AD",
    disabledFg: "#E7E9EC",
    disabledBorder: "#A3A7AD",
    tagline: TAGLINE_GREY,
  },
  white: {
    bg: "#FFFFFF",
    fg: "#111418",
    border: "#E6E8EB",
    hover: "#F3F4F6",
    pressed: "#E6E8EB",
    icon: BRAND_TEAL,
    disabledBg: "#FFFFFF",
    disabledFg: "#B4B8BE",
    disabledBorder: "#F0F1F3",
    // Made for dark pages, so it takes the text color of the page.
    tagline: "inherit",
  },
  outline: {
    bg: "#FFFFFF",
    fg: "#111418",
    border: "#111418",
    hover: "#F3F4F6",
    pressed: "#E6E8EB",
    icon: BRAND_TEAL,
    disabledBg: "#FFFFFF",
    disabledFg: "#B4B8BE",
    disabledBorder: "#C9CCD1",
    tagline: TAGLINE_GREY,
  },
};

export const FONT_STACK =
  '"Inter Tight", Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export function buttonCss(theme: Theme, height: number, pill: boolean): string {
  const t = THEME_TOKENS[theme];
  const font = Math.round(height * 0.33);
  const icon = Math.round(height * 0.4);
  return `
:host { display: block; width: 100%; min-width: 160px; font-family: ${FONT_STACK}; }
:host([hidden]) { display: none; }
button {
  all: unset; box-sizing: border-box; width: 100%; height: ${height}px;
  display: flex; align-items: center; justify-content: center; gap: ${Math.round(font * 0.35)}px;
  padding: 0 ${Math.round(height * 0.4)}px; cursor: pointer; user-select: none;
  background: ${t.bg}; color: ${t.fg}; border: 1px solid ${t.border};
  border-radius: ${pill ? height / 2 : 8}px;
  font-size: ${font}px; line-height: 1; letter-spacing: 0.01em; white-space: nowrap;
  transition: background-color 120ms ease, border-color 120ms ease;
  -webkit-tap-highlight-color: transparent;
}
button:hover { background: ${t.hover}; }
button:active { background: ${t.pressed}; }
button:focus-visible { outline: 2px solid ${BRAND_TEAL}; outline-offset: 2px; }
button[aria-disabled="true"] {
  cursor: not-allowed; background: ${t.disabledBg}; color: ${t.disabledFg}; border-color: ${t.disabledBorder};
}
button[aria-disabled="true"] .icon { opacity: 0.55; }
button[aria-busy="true"] { cursor: progress; background: ${t.bg}; }
.prefix { font-weight: 400; }
.brand { display: inline-flex; align-items: center; gap: ${Math.round(font * 0.3)}px; font-weight: 600; }
.icon { width: ${Math.round((icon * 43) / 47)}px; height: ${icon}px; flex: none; fill: ${t.icon}; }
.spinner {
  width: ${icon}px; height: ${icon}px; box-sizing: border-box; border-radius: 50%;
  border: 2px solid ${t.icon}; border-right-color: transparent;
  animation: spin 800ms linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 2400ms; } }
.tagline {
  margin-top: 6px; text-align: center; font-size: 12px; line-height: 16px; color: ${t.tagline};
}
`;
}
