import ldtkText from "../world.ldtk?raw";
import type { LdtkJSON, Level } from "./LdtkJson";

export const project: LdtkJSON = JSON.parse(ldtkText);

export function findLevelAt(x: number, y: number): Level | undefined {
  return project.levels.find(
    (l) => x >= l.worldX && x < l.worldX + l.pxWid && y >= l.worldY && y < l.worldY + l.pxHei,
  );
}
