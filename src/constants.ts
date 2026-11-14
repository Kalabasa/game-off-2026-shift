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
  Table = "Table",
  Launcher = "Launcher",
  Suit = "Suit",
  Foldable = "Foldable",
  Tunnel = "Tunnel",
  TunnelExit = "TunnelExit",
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
