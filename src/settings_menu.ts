import { Container } from "pixi.js";
import { Dialog } from "./dialog";
import { Input } from "./input";
import { MenuItems } from "./menu_items";
import type { Room } from "./room";

export class SettingsMenu {
  readonly view = new Container();
  private readonly dialog = new Dialog();
  private menuItems: MenuItems | undefined;

  constructor() {
    this.view.addChild(this.dialog.view);
  }

  open(isOnTitleScreen: boolean) {
    this.menuItems = new MenuItems([
      { text: isOnTitleScreen ? "Back" : "Resume", select: () => this.close() },
      ...(isOnTitleScreen ? [] : [{ text: "Restart room", select: () => {} }]),
      { text: "Music on", select: () => {} },
      { text: "Sounds on", select: () => {} },
      { text: "Visual FX on", select: () => {} },
    ]);
    this.dialog.show(this.menuItems.view);
  }

  isOpen() {
    return this.dialog.isOpen();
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

  private close() {
    this.dialog.close();
    this.dialog.removeClosedContent();
  }
}
