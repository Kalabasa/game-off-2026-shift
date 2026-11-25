import { Sprite } from "pixi.js";
import dartSheetData from "../assets/generated/dart.json";
import dartSheetUrl from "../assets/generated/dart.png?url";
import { findFrameAt, getTagFrames, loadSpritesheet } from "./animation";
import { FPS } from "./constants";
import { Preconditions } from "./preconditions";

const LIFETIME = 90;
const FLICKER_TIME = 30;

const DART_SHEET = await loadSpritesheet(dartSheetUrl, dartSheetData);
const CLATTER_FRAMES = getTagFrames(DART_SHEET, "clatter");

export class Dart {
  readonly view = new Sprite();
  private time = 0;

  constructor(
    x: number,
    y: number,
    guardX: number,
    guardY: number,
    readonly isAttached: boolean,
  ) {
    this.view.scale.x = guardX > x ? -1 : 1;
    if (isAttached) {
      this.view.anchor.set(6 / 8);
      this.view.scale.y = guardY > y ? -1 : 1;
    } else {
      this.view.anchor.set(0.5, 7 / 8);
      this.view.position.set(Math.round(x), Math.round(y));
    }
  }

  update(): boolean {
    if (this.isAttached) return false;
    this.time++;
    return this.time >= LIFETIME;
  }

  render() {
    if (this.isAttached) {
      this.view.texture = DART_SHEET.textures["attached-0"];
      return;
    }

    const elapsedMs = (this.time * 1000) / FPS;
    const clatterFrame =
      findFrameAt(CLATTER_FRAMES, elapsedMs) ??
      Preconditions.require(CLATTER_FRAMES.at(-1));
    this.view.texture = clatterFrame.texture;
    this.view.visible =
      this.time < LIFETIME - FLICKER_TIME || Math.floor(this.time / 2) % 2 === 0;
  }
}
