import type { Argv } from "yargs"
import { Auth } from "../../auth"
import { cmd } from "./cmd"
import { CliError, effectCmd, fail } from "../effect-cmd"
import { UI } from "../ui"
import * as Prompt from "../effect/prompt"
import { ModelsDev } from "@opencode-ai/core/models-dev"

import { map, pipe, sortBy, values } from "remeda"
import path from "path"
import os from "os"
import { Config } from "@/config/config"
import { Global } from "@opencode-ai/core/global"
import { Plugin } from "../../plugin"
import type { Hooks } from "@opencode-ai/plugin"
import {
  deriveCustomProviderID,
  isValidProviderBaseURL,
  parseProviderModelList,
} from "@opencode-ai/core/provider"
import type { ConfigProviderV1 } from "@opencode-ai/core/v1/config/provider"
import { Process } from "@/util/process"
import { errorMessage } from "@/util/error"
import { text } from "node:stream/consumers"
import { Effect, Option } from "effect"

type PluginAuth = NonNullable<Hooks["auth"]>

const promptValue = <Value>(value: Option.Option<Value>) => {
  if (Option.isNone(value)) return Effect.die(new UI.CancelledError())
  return Effect.succeed(value.value)
}

const put = Effect.fn("Cli.providers.put")(function* (key: string, info: Auth.Info) {
  const auth = yield* Auth.Service
  yield* Effect.orDie(auth.set(key, info))
})

const cliTry = <Value>(message: string, fn: () => PromiseLike<Value>) =>
  Effect.tryPromise({
    try: fn,
    catch: (error) => new CliError({ message: message + errorMessage(error) }),
  })

const handlePluginAuth = Effect.fn("Cli.providers.pluginAuth")(function* (
  plugin: { auth: PluginAuth },
  provider: string,
  methodName?: string,
) {
  const index = yield* Effect.gen(function* () {
    if (!methodName) {
      if (plugin.auth.methods.length <= 1) return 0
      return yield* promptValue(
        yield* Prompt.select({
          message: "Login method",
          options: plugin.auth.methods.map((x, index) => ({
            label: x.label,
            value: index,
          })),
        }),
      )
    }
    const match = plugin.auth.methods.findIndex((x) => x.label.toLowerCase() === methodName.toLowerCase())
    if (match === -1) {
      return yield* fail(
        `Unknown method "${methodName}" for ${provider}. Available: ${plugin.auth.methods.map((x) => x.label).join(", ")}`,
      )
    }
    return match
  })
  const method = plugin.auth.methods[index]

  yield* Effect.sleep("10 millis")
  const inputs: Record<string, string> = {}
  if (method.prompts) {
    for (const prompt of method.prompts) {
      if (prompt.when) {
        const value = inputs[prompt.when.key]
        if (value === undefined) continue
        const matches = prompt.when.op === "eq" ? value === prompt.when.value : value !== prompt.when.value
        if (!matches) continue
      }
      if (prompt.condition && !prompt.condition(inputs)) continue
      if (prompt.type === "select") {
        const value = yield* Prompt.select({
          message: prompt.message,
          options: prompt.options,
        })
        inputs[prompt.key] = yield* promptValue(value)
        continue
      }
      const value = yield* Prompt.text({
        message: prompt.message,
        placeholder: prompt.placeholder,
        validate: prompt.validate ? (v) => prompt.validate!(v ?? "") : undefined,
      })
      inputs[prompt.key] = yield* promptValue(value)
    }
  }

  if (method.type === "oauth") {
    const authorize = yield* cliTry("Failed to authorize: ", () => method.authorize(inputs))

    if (authorize.url) {
      yield* Prompt.log.info("Go to: " + authorize.url)
    }

    if (authorize.method === "auto") {
      if (authorize.instructions) {
        yield* Prompt.log.info(authorize.instructions)
      }
      const spinner = Prompt.spinner()
      yield* spinner.start("Waiting for authorization...")
      const result = yield* cliTry("Failed to authorize: ", () => authorize.callback())
      if (result.type === "failed") {
        yield* spinner.stop("Failed to authorize", 1)
      }
      if (result.type === "success") {
        const saveProvider = result.provider ?? provider
        if ("refresh" in result) {
          const { type: _, provider: __, refresh, access, expires, ...extraFields } = result
          yield* put(saveProvider, {
            type: "oauth",
            refresh,
            access,
            expires,
            ...extraFields,
          })
        }
        if ("key" in result) {
          yield* put(saveProvider, {
            type: "api",
            key: result.key,
            ...(result.metadata ? { metadata: result.metadata } : {}),
          })
        }
        yield* spinner.stop("Login successful")
      }
    }

    if (authorize.method === "code") {
      const code = yield* Prompt.text({
        message: "Paste the authorization code here: ",
        validate: (x) => (x && x.length > 0 ? undefined : "Required"),
      })
      const authorizationCode = yield* promptValue(code)
      const result = yield* cliTry("Failed to authorize: ", () => authorize.callback(authorizationCode))
      if (result.type === "failed") {
        yield* Prompt.log.error("Failed to authorize")
      }
      if (result.type === "success") {
        const saveProvider = result.provider ?? provider
        if ("refresh" in result) {
          const { type: _, provider: __, refresh, access, expires, ...extraFields } = result
          yield* put(saveProvider, {
            type: "oauth",
            refresh,
            access,
            expires,
            ...extraFields,
          })
        }
        if ("key" in result) {
          yield* put(saveProvider, {
            type: "api",
            key: result.key,
            ...(result.metadata ? { metadata: result.metadata } : {}),
          })
        }
        yield* Prompt.log.success("Login successful")
      }
    }

    yield* Prompt.outro("Done")
    return true
  }

  if (method.type === "api") {
    const key = yield* Prompt.password({
      message: "Enter your API key",
      validate: (x) => (x && x.length > 0 ? undefined : "Required"),
    })
    const apiKey = yield* promptValue(key)

    const metadata = Object.keys(inputs).length ? { metadata: inputs } : {}
    const authorizeApi = method.authorize
    if (!authorizeApi) {
      yield* put(provider, {
        type: "api",
        key: apiKey,
        ...metadata,
      })
      yield* Prompt.outro("Done")
      return true
    }

    const result = yield* cliTry("Failed to authorize: ", () => authorizeApi(inputs))
    if (result.type === "failed") {
      yield* Prompt.log.error("Failed to authorize")
    }
    if (result.type === "success") {
      const saveProvider = result.provider ?? provider
      const merged = { ...(metadata.metadata ?? {}), ...(result.metadata ?? {}) }
      yield* put(saveProvider, {
        type: "api",
        key: result.key ?? apiKey,
        ...(Object.keys(merged).length ? { metadata: merged } : {}),
      })
      yield* Prompt.log.success("Login successful")
    }
    yield* Prompt.outro("Done")
    return true
  }

  return false
})

