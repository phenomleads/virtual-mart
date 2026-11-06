// Whether this tab passed the setup checks (Requirement 4: no store without a pass).
const KEY = "vm-setup-ok";

export const setupPass = {
  passed: () => sessionStorage.getItem(KEY) !== null,
  record: () => sessionStorage.setItem(KEY, String(Date.now())),
  clear: () => sessionStorage.removeItem(KEY),
};
