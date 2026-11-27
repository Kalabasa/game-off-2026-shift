import { createBitmapText } from "../text";
import type { Scene } from ".";

let isFirstPickUpPlayed = false;
let lastRescuedSpecimenCount = 0;

export const specimenScene: Scene = {
  update(room, dialog) {
    if (!isFirstPickUpPlayed && room.player.isCarryingSpecimen()) {
      isFirstPickUpPlayed = true;
      dialog.show([
        createBitmapText("i found a HATCHLING"),
        createBitmapText("rescuing HATCHLINGS will make it harder to blend in"),
      ]);
    }

    const rescuedSpecimenCount = room.player.getRescuedSpecimens().size;
    if (rescuedSpecimenCount === lastRescuedSpecimenCount) return;

    lastRescuedSpecimenCount = rescuedSpecimenCount;
    dialog.show(createBitmapText("rescued HATCHLING"));
  },
};
