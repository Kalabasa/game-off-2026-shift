import { Application, Container } from "pixi.js";
import { EntityName, PlayerFieldName, TileTagName } from "./constants";
import { debugOverlay } from "./debug";
import { Hud } from "./hud";
import { findEntity, findLevelAt, project } from "./ldtk";
import { Player, PLAYER_SIZE } from "./player";
import { findMimicTargetWithTag, Room } from "./room";

const app = new Application();
await app.init({ resizeTo: window, background: "#000000" });
document.body.appendChild(app.canvas);

const screen = new Container();
app.stage.addChild(screen);

const start = findEntity(EntityName.Player);
const player = new Player(
  (start.entity.__grid[0] + 0.5) * project.defaultGridSize,
  (start.entity.__grid[1] + 0.5) * project.defaultGridSize,
  (start.entity.fieldInstances.find((f) => f.__identifier === PlayerFieldName.Memory)!.__value as string[]).map(
    findMimicTargetWithTag,
  ),
);
let room = new Room(start.level, player);
screen.addChild(room.view, player.view);

const hud = new Hud(player);
screen.addChild(hud.view, debugOverlay.view);

function fit() {
  const { pxWid, pxHei } = room.level;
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
  room.view.destroy({ children: true });
  room = new Room(next, player);
  if (depth !== worldDepth) {
    const center = room.getTileCenter(
      Math.floor(player.x / room.gridSize),
      Math.floor(player.y / room.gridSize),
    );
    player.x = center.x;
    player.y = center.y;
  }
  screen.addChildAt(room.view, 0);
  fit();
}

function getDepthChange() {
  const cx = Math.floor(player.x / room.gridSize);
  const cy = Math.floor(player.y / room.gridSize);
  let depthChange = 0;
  if (room.hasTag(cx, cy, TileTagName.StairUp)) depthChange = 1;
  if (room.hasTag(cx, cy, TileTagName.StairDown) || room.hasTag(cx, cy, TileTagName.HoleDown)) depthChange = -1;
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
});

function update() {
  player.update(room);
  if (player.isRadialMenuOpen()) return;
  checkExit();
  room.update();
}
