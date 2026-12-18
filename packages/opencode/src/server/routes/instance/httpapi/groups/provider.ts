import { ProviderAuth } from "@/provider/auth"
import { Provider } from "@/provider/provider"

import { Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/unstable/httpapi"
import { Authorization } from "../middleware/authorization"
import { InstanceContextMiddleware } from "../middleware/instance-context"
import { WorkspaceRoutingMiddleware, WorkspaceRoutingQuery } from "../middleware/workspace-routing"
import { described } from "./metadata"
import { ProviderV2 } from "@opencode-ai/core/provider"

const root = "/provider"

const ProviderAuthErrorName = Schema.Union([
  Schema.Literal("BadRequest"),
  Schema.Literal("ProviderAuthOauthMissing"),
  Schema.Literal("ProviderAuthOauthCodeMissing"),
  Schema.Literal("ProviderAuthOauthCallbackFailed"),
  Schema.Literal("ProviderAuthValidationFailed"),
])
export class ProviderAuthApiError extends Schema.ErrorClass<ProviderAuthApiError>("ProviderAuthError")(
  {
    name: ProviderAuthErrorName,
    data: Schema.Struct({
      providerID: Schema.optional(ProviderV2.ID),
      field: Schema.optional(Schema.String),
      message: Schema.optional(Schema.String),
      kind: Schema.optional(Schema.String),
    }),
  },
  { httpApiStatus: 400 },
) {}

const ProviderCrudErrorName = Schema.Union([
  Schema.Literal("BadRequest"),
  Schema.Literal("ProviderNotFound"),
  Schema.Literal("ProviderAlreadyExists"),
  Schema.Literal("ProviderProjectScoped"),
])
export class ProviderCrudApiError extends Schema.ErrorClass<ProviderCrudApiError>("ProviderCrudError")(
  {
    name: ProviderCrudErrorName,
    message: Schema.String,
  },
  { httpApiStatus: 400 },
) {}

export const ConfiguredProviderInfo = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  npm: Schema.String,
  baseURL: Schema.String,
  models: Schema.Array(Schema.String),
  hasApiKey: Schema.Boolean,
  source: Schema.Literals(["global", "project"]),
})
export type ConfiguredProviderInfo = typeof ConfiguredProviderInfo.Type

export const ProviderCreateInput = Schema.Struct({
  id: Schema.optional(Schema.String),
  name: Schema.String,
  baseURL: Schema.String,
  models: Schema.optional(Schema.Array(Schema.String)),
  apiKey: Schema.optional(Schema.String),
})

export const ProviderUpdateInput = Schema.Struct({
  name: Schema.optional(Schema.String),
  baseURL: Schema.optional(Schema.String),
  models: Schema.optional(Schema.Array(Schema.String)),
  apiKey: Schema.optional(Schema.String),
  clearApiKey: Schema.optional(Schema.Boolean),
})

export const ProviderApi = HttpApi.make("provider")
  .add(
    HttpApiGroup.make("provider")
      .add(
        HttpApiEndpoint.get("list", root, {
          query: WorkspaceRoutingQuery,
          success: described(Provider.ListResult, "List of providers"),
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "provider.list",
            summary: "List providers",
            description: "Get a list of all available AI providers, including both available and connected ones.",
          }),
        ),
        HttpApiEndpoint.get("configured", `${root}/configured`, {
          query: WorkspaceRoutingQuery,
          success: described(Schema.Array(ConfiguredProviderInfo), "Configured custom providers"),
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "provider.configured",
            summary: "List configured providers",
            description: "Retrieve user-configured custom self-hosted providers.",
          }),
        ),
        HttpApiEndpoint.post("create", root, {
          query: WorkspaceRoutingQuery,
          payload: ProviderCreateInput,
          success: described(ConfiguredProviderInfo, "Created custom provider"),
          error: ProviderCrudApiError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "provider.create",
            summary: "Create provider",
            description: "Create a custom self-hosted AI provider.",
          }),
        ),
        HttpApiEndpoint.put("update", `${root}/:providerID`, {
          params: { providerID: ProviderV2.ID },
          query: WorkspaceRoutingQuery,
          payload: ProviderUpdateInput,
          success: described(ConfiguredProviderInfo, "Updated custom provider"),
          error: ProviderCrudApiError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "provider.update",
            summary: "Update provider",
            description: "Update a custom self-hosted AI provider.",
          }),
        ),
        HttpApiEndpoint.delete("remove", `${root}/:providerID`, {
          params: { providerID: ProviderV2.ID },
          query: WorkspaceRoutingQuery,
          success: described(Schema.Boolean, "Provider deleted"),
          error: ProviderCrudApiError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "provider.remove",
            summary: "Delete provider",
            description: "Delete a custom self-hosted AI provider and its stored credential.",
          }),
        ),
        HttpApiEndpoint.get("auth", `${root}/auth`, {
          query: WorkspaceRoutingQuery,
          success: described(ProviderAuth.Methods, "Provider auth methods"),
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "provider.auth",
            summary: "Get provider auth methods",
            description: "Retrieve available authentication methods for all AI providers.",
          }),
        ),
        HttpApiEndpoint.post("authorize", `${root}/:providerID/oauth/authorize`, {
          params: { providerID: ProviderV2.ID },
          query: WorkspaceRoutingQuery,
          payload: ProviderAuth.AuthorizeInput,
          success: described(Schema.UndefinedOr(ProviderAuth.Authorization), "Authorization URL and method"),
          error: ProviderAuthApiError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "provider.oauth.authorize",
            summary: "Start OAuth authorization",
            description: "Start the OAuth authorization flow for a provider.",
          }),
        ),
        HttpApiEndpoint.post("callback", `${root}/:providerID/oauth/callback`, {
          params: { providerID: ProviderV2.ID },
          query: WorkspaceRoutingQuery,
          payload: ProviderAuth.CallbackInput,
          success: described(Schema.Boolean, "OAuth callback processed successfully"),
          error: ProviderAuthApiError,
        }).annotateMerge(
          OpenApi.annotations({
            identifier: "provider.oauth.callback",
            summary: "Handle OAuth callback",
            description: "Handle the OAuth callback from a provider after user authorization.",
          }),
        ),
      )
      .annotateMerge(
        OpenApi.annotations({
          title: "provider",
          description: "Experimental HttpApi provider routes.",
        }),
      )
      .middleware(InstanceContextMiddleware)
      .middleware(WorkspaceRoutingMiddleware)
      .middleware(Authorization),
  )
  .annotateMerge(
    OpenApi.annotations({
      title: "opencode experimental HttpApi",
      version: "0.0.1",
      description: "Experimental HttpApi surface for selected instance routes.",
    }),
  )
