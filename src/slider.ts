import {
  Container,
  type PointData,
  Rectangle,
  Sprite,
  Texture,
} from "pixi.js";
import sliderSheetData from "../assets/generated/slider.json";
import sliderSheetUrl from "../assets/generated/slider.png?url";
import { getTagFrames, loadSpritesheet } from "./animation";

const SLIDER_SHEET = await loadSpritesheet(sliderSheetUrl, sliderSheetData);
const [TRACK_FRAME] = getTagFrames(SLIDER_SHEET, "slider", "track");
const [FILL_FRAME] = getTagFrames(SLIDER_SHEET, "slider", "fill");
const MAX_LEVEL = 10;

export class Slider {
  readonly view = new Container();
  private readonly fill = new Sprite();
  private isMouseDown = false;

  constructor(
    private readonly isOn: () => boolean,
    private readonly getLevel: () => number,
    private readonly setLevel: (level: number) => void,
  ) {
    this.view.addChild(new Sprite(TRACK_FRAME.texture), this.fill);
    this.view.eventMode = "static";
    this.view.cursor = "pointer";
    this.view.on("pointerdown", (event) => {
      this.isMouseDown = true;
      this.changeLevelAt(event.global);
    });
    this.view.on("globalpointermove", (event) => {
      if (this.isMouseDown) this.changeLevelAt(event.global);
    });
    this.view.on("pointerup", () => (this.isMouseDown = false));
    this.view.on("pointerupoutside", () => (this.isMouseDown = false));
    this.render();
  }

  changeLevel(change: number) {
    this.changeLevelTo(this.getLevel() + change);
  }

  render() {
    const level = this.isOn() ? this.getLevel() : 0;
    const { source, frame } = FILL_FRAME.texture;
    this.fill.visible = level > 0;
    this.fill.texture = new Texture({
      source,
      frame: new Rectangle(
        frame.x,
        frame.y,
        (frame.width * level) / MAX_LEVEL,
        frame.height,
      ),
    });
  }

  private changeLevelAt(globalPos: PointData) {
    const x = this.view.toLocal(globalPos).x;
    this.changeLevelTo(Math.round((x / this.view.width) * MAX_LEVEL));
  }

  private changeLevelTo(level: number) {
    this.setLevel(Math.min(Math.max(level, 0), MAX_LEVEL));
    this.render();
  }
}
