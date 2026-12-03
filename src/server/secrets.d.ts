// Secrets Store bindings. They are added in vite.config.ts (programmatic config) so the store id stays
// out of the repo; `wrangler types` cannot see them, so their types are declared here.
interface VirtualMartSecrets {
  /** Site password shared with testers and judges (Requirement 1.1). */
  SITE_PASSWORD: SecretsStoreSecret;
  /** HMAC key for the session cookie. */
  SESSION_KEY: SecretsStoreSecret;
  /** Cloudflare API token used to mint block party join tokens and enforce the room cap (D41). */
  RTK_API_TOKEN: SecretsStoreSecret;
  /** Admin token for scripts/users.mjs: list and delete usernames (D67). */
  ADMIN_TOKEN: SecretsStoreSecret;
}

declare namespace Cloudflare {
  interface Env extends VirtualMartSecrets {}
}
interface Env extends VirtualMartSecrets {}
