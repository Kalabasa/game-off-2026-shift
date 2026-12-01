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
import { DOOR_SOUND, playSound } from "./sound";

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
    const sprite = room.findFurnitureSprite(x, y);
    if (sprite) sprite.scale.x *= -1;
    this.spent = true;

    const { pxWid, pxHei } = room.level;
    const tilePositions = room.getTilePositionsInRect(0, 0, pxWid, pxHei);
    this.openingDoors = tilePositions
      .filter((tilePos) =>
        room.hasTag(tilePos.x, tilePos.y, TileTagName.MechDoor),
      )
      .map((tilePos) => room.findFurnitureSprite(tilePos.x, tilePos.y))
      .filter((sprite) => !!sprite);
    this.openingFrames = 0;

    const { cellSize } = room.field;
    const surroundingCellPositions = tilePositions
      .filter((tilePos) =>
        room.hasTag(tilePos.x, tilePos.y, TileTagName.MechSwitch),
      )
      .flatMap((tilePos) =>
        [-1.5, -0.5, 0.5, 1.5].map((offset) => ({
          x: tilePos.x + offset * cellSize,
          y: tilePos.y + 1.5 * cellSize,
        })),
      );
    const uniqueCellPositions = surroundingCellPositions.filter(
      (cellPos, i) =>
        surroundingCellPositions.findIndex(
          (other) => other.x === cellPos.x && other.y === cellPos.y,
        ) === i,
    );
    for (const cellPos of uniqueCellPositions) {
      if (room.isWalkable(cellPos.x, cellPos.y))
        room.field.add(cellPos.x, cellPos.y, 0.05);
    }
    const doorSound = playSound(DOOR_SOUND);
    room.view.on("destroyed", async () => (await doorSound)?.stop());
  }

  update(room: Room) {
    if (this.openingDoors.length === 0) return;

    this.openingFrames++;
    const frame = findFrameAt(
      DOOR_OPEN_FRAMES,
      (this.openingFrames * 1000) / FPS,
    );
    if (frame) {
      for (const door of this.openingDoors) door.texture = frame.texture;
      return;
    }

    for (const door of this.openingDoors) room.removeTile(door.x, door.y);
    this.openingDoors = [];
  }
}
