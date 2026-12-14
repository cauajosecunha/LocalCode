import path from "path"
import { fileURLToPath } from "url"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const dir = path.resolve(__dirname, "..")

process.chdir(dir)

const modelsUrl = process.env.LOCALCODER_MODELS_URL
const fallbackFixture = path.join(dir, "test/tool/fixtures/models-api.json")
export const modelsData = process.env.MODELS_DEV_API_JSON
  ? await Bun.file(process.env.MODELS_DEV_API_JSON).text()
  : modelsUrl
    ? await fetch(`${modelsUrl}/api.json`).then((x) => x.text())
    : await Bun.file(fallbackFixture).text()
console.log("Loaded models.dev snapshot")
