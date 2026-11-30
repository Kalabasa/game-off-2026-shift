import { Assets, Rectangle, Texture } from "pixi.js";
import ldtkText from "../world.ldtk?raw";
import type { EntityInstance, LdtkJSON, Level, TilesetRectangle } from "./LdtkJson";
import { Preconditions } from "./preconditions";

export const project: LdtkJSON = JSON.parse(ldtkText);

const tilesetUrls = import.meta.glob<string>("../assets/**/*.png", {
  eager: true,
  query: "?url",
  import: "default",
});
const tilesetTextures = new Map<number, Texture>();
for (const def of project.defs.tilesets) {
  const texture = await Assets.load<Texture>({
    src: tilesetUrls[`../${def.relPath}`],
    data: { scaleMode: "nearest" },
  });
  tilesetTextures.set(def.uid, texture);
}

export function getTilesetTexture(rect: TilesetRectangle): Texture {
  return new Texture({
    source: Preconditions.require(tilesetTextures.get(rect.tilesetUid)).source,
    frame: new Rectangle(rect.x, rect.y, rect.w, rect.h),
  });
}

export function findLevelAt(x: number, y: number, depth: number): Level | undefined {
  return project.levels.find(
    (l) =>
      l.worldDepth === depth && x >= l.worldX && x < l.worldX + l.pxWid && y >= l.worldY && y < l.worldY + l.pxHei,
  );
}

export function findLevel(uid: number): Level | undefined {
  return project.levels.find((l) => l.uid === uid);
}

export function findEntity(identifier: string): { level: Level; entity: EntityInstance } | null {
  for (const level of project.levels) {
    for (const layer of level.layerInstances ?? []) {
      const entity = layer.entityInstances.find((e) => e.__identifier === identifier);
      if (entity) return { level, entity };
    }
  }
  return null;
}
