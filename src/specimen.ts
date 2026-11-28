import {
  Container,
  type FrameObject,
  type Sprite,
  type SpritesheetFrameData,
} from "pixi.js";
import specimenSheetData from "../assets/generated/specimen.json";
import specimenSheetUrl from "../assets/generated/specimen.png?url";
import { findLoopedFrameAt, loadSpritesheet } from "./animation";
import { PLAYER, PLAYER_DARK } from "./colors";
import { FPS } from "./constants";
import { Glow } from "./glow";
import { Preconditions } from "./preconditions";

const SPECIMEN_SHEET = await loadSpritesheet(
  specimenSheetUrl,
  specimenSheetData,
);
const SPECIMEN_FRAMES: FrameObject[] = Object.entries(
  SPECIMEN_SHEET.data.frames,
).map(([name, frameData]) => ({
  texture: SPECIMEN_SHEET.textures[name],
  time: (frameData as SpritesheetFrameData & { duration: number }).duration,
}));
export class Specimens {
  readonly view = new Container();
  private time = 0;
  private readonly glows = new Map<Sprite, Glow>();

  constructor(private readonly sprites: Sprite[]) {
    for (const sprite of sprites) this.addGlow(sprite);
  }

  addSprite(sprite: Sprite) {
    this.sprites.push(sprite);
    this.addGlow(sprite);
  }

  update() {
    this.time++;
  }

  render() {
    const texture = findSpecimenTexture((this.time * 1000) / FPS);
    for (const sprite of this.sprites) {
      const glow = Preconditions.require(this.glows.get(sprite));
      glow.view.visible = !sprite.destroyed;
      if (sprite.destroyed) continue;
      sprite.texture = texture;
      glow.render(sprite.x, sprite.y);
    }
  }

  private addGlow(sprite: Sprite) {
    const glow = new Glow(PLAYER, PLAYER_DARK, 32, 0.1);
    this.glows.set(sprite, glow);
    this.view.addChild(glow.view);
  }
}

export function findSpecimenTexture(elapsedMs: number) {
  return findLoopedFrameAt(SPECIMEN_FRAMES, elapsedMs).frame.texture;
}
