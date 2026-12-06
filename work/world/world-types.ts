import type { cityPrograms } from "./city-districts.ts";
import type { LEVELS } from "./world-constants.ts";

type HorizontalPoint = { x: number; z: number };
type Position = HorizontalPoint & { y: number };
type LandingPad = Position & { w: number; d: number };
type Door = Position & { floor: number; walkIn?: boolean; pad?: LandingPad; heading?: number; link?: string };
type Shaft = HorizontalPoint & { r: number };
type ThemeDock = LandingPad & { theme?: ThemedLevel["id"]; yaw?: number; deckTower?: boolean; canyon?: number | "surface"; band?: number };
type PowerTerminal = Position & { id: string; height: number };
type BuildingProgram = keyof typeof cityPrograms;
type DistrictProgram = Exclude<BuildingProgram, "civic" | "factory">;
type DistrictStreet = { a: Position; b: Position; band: number; program: DistrictProgram | "leisure" };
type Level = (typeof LEVELS)[number];
type ThemedLevel = {
  band: number;
  index: number;
  title: string;
  color: number;
  bridge?: number;
} & (
  | { id: "recycling" | "prison" | "power" | "leisure"; type?: undefined; wall?: undefined; district?: undefined; air?: undefined }
  | { id: "megablocks"; type: number; wall: number; district?: undefined; air?: undefined }
  | { id: "water" | "freight" | "exchange" | "gardens" | "observatory"; type: number; wall: number; district?: undefined; air?: undefined }
  | { id: DistrictProgram; type: number; wall: number; district: DistrictProgram; air: [color: number, height: number, density: number] }
);
type Building = LandingPad & {
  id: string;
  title: string;
  type: number;
  floors: number;
  cx: number;
  cz: number;
  band: number;
  centerX: number;
  centerZ: number;
  heading: number;
  owner: number;
  program?: BuildingProgram;
  kind?: number;
  pad?: LandingPad;
  doors?: Door[];
  walkIn?: boolean;
  entryFloor?: number;
  floorHeight?: number;
  floorHeights?: number[];
  large?: boolean;
  section?: { until: number; w: number; d: number; x?: number; z?: number }[];
  connector?: boolean;
  baseY?: number;
  orbit?: boolean;
  stationDeck?: 0 | 1 | 2;
  galleryExit?: boolean;
  use?: string;
};
type Place = Position & {
  id: string;
  title: string;
  type: number;
  level: number;
  cx?: number;
  cz?: number;
  w?: number;
  d?: number;
  orbit?: boolean;
};

type Footprint =
  | { kind: "oct" }
  | { kind: "terrace" }
  | { kind: "ramp"; base: number; rise: number }
  | { kind: "atrium"; x: number; z: number; angle: number }
  | { kind: "hole"; x: number; z: number; r: number }
  | { kind: "wall"; x: number; z: number; r: number; outer: number; gates?: boolean };

type FloorOpening = { left: number; right: number; back: number; front: number };
type WorldBox = LandingPad & {
  h: number;
  color: number;
  material: number;
  angle: number;
  shape: string;
  roll: number;
  footprint?: Footprint | null;
  deck?: boolean;
  storey?: number;
  owner?: number;
  bridgeFloor?: "support" | "surface";
  floorOpening?: FloorOpening;
};

type AddBox = (
  x: number, y: number, z: number, w: number, h: number, d: number, color: number, material: number,
  solid?: boolean, walkable?: boolean, angle?: number, shape?: string, roll?: number, deck?: boolean,
  footprint?: Footprint | null, storey?: number, bridgeFloor?: WorldBox["bridgeFloor"],
) => void;

type AttachBuilding = (
  building: Omit<Building, "cx" | "cz" | "band" | "owner"> & { pad: LandingPad },
  build: (add: AddBox) => void,
) => void;

type ClearanceBounds = [
  left: number, right: number, bottom: number, top: number, near: number, far: number,
];

type WalkerPath = {
  segments: { x: number; z: number; y?: number; start: number; dx: number; dy: number; dz: number; end: number }[];
  length: number;
  offset: number;
  speed: number;
  kind: number;
};

export type {
  AddBox, AttachBuilding, Building, BuildingProgram, ClearanceBounds, DistrictProgram, DistrictStreet,
  Door, FloorOpening, Footprint, HorizontalPoint, LandingPad, Level, Place, Position, PowerTerminal, Shaft, ThemeDock,
  ThemedLevel, WalkerPath, WorldBox,
};
