import { createMemo, createResource, createSignal, onMount } from "solid-js"
import { map, pipe, sortBy } from "remeda"
import {
  deriveCustomProviderID,
  isValidProviderBaseURL,
  normalizeCustomProviderID,
  parseProviderModelList,
} from "@opencode-ai/core/provider"
import type { ProviderConfiguredResponse } from "@opencode-ai/sdk/v2"

type ConfiguredProviderInfo = ProviderConfiguredResponse[number]
import { useSync } from "../context/sync"
import { DialogSelect, type DialogSelectOption } from "../ui/dialog-select"
import { useDialog } from "../ui/dialog"
import { useSDK } from "../context/sdk"
import { DialogPrompt } from "../ui/dialog-prompt"
import { DialogConfirm } from "../ui/dialog-confirm"
import { useTheme } from "../context/theme"
import { DialogModel } from "./dialog-model"
import { useToast } from "../ui/toast"
import { useConnected } from "./use-connected"
import { useCommandShortcut } from "../keymap"
import { errorMessage } from "../util/error"

export { deriveCustomProviderID, normalizeCustomProviderID }

const CUSTOM_PROVIDER_OPTION_VALUE = "__opencode_custom_provider__"

type ProviderOptionBase = {
  title: string
  value: string
  description?: string
  category: string
}

type ProviderOption =
  | (ProviderOptionBase & {
      type: "provider"
      providerID: string
    })
  | (ProviderOptionBase & {
      type: "custom"
    })

export function providerOptions(list: { id: string; name: string }[]): ProviderOption[] {
  return [
    ...pipe(
      list,
      sortBy(
        (x) => x.name.toLowerCase(),
        (x) => x.id,
      ),
      map((provider) => ({
        type: "provider" as const,
        title: provider.name,
        value: provider.id,
        providerID: provider.id,
        category: "Provedores configurados",
      })),
    ),
    {
      type: "custom",
      title: "+ Adicionar provedor",
      value: CUSTOM_PROVIDER_OPTION_VALUE,
      description: "Adicionar API auto-hospedada (OpenAI-Compatible)",
      category: list.length === 0 ? "Provedores" : "Ações",
    },
  ]
}

type PromptUI = {
  dialog: ReturnType<typeof useDialog>
  toast: ReturnType<typeof useToast>
  theme: ReturnType<typeof useTheme>["theme"]
}

async function promptProviderName(ui: PromptUI, initialValue?: string): Promise<string | undefined> {
  const value = await DialogPrompt.show(ui.dialog, "OpenAI-Compatible — Nome", {
    value: initialValue,
    placeholder: "Ex.: Meu vLLM, LocalAI, Ollama",
    description: () => (
      <text fg={ui.theme.textMuted}>Informe um nome para identificar este provedor auto-hospedado.</text>
    ),
  })
  if (value === null) return
  const trimmed = value.trim()
  if (trimmed) return trimmed

  ui.toast.show({
    variant: "error",
    message: "O nome do provedor é obrigatório.",
  })
  return promptProviderName(ui, initialValue)
}

