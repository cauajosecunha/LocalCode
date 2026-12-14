// Maps legacy OPENCODE_* env vars to LOCALCODER_* when the latter is unset.
// Runs at import time: entrypoints must import this module first so modules
// that read env at load time see the mapped values.
export function applyEnvCompat(env: Record<string, string | undefined> = process.env) {
  for (const key of Object.keys(env)) {
    if (!key.startsWith("OPENCODE_")) continue
    const next = "LOCALCODER_" + key.slice("OPENCODE_".length)
    if (env[next] === undefined && env[key] !== undefined) env[next] = env[key]
  }
}

applyEnvCompat()