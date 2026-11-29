import {
  Assets,
  Container,
  Matrix,
  NineSliceSprite,
  Rectangle,
  type Renderer,
  type RenderTexture,
  Texture,
} from "pixi.js";
import { Preconditions } from "./preconditions";
import { DIALOG_OPEN_SOUND, MENU_CONFIRM_SOUND, playSound } from "./sound";
import dialogSheetData from "../assets/generated/dialog.json";
import dialogSheetUrl from "../assets/generated/dialog.png?url";
import { Input } from "./input";
import { Room } from "./room";
import { SurfaceFilter } from "./postprocess";

const PADDING = 16;
const DIALOG_SHEET_TEXTURE = await Assets.load<Texture>({
  src: dialogSheetUrl,
  data: { scaleMode: "nearest" },
});
const PANEL_SLICE = Preconditions.require(
  dialogSheetData.meta.slices.find((slice) => slice.name === "panel"),
).keys[0];
const PANEL_TEXTURES: Record<DialogMode, Texture> = {
  system: createPanelTexture("system"),
  player: createPanelTexture("player"),
};

export type DialogMode = "system" | "player";

export type DialogPage = { mode: DialogMode; content: Container };

export class Dialog {
  readonly view = new Container();
  private readonly panel = new NineSliceSprite({
    texture: PANEL_TEXTURES.system,
    leftWidth: PANEL_SLICE.center.x,
    topHeight: PANEL_SLICE.center.y,
    rightWidth:
      PANEL_SLICE.bounds.w - PANEL_SLICE.center.x - PANEL_SLICE.center.w,
    bottomHeight:
      PANEL_SLICE.bounds.h - PANEL_SLICE.center.y - PANEL_SLICE.center.h,
  });
  private content: Container | undefined;
  private nextPages: DialogPage[] = [];
  private open = false;
  private shownTime = 0;
  private onClose: (() => void) | undefined;
  private readonly surfaceFilter = new SurfaceFilter();

  constructor() {
    this.surfaceFilter.setUngraded();
    this.view.eventMode = "static";
    this.view.hitArea = { contains: () => true };
    this.view.addChild(this.panel);
  }

  show(pages: DialogPage | DialogPage[], onClose?: () => void) {
    const [page, ...nextPages] = [pages].flat();
    this.nextPages = nextPages;
    this.onClose = onClose;
    this.open = true;
    this.setPage(page);
    playSound(DIALOG_OPEN_SOUND);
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
      !Input.Action.isJustPressed &&
      !Input.Back.isJustPressed &&
      !Input.Eat.isJustPressed
    ) {
      return;
    }

    const nextPage = this.nextPages.shift();
    if (!nextPage) {
      this.close();
      return;
    }
    playSound(MENU_CONFIRM_SOUND);
    this.setPage(nextPage);
  }

  close() {
    this.open = false;
    playSound(MENU_CONFIRM_SOUND);
    this.onClose?.();
  }

  private setPage({ mode, content }: DialogPage) {
    this.content?.destroy({ children: true });
    this.content = content;
    this.panel.texture = PANEL_TEXTURES[mode];
    this.shownTime = performance.now();
    this.view.addChild(content);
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
      Math.round(PADDING - contentBounds.x),
      Math.round(PADDING - contentBounds.y),
    );
    this.panel.setSize(
      Math.ceil(contentBounds.width) + PADDING * 2,
      Math.ceil(contentBounds.height) + PADDING * 2,
    );

    const { pxWid, pxHei } = room.level;
    this.view.position.set(
      Math.round((pxWid - this.panel.width) / 2),
      Math.round((pxHei - this.panel.height) / 2),
    );
  }

  renderSurfaceMask(renderer: Renderer, surfaceMask: RenderTexture) {
    this.view.filters = this.surfaceFilter;
    renderer.render({
      container: this.view,
      target: surfaceMask,
      transform: new Matrix(1, 0, 0, 1, this.view.x, this.view.y),
    });
    this.view.filters = [];
  }
}

function createPanelTexture(mode: DialogMode) {
  const { frame } = dialogSheetData.frames[`${mode}-0`];
  return new Texture({
    source: DIALOG_SHEET_TEXTURE.source,
    frame: new Rectangle(
      frame.x + PANEL_SLICE.bounds.x,
      frame.y + PANEL_SLICE.bounds.y,
      PANEL_SLICE.bounds.w,
      PANEL_SLICE.bounds.h,
    ),
  });
}
