// Test-only bindings, defined in vitest.config.ts (pattern from the official D1 example in workers-sdk:
// fixtures/vitest-plugin-examples/d1/test/env.d.ts). Both Env interfaces get it, because the generated
// worker-configuration.d.ts declares a global Env next to Cloudflare.Env.
interface TestBindings {
  TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
}
declare namespace Cloudflare {
  interface Env extends TestBindings {}
}
interface Env extends TestBindings {}
