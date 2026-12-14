# TODO — Remoção do Upstream (opencode → LocalCoder)

> Estado: **Fases 1, 2, 3 e 4 concluídas** (14/12/2026). Typecheck OK (`bun turbo typecheck` — 21/21 packages); suítes relevantes passando em `core`, `desktop`, `app`, `localcoder` e `script/`. Modo 100% offline ativo (sem fetch externo padrão) e WSL adaptado para `localcoder`/`localcode`.

## ✅ Fase 1 — Feito
- [x] `git rm` módulos cloud: `packages/opencode/src/account`, `src/share`, `src/cli/cmd/account.ts`, `cmd/import.ts`, `cmd/github.ts`
- [x] `git rm` core cloud: `packages/core/src/account.ts`, `packages/core/src/account/`, `packages/core/src/share/sql.ts`
- [x] `git rm` scripts upstream: `github/`, `script/github`, `script/publish.ts`, `script/beta.ts`, `script/release`, `script/sign-windows*`, `.localcoder/agent/duplicate-pr.md`, `.localcoder/tool/github-*`
- [x] Removidos pontos de integração: `storage/schema.ts` (Share/Account tables), `effect/app-runtime.ts`, `server/routes/instance/httpapi/server.ts`, `groups/global.ts`, `groups/experimental.ts`, `handlers/experimental.ts`, `src/index.ts`, `config/config.ts` (share/console/autoshare/org)

## ✅ Fase 1 — Restante (concluído 12/12/2026)
- [x] `packages/opencode/src/project/bootstrap.ts` — ShareNext removido ✅
- [x] `packages/opencode/src/effect/bootstrap-runtime.ts` — ShareNext removido ✅
- [x] `packages/opencode/src/server/routes/instance/httpapi/handlers/session.ts` — SessionShare/share/unshare removidos ✅
- [x] `packages/opencode/src/server/routes/instance/httpapi/groups/session.ts` — endpoints share/unshare removidos ✅
- [x] `packages/core/src/v1/config/console-state.ts` — deletado (decisão: remover; `Config.Interface` já não tinha `getConsoleState`)
- [x] `packages/opencode/src/session/session.ts` — campo `share`, `setShare`, schema `Share` e ocorrências em `fromRow`/`toRow`/`Patch`/merge removidos
- [x] `packages/schema/src/v1/session.ts` — `SessionShare` e campo `share` removidos
- [x] `packages/core/src/session/sql.ts` — coluna `share_url` removida; `projector.ts` atualizado
- [x] Testes órfãos removidos: `test/cli/account.test.ts`, `github-action.test.ts`, `github-remote.test.ts`, `import.test.ts`, `test/server/httpapi-experimental.test.ts`, `test/account/repo.test.ts`, `test/account/service.test.ts`, `test/fake/account.ts`; `test/fixture/config.ts` limpo (`getConsoleState`)
- [x] Migration gerada: `packages/core/src/database/migration/20261212211214_slippery_george_stacy.ts` (DROP tables `account_state`/`account`/`control_account`/`session_share` + DROP COLUMN `share_url`); `schema.gen.ts`, `migration.gen.ts`, `schema.json` regenerados; bug Windows em `script/migration.ts` corrigido (`split(/[\\/]/)`)
- [x] Testes desatualizados corrigidos: `session-schema.test.ts`, `plugin-agent-regression.test.ts`, `v2-compat.test.ts`, `trigger.test.ts`, `workspace-adapter.test.ts`, `error.test.ts`, `config.test.ts` (removido teste obsoleto "migrates autoshare to share field" — lógica removida de propósito na Fase 1)
- [x] Typecheck: `schema`, `core`, `opencode`, `client`, `sdk/js`, `plugin`, `tui`, `app`, `cli`, `server`, `sdk-next`, `desktop`, `session-ui`, `ui`, `codemode` — todos OK
- [x] Testes: core `database-migration` (18), core `config` (15), opencode `session-schema`/`session`/`error`/`v2-compat` (51), `config` (106), `plugin-agent-regression`/`trigger`/`workspace-adapter` (4) — todos OK
- [x] SDK gerado: `v2/gen/*` regenerado via `bun ./script/build.ts` (share/unshare e `Session.share` removidos, 381 linhas; legado `src/gen` congelado por decisão); `packages/client` `generate` sem diffs (contrato já sem share) ✅

