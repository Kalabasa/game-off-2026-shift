import { Assets, Container, Sprite, type Texture, type Ticker } from "pixi.js";
import introUrl from "../assets/intro.png?url";
import { Input } from "./input";
import type { PostprocessFilter } from "./postprocess";
import { createBitmapText } from "./text";

const INTRO_TEXTURE = await Assets.load<Texture>({
  src: introUrl,
  data: { scaleMode: "nearest" },
});

export class IntroScreen {
  readonly view = new Container();
  private readonly background = new Sprite(INTRO_TEXTURE);
  private readonly text = createBitmapText(
    "SUBJECT: INKOGITA\nSTATUS: UNSTABLE\n\nTERMINATION INITIATED",
    {
      fontSize: 16,
    },
  );

  constructor(postprocessFilter: PostprocessFilter) {
    this.text.anchor.set(0, 1);
    this.view.addChild(this.background, this.text);
    this.view.filters = postprocessFilter;
  }

  fit(x: number, y: number, scale: number) {
    this.background.scale.set(scale * 2);
    this.background.position.set(x, y);

    const margin = this.background.height / 8;
    this.text.anchor.y = 0;
    this.text.scale.set(scale);
    this.text.position.set(Math.floor(x + margin), Math.floor(y + margin));
  }

  waitForEnd(ticker: Ticker) {
    return new Promise<void>((resolve) => {
      const shownTime = performance.now();
      const checkInput = () => {
        Input.update();
        if (
          performance.now() - shownTime < 6000 &&
          !Input.Action.isJustPressed &&
          !Input.Back.isJustPressed &&
          !Input.Eat.isJustPressed
        ) {
          return;
        }

        ticker.remove(checkInput);
        resolve();
      };
      ticker.add(checkInput);
    });
  }
}
