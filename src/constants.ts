export const FPS = 60;
export const CINEMATIC = import.meta.env.MODE === "cinematic";

export enum Facing {
  East = 0,
  South = 1,
  West = 2,
  North = 3,
}

export enum EntityName {
  Forklift = "Forklift",
  Guard = "Guard",
  Player = "Player",
  TestPlayer = "TestPlayer",
  RectRegion = "RectRegion",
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
  Wall = "Wall",
  Floor = "Floor",
  DeskChair = "DeskChair",
  Desk = "Desk",
  Table = "Table",
  LongTable = "LongTable",
  DiningChair = "DiningChair",
  DiningTable = "DiningTable",
  Bar = "Bar",
  BarStool = "BarStool",
  Launcher = "Launcher",
  LauncherFiring = "LauncherFiring",
  Suit = "Suit",
  Foldable = "Foldable",
  Plant = "Plant",
  Crate = "Crate",
  Bin = "Bin",
  Cabinet = "Cabinet",
  OfficeDesk = "OfficeDesk",
  Bed = "Bed",
  GasTank = "GasTank",
  LabFurniture = "LabFurniture",
  Trolley = "Trolley",
  LoungeChair = "LoungeChair",
  TV = "TV",
  OctoStatue = "OctoStatue",
  OctoPedestal = "OctoPedestal",
  Tunnel = "Tunnel",
  TunnelExit = "TunnelExit",
  Facing = "Facing",
  MimicTarget = "MimicTarget",
  Walkable = "Walkable",
  Transparent = "Transparent",
  Highlightable = "Highlightable",
  Tripwire = "Tripwire",
  StairUp = "StairUp",
  StairDown = "StairDown",
  HoleDown = "HoleDown",
  DrawnUnderObjects = "DrawnUnderObjects",
  Glass = "Glass",
  BrokenGlass = "BrokenGlass",
  LowObstacle = "LowObstacle",
  EggMap = "EggMap",
  EggCamo = "EggCamo",
  EggDecoy = "EggDecoy",
  MechSwitch = "MechSwitch",
  MechDoor = "MechDoor",
  Specimen = "Specimen",
  HazardFloor = "HazardFloor",
  Pipes = "Pipes",
  Vending = "Vending",
  Toilet = "Toilet",
  Tutorial = "Tutorial",
}

export enum ForkliftFieldName {
  Dropoff = "dropoff",
}

export enum GuardFieldName {
  Facing = "facing",
  Patrol = "patrol",
}

export enum RectRegionFieldName {
  Name = "name",
}

export enum PlayerFieldName {
  Memory = "memory",
  Eggs = "eggs",
}

export enum LevelFieldName {
  Name = "name",
  MusicSilent = "music_silent",
  HideFromMap = "hide_from_map",
  Exit = "exit",
}