### Resquícios de share fora do escopo da Fase 1 (tratar na Fase 2)
- [x] `packages/opencode/src/cli/cmd/run.ts` (flag `share`, fn `share`, `share: undefined`), `run/runtime.ts`, `effect/runtime-flags.ts` (`OPENCODE_AUTO_SHARE`) — CLI limpo ✅
- [x] `packages/core/src/v1/config/config.ts` + `migrate.ts` — `share`/`autoshare` no schema V1 e na migração V1→V2 (**mantidos de propósito**; decisão posterior)

## ✅ Fase 2 — Interfaces (concluída 13/12/2026)
- [x] **TUI** — share: `sidebar.tsx` (share_url), `keybind.ts` (session_share/unshare), `routes/session/index.tsx` (comandos), `tips-view.tsx` (dicas). Console-state (resquício da Fase 1 exposto pela regeneração do SDK): `dialog-console-org.tsx` e `util/provider-origin.ts` deletados; limpos `sync.tsx` (console_state/ConsoleState/índices de responses), `app.tsx` (comando console.org.switch) e `dialog-provider.tsx` (consoleManaged/footer)
- [x] **Web/App** — `message-timeline.tsx` (popover share, mutations, imports órfãos), `use-session-commands.tsx` (write/copyShare/share/unshare/shareCmds), `open-in-app.tsx` + `session-header.tsx` (toast → `common.copied`), fixture `helpers.test.ts` (permissions obsoleto), i18n em 63 arquivos: 1.426 chaves share removidas + 62 renomeadas (`session.share.copy.copied` → `common.copied`); `desktop.menu.shareFeedback` mantido (menu de feedback, não share de sessão)
- [x] **Schema/plugin** — `schema/src/tui-event.ts` (session.share), `plugin/src/tui.ts` (share_url do slot sidebar_title)
- [x] **opencode** — `cli/cmd/run.ts`, `run/runtime.ts`, `effect/runtime-flags.ts`, `handlers/tui.ts` (alias session_share), `public.ts` (branch share + tweak morto de console/switch), snapshots de ajuda CLI regenerados (30 entradas; snapshots em inglês do HEAD estavam defasados vs CLI traduzido), exerciser httpapi sem cenários console/share
- [x] **Desktop/ui/session-ui/storybook** — nenhuma referência real (apenas falsos positivos: `.local/share`, "shared", ícone `outline-share` em `dialog-edit-project-v2.tsx`)
- [x] Typecheck: todos os 15 packages OK pós-regeneração
- [x] Testes: app 646 pass (falhas pré-existentes), tui 194/0, opencode plugin 210/0, exerciser httpapi coverage 203/0 + auth 203/0 + effect 199/4 (as 4 pré-existentes)

## ⬜ Fase 3 — Infra e telemetria (planejada 13/12/2026)

### Levantamento (13/12/2026)
- **`packages/web` (683 arquivos)**: UI web de share do upstream (`Share.tsx`, `share/part.tsx`), zero referências em qualquer package — código morto; único consumidor dos imports `from "opencode/..."`. Passou batido na varredura da Fase 2.
- **Sentry**: 16 refs — app (`vite.config.ts` plugin, `entry.tsx`/`app.tsx`/`error.tsx` usos, `env.d.ts` `VITE_SENTRY_DSN`, deps) + desktop (`electron.vite.config.ts`, `renderer/index.tsx`, deps). Init condicional a `VITE_SENTRY_DSN`.
- **`OPENCODE_*`**: ~30 flags em `runtime-flags.ts` + `Flag.OPENCODE_DB` + docs/testes (~427 arquivos). Fork já usa dual-read em `global.ts` (`LOCALCODER_TEST_HOME ?? OPENCODE_TEST_HOME`).
- **`.opencode/`**: `config.ts:181` descobre só `.opencode` como diretório de config; `names` já inclui `localcoder.json(c)`; `agent.ts` permissão `.opencode/plans`. Repo raiz já usa `.localcoder/`.
- **Diretório global já renomeado**: `global.ts` usa `app = "localcoder"`. Restam nomes de arquivo: `opencode.db` (`database.ts`), `opencode.log` (`logging.ts`), OTLP `serviceName: "opencode"` (`otlp.ts`), headers `X-Title`/`originator` "opencode" em 7 providers + `webfetch.ts`.
- **Provider `opencode.ts`**: fala com `https://opencode.ai/console` (device-code auth + catálogo upstream) — última dependência de cloud do fork.
- **Package/bin**: `packages/opencode` é o único sem scope; bin expõe `localcode`+`localcoder`+`opencode` (wrapper `bin/opencode` existe).
- **`script/`**: só dev tools (format, generate, hooks, install-local, translate-app, upgrade-opentui) — publish/release já removidos na Fase 1.
- **Scope `@opencode-ai/*`**: 22 packages; rename toca todo import + lockfile + generated.

