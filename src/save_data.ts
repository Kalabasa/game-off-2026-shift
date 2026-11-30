import type { WorldMapSaveData } from "./map";
import type { PlayerSaveData } from "./player";
import type { ScenesSaveData } from "./scenes";

const SAVE_VERSION = 1;
const SAVE_KEY_PREFIX = "inkogita-save-v";
const SAVE_KEY = SAVE_KEY_PREFIX + SAVE_VERSION;

export type SaveData = {
  levelUid: number;
  entry: {
    x: number;
    y: number;
    lastDepthChange: number;
    mimicTarget?: number;
  };
  player: PlayerSaveData;
  map: WorldMapSaveData;
  scenes: ScenesSaveData;
};

export function saveGame(data: SaveData) {
  localStorage.setItem(SAVE_KEY, JSON.stringify(data));
}

export function loadGame(): SaveData | undefined {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(SAVE_KEY_PREFIX) && key !== SAVE_KEY) {
      localStorage.removeItem(key);
    }
  }

  const json = localStorage.getItem(SAVE_KEY);
  return json ? JSON.parse(json) : undefined;
}
