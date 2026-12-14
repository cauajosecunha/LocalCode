import path from "node:path"

const modelsUrl = process.env.LOCALCODER_MODELS_URL
const fallbackFixture = path.resolve(import.meta.dirname, "../../opencode/test/tool/fixtures/models-api.json")

export const modelsData = process.env.MODELS_DEV_API_JSON
  ? await Bun.file(process.env.MODELS_DEV_API_JSON).text()
  : modelsUrl
    ? await fetch(`${modelsUrl}/api.json`).then((response) => response.text())
    : await Bun.file(fallbackFixture).text()

console.log("Loaded models.dev snapshot")
