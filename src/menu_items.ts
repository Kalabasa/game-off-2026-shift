import { Container } from "pixi.js";
import { Input } from "./input";
import { createBitmapText } from "./text";

export type MenuItem = { text: string; select: () => void };

export class MenuItems {
  readonly view = new Container();
  private selectedItem = 0;

  constructor(private readonly items: MenuItem[]) {
    this.view.addChild(
      ...items.map((item, i) => {
        const text = createBitmapText(item.text);
        text.y = i * 12;
        text.eventMode = "static";
        text.cursor = "pointer";
        text.on("pointerover", () => this.selectItem(i));
        text.on("pointertap", item.select);
        return text;
      }),
    );
    this.selectItem(0);
  }

  update() {
    if (Input.Up.isJustPressed) {
      this.selectItem(Math.max(this.selectedItem - 1, 0));
    }
    if (Input.Down.isJustPressed) {
      this.selectItem(Math.min(this.selectedItem + 1, this.items.length - 1));
    }
    if (Input.Action.isJustPressed) this.items[this.selectedItem].select();
  }

  private selectItem(index: number) {
    this.selectedItem = index;
    this.view.children.forEach((text, i) => {
      text.alpha = i === index ? 1 : 0.5;
    });
  }
}
