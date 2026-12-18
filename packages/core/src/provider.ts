export * as ProviderV2 from "./provider"

import { Types } from "effect"
import { Provider } from "@opencode-ai/schema/provider"

export const ID = Provider.ID
export type ID = typeof ID.Type

export const AISDK = Provider.AISDK

export const Native = Provider.Native

export const Api = Provider.Api
export type Api = Provider.Api
export type MutableApi<T extends Api = Api> = T extends Api
  ? Omit<Types.DeepMutable<T>, "settings"> & (undefined extends T["settings"] ? { settings?: any } : { settings: any })
  : never

export const Request = Provider.Request
export type Request = Provider.Request

export const Info = Provider.Info
export type Info = Provider.Info

export const CUSTOM_PROVIDER_ID_PATTERN = /^[a-z0-9][a-z0-9-_]*$/
export const PROVIDER_BASE_URL_PATTERN = /^https?:\/\/\S+$/

export function normalizeCustomProviderID(value: string) {
  const providerID = value.trim().replace(/^@ai-sdk\//, "")
  if (!CUSTOM_PROVIDER_ID_PATTERN.test(providerID)) return
  return providerID
}

export function deriveCustomProviderID(name: string, existingIDs?: Iterable<string>) {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
  const base = CUSTOM_PROVIDER_ID_PATTERN.test(slug) ? slug : "openai-compatible"
  const taken = new Set(existingIDs ?? [])
  if (!taken.has(base)) return base
  let index = 2
  while (taken.has(`${base}-${index}`)) index++
  return `${base}-${index}`
}

export function isValidProviderBaseURL(value: string) {
  return PROVIDER_BASE_URL_PATTERN.test(value.trim())
}

export function parseProviderModelList(value: string) {
  return Array.from(
    new Set(
      value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  )
}

export type MutableInfo = Omit<Types.DeepMutable<Info>, "api"> & { api: MutableApi }