export function resolvePluginProviders(input: {
  hooks: Hooks[]
  existingProviders: Record<string, unknown>
  disabled: Set<string>
  enabled?: Set<string>
  providerNames: Record<string, string | undefined>
}): Array<{ id: string; name: string }> {
  const seen = new Set<string>()
  const result: Array<{ id: string; name: string }> = []

  for (const hook of input.hooks) {
    if (!hook.auth) continue
    const id = hook.auth.provider
    if (seen.has(id)) continue
    seen.add(id)
    if (Object.hasOwn(input.existingProviders, id)) continue
    if (input.disabled.has(id)) continue
    if (input.enabled && !input.enabled.has(id)) continue
    result.push({
      id,
      name: input.providerNames[id] ?? id,
    })
  }

  return result
}

export const ProvidersCommand = cmd({
  command: "providers",
  aliases: ["auth"],
  describe: "gerenciar provedores de IA e credenciais",
  builder: (yargs) =>
    yargs
      .command(ProvidersListCommand)
      .command(ProvidersAddCommand)
      .command(ProvidersEditCommand)
      .command(ProvidersRemoveCommand)
      .command(ProvidersLoginCommand)
      .command(ProvidersLogoutCommand)
      .demandCommand(),
  async handler() {},
})

export const ProvidersListCommand = effectCmd({
  command: "list",
  aliases: ["ls"],
  describe: "list configured providers and credentials",
  // Lists global provider config + credentials; no project instance needed.
  instance: false,
  handler: Effect.fn("Cli.providers.list")(function* (_args) {
    const authSvc = yield* Auth.Service
    const cfgSvc = yield* Config.Service
    const modelsDev = yield* ModelsDev.Service

    UI.empty()
    const globalConfig = yield* cfgSvc.getGlobal()
    const credentials = yield* Effect.orDie(authSvc.all())
    const configured = Object.entries(globalConfig.provider ?? {})

    yield* Prompt.intro("Configured providers")
    if (configured.length === 0) {
      yield* Prompt.log.info("Nenhum provedor configurado. Use `localcoder providers add` ou `/providers` na TUI.")
    }
    for (const [id, entry] of configured) {
      const baseURL = typeof entry.options?.baseURL === "string" ? entry.options.baseURL : (entry.api ?? "")
      const models = Object.keys(entry.models ?? {})
      const hasKey = Boolean(credentials[id]) || typeof entry.options?.apiKey === "string"
      const meta = [baseURL, models.length ? models.join(", ") : "auto-detect", hasKey ? "API key" : undefined]
        .filter(Boolean)
        .join(" · ")
      yield* Prompt.log.info(`${entry.name ?? id} ${UI.Style.TEXT_DIM}(${id}) ${meta}`)
    }
    yield* Prompt.outro(`${configured.length} provider${configured.length === 1 ? "" : "s"}`)

    const results = Object.entries(credentials)
    if (results.length > 0) {
      const authPath = path.join(Global.Path.data, "auth.json")
      const homedir = os.homedir()
      const displayPath = authPath.startsWith(homedir) ? authPath.replace(homedir, "~") : authPath
      const database = yield* modelsDev.get()
      UI.empty()
      yield* Prompt.intro(`Credentials ${UI.Style.TEXT_DIM}${displayPath}`)
      for (const [providerID, result] of results) {
        const name = globalConfig.provider?.[providerID]?.name ?? database[providerID]?.name ?? providerID
        yield* Prompt.log.info(`${name} ${UI.Style.TEXT_DIM}${result.type}`)
      }
      yield* Prompt.outro(`${results.length} credentials`)
    }
  }),
})

