const SIZE = 440;
const LEVELS = [
  { title:"Низины", y:0, depth:18, color:"#c88c7a", wall:0x5e4d48, metal:0x705952, light:0xff9a64, fog:0x342b2b },
  { title:"Складской ярус", y:3600, depth:148, color:"#d0a16c", wall:0x6a6257, metal:0x6d6960, light:0xffc475, fog:0x303c36 },
  { title:"Заводской ярус", y:9600, depth:174, color:"#dc8785", wall:0x555e61, metal:0x607575, light:0xfa876f, fog:0x492e37 },
  { title:"Транзитный ярус", y:17800, depth:197, color:"#88c5ef", wall:0x637b8a, metal:0x7294a5, light:0x8be4fe, fog:0x445867 },
  { title:"Жилой ярус", y:27800, depth:208, color:"#a8cea9", wall:0x8c9283, metal:0x68877f, light:0xbce9c1, fog:0x54645d },
  { title:"Верхние палубы", y:38900, depth:222, color:"#c2b9e8", wall:0x9b9fb6, metal:0x788eae, light:0xc2d7ff, fog:0x687889 },
  { title:"Гребень", y:50000, depth:238, color:"#f2c99c", wall:0xd9c7aa, metal:0x8dabae, light:0xffdfa6, fog:0xa2b4bc }
];
const SHAFT_RADIUS=76;
const SHAFT_Z=-122;
const SHAFT_FOUNDATION_HALF_WIDTH=114;
const SHAFT_FOUNDATION_FRONT=-18;
const SHAFT_FLOOR_RADIUS=96;
const SHAFT_WALL_RADIUS=SHAFT_RADIUS+9;
const SHAFT_RAIL_RADIUS=SHAFT_RADIUS+2.1;
const SHAFT_GATE=.29;
const TOP = LEVELS.length-1;
const RAIL_Z=209, RAIL_Y=11.04;
const STOP_X=-18, STOP_Z=190, STAIRS_START=145, STAIRS_END=178.15, STAIRS_BASE=-.06;
const STAIRS_DEPTH=1.6;
const RIDGE_Y=LEVELS[TOP].y;
const STREET_SKYLANES={heights:[78,112],bottom:70,top:122,halfWidth:16,turnRadius:26,laneOffset:6} as const;
const SKYLANE_HEIGHTS=[89,101,186,225] as const;
const SKYLANE_TUNNEL={width:114,height:164,center:157.5,openingWidth:98,openingHeight:150,chamfer:24};

export {
  SIZE, LEVELS, SHAFT_RADIUS, SHAFT_Z, SHAFT_FOUNDATION_HALF_WIDTH, SHAFT_FOUNDATION_FRONT,
  SHAFT_FLOOR_RADIUS, SHAFT_WALL_RADIUS, SHAFT_RAIL_RADIUS,
  SHAFT_GATE, TOP, RAIL_Z, RAIL_Y, STOP_X, STOP_Z, STAIRS_START, STAIRS_END, STAIRS_BASE,
  STAIRS_DEPTH, RIDGE_Y, STREET_SKYLANES, SKYLANE_HEIGHTS, SKYLANE_TUNNEL,
};
