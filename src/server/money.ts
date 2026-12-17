/**
 * Amounts travel as decimal strings in major units, like "285000.00".
 * Never floats. Extra decimals are truncated, never rounded.
 */
export type Amount = string;

const DECIMAL = /^(\d+)(?:\.(\d+))?$/;

export function toAmount(value: string | bigint): Amount {
  if (typeof value === "bigint") {
    if (value < 0n) throw new TypeError("Keeway: amount must be positive");
    return `${value.toString()}.00`;
  }
  if (typeof value !== "string") {
    throw new TypeError('Keeway: pass amount as a string like "285000.00", never a number');
  }
  const m = DECIMAL.exec(value.trim().replace(/,/g, ""));
  if (!m) throw new TypeError(`Keeway: "${value}" is not a valid amount`);
  const whole = m[1]!.replace(/^0+(?=\d)/, "");
  const fraction = ((m[2] ?? "") + "00").slice(0, 2);
  const out = `${whole}.${fraction}`;
  if (out === "0.00") throw new TypeError("Keeway: amount must be more than zero");
  return out;
}
