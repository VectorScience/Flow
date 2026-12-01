import { test } from "node:test";
import assert from "node:assert/strict";
import { assertBinding, requireProjectToken } from "../lib/supabase-binding.mjs";

const binding = { projectRef: "zyxwvutsrqponmlkjihg" };
test("matching configuration and absent cloud credentials allow offline development", () => {
  assert.doesNotThrow(() =>
    assertBinding(binding, binding.projectRef, [
      ["local", { SUPABASE_URL: "https://zyxwvutsrqponmlkjihg.supabase.co" }],
    ]),
  );
  assert.doesNotThrow(() => assertBinding(binding, undefined, [["local", {}]]));
});
test("wrong link, URL, auth issuer or legacy key is rejected without exposing values", () => {
  assert.throws(
    () => assertBinding(binding, "abcdefghijklmnopqrst", []),
    /linked project differs/u,
  );
  assert.throws(
    () =>
      assertBinding(binding, undefined, [["process", { SUPABASE_URL: "https://wrong.example" }]]),
    /SUPABASE_URL differs/u,
  );
  assert.throws(
    () =>
      assertBinding(binding, undefined, [
        ["web", { NEXT_PUBLIC_SUPABASE_URL: "https://wrong.example" }],
      ]),
    /NEXT_PUBLIC_SUPABASE_URL differs/u,
  );
  assert.throws(
    () =>
      assertBinding(binding, undefined, [
        ["auth", { SUPABASE_AUTH_ISSUER: "https://wrong.example/auth/v1" }],
      ]),
    /SUPABASE_AUTH_ISSUER differs/u,
  );
  const jwt = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ ref: "abcdefghijklmnopqrst" })).toString("base64url")}.secret`;
  assert.throws(
    () => assertBinding(binding, undefined, [["local", { SUPABASE_SERVICE_ROLE_KEY: jwt }]]),
    /belongs to another project \(value hidden\)/u,
  );
});
test("management access requires an explicitly supplied project credential", () => {
  assert.throws(() => requireProjectToken({}), /global login is intentionally ignored/u);
  assert.equal(requireProjectToken({ SUPABASE_ACCESS_TOKEN: " project-token " }), "project-token");
});

test("browser credential accepts publishable keys and rejects privileged keys", () => {
  const validate = (key) => assertBinding(binding, undefined, [
    ["reader", { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key }],
  ]);
  assert.doesNotThrow(() => validate("sb_publishable_sample"));
  assert.throws(() => validate("sb_secret_sample"), /must be publishable/);
  const claims = Buffer.from(JSON.stringify({ ref: binding.projectRef, role: "service_role" })).toString("base64url");
  assert.throws(() => validate("eyJhbGciOiJIUzI1NiJ9." + claims + ".sample"), /must have the anon role/);
});
