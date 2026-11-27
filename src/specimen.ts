import type { FrameObject, Sprite, SpritesheetFrameData } from "pixi.js";
import specimenSheetData from "../assets/generated/specimen.json";
import specimenSheetUrl from "../assets/generated/specimen.png?url";
import { findLoopedFrameAt, loadSpritesheet } from "./animation";
import { FPS } from "./constants";

const SPECIMEN_SHEET = await loadSpritesheet(specimenSheetUrl, specimenSheetData);
const SPECIMEN_FRAMES: FrameObject[] = Object.entries(SPECIMEN_SHEET.data.frames).map(
  ([name, frameData]) => ({
    texture: SPECIMEN_SHEET.textures[name],
    time: (frameData as SpritesheetFrameData & { duration: number }).duration,
  }),
);

export class Specimens {
  private time = 0;

  constructor(private readonly sprites: Sprite[]) {}

  addSprite(sprite: Sprite) {
    this.sprites.push(sprite);
  }

  update() {
    this.time++;
  }

  render() {
    const texture = findSpecimenTexture((this.time * 1000) / FPS);
    for (const sprite of this.sprites) {
      if (sprite.destroyed) continue;
      sprite.texture = texture;
    }
  }
}

export function findSpecimenTexture(elapsedMs: number) {
  return findLoopedFrameAt(SPECIMEN_FRAMES, elapsedMs).frame.texture;
}
