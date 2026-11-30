import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { defineConfig, type Plugin } from "vite";

const ASEPRITE_PATH = "/Applications/Aseprite.app/Contents/MacOS/aseprite";
const ASEPRITE_DIR = "aseprite";
const GENERATED_ASSETS_DIR = "assets/generated";

export default defineConfig({
  base: "./",
  plugins: [exportAsepriteFiles(), encodeWavFilesToMp3()],
});

function encodeWavFilesToMp3(): Plugin {
  return {
    name: "encode-wav-files-to-mp3",
    apply: "build",
    enforce: "pre",
    load(id) {
      const [file, query] = id.split("?");
      if (extname(file) !== ".wav" || query !== "url") return;

      const name = `${basename(file, ".wav")}.mp3`;
      const dir = mkdtempSync(join(tmpdir(), "mp3-"));
      const mp3File = join(dir, name);
      execFileSync("ffmpeg", ["-v", "error", "-i", file, "-b:a", "192k", mp3File]);
      const referenceId = this.emitFile({ type: "asset", name, source: readFileSync(mp3File) });
      rmSync(dir, { recursive: true });
      return `export default import.meta.ROLLUP_FILE_URL_${referenceId};`;
    },
  };
}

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
