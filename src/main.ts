import { Application, Container, RenderTexture, Sprite } from "pixi.js";
import { EntityName, PlayerFieldName, TileTagName } from "./constants";
import { debugOverlay } from "./debug";
import { Hud } from "./hud";
import { Input } from "./input";
import { findEntity, findLevelAt } from "./ldtk";
import { Player, PLAYER_SIZE } from "./player";
import { findMimicTargetWithTag, Room } from "./room";

const app = new Application();
await app.init({ resizeTo: window, background: "#000000" });
document.body.appendChild(app.canvas);

const screen = new Container();
app.stage.addChild(screen);

const start = findEntity(EntityName.Player);
const hud = new Hud();
const player = new Player(
  start.entity.px[0],
  start.entity.px[1],
  (start.entity.fieldInstances.find((f) => f.__identifier === PlayerFieldName.Memory)!.__value as string[]).map(
    findMimicTargetWithTag,
  ),
  hud,
);
let room = new Room(start.level, player);
const world = new Container();
world.addChild(room.view);

const worldTexture = RenderTexture.create({ width: room.level.pxWid, height: room.level.pxHei, scaleMode: "nearest" });
screen.addChild(new Sprite(worldTexture));

screen.addChild(hud.view, debugOverlay.view);

function fit() {
  const { pxWid, pxHei } = room.level;
  worldTexture.resize(pxWid, pxHei);
  const scale = Math.max(
    1,
    Math.floor(Math.min(app.screen.width / pxWid, app.screen.height / pxHei)),
  );
  screen.scale.set(scale);
  screen.position.set(
    Math.floor((app.screen.width - pxWid * scale) / 2),
    Math.floor((app.screen.height - pxHei * scale) / 2),
  );
}

let lastDepthChange = 0;

function checkExit() {
  const { worldX, worldY, worldDepth, pxWid, pxHei } = room.level;
  const depth = worldDepth + getDepthChange();
  if (depth === worldDepth && player.x >= 0 && player.y >= 0 && player.x < pxWid && player.y < pxHei)
    return;

  const next = findLevelAt(worldX + player.x, worldY + player.y, depth);
  if (!next) {
    player.x = Math.min(
      Math.max(player.x, PLAYER_SIZE / 2),
      pxWid - PLAYER_SIZE / 2,
    );
    player.y = Math.min(
      Math.max(player.y, PLAYER_SIZE / 2),
      pxHei - PLAYER_SIZE / 2,
    );
    return;
  }

  player.x += worldX - next.worldX;
  player.y += worldY - next.worldY;
  player.view.removeFromParent();
  room.view.destroy({ children: true });
  room = new Room(next, player);
  if (depth !== worldDepth) {
    const center = room.getTileCenter(player.x, player.y);
    player.x = center.x;
    player.y = center.y;
  }
  world.addChildAt(room.view, 0);
  fit();
}

function getDepthChange() {
  const { x, y } = player;
  let depthChange = 0;
  if (room.hasTag(x, y, TileTagName.StairUp)) depthChange = 1;
  if (room.hasTag(x, y, TileTagName.StairDown) || room.hasTag(x, y, TileTagName.HoleDown)) depthChange = -1;
  const isEntering = depthChange !== 0 && lastDepthChange === 0;
  lastDepthChange = depthChange;
  return isEntering ? depthChange : 0;
}

app.renderer.on("resize", fit);
fit();

const TICK = 1 / 60;
let elapsed = 0;

app.ticker.add((t) => {
  debugOverlay.clear();
  elapsed += t.deltaMS / 1000;
  while (elapsed >= TICK) {
    elapsed -= TICK;
    update();
  }
  player.render(room);
  room.render();
  hud.render();
  room.renderVisionMask(app.renderer);
  app.renderer.render({ container: world, target: worldTexture });
});

function update() {
  Input.update();
  if (hud.isMenuOpen()) {
    hud.update();
    return;
  }
  player.update(room);
  if (hud.isMenuOpen()) return;
  checkExit();
  room.update();
}
