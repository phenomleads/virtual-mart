// Secrets Store bindings. They are added in vite.config.ts (programmatic config) so the store id stays
// out of the repo; `wrangler types` cannot see them, so their types are declared here.
interface VirtualMartSecrets {
  /** Site password shared with testers and judges (Requirement 1.1). */
  SITE_PASSWORD: SecretsStoreSecret;
  /** HMAC key for the session cookie. */
  SESSION_KEY: SecretsStoreSecret;
}

declare namespace Cloudflare {
  interface Env extends VirtualMartSecrets {}
}
interface Env extends VirtualMartSecrets {}
