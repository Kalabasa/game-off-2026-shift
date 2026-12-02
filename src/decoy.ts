import { Sprite } from "pixi.js";
import decoySheetData from "../assets/generated/decoy.json";
import decoySheetUrl from "../assets/generated/decoy.png?url";
import { findFrameAt, getTagFrames, loadSpritesheet } from "./animation";
import { FPS } from "./constants";
import { Creature } from "./creature";
import type { Room } from "./room";
import { runDelayed } from "./clock";

const DECOY_SHEET = await loadSpritesheet(decoySheetUrl, decoySheetData);
const DEATH_FRAMES = getTagFrames(DECOY_SHEET, "death");

export class Decoy extends Creature {
  protected readonly dampenFactor = 0.8;
  protected readonly mass = 0.1;
  readonly radius = 4;
  readonly view = new Sprite({
    texture: DECOY_SHEET.textures["idle-0"],
    anchor: { x: 0.5, y: 0.67 },
  });
  private frames = 0;
  private deadFrames = 0;

  override update(room: Room) {
    super.update(room);
    this.view.position.set(Math.round(this.x), Math.round(this.y));

    if (!this.alive) {
      this.deadFrames++;
      const deathFrame = findFrameAt(
        DEATH_FRAMES,
        (this.deadFrames * 1000) / FPS,
      );
      if (deathFrame) {
        this.view.texture = deathFrame.texture;
      } else {
        room.removeCreature(this);
      }
      return;
    }

    if (++this.frames >= 20 * FPS) this.die();
  }

  die() {
    this.alive = false;
  }

  isTargetable() {
    return true;
  }

  getDetectionTileRadius() {
    return 24;
  }

  isRecognizable() {
    return true;
  }

  onShot(room: Room) {
    this.die();
    const { cellSize } = room.field;
    let spreadTiles = [];
    const halfTileSize = room.tileSize / 2;
    const probability = room.field.getProbabilityAt(this.x, this.y);
    for (const { path } of room.pathfinder.findPathsWithinSteps(
      this.x,
      this.y,
      7,
    )) {
      const tilePos = path[path.length - 1];
      for (
        let y = tilePos.y - halfTileSize + cellSize / 2;
        y < tilePos.y + halfTileSize;
        y += cellSize
      ) {
        for (
          let x = tilePos.x - halfTileSize + cellSize / 2;
          x < tilePos.x + halfTileSize;
          x += cellSize
        ) {
          spreadTiles.push({ x, y });
        }
      }
    }
    // HACK
    room.field.addOutside(10 * spreadTiles.length * probability);
    runDelayed(60, () => {
      for (const { x, y } of spreadTiles) {
        room.field.add(x, y, probability);
      }
    });
  }
}
