import {
  Assets,
  type BitmapText,
  Container,
  Sprite,
  type Texture,
} from "pixi.js";
import winUrl from "../assets/win.png?url";
import type { PostprocessFilter } from "./postprocess";
import { createBitmapText } from "./text";

const WIN_TEXTURE = await Assets.load<Texture>({
  src: winUrl,
  data: { scaleMode: "nearest" },
});

export class WinScreen {
  readonly view = new Container();
  private readonly background = new Sprite(WIN_TEXTURE);
  private readonly escapedText = createBitmapText(
    "You have escaped.\nBut to where?",
    { fontSize: 16 },
  );
  private readonly statsText: BitmapText;
  private readonly thanksText = createBitmapText("Thanks for playing!", { fontSize: 16 });

  constructor(
    learnedCount: number,
    mimicTargetCount: number,
    rescuedCount: number,
    specimenCount: number,
    postprocessFilter: PostprocessFilter,
  ) {
    this.statsText = createBitmapText(
      `${learnedCount}/${mimicTargetCount} objects learned\n` +
        `${rescuedCount}/${specimenCount} hatchlings rescued`,
      { fontSize: 16 },
    );
    this.thanksText.anchor.set(0, 1);
    this.view.addChild(
      this.background,
      this.escapedText,
      this.statsText,
      this.thanksText,
    );
    this.view.filters = postprocessFilter;
    postprocessFilter.enabled = true;
  }

  fit(x: number, y: number, scale: number) {
    this.background.scale.set(scale * 2);
    this.background.position.set(x, y);

    const margin = this.background.height / 8;
    this.escapedText.scale.set(scale);
    this.escapedText.position.set(
      Math.floor(x + margin),
      Math.floor(y + margin),
    );
    this.statsText.scale.set(scale);
    this.statsText.position.set(
      Math.floor(x + this.background.width * 0.5),
      Math.floor(y + margin),
    );
    this.thanksText.scale.set(scale);
    this.thanksText.position.set(
      Math.floor(x + margin),
      Math.floor(y + this.background.height - margin),
    );
  }
}
