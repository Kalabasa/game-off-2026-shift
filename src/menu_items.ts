import { type BitmapText, Container } from "pixi.js";
import { Input } from "./input";
import type { Slider } from "./slider";
import { MENU_CONFIRM_SOUND, MENU_SELECT_SOUND, playSound } from "./sound";
import { createBitmapText } from "./text";

export type MenuItem = {
  text: string;
  select: (text: BitmapText) => void;
  slider?: Slider;
};

export class MenuItems {
  readonly view = new Container();
  private readonly texts: BitmapText[];
  private selectedItem = 0;

  constructor(
    private readonly items: MenuItem[],
    fontSize = 8,
  ) {
    this.texts = items.map((item, i) => {
      const text = createBitmapText(item.text, { fontSize });
      text.y = i * 1.5 * fontSize;
      text.eventMode = "static";
      text.cursor = "pointer";
      text.on("pointerover", () => this.selectItem(i));
      text.on("pointertap", () => {
        item.select(text);
        playSound(MENU_CONFIRM_SOUND);
      });
      return text;
    });
    this.view.addChild(...this.texts);

    const sliderX = Math.max(
      ...items.map((item, i) => (item.slider ? this.texts[i].width + 4 : 0)),
    );
    items.forEach((item, i) => {
      if (!item.slider) return;

      const text = this.texts[i];
      item.slider.view.position.set(
        sliderX,
        Math.round(text.y + (text.height - item.slider.view.height) / 2),
      );
      item.slider.view.on("pointerover", () => this.selectItem(i));
      this.view.addChild(item.slider.view);
    });

    this.selectItem(0);
  }

  update() {
    if (Input.Up.isJustPressed) {
      this.selectItem(Math.max(this.selectedItem - 1, 0));
    }
    if (Input.Down.isJustPressed) {
      this.selectItem(Math.min(this.selectedItem + 1, this.items.length - 1));
    }
    const { slider } = this.items[this.selectedItem];
    if (slider && Input.Left.isJustPressed) slider.changeLevel(-1);
    if (slider && Input.Right.isJustPressed) slider.changeLevel(1);
    if (Input.Action.isJustPressed) {
      this.items[this.selectedItem].select(this.texts[this.selectedItem]);
      playSound(MENU_CONFIRM_SOUND);
    }
  }

  private selectItem(index: number) {
    if (index !== this.selectedItem) playSound(MENU_SELECT_SOUND);
    this.selectedItem = index;
    this.items.forEach((item, i) => {
      const alpha = i === index ? 1 : 0.5;
      this.texts[i].alpha = alpha;
      if (item.slider) item.slider.view.alpha = alpha;
    });
  }
}
