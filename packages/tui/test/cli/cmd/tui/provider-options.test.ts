import { describe, expect, test } from "bun:test"
import {
  deriveCustomProviderID,
  normalizeCustomProviderID,
  providerOptions,
} from "../../../../src/component/dialog-provider"

describe("providerOptions", () => {
  test("includes a synthetic OpenAI-Compatible option for self-hosted custom providers", () => {
    expect(providerOptions([{ id: "llamacpp", name: "Llama.cpp (Local)" }]).at(-1)).toMatchObject({
      title: "OpenAI-Compatible",
      description: "Adicionar API auto-hospedada (vLLM, LocalAI, etc.)",
      category: "Self-Hosted",
    })
  })

  test("groups built-in local engines under Self-Hosted and user-defined ones under Custom", () => {
    expect(providerOptions([{ id: "meu-vllm", name: "Meu vLLM" }])[0]?.category).toBe("Custom")
    expect(providerOptions([{ id: "llamacpp", name: "Llama.cpp (Local)" }])[0]?.category).toBe("Self-Hosted")
  })

  test("keeps self-hosted engines in priority order and sorts custom providers alphabetically", () => {
    expect(
      providerOptions([
        { id: "ollama", name: "Ollama (Local)" },
        { id: "custom-z", name: "Zebra Local" },
        { id: "llamacpp", name: "Llama.cpp (Local)" },
        { id: "custom-a", name: "Alpha Local" },
        { id: "lmstudio", name: "LM Studio (Local)" },
      ]).map((option) => option.value),
    ).toEqual(["llamacpp", "lmstudio", "ollama", "custom-a", "custom-z", "__opencode_custom_provider__"])
  })

  test("does not collide with a configured provider named other", () => {
    const values = providerOptions([{ id: "other", name: "Other Provider" }]).map((option) => option.value)
    expect(new Set(values).size).toBe(values.length)
  })

  test("normalizes and validates custom provider ids", () => {
    expect(normalizeCustomProviderID("  custom-provider  ")).toBe("custom-provider")
    expect(normalizeCustomProviderID("custom_provider")).toBe("custom_provider")
    expect(normalizeCustomProviderID("@ai-sdk/custom-provider")).toBe("custom-provider")
    expect(normalizeCustomProviderID("-custom-provider")).toBeUndefined()
    expect(normalizeCustomProviderID("Custom Provider")).toBeUndefined()
  })

  test("derives unique slug ids from provider display names", () => {
    expect(deriveCustomProviderID("Meu vLLM Local")).toBe("meu-vllm-local")
    expect(deriveCustomProviderID("Meu vLLM Local", ["meu-vllm-local"])).toBe("meu-vllm-local-2")
    expect(deriveCustomProviderID("!!!")).toBe("openai-compatible")
  })
})
