export enum Tile {
  Empty = 0,
  Wall = 1,
  Floor = 2,
  Chair = 3,
  Table = 4,
  Shelf = 5,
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
  Facing = "Facing",
}

export enum TileGroupName {
  Prop = "prop",
}

export enum EnemyFieldName {
  Facing = "facing",
}
