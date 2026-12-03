// Username rule (Requirement 1.1, Q31): at least 7 letters or digits. Stored lower case so "Margaret1"
// and "margaret1" are the same shopper. Shared so the login page and the server apply the same rule.
export const USERNAME_MIN = 7;
export const USERNAME_MAX = 32;

export function normalizeUsername(raw: string): string | null {
  const u = raw.trim().toLowerCase();
  return new RegExp(`^[a-z0-9]{${USERNAME_MIN},${USERNAME_MAX}}$`).test(u) ? u : null;
}
