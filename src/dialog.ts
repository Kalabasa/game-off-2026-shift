import { Assets, Container, NineSliceSprite, Rectangle, Text, Texture } from "pixi.js";
import dialogSheetData from "../assets/generated/dialog.json";
import dialogSheetUrl from "../assets/generated/dialog.png?url";
import { WHITE } from "./colors";
import { Input } from "./input";
import { Room } from "./room";

const DIALOG_SHEET_TEXTURE = await Assets.load<Texture>({
  src: dialogSheetUrl,
  data: { scaleMode: "nearest" },
});
const PANEL_SLICE = dialogSheetData.meta.slices.find(
  (slice) => slice.name === "panel",
)!.keys[0];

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
  private readonly label = new Text({ style: { fill: WHITE, fontSize: 8 } });
  private isShown = false;

  constructor() {
    this.label.position.set(8, 8);
    this.view.addChild(this.panel, this.label);
  }

  show(text: string) {
    this.label.text = text;
    this.isShown = true;
  }

  isOpen() {
    return this.isShown;
  }

  update() {
    if (Input.Confirm.isJustPressed) this.isShown = false;
  }

  render(room: Room) {
    this.view.visible = this.isShown;
    if (!this.view.visible) return;

    this.label.resolution = this.view.parent!.getGlobalTransform().a;
    this.panel.setSize(
      Math.ceil(this.label.width) + 16,
      Math.ceil(this.label.height) + 16,
    );

    const { pxWid, pxHei } = room.level;
    this.view.position.set(
      Math.round((pxWid - this.panel.width) / 2),
      Math.round((pxHei - this.panel.height) / 2),
    );
  }
}
