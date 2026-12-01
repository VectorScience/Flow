export function assertBinding(binding, linkedRef, environments) {
  if (!/^[a-z]{20}$/u.test(binding.projectRef)) throw new Error("Invalid bound project ref");
  if (linkedRef && linkedRef.trim() !== binding.projectRef)
    throw new Error("CLI linked project differs from binding.json");
  const base = `https://${binding.projectRef}.supabase.co`;
  const expected = {
    SUPABASE_URL: base,
    NEXT_PUBLIC_SUPABASE_URL: base,
    SUPABASE_AUTH_ISSUER: `${base}/auth/v1`,
    SUPABASE_JWKS_URL: `${base}/auth/v1/.well-known/jwks.json`,
  };
  for (const [source, env] of environments) {
    for (const [key, value] of Object.entries(expected)) {
      if (env[key] && env[key].replace(/\/$/u, "") !== value) {
        throw new Error(`${source}: ${key} differs from binding.json (value hidden)`);
      }
    }
    for (const key of [
      "SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    ]) {
      const token = env[key];
      if (!token?.startsWith("eyJ")) continue;
      let payload;
      try {
        payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
      } catch {
        throw new Error(`${source}: malformed ${key} (value hidden)`);
      }
      if (payload.ref && payload.ref !== binding.projectRef)
        throw new Error(`${source}: ${key} belongs to another project (value hidden)`);
      if (key === "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" && payload.role !== "anon")
        throw new Error(`${source}: ${key} must have the anon role (value hidden)`);
    }
    const publicKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (publicKey && !/^(sb_publishable_|eyJ)/u.test(publicKey))
      throw new Error(`${source}: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be publishable (value hidden)`);
  }
}

export function requireProjectToken(credentials) {
  const token = credentials.SUPABASE_ACCESS_TOKEN?.trim();
  if (!token)
    throw new Error(
      "Missing project credential: fill SUPABASE_ACCESS_TOKEN in .env.supabase.local; global login is intentionally ignored",
    );
  return token;
}
