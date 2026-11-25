import "pixi.js/advanced-blend-modes";
import {
  Application,
  Assets,
  BitmapFont,
  BitmapText,
  Container,
  Rectangle,
  RenderTexture,
  Sprite,
  Texture,
} from "pixi.js";
import m6x11Url from "../assets/m6x11.ttf?url";
import { findRepeatedFrameAt, getTagFrames, getTagRepeat } from "./animation";
import { BLACK, RED, WHITE } from "./colors";
import {
  EntityName,
  Facing,
  FPS,
  LevelFieldName,
  PlayerFieldName,
  TileTagName,
} from "./constants";
import { debugOverlay } from "./debug";
import { Dialog } from "./dialog";
import { ALERT_SOUNDS, AlertState } from "./guard";
import { MimicMenu } from "./mimic_menu";
import {
  MIMIC_OVERLAY_SHEET,
  Vignette,
  getIndicatorIcon,
} from "./mimic_overlay";
import { Input } from "./input";
import { findEntity, findLevelAt } from "./ldtk";
import { isMusicOn, toggleMusic, updateMusic } from "./music";
import { Player } from "./player";
import { PostprocessFilter } from "./postprocess";
import {
  findMimicTargetWithTag,
  findTileIdWithFacing,
  getTileTexture,
  hasTileTag,
  Room,
} from "./room";
import { scenes } from "./scenes";
import { SettingsMenu } from "./settings_menu";
import {
  areSoundsOn,
  LANDING_SOUND,
  playSound,
  playSoundWithSweepFilter,
  STAIRS_STEPS_SOUND,
  toggleSounds,
} from "./sound";
import { createBitmapText } from "./text";
import { TitleScreen } from "./title_screen";

const HUD_STRIP_HEIGHT = 16;

const app = new Application();
await app.init({
  resizeTo: window,
  background: BLACK,
  useBackBuffer: true,
});
document.body.appendChild(app.canvas);

await Assets.load({ src: m6x11Url, data: { family: "m6x11" } });

const game = new Container();
const gameTexture = RenderTexture.create({
  width: app.screen.width,
  height: app.screen.height,
});
const zoomedGameTexture = new Texture({
  source: gameTexture.source,
  frame: new Rectangle(0, 0, app.screen.width, app.screen.height),
  dynamic: true,
});
const zoomedGameSprite = new Sprite(zoomedGameTexture);
app.stage.addChild(zoomedGameSprite);

const screen = new Container();
game.addChild(screen);

const start =
  (import.meta.env.DEV && findEntity(EntityName.TestPlayer)) ||
  findEntity(EntityName.Player);
if (!start) throw new Error(`Entity ${EntityName.Player} not found`);
const mimicMenu = new MimicMenu();
const dialog = new Dialog();
const settingsMenu = new SettingsMenu(() => {
  transition = { frames: 0, swapRoom: restartRoom };
});
const player = new Player(
  start.entity.px[0],
  start.entity.px[1],
  (
    (start.entity.fieldInstances.find(
      (f) => f.__identifier === PlayerFieldName.Memory,
    )?.__value ?? []) as string[]
  ).map(findMimicTargetWithTag),
  mimicMenu,
  dialog,
);
let room = new Room(start.level, player);
const world = new Container();
world.addChild(room.view);

const worldTexture = RenderTexture.create({
  width: room.level.pxWid,
  height: room.level.pxHei,
  scaleMode: "nearest",
});
screen.addChild(new Sprite(worldTexture));

const surfaceMask = RenderTexture.create({
  width: room.level.pxWid,
  height: room.level.pxHei,
  scaleMode: "nearest",
});
const postprocessFilter = new PostprocessFilter(surfaceMask);
postprocessFilter.setSeed(room.level.uid);
screen.filters = postprocessFilter;

const vignette = new Vignette();
game.addChild(vignette.view);

const transitionSurface = new Sprite({
  texture: Texture.WHITE,
  blendMode: "subtract",
});
screen.addChild(transitionSurface);

const dimSurface = new Sprite({
  texture: Texture.WHITE,
  blendMode: "subtract",
  tint: [0.5, 0.5, 0.5],
});
screen.addChild(dimSurface);

screen.addChild(mimicMenu.view, dialog.view, debugOverlay.view);

