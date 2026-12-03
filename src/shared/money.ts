// Money is always whole cents (integers) in code; text is produced only here.

/** "$3.49" for screens and model context. */
export function formatDollars(cents: number): string {
  assertCents(cents);
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}$${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** "3 dollars and 49 cents" for speech (Requirement 7.7). */
export function spokenMoney(dollars: number, cents: number): string {
  const d = dollars === 1 ? "1 dollar" : `${dollars} dollars`;
  const c = cents === 1 ? "1 cent" : `${cents} cents`;
  if (dollars === 0) return c;
  return cents === 0 ? d : `${d} and ${c}`;
}

export function assertCents(cents: number): void {
  if (!Number.isSafeInteger(cents)) throw new RangeError(`Money must be whole cents, got ${cents}`);
}
