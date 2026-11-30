import "pixi.js/advanced-blend-modes";
import {
  Application,
  Assets,
  BitmapText,
  Container,
  Filter,
  Rectangle,
  RenderTexture,
  Sprite,
  Texture,
} from "pixi.js";
import m6x11Url from "../assets/m6x11.ttf?url";
import paperUrl from "../assets/papel.jpg?url";
import {
  runDelayed,
  runDelayedReal,
  updateGameClock,
  updateRealClock,
} from "./clock";
import { BLACK } from "./colors";
import { EntityName, FPS, PlayerFieldName, TileTagName } from "./constants";
import { debugOverlay } from "./debug";
import { Dialog } from "./dialog";
import { AlertState, ESCAPE_BARK_SOUNDS } from "./guard";
import { playGuardVoice } from "./guard_voice";
import { HUD_STRIP_HEIGHT, HudStrip } from "./hud";
import { MimicMenu } from "./mimic_menu";
import { Vignette } from "./mimic_overlay";
import { Input } from "./input";
import { IntroScreen } from "./intro_screen";
import { findEntity, findLevel, findLevelAt } from "./ldtk";
import { WorldMap } from "./map";
import { isMusicOn, toggleMusic, updateMusic } from "./music";
import { Player } from "./player";
import { PostprocessFilter } from "./postprocess";
import {
  countMimicTargets,
  countSpecimens,
  findMimicTargetWithTag,
  hasTileTag,
  Room,
} from "./room";
import { loadGame, saveGame } from "./save_data";
import {
  getScenesSaveData,
  restoreScenesSaveData,
  scenes,
} from "./scenes";
import { SettingsMenu } from "./settings_menu";
import {
  areSoundsOn,
  LANDING_SOUND,
  playSound,
  STAIRS_STEPS_SOUND,
  toggleSounds,
} from "./sound";
import { installFonts } from "./text";
import { TitleScreen } from "./title_screen";
import { Transition } from "./transition";
import { WinScreen } from "./win_screen";

Filter.defaultOptions.resolution = "inherit";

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
  transition.fadeThroughBlack(restartRoom);
});
const player = new Player(
  start.entity.px[0],
  start.entity.px[1],
  (
    (start.entity.fieldInstances.find(
      (f) => f.__identifier === PlayerFieldName.Memory,
    )?.__value ?? []) as string[]
  ).map(findMimicTargetWithTag),
  (start.entity.fieldInstances.find(
    (f) => f.__identifier === PlayerFieldName.Eggs,
  )?.__value ?? []) as TileTagName[],
  mimicMenu,
  dialog,
);
const map = new WorldMap(player.getRescuedSpecimens());
let room = new Room(start.level, player);
map.addExploredLevel(room.level);
map.setCurrentLevel(room.level);
const world = new Container();
world.addChild(room.view);

const worldTexture = RenderTexture.create({
  width: room.level.pxWid,
  height: room.level.pxHei,
  scaleMode: "linear",
  autoGenerateMipmaps: true,
});
screen.addChild(new Sprite(worldTexture));

const surfaceMask = RenderTexture.create({
  width: room.level.pxWid,
  height: room.level.pxHei,
  scaleMode: "nearest",
});
const postprocessFilter = new PostprocessFilter(surfaceMask);
postprocessFilter.setSeed(room.level.uid);
postprocessFilter.setLevel(room.level);
screen.filters = postprocessFilter;

const vignette = new Vignette();
game.addChild(vignette.view);

const transition = new Transition();
screen.addChild(transition.view);

const dimSurface = new Sprite({
  texture: Texture.WHITE,
  blendMode: "subtract",
  tint: [0.5, 0.5, 0.5],
});
screen.addChild(dimSurface);

screen.addChild(mimicMenu.view, dialog.view, debugOverlay.view);

const hudStrip = new HudStrip();
hudStrip.view.addChild(map.view);
app.stage.addChild(hudStrip.view);

