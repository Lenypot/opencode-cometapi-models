// Keeps gui/plugin.toml's version in step with package.json, so a release
// version is the same on npm and in the manifest OpenCode Desktop reads.
import { readFileSync, writeFileSync } from "node:fs"

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"))
const file = new URL("../gui/plugin.toml", import.meta.url)
const text = readFileSync(file, "utf8")
if (!/^version = ".*"$/m.test(text)) {
  console.error("gui/plugin.toml has no version line to sync")
  process.exit(1)
}
writeFileSync(file, text.replace(/^version = ".*"$/m, `version = "${pkg.version}"`))
console.log(`gui/plugin.toml version is ${pkg.version}`)
