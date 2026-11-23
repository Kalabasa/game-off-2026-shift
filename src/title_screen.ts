import { Assets, Container, Sprite, Texture, type Ticker } from "pixi.js";
import { Sound } from "@pixi/sound";
import titleUrl from "../assets/title.png?url";
import startUrl from "../assets/start.wav?url";
import { Input } from "./input";
import { MenuItems } from "./menu_items";
import type { Room } from "./room";
import type { SettingsMenu } from "./settings_menu";

const TITLE_TEXTURE = await Assets.load<Texture>({
  src: titleUrl,
  data: { scaleMode: "nearest" },
});
const START_SOUND = Sound.from({ url: startUrl, preload: true });

export class TitleScreen {
  readonly view = new Container();
  private readonly background = new Sprite(TITLE_TEXTURE);
  private readonly menuItems = new MenuItems([
    { text: "Start game", select: () => this.start() },
    { text: "Settings", select: () => this.openSettings() },
  ]);
  private readonly dimSurface = new Sprite({
    texture: Texture.WHITE,
    blendMode: "subtract",
    tint: [0.15, 0.15, 0.15],
  });
  private resolveStart = () => {};

  constructor(private readonly settingsMenu: SettingsMenu) {
    this.view.addChild(this.background, this.menuItems.view, this.dimSurface);
  }

  fit(x: number, y: number, scale: number) {
    this.background.scale.set(scale);
    this.background.position.set(x, y);
    this.dimSurface.position.set(x, y);
    this.dimSurface.setSize(this.background.width, this.background.height);

    this.menuItems.view.scale.set(scale);
    this.menuItems.view.position.set(
      Math.floor(x + (this.background.width - this.menuItems.view.width) / 2),
      Math.floor(y + this.background.height / 2),
    );
  }

  waitForStart(ticker: Ticker, room: Room) {
    return new Promise<void>((resolve) => {
      const checkInput = () => {
        Input.update();
        if (this.settingsMenu.isOpen()) {
          this.settingsMenu.update();
        } else {
          this.menuItems.update();
        }
        this.dimSurface.visible = this.settingsMenu.isOpen();
        this.settingsMenu.render(room);
      };
      ticker.add(checkInput);
      this.resolveStart = () => {
        ticker.remove(checkInput);
        resolve();
      };
    });
  }

  private start() {
    if (this.settingsMenu.isOpen()) return;

    START_SOUND.play();
    this.resolveStart();
  }

  private openSettings() {
    if (this.settingsMenu.isOpen()) return;

    this.settingsMenu.open(true);
  }
}