export const ProvidersAddCommand = effectCmd({
  command: "add",
  describe: "add a custom self-hosted OpenAI-compatible provider",
  instance: false,
  handler: Effect.fn("Cli.providers.add")(function* () {
    const cfgSvc = yield* Config.Service

    UI.empty()
    yield* Prompt.intro("Add provider (OpenAI-Compatible)")

    const name = (yield* promptValue(
      yield* Prompt.text({
        message: "Provider name",
        placeholder: "Ex.: Meu vLLM, LocalAI, Ollama",
        validate: (v) => (v && v.trim().length > 0 ? undefined : "Required"),
      }),
    )).trim()

    const baseURL = (yield* promptValue(
      yield* Prompt.text({
        message: "Base URL",
        placeholder: "http://127.0.0.1:8000/v1",
        validate: (v) =>
          v && isValidProviderBaseURL(v) ? undefined : "Informe uma URL válida começando com http:// ou https://",
      }),
    )).trim()

    const modelsInput = yield* promptValue(
      yield* Prompt.text({
        message: "Model IDs (optional, comma-separated; leave empty to auto-detect via /v1/models)",
        placeholder: "Leave empty to auto-detect",
      }),
    )

    const apiKey = (yield* promptValue(
      yield* Prompt.password({
        message: "API key (optional, press Enter to skip)",
      }),
    )).trim()

    const globalConfig = yield* cfgSvc.getGlobal()
    const providerID = deriveCustomProviderID(name, Object.keys(globalConfig.provider ?? {}))
    const modelIDs = parseProviderModelList(modelsInput)

    const entry: ConfigProviderV1.Info = {
      npm: "@ai-sdk/openai-compatible",
      name,
      options: { baseURL },
      ...(modelIDs.length > 0 ? { models: Object.fromEntries(modelIDs.map((id) => [id, { name: id }])) } : {}),
    }

    yield* cfgSvc.upsertProvider(providerID, entry)
    if (apiKey) {
      yield* put(providerID, { type: "api", key: apiKey })
    }
    yield* Prompt.outro(`Provider "${name}" (${providerID}) added`)
  }),
})