### Ordem de execução (segura → arriscada; cada passo com typecheck/testes)
- [x] **1. Remover `packages/web`** — `git rm` (683 arquivos) + `bun install` (lockfile limpo) + referência obsoleta em `.localcoder/command/commit.md` removida; imports `"opencode/..."` eliminados ✅
- [x] **2. Remover Sentry** — deps `@sentry/solid`/`@sentry/vite-plugin` (app/desktop + catalog raiz), plugins dos vite configs, `Sentry.init`/usos (`entry.tsx`, `app.tsx`, `error.tsx`, `renderer/index.tsx`), `VITE_SENTRY_DSN` do `env.d.ts`; 124 chaves i18n (`error.page.action.report`/`reported`) removidas de 62 locales; typecheck app+desktop OK, grep `sentry`=0 ✅
- [x] **3. Provider `opencode.ts`** — `git rm` do provider + teste; registry (`provider.ts`) limpo; identificadores renomeados (`X-Title`/`X-Source`/`x-title`/`X-Cerebras`/`X-BILLING-INVOKE-ORIGIN` em 7 providers, OTLP `serviceName`+attributes, userAgent webfetch, `$0` shell — `HTTP-Referer` mantido, Fase 4; `clientID` OAuth OpenAI mantido, é credencial); dead code removido: branch `opencode` em `catalog.ts small()`, bloco de default-model em `acp/service.ts`, checks de provider em `registry.ts webSearchEnabled` (assinatura simplificada); testes atualizados (7 provider tests, websearch, provider.test.ts sem os 2 testes do loader opencode + helper `paid`); core test/plugin 215/0, opencode websearch+provider+acp 893/0 (×2), typecheck core+opencode OK ✅
- [x] **4. `OPENCODE_*` → `LOCALCODER_*`** — 861 renomeações em 160 arquivos (src/test/scripts/configs raiz via regex word-boundary); shim `packages/core/src/env-compat.ts` (mapeia `OPENCODE_*`→`LOCALCODER_*` no import, wiring nos entrypoints: opencode `index.ts`, desktop `main/index.ts` + `sidecar.ts`; desktop ganhou devDep `@opencode-ai/core`); teste unitário `env-compat.test.ts`; `global.ts` mantém fallback `OPENCODE_TEST_HOME`; resquícios share removidos (turbo.json `OPENCODE_DISABLE_SHARE`, `translate-app.ts` `AUTO_SHARE`, `environment.ts` `DISABLE_SHARE`); dedup de writes em `index.ts`; `app/vite.js` + `lildax.cjs` (dual-read `BIN_PATH`) corrigidos; snapshots tui + help regenerados. Mantidos: fixture `models-api.json` (`OPENCODE_API_KEY`, dado gravado), `bin/opencode` (remove no passo 6), `VITE_OPENCODE_CHANNEL` (Fase 4), `__OPENCODE__` (Fase 4), docs (Fase 4). Verificação: typecheck turbo 21/21, core 53/0, opencode runtime-flags+config 266/0 + help 30/0, tui 195/0, desktop 7/0 ✅
- [x] **5. `.opencode/` → `.localcoder/`** (concluído 14/12/2026) — discovery `config.ts` (targets `.localcoder`+`.opencode`; `.localcoder` com precedência via ordem de `toReversed`) + filtro de diretórios; permissão plans: `.opencode/plans` mantida + `.localcoder/plans` adicionada em **`core/src/plugin/agent.ts` e `opencode/src/agent/agent.ts`**; `opencode.db`→`localcoder.db` e `opencode-${channel}.db`→`localcoder-${channel}.db` com helper `migrateLegacy`; `opencode.log`→`localcoder.log`; marker `project.ts` → `localcoder` (fallback `opencode`); themes `tui/context/theme.tsx` (push `.opencode`+`.localcoder`); skill `.opencode-version`→`.localcoder-version` (`core` e `opencode/src/skill/discovery.ts`); desktop `serverLogRoots`; User-Agent `opencode/`→`localcoder/` (6 providers); fixtures de teste renomeados (17 arquivos/106 substituições, exceto WSL); teste de compat `.opencode` em `core/test/config/config.test.ts`; pendências de código finalizadas: `session.ts` (`plan()` grava em `.localcoder/plans` mantendo leitura de legado `.opencode/plans`), `cli/cmd/agent.ts` (`.localcoder/agents` com fallback `.opencode`), `plugin/tui/runtime.ts` (`.localcoder/themes` e `.localcoder/tui.json` — corrigiu 2 falhas em `plugin-loader.test.ts`), e remoção de `packages/opencode/config.json` (lixo untracked). **Mantido/pendente:** `plugin/install.ts:349` (fallback compat intencional); **WSL** (`opencode.ai/install` + `~/.opencode/bin` em `desktop/src/main/wsl/runtime.ts`) aguarda decisão do usuário.
- [x] **6. Package `opencode` → `localcoder`** (concluído 14/12/2026) — `packages/opencode/package.json` `"name": "localcoder"` e remoção de `"opencode": "./bin/opencode"`; `git rm packages/opencode/bin/opencode`; remoção de `"bin"` órfão em `packages/core/package.json`; `turbo.json` (`opencode#test` → `localcoder#test`); `script/install-local.ts` (`dist/localcoder-...`); `packages/opencode/Dockerfile` (`localcoder`); `packages/opencode/src/cli/cmd/pr.ts` (removido bloco morto `opncd.ai/s/` + `opencode import` e spawn trocado para `localcoder`); `bun install` para atualizar `bun.lock`.
- [x] **7. `script/`** (concluído 14/12/2026) — `git rm packages/opencode/script/publish.ts` e `packages/opencode/script/postinstall.mjs` (resquícios de publicação npm/AUR/Homebrew); `packages/opencode/script/run-workspace-server` (`.localcoder/localcoder.jsonc`, `/tmp/localcoder-workspace-dev-data.json`); `packages/opencode/script/trace-imports.ts` (`BASE_DIR` relativo ao repo); `script/upgrade-opentui.ts` (skip `.localcoder`); `script/translate-app.ts` + `translate-app.test.ts` (`.localcoder/glossary/` e spawn `localcoder`).
- [x] **8. Varredura final** (concluído 14/12/2026) — `git grep -ni "opencode" -- packages/*/src`: 7.044 linhas totais (2.135 `@opencode-ai/*`, **4.909 não-scope**: `app` 3.715, `opencode` 378, `desktop` 372, `ui` 143, `tui` 117, `core` 101, demais 83). Principais itens restantes fora de compat/i18n/temas: `cli/cmd/providers.ts` (`provider === "opencode"`), `footer.command.tsx:969,987` (`provider.id === "opencode"`), `session/llm/request.ts` (`USER_AGENT` / `x-opencode-*`), `opencode/src/tool/webfetch.ts` + `websearch.ts`, `acp/service.ts` (`opencode-login`), `models.opencode.ai` / `app.opencode.ai` / `changelog.json` / WSL (`opencode.ai/install`), `packages/core/src/effect/dfdf` (arquivo acidental do upstream). Verificação pós-edição: `bun turbo typecheck` **21/21 OK**; `script/translate-app.test.ts` **15/0**; `core` `config`+`skill-discovery` **23/0**; `localcoder` `agent` **43/0** (com `--timeout 30000`), `skill/discovery` **7/0**, `plugin-loader` **15/0**, `help-snapshots` **1/0** (30 snapshots).

