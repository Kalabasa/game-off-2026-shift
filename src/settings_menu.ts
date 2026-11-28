import { Container, Sprite } from "pixi.js";
import { Dialog } from "./dialog";
import { Input } from "./input";
import { MenuItems } from "./menu_items";
import {
  getMusicVolume,
  isMusicOn,
  setMusicVolume,
  toggleMusic,
} from "./music";
import type { Room } from "./room";
import { Slider } from "./slider";
import {
  areSoundsOn,
  getSoundsVolume,
  setSoundsVolume,
  toggleSounds,
} from "./sound";

export class SettingsMenu {
  readonly view = new Container();
  private readonly dialog = new Dialog();
  private menuItems: MenuItems | undefined;
  private visualFxOn = true;

  constructor(private readonly restartRoom: () => void) {
    this.view.addChild(this.dialog.view);
  }

  open(isOnTitleScreen: boolean) {
    const musicSlider = new Slider(isMusicOn, getMusicVolume, setMusicVolume);
    const soundsSlider = new Slider(
      areSoundsOn,
      getSoundsVolume,
      setSoundsVolume,
    );
    this.menuItems = new MenuItems([
      { text: isOnTitleScreen ? "Back" : "Resume", select: () => this.close() },
      ...(isOnTitleScreen
        ? []
        : [
            {
              text: "Restart room",
              select: () => {
                this.close();
                this.restartRoom();
              },
            },
          ]),
      {
        text: "Music",
        slider: musicSlider,
        select: () => {
          toggleMusic();
          musicSlider.render();
        },
      },
      {
        text: "Sounds",
        slider: soundsSlider,
        select: () => {
          toggleSounds();
          soundsSlider.render();
        },
      },
      {
        text: this.getVisualFxItemText(),
        select: (text) => {
          this.visualFxOn = !this.visualFxOn;
          text.text = this.getVisualFxItemText();
        },
      },
    ]);
    const minSizer = new Sprite();
    minSizer.width = 60;
    this.menuItems.view.addChild(minSizer);
    this.dialog.show({ mode: "system", content: this.menuItems.view });
  }

  isOpen() {
    return this.dialog.isOpen();
  }

  isVisualFxOn() {
    return this.visualFxOn;
  }

  update() {
    if (Input.Back.isJustPressed) {
      this.close();
      return;
    }

    this.menuItems?.update();
  }

  render(room: Room) {
    this.dialog.render(room);
  }

  private getVisualFxItemText() {
    return this.visualFxOn ? "Visual FX ON" : "Visual FX OFF";
  }

  private close() {
    this.dialog.close();
    this.dialog.removeClosedContent();
  }
}
