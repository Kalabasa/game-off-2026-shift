export enum Tile {
  Empty = 0,
  Wall = 1,
  Floor = 2,
  Chair = 3,
  Desk = 4,
  Shelf = 5,
  Laser = 6,
  Launcher = 7,
  Suit = 8,
  Rat = 9,
  RatTunnel = 10,
  RatTunnelExit = 11,
}

export enum Facing {
  East = 0,
  South = 1,
  West = 2,
  North = 3,
}

export enum EntityName {
  Enemy = "Enemy",
  Player = "Player",
}

export enum LayerName {
  Tiles = "Tiles",
}

export enum TileTagName {
  Facing = "Facing",
  MimicTarget = "MimicTarget",
  Walkable = "Walkable",
  Opaque = "Opaque",
  Tripwire = "Tripwire",
}

export enum EnemyFieldName {
  Facing = "facing",
  Patrol = "patrol",
}