### Decisões (fechadas 13/12/2026 — valores recomendados aplicados)
1. **`OPENCODE_*`**: **dual-read compat** — `LOCALCODER_*` preferencial, `OPENCODE_*` como fallback (padrão já usado em `global.ts`); hard rename adiado.
2. **`.opencode/` config**: **manter ambos** — `.localcoder` com precedência, `.opencode` como fallback de compat.
3. **Provider `opencode.ts`** (opencode.ai/console): **remover** (última dependência de cloud do fork).
4. **Dados** (`opencode.db`, `opencode.log`, marker `opencode` em `project.ts`): **renomear com migração no startup** (renomeia o arquivo antigo se o novo não existir; fallback de leitura para o nome antigo).
5. **Bin `opencode`**: **remover** (mantém `localcode`/`localcoder`).
6. **Scope `@opencode-ai/*`**: **manter** (impacto interno baixo; rename fica para decisão futura).

## ✅ Fase 4 — Docs e finalização (concluída 14/12/2026)
- [x] **Modo 100% offline (endpoints externos desativados):**
  - `models.opencode.ai` removido como default em `packages/core/src/models-dev.ts` (busca remota apenas quando `LOCALCODER_MODELS_URL` explícita e `!LOCALCODER_DISABLE_MODELS_FETCH`), `packages/ui/vite.config.ts`, `packages/cli/script/generate.ts` e `packages/opencode/script/generate.ts` (fallback para fixture local `models-api.json`).
  - `app.opencode.ai` proxy e CORS removidos de `packages/opencode/src/server/shared/ui.ts`, `httpapi/server.ts` e `packages/server/src/cors.ts` (`serveUIEffect` retorna 404 quando `embeddedWebUI` está ausente/desabilitada); testes `httpapi-ui.test.ts` e `httpapi-cors.test.ts` atualizados.
  - `https://opencode.ai/changelog.json` removido de `packages/app/src/context/highlights.tsx` (agora apenas marca a versão como vista localmente).
