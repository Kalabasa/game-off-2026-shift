import type { FrameObject, Sprite, SpritesheetFrameData } from "pixi.js";
import doorSheetData from "../assets/generated/door.json";
import doorSheetUrl from "../assets/generated/door.png?url";
import {
  findFrameAt,
  getTagFrames,
  getTagRepeat,
  loadSpritesheet,
} from "./animation";
import { FPS, TileTagName } from "./constants";
import { Preconditions } from "./preconditions";
import type { Room } from "./room";

const DOOR_SHEET = await loadSpritesheet(doorSheetUrl, doorSheetData);
const doorTags = Preconditions.require(DOOR_SHEET.data.meta.frameTags);
const doorOpenTag = Preconditions.require(
  doorTags.find((tag) => tag.name === "open"),
);
const doorLoopTag = Preconditions.require(
  doorTags.find((tag) => tag.name === "loop"),
);
const DOOR_LOOP_FRAMES = getTagFrames(DOOR_SHEET, "loop");
const DOOR_OPEN_FRAMES: FrameObject[] = [];
for (let i = 0; i <= doorOpenTag.to - doorOpenTag.from; i++) {
  const frameIndex = doorOpenTag.from + i;
  if (frameIndex === doorLoopTag.from) {
    const loopRepeat = Preconditions.require(getTagRepeat(DOOR_SHEET, "loop"));
    for (let repeat = 0; repeat < loopRepeat; repeat++) {
      DOOR_OPEN_FRAMES.push(...DOOR_LOOP_FRAMES);
    }
  }
  if (frameIndex >= doorLoopTag.from && frameIndex <= doorLoopTag.to) continue;

  const name = `open-${i}`;
  const { duration } = DOOR_SHEET.data.frames[name] as SpritesheetFrameData & {
    duration: number;
  };
  DOOR_OPEN_FRAMES.push({ texture: DOOR_SHEET.textures[name], time: duration });
}

export class MechSwitches {
  private spent = false;
  private openingDoors: Sprite[] = [];
  private openingFrames = 0;

  isSpent() {
    return this.spent;
  }

  toggle(room: Room, x: number, y: number) {
    Preconditions.require(room.findFurnitureSprite(x, y)).scale.x *= -1;
    this.spent = true;

    const { pxWid, pxHei } = room.level;
    this.openingDoors = room
      .getTilePositionsInRect(0, 0, pxWid, pxHei)
      .filter((tilePos) => room.hasTag(tilePos.x, tilePos.y, TileTagName.MechDoor))
      .map((tilePos) =>
        Preconditions.require(room.findFurnitureSprite(tilePos.x, tilePos.y)),
      );
    this.openingFrames = 0;
  }

  update(room: Room) {
    if (this.openingDoors.length === 0) return;

    this.openingFrames++;
    const frame = findFrameAt(DOOR_OPEN_FRAMES, (this.openingFrames * 1000) / FPS);
    if (frame) {
      for (const door of this.openingDoors) door.texture = frame.texture;
      return;
    }

    for (const door of this.openingDoors) room.removeTile(door.x, door.y);
    this.openingDoors = [];
  }
}
