// Admin check for the username script (PRD01 D67). The token lives in Secrets Store (VM_ADMIN_TOKEN) and in
// the operator's .env.local; it is never sent to the store page. Compared as SHA-256 digests with
// timingSafeEqual so the comparison time does not reveal how much of a guess was right.

async function digest(value: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
}

export async function adminAuthorized(header: string | undefined, secret: SecretsStoreSecret): Promise<boolean> {
  const given = /^Bearer (.+)$/.exec(header ?? "")?.[1];
  if (!given) return false;
  let expected: string;
  try {
    expected = await secret.get();
  } catch {
    return false; // secret not created yet: admin is off
  }
  if (expected.length < 32) return false;
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  return crypto.subtle.timingSafeEqual(a, b);
}
