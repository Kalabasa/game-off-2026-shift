import { Assets, Container, Sprite, type Texture, type Ticker } from "pixi.js";
import { Sound } from "@pixi/sound";
import titleUrl from "../assets/title.png?url";
import startUrl from "../assets/start.wav?url";
import { Input } from "./input";
import { createBitmapText } from "./text";

const TITLE_TEXTURE = await Assets.load<Texture>({
  src: titleUrl,
  data: { scaleMode: "nearest" },
});
const START_SOUND = Sound.from({ url: startUrl, preload: true });

export class TitleScreen {
  readonly view = new Container();
  private readonly background = new Sprite(TITLE_TEXTURE);
  private readonly startText = createBitmapText("Start game");

  constructor() {
    this.startText.anchor.set(0.5);
    this.startText.eventMode = "static";
    this.startText.cursor = "pointer";
    this.view.addChild(this.background, this.startText);
  }

  fit(x: number, y: number, scale: number) {
    this.background.scale.set(scale);
    this.background.position.set(x, y);

    this.startText.scale.set(scale);
    this.startText.position.set(
      Math.floor(x + this.background.width / 2),
      Math.floor(y + this.background.height / 2),
    );
  }

  waitForStart(ticker: Ticker) {
    return new Promise<void>((resolve) => {
      const start = () => {
        ticker.remove(checkStartInput);
        this.startText.off("pointertap", start);
        START_SOUND.play();
        resolve();
      };
      const checkStartInput = () => {
        Input.update();
        if (Input.Start.isJustPressed) start();
      };
      ticker.add(checkStartInput);
      this.startText.on("pointertap", start);
    });
  }
}
