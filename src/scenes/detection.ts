import { Container, Graphics, Sprite, Ticker } from "pixi.js";
import { createBitmapText } from "../text";
import { GUARD_SHEET, ICONS_SHEET } from "../guard";
import { PLAYER, STEALTH_DARK } from "../colors";
import { addAlertIcon, createDiorama } from "./diorama";
import { runDelayed } from "../clock";
import { FPS } from "../constants";
import type { Scene } from ".";

let isPlayed = false;

export const detectionScene: Scene = {
  update(room, dialog) {
    if (isPlayed || !room.player.isMimicking()) return;
    if (
      !room.enemies.some(
        (enemy) =>
          enemy.isProvidingVision() &&
          room.vision.isCreatureInVision(room, enemy, room.player),
      )
    ) {
      return;
    }

    isPlayed = true;
    runDelayed(0.5 * FPS, () => {
      const circles = [
        { mimicTier: 2, radius: 1.5 * 16, isGuardInside: false },
        { mimicTier: 1, radius: 2.5 * 16, isGuardInside: true },
      ];

      const content = new Container();
      const textAbove = createBitmapText(
        "I'll get noticed if they're in range",
      );
      content.addChild(textAbove);

      const dioramaRow = new Container();
      dioramaRow.y = textAbove.height + 4;
      circles.forEach(({ mimicTier, radius, isGuardInside }, i) => {
        const diorama = createDiorama([
          [null, null, null, null],
          [
            { tileId: 106, flipX: false, flipY: false, mimicTier },
            null,
            null,
            null,
          ],
          [null, null, null, null],
        ]);

        const mask = new Graphics()
          .rect(0, 0, diorama.width, diorama.height)
          .fill(PLAYER);
        const circle = new Graphics();
        circle.mask = mask;
        diorama.addChild(mask, circle);

        let elapsedMs = 0;
        const animateCircle = ({ deltaMS }: Ticker) => {
          elapsedMs += deltaMS;
          const phase = (elapsedMs / 2000) % 1;
          const offset = 4 * 4 * phase * (1 - phase);
          circle
            .clear()
            .circle(
              0.5 * 16,
              1.5 * 16,
              radius + (isGuardInside ? offset : -offset),
            )
            .stroke({ color: STEALTH_DARK, width: 2 });
        };
        animateCircle(Ticker.shared);
        Ticker.shared.add(animateCircle);
        circle.on("destroyed", () => Ticker.shared.remove(animateCircle));

        const guard = new Sprite({
          texture: GUARD_SHEET.textures["idle-east-0"],
          anchor: { x: 0.5, y: 0.67 },
          position: { x: 2.5 * 16, y: 1.5 * 16 },
          scale: { x: -1, y: 1 },
        });
        diorama.addChild(guard);

        if (isGuardInside) {
          addAlertIcon(
            diorama,
            ICONS_SHEET.textures["sus-1"],
            guard.x,
            guard.y - 19,
          );
        }

        diorama.x = i * (diorama.width + 24);
        dioramaRow.addChild(diorama);
      });
      content.addChild(dioramaRow);

      textAbove.anchor.set(0.5, 0);
      textAbove.x = dioramaRow.width / 2;

      const textBelow = createBitmapText(
        "The better i blend in, the smaller my detection range",
      );
      textBelow.anchor.set(0.5, 0);
      textBelow.position.set(
        dioramaRow.width / 2,
        dioramaRow.y + dioramaRow.height + 4,
      );
      content.addChild(textBelow);

      dialog.show({ mode: "player", content });
    });
  },

  getSaveData() {
    return isPlayed;
  },

  restoreSaveData(data) {
    isPlayed = data ?? isPlayed;
  },
};