- [x] **WSL adaptado (`packages/desktop/src/main/wsl/runtime.ts`):** `resolveWslOpencode` busca `localcoder`/`localcode` no PATH e `~/.bun/bin`/`~/.localcoder/bin` (compat fallback `~/.opencode/bin/opencode`); `installWslOpencode` não baixa mais `https://opencode.ai/install` (retorna instrução local).
- [x] **Limpeza residual:** removidos `"sst": "4.13.1"` do `catalog` em `package.json`, arquivo acidental `packages/core/src/effect/dfdf`, checks mortos de `provider === "opencode"` em `cli/cmd/providers.ts` e `footer.command.tsx`, e `User-Agent` alinhado para `localcoder` em `opencode/src/tool/webfetch.ts` e `websearch.ts`.
- [x] **Docs:** `AGENTS.md` (raiz atualizado para `master` e `localcoder`), `packages/app/AGENTS.md` e `packages/opencode/AGENTS.md` atualizados; `README.md` validado; histórico técnico preservado em `specs/` e `packages/docs/`.
- [x] **Validação final:** `bun install` + `bun turbo typecheck` **21/21 OK**; `core` `models`+`models-dev` **12/0**, `desktop` `wsl/servers` **12/0**, `app` `wsl/settings-model` **10/0**, `localcoder` `plugin-auth-picker`+`provider`+`httpapi-cors`+`httpapi-ui` **124/0**.
- [x] **Commits organizados por escopo** (`chore(cloud)`, `refactor(ui)`, `chore(infra)`, `docs`).

## ⚠️ Notas
- Branch default do fork é `master` (`AGENTS.md` atualizado para `master`/`origin/master`).
- ~~IP hardcoded `192.168.3.177` em 4+ lugares~~ — já substituído por `http://127.0.0.1:8080/v1` com override via `LOCALCODER_SERVER_URL` / `LOCALCODER_LLAMACPP_HOST` / `LLAMACPP_URL` em `packages/opencode/src/provider/provider.ts`.
- Effect em beta com patch local — upgrades sensíveis.
- Após mudar Schema/HttpApi: `bun run generate` em `packages/client`; não editar `src/generated*`.
- **Falhas pré-existentes (verificadas idênticas no HEAD via stash; fora do escopo das Fases 1-2):**
  - `packages/app`: 12 falhas — 4 erros de load de módulo solid-js (`Export named 'use' not found`) + 3 de paridade i18n (locale `dv` sem variantes `.many` de `session.question.pending`/`followupDock.summary`/`revertDock.summary` + TypeError em placeholders).
  - `packages/opencode` exerciser httpapi `--mode effect`: 4 falhas (`pty.create`, `v2.pty.create`, `auth.set`, `auth.remove`) — ambiente Windows; coverage/auth passam 203/0.
- SDK legado `packages/sdk/js/src/gen` congelado (ainda expõe `session.share`/`unshare`); regenerar só se decidir reviver o SDK legado.
- Snapshots de ajuda CLI em português/`localcoder` (o CLI do fork é traduzido); regenerar com `bun test test/cli/help -u` após mudanças no surface do CLI.