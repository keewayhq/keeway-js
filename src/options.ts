import {
  DEFAULTS,
  MAX_HEIGHT,
  MIN_HEIGHT,
  PREFIXES,
  SHAPES,
  THEMES,
  type Prefix,
  type Shape,
  type Theme,
} from "./constants";

export interface ButtonStyleOptions {
  /** "Pay with" (default), "Checkout with" or "Buy with". */
  prefix?: Prefix;
  /** "black" (default), "white" or "outline". */
  theme?: Theme;
  /** "rect" (default) or "pill". */
  shape?: Shape;
  /** 40 to 55 px. Default 48. */
  height?: number;
  /** Show the methods line under the button, like "Naira or stablecoins". Default true. */
  tagline?: boolean;
}

export type ResolvedStyle = Required<ButtonStyleOptions>;

function pick<T extends string>(list: readonly T[], value: unknown, fallback: T): T {
  if (typeof value !== "string") return fallback;
  const v = value.trim().toLowerCase();
  return list.find((item) => item.toLowerCase() === v) ?? fallback;
}

/** Turns loose input (props or HTML attributes) into valid options. Unknown values fall back to defaults. */
export function resolveStyle(input: Partial<Record<keyof ButtonStyleOptions, unknown>> = {}): ResolvedStyle {
  return {
    prefix: pick(PREFIXES, input.prefix, DEFAULTS.prefix),
    theme: pick(THEMES, input.theme, DEFAULTS.theme),
    shape: pick(SHAPES, input.shape, DEFAULTS.shape),
    height: clampHeight(input.height),
    tagline: toBool(input.tagline, DEFAULTS.tagline),
  };
}

export function clampHeight(value: unknown): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? parseInt(value, 10) : NaN;
  if (!Number.isFinite(n)) return DEFAULTS.height;
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(n)));
}

export function toBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (v === "" || v === "true" || v === "1" || v === "yes") return true;
    if (v === "false" || v === "0" || v === "no") return false;
  }
  return fallback;
}

export function ariaLabel(prefix: Prefix): string {
  return `${prefix} Keeway`;
}
