import ldtkText from "../world.ldtk?raw";
import type { EntityInstance, LdtkJSON, Level } from "./LdtkJson";

export const project: LdtkJSON = JSON.parse(ldtkText);

export function findLevelAt(x: number, y: number): Level | undefined {
  return project.levels.find(
    (l) => x >= l.worldX && x < l.worldX + l.pxWid && y >= l.worldY && y < l.worldY + l.pxHei,
  );
}

export function findEntity(identifier: string): { level: Level; entity: EntityInstance } {
  for (const level of project.levels) {
    for (const layer of level.layerInstances ?? []) {
      const entity = layer.entityInstances.find((e) => e.__identifier === identifier);
      if (entity) return { level, entity };
    }
  }
  throw new Error(`Entity ${identifier} not found`);
}
