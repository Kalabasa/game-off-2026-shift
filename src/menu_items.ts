import { type BitmapText, Container } from "pixi.js";
import { Input } from "./input";
import { MENU_CONFIRM_SOUND, MENU_SELECT_SOUND, playSound } from "./sound";
import { createBitmapText } from "./text";

export type MenuItem = { text: string; select: (text: BitmapText) => void };

export class MenuItems {
  readonly view = new Container();
  private readonly texts: BitmapText[];
  private selectedItem = 0;

  constructor(private readonly items: MenuItem[]) {
    this.texts = items.map((item, i) => {
      const text = createBitmapText(item.text);
      text.y = i * 12;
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
    this.selectItem(0);
  }

  update() {
    if (Input.Up.isJustPressed) {
      this.selectItem(Math.max(this.selectedItem - 1, 0));
    }
    if (Input.Down.isJustPressed) {
      this.selectItem(Math.min(this.selectedItem + 1, this.items.length - 1));
    }
    if (Input.Action.isJustPressed) {
      this.items[this.selectedItem].select(this.texts[this.selectedItem]);
      playSound(MENU_CONFIRM_SOUND);
    }
  }

  private selectItem(index: number) {
    if (index !== this.selectedItem) playSound(MENU_SELECT_SOUND);
    this.selectedItem = index;
    this.texts.forEach((text, i) => {
      text.alpha = i === index ? 1 : 0.5;
    });
  }
}
