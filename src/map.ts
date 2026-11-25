import type { Level } from "./LdtkJson";

export class WorldMap {
  private readonly exploredLevelUids = new Set<number>();

  addExploredLevel(level: Level) {
    this.exploredLevelUids.add(level.uid);
  }
}
