import { TileTagName } from "./constants";
import type { Room } from "./room";

export function toggleMechSwitch(room: Room, tilePos: { x: number; y: number }) {
  room.findFurnitureSprite(tilePos.x, tilePos.y)!.scale.x *= -1;
  room.areMechSwitchesSpent = true;

  const { pxWid, pxHei } = room.level;
  for (const doorTilePos of room.getTilePositionsInRect(0, 0, pxWid, pxHei)) {
    if (room.hasTag(doorTilePos.x, doorTilePos.y, TileTagName.MechDoor)) {
      room.removeTile(doorTilePos.x, doorTilePos.y);
    }
  }
}