const paper = new Sprite({
  texture: await Assets.load<Texture>(paperUrl),
  blendMode: "multiply",
  alpha: 0.1,
  anchor: 0.5,
});
app.stage.addChild(paper);

function fit() {
  const { pxWid, pxHei } = room.level;
  gameTexture.resize(app.screen.width, app.screen.height);
  surfaceMask.resize(pxWid, pxHei);
  transition.view.setSize(pxWid, pxHei);
  dimSurface.setSize(pxWid, pxHei);
  map.view.position.set(pxWid - map.width, 0);
  hudStrip.fit(room);

  const gameHeight = HUD_STRIP_HEIGHT + pxHei;
  const scale = Math.min(
    app.screen.width / pxWid,
    app.screen.height / gameHeight,
  );
  const referenceScale = 1920 / pxWid;
  worldTexture.resize(
    pxWid,
    pxHei,
    Math.ceil(2 * Math.min(scale, referenceScale)),
  );
  screen.scale.set(scale);
  screen.position.set(
    Math.floor((app.screen.width - pxWid * scale) / 2),
    Math.floor((app.screen.height - gameHeight * scale) / 2) +
      HUD_STRIP_HEIGHT * scale,
  );
  postprocessFilter.setScreenTransform(screen.x, screen.y, scale);
  hudStrip.view.scale.set(scale);
  hudStrip.view.position.set(screen.x, screen.y - HUD_STRIP_HEIGHT * scale);
  paper.position.set(
    hudStrip.view.x + (pxWid * scale) / 2,
    hudStrip.view.y + (gameHeight * scale) / 2,
  );
  paper.scale.set(
    ((Math.floor(room.level.worldX / pxWid) % 2 === 0 ? 1 : -1) *
      pxWid *
      scale) /
      paper.texture.width,
    ((Math.floor(room.level.worldY / pxHei) % 2 === 0 ? 1 : -1) *
      gameHeight *
      scale) /
      paper.texture.height,
  );
  settingsMenu.view.scale.set(scale);
  settingsMenu.view.position.set(screen.x, screen.y);
  vignette.view.position.set(screen.x, screen.y);
  vignette.view.setSize(pxWid * scale, pxHei * scale);
  postprocessFilter.setScreenSize(
    Math.min(app.screen.width, app.screen.height),
  );
}

let lastDepthChange = 0;
let entry: {
  x: number;
  y: number;
  lastDepthChange: number;
  mimicTarget: number | undefined;
} = {
  x: player.x,
  y: player.y,
  lastDepthChange,
  mimicTarget: undefined,
};
let deadFrames = 0;
let deaths = 0;
let frames = 0;
let zoom = 0.991;
let lastWon = false;
let winScreen: WinScreen | undefined;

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
    const blackFrames = isMusicOn() ? 102 : 72;
    transition.cutToBlack(blackFrames);
    runDelayedReal(blackFrames * 0.2, () =>
      playGuardVoice(
        ESCAPE_BARK_SOUNDS[
          Math.floor(Math.random() * ESCAPE_BARK_SOUNDS.length)
        ],
        {
          volume: 0.3,
        },
      ),
    );
  } else if (depth !== worldDepth) {
    transition.cutToBlack(72);
    playSound(
      room.hasTag(player.x, player.y, TileTagName.HoleDown)
        ? LANDING_SOUND
        : STAIRS_STEPS_SOUND,
    );
  } else if (player.isCarryingSpecimen()) {
    transition.cutToBlack(72);
  }

  player.x += worldX - next.worldX;
  player.y += worldY - next.worldY;
  player.view.removeFromParent();
  player.glow.view.removeFromParent();
  room.view.destroy({ children: true });
  player.unlockPendingEggs();
  player.rescueCarriedSpecimen();
  room = new Room(next, player);
  map.addExploredLevel(room.level);
  map.setCurrentLevel(room.level);
  postprocessFilter.setSeed(room.level.uid);
  postprocessFilter.setLevel(room.level);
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
  zoom = 0.991;

  saveGame({
    levelUid: room.level.uid,
    entry,
    player: player.getSaveData(),
    map: map.getSaveData(),
    scenes: getScenesSaveData(),
  });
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

