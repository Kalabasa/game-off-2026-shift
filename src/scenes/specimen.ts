import { createBitmapText } from "../text";
import type { Scene } from ".";

let isFirstPickUpPlayed = false;
let lastRescuedSpecimenCount = 0;

export const specimenScene: Scene = {
  update(room, dialog) {
    if (!isFirstPickUpPlayed && room.player.isCarryingSpecimen()) {
      isFirstPickUpPlayed = true;
      dialog.show([
        { mode: "player", content: createBitmapText("I found a HATCHLING") },
        {
          mode: "player",
          content: createBitmapText(
            "Rescuing HATCHLINGS will make it harder to blend in",
          ),
        },
      ]);
    }

    const rescuedSpecimenCount = room.player.getRescuedSpecimens().size;
    if (rescuedSpecimenCount === lastRescuedSpecimenCount) return;

    lastRescuedSpecimenCount = rescuedSpecimenCount;
    dialog.show({
      mode: "player",
      content: createBitmapText(
        rescuedSpecimenCount <= 1
          ? "HATCHLING rescued"
          : rescuedSpecimenCount + " HATCHLINGS rescued",
      ),
    });
  },

  getSaveData() {
    return isFirstPickUpPlayed;
  },

  restoreSaveData(data, player) {
    isFirstPickUpPlayed = data ?? isFirstPickUpPlayed;
    lastRescuedSpecimenCount = player.getRescuedSpecimens().size;
  },
};
