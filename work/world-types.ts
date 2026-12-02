type Position = { x: number; y: number; z: number };
type LandingPad = Position & { w: number; d: number };
type Door = Position & { floor: number; walkIn?: boolean; pad?: LandingPad };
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
  | { kind: "oct" | "relief" | "terrace" }
  | { kind: "ramp"; base: number; rise: number }
  | { kind: "atrium"; x: number; z: number; angle: number }
  | { kind: "hole"; x: number; z: number; r: number }
  | { kind: "wall"; x: number; z: number; r: number; outer: number; gates?: boolean };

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
};

type AddBox = (
  x: number, y: number, z: number, w: number, h: number, d: number, color: number, material: number,
  solid?: boolean, walkable?: boolean, angle?: number, shape?: string, roll?: number, deck?: boolean,
  footprint?: Footprint | null, storey?: number,
) => void;

type WalkerPath = {
  segments: { x: number; z: number; y?: number; start: number; dx: number; dz: number; end: number }[];
  length: number;
  offset: number;
  speed: number;
  kind: number;
};

export type { AddBox, Door, LandingPad, Place, Position, WalkerPath, WorldBox };