const hudStrip = new Container();
const hudStripBackground = new Sprite({ texture: Texture.WHITE, tint: BLACK });
const roomNameText = createBitmapText("");
roomNameText.anchor.set(0, 0.5);
roomNameText.position.set(4, HUD_STRIP_HEIGHT / 2);
const roomNameMimicTargetSprite = new Sprite({
  anchor: { x: 0, y: 0.5 },
  y: HUD_STRIP_HEIGHT / 2,
});
const roomNameIcon = new Sprite({
  anchor: { x: 0, y: 0.5 },
  y: HUD_STRIP_HEIGHT / 2,
});
hudStrip.addChild(
  hudStripBackground,
  roomNameText,
  roomNameMimicTargetSprite,
  roomNameIcon,
);
app.stage.addChild(hudStrip);

function fit() {
  const { pxWid, pxHei } = room.level;
  gameTexture.resize(app.screen.width, app.screen.height);
  worldTexture.resize(pxWid, pxHei);
  surfaceMask.resize(pxWid, pxHei);
  transitionSurface.setSize(pxWid, pxHei);
  dimSurface.setSize(pxWid, pxHei);
  hudStripBackground.setSize(pxWid, HUD_STRIP_HEIGHT);
  roomNameText.text = room.level.fieldInstances.find(
    (f) => f.__identifier === LevelFieldName.Name,
  )!.__value as string;

  const gameHeight = HUD_STRIP_HEIGHT + pxHei;
  const scale = Math.max(
    1,
    Math.floor(
      Math.min(app.screen.width / pxWid, app.screen.height / gameHeight),
    ),
  );
  screen.scale.set(scale);
  screen.position.set(
    Math.floor((app.screen.width - pxWid * scale) / 2),
    Math.floor((app.screen.height - gameHeight * scale) / 2) +
      HUD_STRIP_HEIGHT * scale,
  );
  postprocessFilter.setScreenTransform(screen.x, screen.y, scale);
  hudStrip.scale.set(scale);
  hudStrip.position.set(screen.x, screen.y - HUD_STRIP_HEIGHT * scale);
  settingsMenu.view.scale.set(scale);
  settingsMenu.view.position.set(screen.x, screen.y);
  vignette.view.position.set(screen.x, screen.y);
  vignette.view.setSize(pxWid * scale, pxHei * scale);
  postprocessFilter.setScreenSize(
    Math.min(app.screen.width, app.screen.height),
  );
}

let lastDepthChange = 0;
let entry = {
  x: player.x,
  y: player.y,
  lastDepthChange,
  mimicTarget: undefined as number | undefined,
};
let deadFrames = 0;
let deaths = 0;
let transition: { frames: number; swapRoom: () => void } | undefined;
let blackFrames = 0;
let frames = 0;
let zoom = 1;

function checkExit() {
  const { worldX, worldY, worldDepth, pxWid, pxHei } = room.level;
  const depth = worldDepth + getDepthChange();
  if (
    depth === worldDepth &&
    player.x >= 0 &&
    player.y >= 0 &&
    player.x < pxWid &&
    player.y < pxHei
  )
    return;

  const next = findLevelAt(worldX + player.x, worldY + player.y, depth);
  if (!next) {
    player.x = Math.min(
      Math.max(player.x, player.radius),
      pxWid - player.radius,
    );
    player.y = Math.min(
      Math.max(player.y, player.radius),
      pxHei - player.radius,
    );
    return;
  }

  if (
    room.getGuards().some((guard) => guard.getAlertState() >= AlertState.Alert)
  ) {
    blackFrames = isMusicOn() ? 102 : 72;
    const sounds = ALERT_SOUNDS[AlertState.Idle];
    playSoundWithSweepFilter(
      sounds[Math.floor(Math.random() * sounds.length)],
    );
  } else if (depth !== worldDepth) {
    blackFrames = 72;
    playSound(
      room.hasTag(player.x, player.y, TileTagName.HoleDown)
        ? LANDING_SOUND
        : STAIRS_STEPS_SOUND,
    );
  }

  player.x += worldX - next.worldX;
  player.y += worldY - next.worldY;
  player.view.removeFromParent();
  room.view.destroy({ children: true });
  room = new Room(next, player);
  postprocessFilter.setSeed(room.level.uid);
  if (depth !== worldDepth) {
    const center = room.getTilePos(player.x, player.y);
    player.x = center.x;
    player.y = center.y;
  }
  room.removeUnwalkableTiles(player.x, player.y);
  world.addChildAt(room.view, 0);
  fit();

  const mimicTarget = player.getMimicTarget();
  const isFoldedInTunnel =
    mimicTarget != null &&
    hasTileTag(mimicTarget, TileTagName.Foldable) &&
    room.isTunnel(player.x, player.y);
  entry = {
    x: player.x,
    y: player.y,
    lastDepthChange,
    mimicTarget: isFoldedInTunnel ? mimicTarget : undefined,
  };
  deaths = 0;
  zoom = 1;
}

