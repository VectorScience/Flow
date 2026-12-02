import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { assertBinding, requireProjectToken } from "./lib/supabase-binding.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const readEnv = (path) => (existsSync(path) ? parseEnv(readFileSync(path, "utf8")) : {});
const linkedPath = join(root, "supabase/.temp/project-ref");
const bindingPath = join(root, "supabase/.local/binding.json");
const envNames = [".env", ".env.local", ".env.development", ".env.development.local", ".env.production", ".env.production.local", ".env.test", ".env.test.local"];
const defaultEnvFiles = [...envNames, ...envNames.map((name) => `apps/reader/${name}`)];
const readEnvironments = (files) => [
  ["process environment", process.env],
  ...files.map((path) => [path, readEnv(join(root, path))]),
];

async function configureAppRegistration(projectRef, token) {
  const url = `https://api.supabase.com/v1/projects/${projectRef}/config/auth`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  async function config(method, body) {
    const response = await fetch(url, { method, body, headers, signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`Auth configuration ${method} failed (HTTP ${response.status})`);
    if (method === "GET") return response.json();
  }

  const key = "mailer_templates_confirmation_content";
  const current = await config("GET");
  if (!current.external_email_enabled || current.disable_signup || current.mailer_autoconfirm)
    throw new Error("App registration needs email signup and email confirmation enabled");
  const existing = current[key] ?? "";
  const appTemplate = readFileSync(join(root, "supabase/templates/app-registration.html"), "utf8").trim();
  const prefix = `{{ if .Data.flow_app_registration }}\n${appTemplate}\n{{ else }}\n`;
  const suffix = "\n{{ end }}";
  if (existing.startsWith(prefix) && existing.endsWith(suffix)) {
    console.log("App registration confirmation template already configured");
    return;
  }
  if (existing.includes(".Data.flow_app_registration"))
    throw new Error("An existing App registration template differs from this version. Review it before replacing it.");
  const webTemplate = existing ||
    '<h2>Confirm your signup</h2><p>Follow this link to confirm your account:</p><p><a href="{{ .ConfirmationURL }}">Confirm your email</a></p>';
  const updated = prefix + webTemplate + suffix;
  writeFileSync(join(root, `supabase/.local/app-registration-template-${Date.now()}.json`), JSON.stringify({ [key]: current[key] }, null, 2), { flag: "wx" });
  await config("PATCH", JSON.stringify({ [key]: updated }));
  if ((await config("GET"))[key] !== updated)
    throw new Error("Confirmation template did not match after the update");
  console.log("App signup now uses an email code. The previous web template is preserved.");
}

try {
  const [command = "check", ...extra] = process.argv.slice(2);
  if (extra.length || !["check", "verify", "link", "push-preview", "push", "configure-app-registration"].includes(command))
    throw new Error(
      "Usage: pnpm supabase:check | supabase:verify | supabase:link | supabase:push-preview | supabase:push | supabase:configure-app-registration (no override flags)",
    );
  const hostedRef = process.env.FLOW_SUPABASE_PROJECT_REF?.trim();
  let binding;
  if (existsSync(bindingPath)) {
    try {
      binding = JSON.parse(readFileSync(bindingPath, "utf8"));
    } catch {
      throw new Error("Could not read supabase/.local/binding.json as JSON");
    }
  } else if (command === "check" && hostedRef) {
    binding = { projectRef: hostedRef };
  } else {
    const hasCloudConfig = readEnvironments(defaultEnvFiles).some(([, env]) =>
      ["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_AUTH_ISSUER", "SUPABASE_JWKS_URL"].some((key) => env[key]),
    );
    if (command === "check" && !hasCloudConfig && !existsSync(linkedPath)) {
      console.log("Cloud sync is not configured. The reader can run locally.");
      process.exit(0);
    }
    throw new Error("Missing local project binding. Copy supabase/binding.json to supabase/.local/binding.json and fill in your project details.");
  }
  if (hostedRef && hostedRef !== binding.projectRef)
    throw new Error("FLOW_SUPABASE_PROJECT_REF differs from the local project binding (value hidden)");
  const envFiles = binding.envFiles ?? defaultEnvFiles;
  assertBinding(binding, existsSync(linkedPath) ? readFileSync(linkedPath, "utf8") : undefined, readEnvironments(envFiles));
  console.log("Project binding: configuration verified");
  console.log(`CLI link: ${existsSync(linkedPath) ? "matches" : "not yet linked"}`);
  const credentials = readEnv(join(root, ".env.supabase.local"));
  console.log(
    `Project management credential: ${credentials.SUPABASE_ACCESS_TOKEN ? "configured (not authenticated yet)" : "missing"}`,
  );
  if (command !== "check") {
    const token = requireProjectToken(credentials);
    const response = await fetch(`https://api.supabase.com/v1/projects/${binding.projectRef}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok)
      throw new Error(
        `Target access check failed (HTTP ${response.status}); no CLI operation performed`,
      );
    const project = await response.json();
    if ((project.ref ?? project.id) !== binding.projectRef)
      throw new Error("Remote project ref differs from binding.json");
    if (binding.remoteProjectName && project.name !== binding.remoteProjectName)
      throw new Error("Remote project name differs from binding.json");
    console.log("Remote target identity and management access verified");
    if (command === "configure-app-registration") {
      await configureAppRegistration(binding.projectRef, token);
    } else if (command !== "verify") {
      const linking = command === "link";
      if (!linking && (!existsSync(linkedPath) || readFileSync(linkedPath, "utf8").trim() !== binding.projectRef))
        throw new Error("Run pnpm supabase:link before deploying a migration");
      const env = { ...process.env };
      for (const key of Object.keys(env)) {
        if (/^SUPABASE_/iu.test(key)) delete env[key];
      }
      env.SUPABASE_ACCESS_TOKEN = token;
      env.SUPABASE_HOME = resolve(root, "supabase/.local/cli");
      env.SUPABASE_TELEMETRY_DISABLED = "1";
      if (credentials.SUPABASE_DB_PASSWORD)
        env.SUPABASE_DB_PASSWORD = credentials.SUPABASE_DB_PASSWORD;
      mkdirSync(env.SUPABASE_HOME, { recursive: true });
      const require = createRequire(import.meta.url);
      const cliPackage = require.resolve("supabase/package.json");
      const cliMeta = JSON.parse(readFileSync(cliPackage, "utf8"));
      const cli = resolve(
        cliPackage,
        "..",
        typeof cliMeta.bin === "string" ? cliMeta.bin : cliMeta.bin.supabase,
      );
      const args = linking
        ? ["link", "--project-ref", binding.projectRef]
        : ["db", "push", `--remote=${binding.projectRef}`, "--skip-vault", ...(command === "push-preview" ? ["--dry-run"] : ["--yes"])];
      const result = spawnSync(
        process.execPath,
        [cli, ...args, "--workdir", root],
        { cwd: root, env, stdio: "inherit" },
      );
      if (result.error || result.status !== 0) throw new Error(`Supabase ${command} failed`);
      if (!existsSync(linkedPath) || readFileSync(linkedPath, "utf8").trim() !== binding.projectRef)
        throw new Error("CLI did not persist the expected project link");
      if (linking) console.log("Project link verified; no schema or migration was deployed");
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Supabase binding failed");
  process.exitCode = 1;
}
