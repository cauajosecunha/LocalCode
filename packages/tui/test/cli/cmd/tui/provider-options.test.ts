import { describe, expect, test } from "bun:test"
import {
  deriveCustomProviderID,
  normalizeCustomProviderID,
  providerOptions,
} from "../../../../src/component/dialog-provider"

describe("providerOptions", () => {
  test("returns only the synthetic add-provider option when no providers are configured", () => {
    expect(providerOptions([])).toEqual([
      {
        type: "custom",
        title: "+ Adicionar provedor",
        value: "__opencode_custom_provider__",
        description: "Adicionar API auto-hospedada (OpenAI-Compatible)",
        category: "Provedores",
      },
    ])
  })

  test("groups all user-defined providers under Provedores configurados and sorts alphabetically", () => {
    const options = providerOptions([
      { id: "custom-z", name: "Zebra Local" },
      { id: "custom-a", name: "Alpha Local" },
    ])
    expect(options.map((option) => option.value)).toEqual([
      "custom-a",
      "custom-z",
      "__opencode_custom_provider__",
    ])
    expect(options[0]?.category).toBe("Provedores configurados")
    expect(options[1]?.category).toBe("Provedores configurados")
    expect(options[2]?.category).toBe("Ações")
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