export const ProvidersEditCommand = effectCmd({
  command: "edit [provider]",
  describe: "edit a configured provider",
  builder: (yargs) =>
    yargs.positional("provider", {
      describe: "provider id or name to edit",
      type: "string",
    }),
  instance: false,
  handler: Effect.fn("Cli.providers.edit")(function* (args) {
    const authSvc = yield* Auth.Service
    const cfgSvc = yield* Config.Service

    UI.empty()
    yield* Prompt.intro("Edit provider")
    const globalConfig = yield* cfgSvc.getGlobal()
    const configured = Object.entries(globalConfig.provider ?? {})
    if (configured.length === 0) {
      yield* Prompt.log.error("Nenhum provedor configurado.")
      return
    }

    const providerID = args.provider
      ? configured.find(
          ([id, entry]) => id === args.provider || entry.name?.toLowerCase() === args.provider?.toLowerCase(),
        )?.[0]
      : yield* promptValue(
          yield* Prompt.autocomplete({
            message: "Select provider",
            maxItems: 8,
            options: configured.map(([id, entry]) => ({
              label: `${entry.name ?? id} (${id})`,
              value: id,
              hint: typeof entry.options?.baseURL === "string" ? entry.options.baseURL : entry.api,
            })),
          }),
        )

    if (!providerID) return yield* fail(`Unknown configured provider "${args.provider}"`)
    const existing = globalConfig.provider?.[providerID]
    if (!existing) return yield* fail(`Unknown configured provider "${providerID}"`)

    const currentBaseURL =
      typeof existing.options?.baseURL === "string" ? existing.options.baseURL : (existing.api ?? "")
    const currentModels = Object.keys(existing.models ?? {}).join(", ")

    const name = (yield* promptValue(
      yield* Prompt.text({
        message: "Provider name",
        initialValue: existing.name ?? providerID,
        validate: (v) => (v && v.trim().length > 0 ? undefined : "Required"),
      }),
    )).trim()

    const baseURL = (yield* promptValue(
      yield* Prompt.text({
        message: "Base URL",
        initialValue: currentBaseURL,
        validate: (v) =>
          v && isValidProviderBaseURL(v) ? undefined : "Informe uma URL válida começando com http:// ou https://",
      }),
    )).trim()

    const modelsInput = yield* promptValue(
      yield* Prompt.text({
        message: "Model IDs (comma-separated; leave empty to auto-detect via /v1/models)",
        initialValue: currentModels,
      }),
    )

    const apiKeyInput = (yield* promptValue(
      yield* Prompt.password({
        message: "New API key (leave empty to keep current, or type '-' to remove)",
      }),
    )).trim()

    const modelIDs = parseProviderModelList(modelsInput)
    const { models: _oldModels, ...rest } = existing
    const options = { ...existing.options, baseURL }
    if (apiKeyInput === "-") delete options.apiKey

    const next: ConfigProviderV1.Info = {
      ...rest,
      npm: existing.npm ?? "@ai-sdk/openai-compatible",
      name,
      options,
      ...(modelIDs.length > 0
        ? { models: Object.fromEntries(modelIDs.map((id) => [id, existing.models?.[id] ?? { name: id }])) }
        : {}),
    }

    yield* cfgSvc.upsertProvider(providerID, next)
    if (apiKeyInput === "-") {
      yield* Effect.orDie(authSvc.remove(providerID))
    }
    if (apiKeyInput && apiKeyInput !== "-") {
      yield* put(providerID, { type: "api", key: apiKeyInput })
    }
    yield* Prompt.outro(`Provider "${name}" (${providerID}) updated`)
  }),
})

export const ProvidersRemoveCommand = effectCmd({
  command: "remove [provider]",
  aliases: ["rm", "delete"],
  describe: "remove a configured provider",
  builder: (yargs) =>
    yargs.positional("provider", {
      describe: "provider id or name to remove",
      type: "string",
    }),
  instance: false,
  handler: Effect.fn("Cli.providers.remove")(function* (args) {
    const authSvc = yield* Auth.Service
    const cfgSvc = yield* Config.Service

    UI.empty()
    yield* Prompt.intro("Remove provider")
    const globalConfig = yield* cfgSvc.getGlobal()
    const configured = Object.entries(globalConfig.provider ?? {})
    if (configured.length === 0) {
      yield* Prompt.log.error("Nenhum provedor configurado.")
      return
    }

    const providerID = args.provider
      ? configured.find(
          ([id, entry]) => id === args.provider || entry.name?.toLowerCase() === args.provider?.toLowerCase(),
        )?.[0]
      : yield* promptValue(
          yield* Prompt.autocomplete({
            message: "Select provider to remove",
            maxItems: 8,
            options: configured.map(([id, entry]) => ({
              label: `${entry.name ?? id} (${id})`,
              value: id,
              hint: typeof entry.options?.baseURL === "string" ? entry.options.baseURL : entry.api,
            })),
          }),
        )

    if (!providerID) return yield* fail(`Unknown configured provider "${args.provider}"`)
    yield* cfgSvc.removeProvider(providerID)
    yield* Effect.orDie(authSvc.remove(providerID))
    yield* Prompt.outro(`Provider "${providerID}" removed`)
  }),
})