installFonts(screen.scale.x);

const TICK = 1 / FPS;

const screenTransition = new Transition();
const fitScreenTransition = () =>
  screenTransition.view.setSize(app.screen.width, app.screen.height);
app.renderer.on("resize", fitScreenTransition);
fitScreenTransition();
let screenTransitionElapsed = 0;
app.ticker.add((t) => {
  screenTransitionElapsed += t.deltaMS / 1000;
  while (screenTransitionElapsed >= TICK) {
    screenTransitionElapsed -= TICK;
    screenTransition.update();
  }
  screenTransition.render();
});

const savedGame = loadGame();
const savedLevel = savedGame && findLevel(savedGame.levelUid);
const titleScreen = new TitleScreen(
  settingsMenu,
  postprocessFilter,
  !!savedLevel,
);
app.stage.addChild(titleScreen.view, settingsMenu.view, screenTransition.view);
const fitTitleScreen = () =>
  titleScreen.fit(
    screen.x,
    screen.y - HUD_STRIP_HEIGHT * screen.scale.x,
    screen.scale.x,
  );
app.renderer.on("resize", fitTitleScreen);
fitTitleScreen();
// This is stupid
const isContinue = await titleScreen.waitForStart(app.ticker, room);
await fadeScreenThroughBlack();
app.renderer.off("resize", fitTitleScreen);
titleScreen.view.destroy({ children: true });

if (isContinue && savedGame && savedLevel) {
  player.restoreSaveData(savedGame.player ?? {});
  map.restoreSaveData(savedGame.map ?? {});
  restoreScenesSaveData(savedGame.scenes ?? {}, player);

  const { mimicTarget } = savedGame.entry;
  entry = {
    ...savedGame.entry,
    mimicTarget:
      mimicTarget != null && hasTileTag(mimicTarget, TileTagName.MimicTarget)
        ? mimicTarget
        : undefined,
  };
  player.x = entry.x;
  player.y = entry.y;
  player.setMimicTarget(entry.mimicTarget);
  lastDepthChange = entry.lastDepthChange;

  player.view.removeFromParent();
  player.glow.view.removeFromParent();
  room.view.destroy({ children: true });
  room = new Room(savedLevel, player);
  map.addExploredLevel(room.level);
  map.setCurrentLevel(room.level);
  postprocessFilter.setSeed(room.level.uid);
  postprocessFilter.setLevel(room.level);
  room.removeUnwalkableTiles(player.x, player.y);
  world.addChildAt(room.view, 0);
  fit();
}

if (!isContinue) {
  const introScreen = new IntroScreen(postprocessFilter);
  app.stage.addChildAt(
    introScreen.view,
    app.stage.getChildIndex(screenTransition.view),
  );
  const fitIntroScreen = () =>
    introScreen.fit(
      screen.x,
      screen.y - HUD_STRIP_HEIGHT * screen.scale.x,
      screen.scale.x,
    );
  app.renderer.on("resize", fitIntroScreen);
  fitIntroScreen();
  await introScreen.waitForEnd(app.ticker);
  await fadeScreenThroughBlack();
  app.renderer.off("resize", fitIntroScreen);
  introScreen.view.destroy({ children: true });
}

let elapsed = 0;

