import { Sound } from "@pixi/sound";
import { Assets, Container, Sprite, Texture, type Ticker } from "pixi.js";
import titleUrl from "../assets/title.png?url";
import titleMusicUrl from "../assets/music/title.wav?url";
import { BLACK, PLAYER } from "./colors";
import { Input } from "./input";
import { MenuItems } from "./menu_items";
import { getMusicVolume, isMusicOn, MUSIC_VOLUME } from "./music";
import type { PostprocessFilter } from "./postprocess";
import type { Room } from "./room";
import type { SettingsMenu } from "./settings_menu";
import { createBitmapText } from "./text";

const TITLE_TEXTURE = await Assets.load<Texture>({
  src: titleUrl,
  data: { scaleMode: "nearest" },
});

const TITLE_MUSIC = Sound.from({
  url: titleMusicUrl,
  preload: true,
  loop: true,
});

export class TitleScreen {
  readonly view = new Container();
  private readonly background = new Sprite(TITLE_TEXTURE);
  private readonly title = createBitmapText("INKOGiTA", {
    fontSize: 32,
    fill: PLAYER,
    letterSpacing: 6,
  });
  private readonly menuItems: MenuItems;
  private readonly dimSurface = new Sprite({
    texture: Texture.WHITE,
    tint: BLACK,
  });
  private resolveStart = (_isContinue: boolean) => {};

  constructor(
    private readonly settingsMenu: SettingsMenu,
    postprocessFilter: PostprocessFilter,
    canContinue: boolean,
  ) {
    this.menuItems = new MenuItems(
      [
        ...(canContinue
          ? [{ text: "Continue", select: () => this.start(true) }]
          : []),
        { text: "New game", select: () => this.start(false) },
        { text: "Settings", select: () => this.openSettings() },
      ],
      16,
    );
    this.view.addChild(
      this.background,
      this.title,
      this.menuItems.view,
      this.dimSurface,
    );
    this.view.filters = postprocessFilter;
  }

  fit(x: number, y: number, scale: number) {
    this.background.scale.set(scale * 2);
    this.background.position.set(x, y);
    this.dimSurface.position.set(x, y);
    this.dimSurface.setSize(this.background.width, this.background.height);

    const margin = this.background.width / 8;
    this.title.scale.set(scale);
    this.title.position.set(Math.floor(x + margin), Math.floor(y + margin));

    this.menuItems.view.scale.set(scale);
    this.menuItems.view.position.set(
      Math.floor(x + margin),
      Math.floor(y + (this.background.height - this.menuItems.view.height) / 2),
    );
  }

  waitForStart(ticker: Ticker, room: Room) {
    return new Promise<boolean>((resolve) => {
      const checkInput = () => {
        if (isMusicOn() && TITLE_MUSIC.isLoaded && !TITLE_MUSIC.isPlaying) {
          TITLE_MUSIC.play();
        }
        if (!isMusicOn() && TITLE_MUSIC.isPlaying) TITLE_MUSIC.stop();
        TITLE_MUSIC.volume = 0.5 * MUSIC_VOLUME * getMusicVolume();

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
      this.resolveStart = (isContinue) => {
        ticker.remove(checkInput);
        TITLE_MUSIC.stop();
        resolve(isContinue);
      };
    });
  }

  private start(isContinue: boolean) {
    if (this.settingsMenu.isOpen()) return;

    this.resolveStart(isContinue);
  }

  private openSettings() {
    if (this.settingsMenu.isOpen()) return;

    this.settingsMenu.open(true);
  }
}
