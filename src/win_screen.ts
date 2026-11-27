import {
  Assets,
  type BitmapText,
  Container,
  Sprite,
  type Texture,
} from "pixi.js";
import winUrl from "../assets/win.png?url";
import { createBitmapText } from "./text";

const WIN_TEXTURE = await Assets.load<Texture>({
  src: winUrl,
  data: { scaleMode: "nearest" },
});

export class WinScreen {
  readonly view = new Container();
  private readonly background = new Sprite(WIN_TEXTURE);
  private readonly text: BitmapText;

  constructor(
    learnedCount: number,
    mimicTargetCount: number,
    rescuedCount: number,
    specimenCount: number,
  ) {
    this.text = createBitmapText(
      "You have escaped.\n" +
        "But where will this take you?\n" +
        "\n" +
        `${learnedCount}/${mimicTargetCount} objects learned\n` +
        `${rescuedCount}/${specimenCount} hatchlings rescued\n` +
        "\n" +
        "Thanks for playing!",
    );
    this.text.anchor.set(0.5);
    this.text.style.align = "center";
    this.view.addChild(this.background, this.text);
  }

  fit(x: number, y: number, scale: number) {
    this.background.scale.set(scale);
    this.background.position.set(x, y);

    this.text.scale.set(scale);
    this.text.position.set(
      Math.floor(x + this.background.width / 2),
      Math.floor(y + this.background.height / 2),
    );
  }
}
