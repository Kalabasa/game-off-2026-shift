import {
  Assets,
  Container,
  NineSliceSprite,
  Rectangle,
  Texture,
} from "pixi.js";
import { Sound } from "@pixi/sound";
import dialogSheetData from "../assets/generated/dialog.json";
import dialogSheetUrl from "../assets/generated/dialog.png?url";
import dialogOpenUrl from "../assets/dialog_open.wav?url";
import dialogCloseUrl from "../assets/dialog_close.wav?url";
import { Input } from "./input";
import { Room } from "./room";

const DIALOG_SHEET_TEXTURE = await Assets.load<Texture>({
  src: dialogSheetUrl,
  data: { scaleMode: "nearest" },
});
const PANEL_SLICE = dialogSheetData.meta.slices.find(
  (slice) => slice.name === "panel",
)!.keys[0];
const DIALOG_OPEN_SOUND = Sound.from({ url: dialogOpenUrl, preload: true });
const DIALOG_CLOSE_SOUND = Sound.from({ url: dialogCloseUrl, preload: true });

export class Dialog {
  readonly view = new Container();
  private readonly panel = new NineSliceSprite({
    texture: new Texture({
      source: DIALOG_SHEET_TEXTURE.source,
      frame: new Rectangle(
        PANEL_SLICE.bounds.x,
        PANEL_SLICE.bounds.y,
        PANEL_SLICE.bounds.w,
        PANEL_SLICE.bounds.h,
      ),
    }),
    leftWidth: PANEL_SLICE.center.x,
    topHeight: PANEL_SLICE.center.y,
    rightWidth:
      PANEL_SLICE.bounds.w - PANEL_SLICE.center.x - PANEL_SLICE.center.w,
    bottomHeight:
      PANEL_SLICE.bounds.h - PANEL_SLICE.center.y - PANEL_SLICE.center.h,
  });
  private content: Container | undefined;
  private open = false;
  private shownTime = 0;

  constructor() {
    this.view.addChild(this.panel);
  }

  show(content: Container) {
    this.content?.destroy({ children: true });
    this.content = content;
    this.open = true;
    this.shownTime = performance.now();
    this.view.addChild(content);
    DIALOG_OPEN_SOUND.play();
  }

  isOpen() {
    return this.open;
  }

  isVisible() {
    return !!this.content;
  }

  update() {
    if (performance.now() - this.shownTime < 400) return;

    if (
      !Input.Confirm.isJustPressed &&
      !Input.Cancel.isJustPressed &&
      !Input.Mimic.isJustPressed
    ) {
      return;
    }
    this.open = false;
    DIALOG_CLOSE_SOUND.play();
  }

  removeClosedContent() {
    if (!this.content || this.open) return;

    this.content.destroy({ children: true });
    this.content = undefined;
  }

  render(room: Room) {
    this.view.visible = !!this.content;
    if (!this.content) return;

    const contentBounds = this.content.getLocalBounds();
    this.content.position.set(
      Math.round(8 - contentBounds.x),
      Math.round(8 - contentBounds.y),
    );
    this.panel.setSize(
      Math.ceil(contentBounds.width) + 16,
      Math.ceil(contentBounds.height) + 16,
    );

    const { pxWid, pxHei } = room.level;
    this.view.position.set(
      Math.round((pxWid - this.panel.width) / 2),
      Math.round((pxHei - this.panel.height) / 2),
    );
  }
}
