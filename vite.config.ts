import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { defineConfig, type Plugin } from "vite";

const ASEPRITE_PATH = "/Applications/Aseprite.app/Contents/MacOS/aseprite";
const ASEPRITE_DIR = "aseprite";
const GENERATED_ASSETS_DIR = "assets/generated";

export default defineConfig({
  base: "./",
  plugins: [exportAsepriteFiles()],
});

function exportAsepriteFiles(): Plugin {
  return {
    name: "export-aseprite-files",
    buildStart() {
      for (const file of readdirSync(ASEPRITE_DIR)) {
        if (extname(file) === ".aseprite") exportAsepriteFile(join(ASEPRITE_DIR, file));
      }
    },
    configureServer(server) {
      server.watcher.add(ASEPRITE_DIR);
      const exportIfAsepriteFile = (file: string) => {
        if (extname(file) === ".aseprite") exportAsepriteFile(file);
      };
      server.watcher.on("add", exportIfAsepriteFile);
      server.watcher.on("change", exportIfAsepriteFile);
    },
  };
}

function exportAsepriteFile(file: string) {
  const name = basename(file, ".aseprite");
  const isSplit = name.endsWith(".split");
  const outputName = basename(name, ".split");
  execFileSync(ASEPRITE_PATH, [
    "-b",
    ...(isSplit ? ["--split-layers"] : []),
    file,
    "--sheet",
    join(GENERATED_ASSETS_DIR, `${outputName}.png`),
    "--data",
    join(GENERATED_ASSETS_DIR, `${outputName}.json`),
    "--format",
    "json-hash",
    "--sheet-type",
    "rows",
    "--split-tags",
    "--merge-duplicates",
    "--list-tags",
    "--list-slices",
    "--filename-format",
    isSplit ? "{layer}-{tag}-{tagframe}" : "{tag}-{tagframe}",
  ]);
}