async function promptBaseURL(ui: PromptUI, initialValue?: string): Promise<string | undefined> {
  const value = await DialogPrompt.show(ui.dialog, "OpenAI-Compatible — Base URL", {
    value: initialValue,
    placeholder: "http://127.0.0.1:8000/v1",
    description: () => (
      <text fg={ui.theme.textMuted}>
        URL base da API compatível com OpenAI (deve começar com http:// ou https://).
      </text>
    ),
  })
  if (value === null) return
  const trimmed = value.trim()
  if (isValidProviderBaseURL(trimmed)) return trimmed

  ui.toast.show({
    variant: "error",
    message: "Informe uma URL válida começando com http:// ou https://.",
  })
  return promptBaseURL(ui, initialValue)
}

async function promptModels(ui: PromptUI, initialValue?: string): Promise<string[] | undefined> {
  const value = await DialogPrompt.show(ui.dialog, "OpenAI-Compatible — Modelos (opcional)", {
    value: initialValue,
    placeholder: "Opcional (separe por vírgula ou Enter para detectar via /v1/models)",
    description: () => (
      <text fg={ui.theme.textMuted}>Deixe vazio para detectar automaticamente os modelos ativos do servidor.</text>
    ),
  })
  if (value === null) return
  return parseProviderModelList(value)
}

export function createDialogProviderOptions() {
  const sync = useSync()
  const dialog = useDialog()
  const sdk = useSDK()
  const toast = useToast()
  const { theme } = useTheme()
  const onboarded = useConnected()
  const ui: PromptUI = { dialog, toast, theme }

  async function refreshRuntime() {
    await sdk.client.instance.dispose()
    await sync.bootstrap({ fatal: false })
  }

  async function setupCustomOpenAICompatible() {
    const name = await promptProviderName(ui)
    if (!name) return

    const baseURL = await promptBaseURL(ui)
    if (!baseURL) return

    const models = await promptModels(ui)
    if (!models) return

    const apiKeyInput = await DialogPrompt.show(dialog, "OpenAI-Compatible — API Key (opcional)", {
      placeholder: "Opcional (Enter para pular)",
      description: () => (
        <text fg={theme.textMuted}>Preencha apenas se o seu servidor exigir autenticação Bearer.</text>
      ),
    })
    if (apiKeyInput === null) return

    const apiKey = apiKeyInput.trim()
    const created = await sdk.client.provider.create({
      name,
      baseURL,
      ...(models.length > 0 ? { models } : {}),
      ...(apiKey ? { apiKey } : {}),
    })
    if (created.error || !created.data) {
      toast.show({
        variant: "error",
        message: errorMessage(created.error ?? "Falha ao criar provedor."),
      })
      dialog.replace(() => <DialogProvider />)
      return
    }

    await refreshRuntime()

    const loaded = sync.data.provider.find((p) => p.id === created.data.id)
    if (loaded && Object.keys(loaded.models).length > 0) {
      dialog.replace(() => <DialogModel providerID={created.data.id} />)
      return
    }

    toast.show({
      variant: "info",
      message: `Provedor "${name}" salvo. Inicie o servidor em ${baseURL} para listar modelos.`,
    })
    dialog.replace(() => <DialogProvider />)
  }

  const options = createMemo(() => {
    return pipe(
      providerOptions(sync.data.provider_next.all),
      map((provider) => {
        if (provider.type === "custom") {
          return {
            title: provider.title,
            value: provider.value,
            description: provider.description,
            category: provider.category,
            async onSelect() {
              await setupCustomOpenAICompatible()
            },
          }
        }

        const providerID = provider.providerID
        const connected = sync.data.provider_next.connected.includes(providerID)

        return {
          title: provider.title,
          value: provider.value,
          description: provider.description,
          category: provider.category,
          gutter: connected && onboarded() ? () => <text fg={theme.success}>✓</text> : undefined,
          onSelect() {
            dialog.replace(() => <DialogProvider />)
          },
        }
      }),
    )
  })

  return options
}

export function DialogProvider() {
  const sync = useSync()
  const dialog = useDialog()
  const sdk = useSDK()
  const toast = useToast()
  const { theme } = useTheme()
  const ui: PromptUI = { dialog, toast, theme }
  const deleteHint = useCommandShortcut("dialog.provider.delete")
  const [toDelete, setToDelete] = createSignal<string>()
  const [busy, setBusy] = createSignal(false)

  const [configured, { refetch }] = createResource(async () => {
    const result = await sdk.client.provider.configured()
    return result.data ?? []
  })

  onMount(() => {
    dialog.setSize("large")
  })

  async function refreshRuntime() {
    await sdk.client.instance.dispose()
    await sync.bootstrap({ fatal: false })
    await refetch()
  }

  async function createProvider() {
    const name = await promptProviderName(ui)
    if (!name) {
      dialog.replace(() => <DialogProvider />)
      return
    }

    const baseURL = await promptBaseURL(ui)
    if (!baseURL) {
      dialog.replace(() => <DialogProvider />)
      return
    }

    const models = await promptModels(ui)
    if (!models) {
      dialog.replace(() => <DialogProvider />)
      return
    }

    const apiKeyInput = await DialogPrompt.show(dialog, "OpenAI-Compatible — API Key (opcional)", {
      placeholder: "Opcional (Enter para pular)",
      description: () => (
        <text fg={theme.textMuted}>Preencha apenas se o seu servidor exigir autenticação Bearer.</text>
      ),
    })
    if (apiKeyInput === null) {
      dialog.replace(() => <DialogProvider />)
      return
    }

    const apiKey = apiKeyInput.trim()
    const created = await sdk.client.provider.create({
      name,
      baseURL,
      ...(models.length > 0 ? { models } : {}),
      ...(apiKey ? { apiKey } : {}),
    })
    if (created.error || !created.data) {
      toast.show({
        variant: "error",
        message: errorMessage(created.error ?? "Falha ao adicionar provedor."),
      })
      dialog.replace(() => <DialogProvider />)
      return
    }

    await refreshRuntime()
    toast.show({
      variant: "success",
      message: `Provedor "${created.data.name}" adicionado.`,
    })
    dialog.replace(() => <DialogProvider />)
  }

  async function updateProvider(
    item: ConfiguredProviderInfo,
    patch: {
      name?: string
      baseURL?: string
      models?: string[]
      apiKey?: string
      clearApiKey?: boolean
    },
    successMessage: string,
  ) {
    const updated = await sdk.client.provider.update({
      providerID: item.id,
      ...patch,
    })
    if (updated.error) {
      toast.show({
        variant: "error",
        message: errorMessage(updated.error),
      })
      dialog.replace(() => <DialogProvider />)
      return
    }
    await refreshRuntime()
    toast.show({
      variant: "success",
      message: successMessage,
    })
    dialog.replace(() => <DialogProvider />)
  }

  async function removeProvider(item: ConfiguredProviderInfo) {
    if (busy()) return
    setBusy(true)
    const removed = await sdk.client.provider.remove({ providerID: item.id })
    setBusy(false)
    setToDelete(undefined)
    if (removed.error) {
      toast.show({
        variant: "error",
        message: errorMessage(removed.error),
      })
      return
    }
    await refreshRuntime()
    toast.show({
      variant: "success",
      message: `Provedor "${item.name}" removido.`,
    })
  }

  function openManageMenu(item: ConfiguredProviderInfo) {
    const loaded = sync.data.provider.find((p) => p.id === item.id)
    const hasLoadedModels = Boolean(loaded && Object.keys(loaded.models).length > 0)
    const options: DialogSelectOption<string>[] = [
      ...(hasLoadedModels
        ? [
            {
              title: "Selecionar modelo",
              value: "models",
              description: `Abrir modelos disponíveis de ${item.name}`,
              onSelect() {
                dialog.replace(() => <DialogModel providerID={item.id} />)
              },
            },
          ]
        : []),
      {
        title: "Editar nome",
        value: "edit_name",
        description: item.name,
        async onSelect() {
          const name = await promptProviderName(ui, item.name)
          if (!name) {
            openManageMenu(item)
            return
          }
          await updateProvider(item, { name }, `Nome atualizado para "${name}".`)
        },
      },
      {
        title: "Editar Base URL",
        value: "edit_url",
        description: item.baseURL,
        async onSelect() {
          const baseURL = await promptBaseURL(ui, item.baseURL)
          if (!baseURL) {
            openManageMenu(item)
            return
          }
          await updateProvider(item, { baseURL }, `Base URL atualizada para ${baseURL}.`)
        },
      },
      {
        title: "Editar modelos",
        value: "edit_models",
        description: item.models.length > 0 ? item.models.join(", ") : "Auto-detect via /v1/models",
        async onSelect() {
          const models = await promptModels(ui, item.models.join(", "))
          if (!models) {
            openManageMenu(item)
            return
          }
          await updateProvider(
            item,
            { models },
            models.length > 0
              ? `Modelos de "${item.name}" atualizados.`
              : `Auto-detecção ativada para "${item.name}".`,
          )
        },
      },
      {
        title: item.hasApiKey ? "Atualizar API Key" : "Definir API Key",
        value: "set_key",
        description: item.hasApiKey ? "Substituir credencial salva" : "Nenhuma API key salva",
        async onSelect() {
          const key = await DialogPrompt.show(dialog, `${item.name} — API Key`, {
            placeholder: "Informe a API key Bearer",
            description: () => <text fg={theme.textMuted}>Salva de forma segura em auth.json.</text>,
          })
          if (key === null) {
            openManageMenu(item)
            return
          }
          const trimmed = key.trim()
          if (!trimmed) {
            openManageMenu(item)
            return
          }
          await updateProvider(item, { apiKey: trimmed }, `API key de "${item.name}" atualizada.`)
        },
      },
      ...(item.hasApiKey
        ? [
            {
              title: "Remover API Key",
              value: "clear_key",
              description: "Excluir credencial Bearer salva",
              async onSelect() {
                await updateProvider(item, { clearApiKey: true }, `API key de "${item.name}" removida.`)
              },
            },
          ]
        : []),
      ...(item.source === "global" || item.hasApiKey
        ? [
            {
              title: "Excluir provedor",
              value: "delete",
              description: "Remover provedor da configuração global",
              async onSelect() {
                const confirmed = await DialogConfirm.show(
                  dialog,
                  "Excluir provedor",
                  `Deseja remover "${item.name}" (${item.baseURL})?`,
                )
                if (!confirmed) {
                  dialog.replace(() => <DialogProvider />)
                  return
                }
                await removeProvider(item)
                dialog.replace(() => <DialogProvider />)
              },
            },
          ]
        : []),
      {
        title: "Voltar",
        value: "back",
        onSelect() {
          dialog.replace(() => <DialogProvider />)
        },
      },
    ]

    dialog.replace(() => (
      <DialogSelect
        title={`${item.name} (${item.id})`}
        options={options}
        placeholder="Escolha uma ação..."
      />
    ))
  }

  const options = createMemo<DialogSelectOption<string>[]>(() => {
    const list = configured() ?? []
    const deletingID = toDelete()

    const items: DialogSelectOption<string>[] = list.map((item) => {
      const loaded = sync.data.provider.find((p) => p.id === item.id)
      const isDeleting = deletingID === item.id
      const modelLabel = item.models.length > 0 ? item.models.join(", ") : "auto-detect"
      const parts = [item.baseURL, modelLabel, item.hasApiKey ? "API key" : undefined].filter(Boolean)

      return {
        title: isDeleting ? `Pressione ${deleteHint()} novamente para excluir "${item.name}"` : item.name,
        bg: isDeleting ? theme.error : undefined,
        value: item.id,
        description: parts.join(" · "),
        category: item.source === "project" ? "Projeto (localcoder.json)" : "Provedores configurados",
        gutter: () => <text fg={loaded ? theme.success : theme.textMuted}>{loaded ? "✓" : "○"}</text>,
        onSelect() {
          openManageMenu(item)
        },
      }
    })

    items.push({
      title: "+ Adicionar provedor",
      value: CUSTOM_PROVIDER_OPTION_VALUE,
      description: "Cadastrar nova API auto-hospedada (OpenAI-Compatible)",
      category: list.length === 0 ? "Nenhum provedor configurado" : "Ações",
      async onSelect() {
        await createProvider()
      },
    })

    return items
  })

  return (
    <DialogSelect
      title="Provedores (OpenAI-Compatible)"
      placeholder="Filtrar provedores..."
      options={options()}
      onMove={() => {
        setToDelete(undefined)
      }}
      actions={[
        {
          command: "dialog.provider.edit",
          title: "editar",
          disabled: (option) => !option || option.value === CUSTOM_PROVIDER_OPTION_VALUE,
          onTrigger(option) {
            const match = (configured() ?? []).find((item) => item.id === option.value)
            if (match) openManageMenu(match)
          },
        },
        {
          command: "dialog.provider.delete",
          title: "excluir",
          disabled: (option) => {
            if (!option || option.value === CUSTOM_PROVIDER_OPTION_VALUE) return true
            const match = (configured() ?? []).find((item) => item.id === option.value)
            return !match || (match.source === "project" && !match.hasApiKey)
          },
          async onTrigger(option) {
            const match = (configured() ?? []).find((item) => item.id === option.value)
            if (!match) return
            if (toDelete() !== match.id) {
              setToDelete(match.id)
              return
            }
            await removeProvider(match)
          },
        },
      ]}
    />
  )
}