function getDepthChange() {
  const { x, y } = player;
  let depthChange = 0;
  if (room.hasTag(x, y, TileTagName.StairUp)) depthChange = 1;
  if (
    room.hasTag(x, y, TileTagName.StairDown) ||
    room.hasTag(x, y, TileTagName.HoleDown)
  )
    depthChange = -1;
  const isEntering = depthChange !== 0 && lastDepthChange === 0;
  lastDepthChange = depthChange;
  return isEntering ? depthChange : 0;
}

app.renderer.on("resize", fit);
fit();

let wereSoundsOn = false;
let wasMusicOn = false;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    wereSoundsOn = areSoundsOn();
    wasMusicOn = isMusicOn();
  }
  if (wereSoundsOn) toggleSounds();
  if (wasMusicOn) toggleMusic();
});

BitmapFont.install({
  name: "m6x11",
  style: { fontFamily: "m6x11", fontSize: 8, fill: WHITE },
  resolution: screen.scale.x,
  textureStyle: { scaleMode: "nearest" },
});

const titleScreen = new TitleScreen(settingsMenu);
app.stage.addChild(titleScreen.view, settingsMenu.view);
const fitTitleScreen = () =>
  titleScreen.fit(
    screen.x,
    screen.y - HUD_STRIP_HEIGHT * screen.scale.x,
    screen.scale.x,
  );
app.renderer.on("resize", fitTitleScreen);
fitTitleScreen();
await titleScreen.waitForStart(app.ticker, room);
app.renderer.off("resize", fitTitleScreen);
titleScreen.view.destroy({ children: true });

const TICK = 1 / FPS;
let elapsed = 0;
let shownRoomNameIconName: string | undefined;
let roomNameIconStartMs = 0;

app.ticker.add((t) => {
  debugOverlay.clear();
  elapsed += t.deltaMS / 1000;
  if (elapsed < TICK) return;
  while (elapsed >= TICK) {
    elapsed -= TICK;
    update();
  }
  updateMusic(room);
  player.render(room);
  room.render();
  vignette.view.visible = settingsMenu.isVisualFxOn();
  vignette.render();
  postprocessFilter.enabled = settingsMenu.isVisualFxOn();

  const roomNameIndicator =
    !player.won && player.isMimicking()
      ? player.mimicEvaluation?.worldIndicator
      : undefined;
  const roomIndicator = roomNameIndicator?.room ? roomNameIndicator : undefined;
  const roomNameIconName = roomIndicator && getIndicatorIcon(roomIndicator);
  if (roomNameIconName !== shownRoomNameIconName) {
    shownRoomNameIconName = roomNameIconName;
    roomNameIconStartMs = performance.now();
  }
  const isRoomNameRed =
    roomIndicator?.type === "block" &&
    (performance.now() - roomNameIconStartMs) % 1000 < 500;
  roomNameIcon.visible =
    !!roomNameIconName && (roomIndicator?.type !== "block" || isRoomNameRed);
  roomNameMimicTargetSprite.visible = roomIndicator?.type === "block";
  roomNameText.tint = isRoomNameRed ? RED : WHITE;
  if (roomNameIconName) {
    const frames = getTagFrames(
      MIMIC_OVERLAY_SHEET,
      roomNameIconName,
      "overlay",
    );
    roomNameIcon.texture = (
      findRepeatedFrameAt(
        frames,
        getTagRepeat(MIMIC_OVERLAY_SHEET, roomNameIconName),
        performance.now() - roomNameIconStartMs,
      ) ?? frames.at(-1)!
    ).texture;

    const roomNameTextRight = roomNameText.x + roomNameText.width;
    if (roomIndicator?.type === "block") {
      roomNameIcon.anchor.set(0, 0.5);
      roomNameIcon.position.set(roomNameTextRight, HUD_STRIP_HEIGHT / 2);
      roomNameMimicTargetSprite.texture = getTileTexture(
        findTileIdWithFacing(player.getMimicTarget()!, Facing.South),
      );
      roomNameMimicTargetSprite.x = roomNameTextRight;
    } else {
      roomNameIcon.anchor.set(1, 0.5);
      roomNameIcon.position.set(roomNameTextRight, HUD_STRIP_HEIGHT / 2);
    }
  }

  renderTransitionSurface();
  dimSurface.visible =
    mimicMenu.isOpen() || dialog.isVisible() || settingsMenu.isOpen();
  mimicMenu.render(room);
  dialog.render(room);
  settingsMenu.render(room);
  room.renderVisionMask(app.renderer);
  if (mimicMenu.isOpen()) {
    mimicMenu.renderSurfaceMask(app.renderer, surfaceMask);
  } else if (dialog.isVisible() || settingsMenu.isOpen()) {
    app.renderer.clear({ target: surfaceMask, clearColor: [0, 0, 0, 0] });
  } else {
    room.renderSurfaceMask(app.renderer, surfaceMask);
  }
  app.renderer.render({ container: world, target: worldTexture });
  app.renderer.render({ container: game, target: gameTexture });

  const { pxWid, pxHei } = room.level;
  const width = pxWid * screen.scale.x;
  const height = pxHei * screen.scale.y;
  zoomedGameTexture.frame.set(
    screen.x + (width - width / zoom) / 2,
    screen.y + (height - height / zoom) / 2,
    width / zoom,
    height / zoom,
  );
  zoomedGameTexture.update();
  zoomedGameSprite.position.set(screen.x, screen.y);
  zoomedGameSprite.setSize(width, height);
});

