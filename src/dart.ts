import { Assets, Sprite, Spritesheet, type SpritesheetData, type Texture } from "pixi.js";
import dartSheetData from "../assets/generated/dart.json";
import dartSheetUrl from "../assets/generated/dart.png?url";

const LIFETIME = 90;
const FLICKER_TIME = 30;

const DART_SHEET = new Spritesheet(
  await Assets.load<Texture>({
    src: dartSheetUrl,
    data: { scaleMode: "nearest" },
  }),
  dartSheetData as SpritesheetData,
);
await DART_SHEET.parse();

const clatterTag = dartSheetData.meta.frameTags.find(
  (tag) => tag.name === "clatter",
)!;
const frameData = dartSheetData.frames as Record<string, { duration: number }>;
const CLATTER_FRAMES = Array.from(
  { length: clatterTag.to - clatterTag.from + 1 },
  (_, i) => {
    const name = `clatter-${i}`;
    return {
      texture: DART_SHEET.textures[name],
      duration: frameData[name].duration,
    };
  },
);

export class Dart {
  readonly view = new Sprite();
  private time = 0;

  constructor(
    x: number,
    y: number,
    enemyX: number,
    enemyY: number,
    readonly isAttached: boolean,
  ) {
    this.view.scale.x = enemyX > x ? -1 : 1;
    if (isAttached) {
      this.view.anchor.set(6 / 8);
      this.view.scale.y = enemyY > y ? -1 : 1;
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

    const elapsedMs = (this.time * 1000) / 60;
    let frameEndMs = 0;
    const clatterFrame =
      CLATTER_FRAMES.find(({ duration }) => {
        frameEndMs += duration;
        return elapsedMs < frameEndMs;
      }) ?? CLATTER_FRAMES.at(-1)!;
    this.view.texture = clatterFrame.texture;
    this.view.visible =
      this.time < LIFETIME - FLICKER_TIME || Math.floor(this.time / 2) % 2 === 0;
  }
}
