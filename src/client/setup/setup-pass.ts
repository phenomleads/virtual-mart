// Whether setup passed during this page load (Requirement 4: no store without a pass).
// Kept in memory only, not in sessionStorage: a reload or a new visit always goes through setup again
// (user, 2026-11-06: "do not cache setup").
let passedAt: number | null = null;

export const setupPass = {
  passed: () => passedAt !== null,
  record: () => {
    passedAt = Date.now();
  },
  clear: () => {
    passedAt = null;
  },
};
