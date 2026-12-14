import { expect, test } from "bun:test"
import { applyEnvCompat } from "@opencode-ai/core/env-compat"

test("maps legacy OPENCODE_* to LOCALCODER_* when unset", () => {
  const env: Record<string, string | undefined> = { OPENCODE_PURE: "1", OPENCODE_CLIENT: "desktop" }
  applyEnvCompat(env)
  expect(env.LOCALCODER_PURE).toBe("1")
  expect(env.LOCALCODER_CLIENT).toBe("desktop")
})

test("keeps LOCALCODER_* when both are set", () => {
  const env: Record<string, string | undefined> = { OPENCODE_PURE: "1", LOCALCODER_PURE: "0" }
  applyEnvCompat(env)
  expect(env.LOCALCODER_PURE).toBe("0")
})

test("ignores unrelated keys", () => {
  const env: Record<string, string | undefined> = { OPENCODE: "1", PATH: "/bin", LOCALCODER_TEST_HOME: "/tmp" }
  applyEnvCompat(env)
  expect(env.LOCALCODER_TEST_HOME).toBe("/tmp")
  expect(Object.keys(env).sort()).toEqual(["LOCALCODER_TEST_HOME", "OPENCODE", "PATH"])
})