app.ticker.add((t) => {
  debugOverlay.clear();
  elapsed += t.deltaMS / 1000;
  if (elapsed < TICK) return;
  while (elapsed >= TICK) {
    elapsed -= TICK;
    update();
  }
  updateMusic(winScreen ? { won: true } : { room, won: false });
  if (winScreen) return;

  player.render(room);
  room.render();
  vignette.view.visible = settingsMenu.isVisualFxOn();
  vignette.render();
  postprocessFilter.enabled = settingsMenu.isVisualFxOn();
  paper.visible = settingsMenu.isVisualFxOn();
  postprocessFilter.render(room);
  hudStrip.render(room);
  map.view.visible = player.getEggs().has(TileTagName.EggMap);
  map.render();

  transition.render();
  dimSurface.visible =
    mimicMenu.isOpen() || dialog.isVisible() || settingsMenu.isOpen();
  mimicMenu.render(room);
  dialog.render(room);
  settingsMenu.render(room);
  room.renderVisionMask(app.renderer);
  if (mimicMenu.isOpen()) {
    mimicMenu.renderSurfaceMask(app.renderer, surfaceMask);
  } else if (dialog.isVisible()) {
    dialog.renderSurfaceMask(app.renderer, surfaceMask);
  } else if (settingsMenu.isOpen()) {
    app.renderer.clear({ target: surfaceMask, clearColor: [0, 0, 0, 0] });
  } else {
    room.renderSurfaceMask(app.renderer, surfaceMask);
  }
  app.renderer.render({ container: world, target: worldTexture });
  worldTexture.source.updateMipmaps();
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

function update() {
  if (winScreen) return;

  updateRealClock();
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
    for (const scene of Object.values(scenes)) scene.update(room, dialog);
  }

  frames++;
  if (!dialog.isVisible()) {
    postprocessFilter.setWalkerSeed(Math.floor(frames / 20));
  }

  transition.update();
  if (transition.shouldPauseGame()) return;

  if (mimicMenu.isOpen()) {
    mimicMenu.update();
    return;
  }

  if (!player.alive) deadFrames++;
  if (deadFrames > 1 && deadFrames < 40) return;
  if (deadFrames >= 120 / (1 + deaths * 0.5)) {
    deadFrames = 0;
    deaths++;
    transition.fadeThroughBlack(restartRoom);
    return;
  }

  updateGameClock();
  if (winScreen) return;

  player.update(room);
  checkExit();
  room.update();
  if (player.won && !lastWon) {
    runDelayed(2 * FPS, () => transition.fadeToBlack(4 * FPS));
    runDelayed(6 * FPS, showWinScreen);
  }
  lastWon = player.won;
  postprocessFilter.update(room);
  vignette.update(room);
  if (!settingsMenu.isVisualFxOn()) {
    zoom = 1;
    return;
  }

  const dLogZoom = Math.log(
    [0.991, 0.991, 0.994, 1, 1.01][
      player.mimicEvaluation?.playerIndicator ?? 0
    ] / zoom,
  );
  zoom *= Math.exp(
    Math.sign(dLogZoom) *
      Math.min(dLogZoom > 0 ? 0.001 : 0.00001, Math.abs(dLogZoom)),
  );
}

function showWinScreen() {
  player.view.removeFromParent();
  player.glow.view.removeFromParent();
  room.view.destroy({ children: true });
  zoomedGameSprite.visible = false;
  hudStrip.view.visible = false;
  const shownWinScreen = new WinScreen(
    player.getEatenMimicTargets().size,
    countMimicTargets(),
    player.getRescuedSpecimens().size,
    countSpecimens(),
    postprocessFilter,
  );
  winScreen = shownWinScreen;
  app.stage.addChild(shownWinScreen.view);
  const fitWinScreen = () =>
    shownWinScreen.fit(
      screen.x,
      screen.y - HUD_STRIP_HEIGHT * screen.scale.x,
      screen.scale.x,
    );
  app.renderer.on("resize", fitWinScreen);
  fitWinScreen();
}

function fadeScreenThroughBlack() {
  return new Promise<void>((resolve) =>
    screenTransition.fadeThroughBlack(resolve),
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
  player.glow.view.removeFromParent();
  room.view.destroy({ children: true });
  room = new Room(room.level, player);
  room.removeUnwalkableTiles(player.x, player.y);
  world.addChildAt(room.view, 0);
}
