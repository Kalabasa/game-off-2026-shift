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
  Layout = "Layout",
  Furniture = "Furniture",
}

export enum LayoutValue {
  Wall = 1,
  Floor = 2,
}

export enum TileTagName {
  Floor = "Floor",
  Chair = "Chair",
  Desk = "Desk",
  Launcher = "Launcher",
  Suit = "Suit",
  Rat = "Rat",
  RatTunnel = "RatTunnel",
  RatTunnelExit = "RatTunnelExit",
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

export enum PlayerFieldName {
  Memory = "memory",
}
