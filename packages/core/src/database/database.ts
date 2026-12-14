export * as Database from "./database"

import { EffectDrizzleSqlite } from "@opencode-ai/effect-drizzle-sqlite"
import { layer as sqliteLayer } from "#sqlite"
import { Context, Effect, Layer } from "effect"
import { Global } from "../global"
import { Flag } from "../flag/flag"
import { isAbsolute, join } from "path"
import { existsSync, renameSync } from "node:fs"
import { DatabaseMigration } from "./migration"
import { InstallationChannel } from "../installation/version"
import { makeGlobalNode } from "../effect/app-node"

const makeDatabase = EffectDrizzleSqlite.makeWithDefaults()
type DatabaseShape = Effect.Success<typeof makeDatabase>

export interface Interface {
  db: DatabaseShape
}

export class Service extends Context.Service<Service, Interface>()("@opencode/v2/storage/Database") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const db = yield* makeDatabase

    yield* db.run("PRAGMA journal_mode = WAL")
    yield* db.run("PRAGMA synchronous = NORMAL")
    yield* db.run("PRAGMA busy_timeout = 5000")
    yield* db.run("PRAGMA cache_size = -64000")
    yield* db.run("PRAGMA foreign_keys = ON")
    yield* db.run("PRAGMA wal_checkpoint(PASSIVE)")
    yield* DatabaseMigration.apply(db)

    return { db }
  }).pipe(Effect.orDie),
)

export function layerFromPath(filename: string) {
  return layer.pipe(Layer.provide(sqliteLayer({ filename })))
}

export function path() {
  if (Flag.LOCALCODER_DB) {
    if (Flag.LOCALCODER_DB === ":memory:" || isAbsolute(Flag.LOCALCODER_DB)) return Flag.LOCALCODER_DB
    return join(Global.Path.data, Flag.LOCALCODER_DB)
  }
  if (
    ["latest", "beta", "prod"].includes(InstallationChannel) ||
    process.env.LOCALCODER_DISABLE_CHANNEL_DB === "1" ||
    process.env.LOCALCODER_DISABLE_CHANNEL_DB === "true"
  )
    return migrateLegacy(join(Global.Path.data, "opencode.db"), join(Global.Path.data, "localcoder.db"))
  const channel = InstallationChannel.replace(/[^a-zA-Z0-9._-]/g, "-")
  return migrateLegacy(join(Global.Path.data, `opencode-${channel}.db`), join(Global.Path.data, `localcoder-${channel}.db`))
}

function migrateLegacy(from: string, to: string) {
  if (!existsSync(to) && existsSync(from)) renameSync(from, to)
  return to
}

export const node = makeGlobalNode({ service: Service, layer: layerFromPath(path()), deps: [] })
