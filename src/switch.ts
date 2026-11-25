import { TileTagName } from "./constants";
import type { Room } from "./room";

export class MechSwitches {
  private spent = false;

  isSpent() {
    return this.spent;
  }

  toggle(room: Room, x: number, y: number) {
    room.findFurnitureSprite(x, y)!.scale.x *= -1;
    this.spent = true;

    const { pxWid, pxHei } = room.level;
    for (const doorTilePos of room.getTilePositionsInRect(0, 0, pxWid, pxHei)) {
      if (room.hasTag(doorTilePos.x, doorTilePos.y, TileTagName.MechDoor)) {
        room.removeTile(doorTilePos.x, doorTilePos.y);
      }
    }
  }
}
