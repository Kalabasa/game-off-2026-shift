import { Application, Container } from "pixi.js";
import { findLevelAt, project } from "./ldtk";
import { Player, PLAYER_SIZE } from "./player";
import { Room } from "./room";

const app = new Application();
await app.init({ resizeTo: window, background: "#000000" });
document.body.appendChild(app.canvas);

const screen = new Container();
app.stage.addChild(screen);

let room = new Room(project.levels[0]);
const player = new Player(9 * room.gridSize, 5 * room.gridSize);
screen.addChild(room.view, player.view);

function fit() {
  const { pxWid, pxHei } = room.level;
  const scale = Math.max(1, Math.floor(Math.min(app.screen.width / pxWid, app.screen.height / pxHei)));
  screen.scale.set(scale);
  screen.position.set(
    Math.floor((app.screen.width - pxWid * scale) / 2),
    Math.floor((app.screen.height - pxHei * scale) / 2),
  );
}

function checkExit() {
  const { worldX, worldY, pxWid, pxHei } = room.level;
  const cx = player.x + PLAYER_SIZE / 2;
  const cy = player.y + PLAYER_SIZE / 2;
  if (cx >= 0 && cy >= 0 && cx < pxWid && cy < pxHei) return;

  const next = findLevelAt(worldX + cx, worldY + cy);
  if (!next) {
    player.x = Math.min(Math.max(player.x, 0), pxWid - PLAYER_SIZE);
    player.y = Math.min(Math.max(player.y, 0), pxHei - PLAYER_SIZE);
    return;
  }

  player.x += worldX - next.worldX;
  player.y += worldY - next.worldY;
  room.view.destroy({ children: true });
  room = new Room(next);
  screen.addChildAt(room.view, 0);
  fit();
}

app.renderer.on("resize", fit);
fit();

app.ticker.add((t) => {
  player.update(t.deltaMS / 1000, room);
  checkExit();
  for (const enemy of room.enemies) {
    enemy.update(t.deltaMS / 1000, room, player.x + PLAYER_SIZE / 2, player.y + PLAYER_SIZE / 2);
  }
  player.view.position.set(Math.round(player.x), Math.round(player.y));
});