export const ProvidersLoginCommand = effectCmd({
  command: "login [url]",
  describe: "log in to a provider",
  // URL login skips instance bootstrap, which would load remote config with the stale token and crash before re-auth.
  instance: (args) => !args.url,
  builder: (yargs: Argv) =>
    yargs
      .positional("url", {
        describe: "opencode auth provider",
        type: "string",
      })
      .option("provider", {
        alias: ["p"],
        describe: "provider id or name to log in to (skips provider selection)",
        type: "string",
      })
      .option("method", {
        alias: ["m"],
        describe: "login method label (skips method selection)",
        type: "string",
      }),
  handler: Effect.fn("Cli.providers.login")(function* (args) {
    const authSvc = yield* Auth.Service

    UI.empty()
    yield* Prompt.intro("Add credential")
    if (args.url) {
      const url = args.url.replace(/\/+$/, "")
      const wellknown = (yield* cliTry(`Failed to load auth provider metadata from ${url}: `, () =>
        fetch(`${url}/.well-known/opencode`).then((x) => x.json()),
      )) as {
        auth: { command: string[]; env: string }
      }
      yield* Prompt.log.info(`Running \`${wellknown.auth.command.join(" ")}\``)
      const abort = new AbortController()
      const proc = Process.spawn(wellknown.auth.command, { stdout: "pipe", stderr: "inherit", abort: abort.signal })
      if (!proc.stdout) {
        yield* Prompt.log.error("Failed")
        yield* Prompt.outro("Done")
        return
      }
      const [exit, token] = yield* cliTry("Failed to run auth provider command: ", () =>
        Promise.all([proc.exited, text(proc.stdout!)]),
      ).pipe(Effect.ensuring(Effect.sync(() => abort.abort())))
      if (exit !== 0) {
        yield* Prompt.log.error("Failed")
        yield* Prompt.outro("Done")
        return
      }
      yield* Effect.orDie(authSvc.set(url, { type: "wellknown", key: wellknown.auth.env, token: token.trim() }))
      yield* Prompt.log.success("Logged into " + url)
      yield* Prompt.outro("Done")
      return
    }

    const cfgSvc = yield* Config.Service
    const pluginSvc = yield* Plugin.Service
    const modelsDev = yield* ModelsDev.Service
    yield* Effect.ignore(modelsDev.refresh(true))

    const config = yield* cfgSvc.get()

    const disabled = new Set(config.disabled_providers ?? [])
    const enabled = config.enabled_providers ? new Set(config.enabled_providers) : undefined

    const allProviders = yield* modelsDev.get()
    const configured = config.provider ?? {}
    const providers: Record<string, { id: string; name: string }> = {}
    const isAllowed = (id: string) =>
      (!enabled || enabled.has(id)) &&
      !disabled.has(id) &&
      (id in configured || (enabled !== undefined && enabled.has(id)))

    for (const [key, value] of Object.entries(allProviders)) {
      if (!isAllowed(key)) continue
      providers[key] = {
        id: key,
        name: configured[key]?.name ?? value.name ?? key,
      }
    }
    for (const [key, entry] of Object.entries(configured)) {
      if (key in providers || !isAllowed(key)) continue
      providers[key] = { id: key, name: entry.name ?? key }
    }
    const hooks = yield* pluginSvc.list()

    const pluginProviders = resolvePluginProviders({
      hooks,
      existingProviders: providers,
      disabled,
      enabled,
      providerNames: Object.fromEntries(Object.entries(configured).map(([id, p]) => [id, p.name])),
    })
    const options = [
      ...pipe(
        providers,
        values(),
        sortBy((x) => x.name ?? x.id),
        map((x) => ({
          label: x.name,
          value: x.id,
          hint:
            typeof configured[x.id]?.options?.baseURL === "string"
              ? configured[x.id]?.options?.baseURL
              : configured[x.id]?.api,
        })),
      ),
      ...pluginProviders.map((x) => ({
        label: x.name,
        value: x.id,
        hint: "plugin",
      })),
    ]

    let provider: string
    if (args.provider) {
      const input = args.provider
      const byID = options.find((x) => x.value === input)
      const byName = options.find((x) => x.label.toLowerCase() === input.toLowerCase())
      const match = byID ?? byName
      if (!match) {
        return yield* fail(`Unknown provider "${input}"`)
      }
      provider = match.value
    } else {
      provider = yield* promptValue(
        yield* Prompt.autocomplete({
          message: "Select provider",
          maxItems: 8,
          options: [...options, { value: "other", label: "OpenAI-Compatible (Custom)" }],
        }),
      )
    }

    const plugin = hooks.findLast((x) => x.auth?.provider === provider)
    if (plugin && plugin.auth) {
      const handled = yield* handlePluginAuth({ auth: plugin.auth! }, provider, args.method)
      if (handled) return
    }

    if (provider === "other") {
      provider = (yield* promptValue(
        yield* Prompt.text({
          message: "Enter provider id",
          validate: (x) => (x && x.match(/^[0-9a-z-]+$/) ? undefined : "a-z, 0-9 and hyphens only"),
        }),
      )).replace(/^@ai-sdk\//, "")

      const customPlugin = hooks.findLast((x) => x.auth?.provider === provider)
      if (customPlugin && customPlugin.auth) {
        const handled = yield* handlePluginAuth({ auth: customPlugin.auth! }, provider, args.method)
        if (handled) return
      }

      yield* Prompt.log.warn(
        `This only stores a credential for ${provider} - you will need configure it in localcoder.json, check the docs for examples.`,
      )
    }

    if (provider === "amazon-bedrock") {
      yield* Prompt.log.info(
        "Amazon Bedrock authentication priority:\n" +
          "  1. Bearer token (AWS_BEARER_TOKEN_BEDROCK or /connect)\n" +
          "  2. AWS credential chain (profile, access keys, IAM roles, EKS IRSA)\n\n" +
          "Configure via localcoder.json options (profile, region, endpoint) or\n" +
          "AWS environment variables (AWS_PROFILE, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_WEB_IDENTITY_TOKEN_FILE).",
      )
    }

    if (provider === "vercel") {
      yield* Prompt.log.info("You can create an api key at https://vercel.link/ai-gateway-token")
    }

    if (["cloudflare", "cloudflare-ai-gateway"].includes(provider)) {
      yield* Prompt.log.info(
        "Cloudflare AI Gateway can be configured with CLOUDFLARE_GATEWAY_ID, CLOUDFLARE_ACCOUNT_ID, and CLOUDFLARE_API_TOKEN environment variables. Read more: https://opencode.ai/docs/providers/#cloudflare-ai-gateway",
      )
    }

    const key = yield* Prompt.password({
      message: "Enter your API key",
      validate: (x) => (x && x.length > 0 ? undefined : "Required"),
    })
    const apiKey = yield* promptValue(key)
    yield* Effect.orDie(authSvc.set(provider, { type: "api", key: apiKey }))

    yield* Prompt.outro("Done")
  }),
})

export const ProvidersLogoutCommand = effectCmd({
  command: "logout [provider]",
  describe: "log out from a configured provider",
  builder: (yargs) =>
    yargs.positional("provider", {
      describe: "provider id or name to log out from",
      type: "string",
    }),
  // Removes a global auth credential; no project instance needed.
  instance: false,
  handler: Effect.fn("Cli.providers.logout")(function* (args) {
    const authSvc = yield* Auth.Service
    const modelsDev = yield* ModelsDev.Service

    UI.empty()
    const credentials: Array<[string, Auth.Info]> = Object.entries(yield* Effect.orDie(authSvc.all()))
    yield* Prompt.intro("Remove credential")
    if (credentials.length === 0) {
      yield* Prompt.log.error("No credentials found")
      return
    }
    const database = yield* modelsDev.get()
    const options = credentials.map(([key, value]) => ({
      label: (database[key]?.name || key) + UI.Style.TEXT_DIM + " (" + value.type + ")",
      value: key,
    }))
    const provider = args.provider
      ? options.find(
          (option) =>
            option.value === args.provider ||
            database[option.value]?.name?.toLowerCase() === args.provider?.toLowerCase(),
        )?.value
      : yield* promptValue(
          yield* Prompt.autocomplete({
            message: "Select provider",
            maxItems: 8,
            options,
          }),
        )
    if (!provider) return yield* fail(`Unknown configured provider "${args.provider}"`)
    yield* Effect.orDie(authSvc.remove(provider))
    yield* Prompt.outro("Logout successful")
  }),
})
