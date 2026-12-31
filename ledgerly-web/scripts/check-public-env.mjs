import { loadEnv } from "vite";
import { pathToFileURL } from "node:url";

// Only variable names are ever reported. VITE_* values are public by design.
export function forbiddenPublicNames(env) {
  return Object.keys(env)
    .filter(
      (name) =>
        /^VITE_.*(?:SECRET|PASSWORD|SERVICE_ROLE|PRIVATE_KEY|DATABASE_URL|ACCESS_TOKEN|REFRESH_TOKEN|API_TOKEN|CONNECTION_STRING|REDIS.*(?:TOKEN|URL|KEY)|UPSTASH|QSTASH|RECURRING_WORKER)/i.test(
          name,
        ) &&
        typeof env[name] === "string" &&
        env[name].trim() !== "",
    )
    .sort();
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const unsafe = forbiddenPublicNames({
    ...loadEnv(process.argv[2] || "production", process.cwd(), "VITE_"),
    ...process.env,
  });
  if (unsafe.length) {
    console.error(
      "Remove client-exposed sensitive variables before building: " + unsafe.join(", "),
    );
    process.exitCode = 1;
  }
}