function renderTransitionSurface() {
  transitionSurface.visible = !!transition || blackFrames > 0;
  const steps = 4;
  if (transition) {
    const framesToNearestEnd = Math.min(
      transition.frames,
      60 - transition.frames,
    );
    const step = Math.ceil((framesToNearestEnd / 30) * steps);
    const gray = step / steps;
    transitionSurface.tint = [gray, gray, gray];
  } else {
    const step = Math.ceil(Math.min(blackFrames / 12, 1) * steps);
    const gray = step / steps;
    transitionSurface.tint = [gray, gray, gray];
  }
}

function update() {
  Input.update();

  if (settingsMenu.isOpen()) {
    settingsMenu.update();
    return;
  }

  if (dialog.isOpen()) {
    dialog.update();
    return;
  }

  dialog.removeClosedContent();
  if (Input.Back.isJustPressed && !mimicMenu.isOpen()) {
    settingsMenu.open(false);
    return;
  }

  if (!mimicMenu.isOpen()) {
    for (const scene of scenes) scene.update(room, dialog);
  }

  frames++;
  if (!dialog.isVisible()) {
    postprocessFilter.setWalkerSeed(Math.floor(frames / 20));
  }

  if (transition) {
    transition.frames++;
    if (transition.frames === 30) transition.swapRoom();
    if (transition.frames >= 60) transition = undefined;
    return;
  }
  if (blackFrames > 0) {
    blackFrames--;
    return;
  }

  if (mimicMenu.isOpen()) {
    mimicMenu.update();
    return;
  }

  if (!player.alive) deadFrames++;
  if (deadFrames > 1 && deadFrames < 40) return;
  if (deadFrames >= 120 / (1 + deaths * 0.5)) {
    deadFrames = 0;
    deaths++;
    transition = { frames: 0, swapRoom: restartRoom };
    return;
  }

  player.update(room);
  if (mimicMenu.isOpen()) return;
  checkExit();
  room.update();
  vignette.update(room);
  if (!settingsMenu.isVisualFxOn()) {
    zoom = 1;
    return;
  }

  const dLogZoom = Math.log(
    [1, 1, 1, 1.008, 1.009][player.mimicEvaluation?.playerIndicator ?? 0] /
      zoom,
  );
  zoom *= Math.exp(
    Math.sign(dLogZoom) *
      Math.min(dLogZoom > 0 ? 0.001 : 0.00001, Math.abs(dLogZoom)),
  );
}

function restartRoom() {
  player.alive = true;
  const tilePos = room.getTilePos(entry.x, entry.y);
  player.x = tilePos.x;
  player.y = tilePos.y;
  player.setMimicTarget(entry.mimicTarget);
  player.resetDetectionTileRadius();
  player.mimicEvaluation = undefined;
  lastDepthChange = entry.lastDepthChange;
  room.destroyAttachedDarts();
  player.view.removeFromParent();
  room.view.destroy({ children: true });
  room = new Room(room.level, player);
  room.removeUnwalkableTiles(player.x, player.y);
  world.addChildAt(room.view, 0);
}
