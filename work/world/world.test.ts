import { expect, test } from "bun:test";
import * as world from "./world.ts";

test("builds the same starting sector from a saved seed", () => {
  expect(typeof world.buildSector).toBe("function");
  const sector = world.buildSector("vertical-regression", 0, 0, true);

  expect(sector.shaft).toEqual({ x: 0, z: -122, r: 76 });
  expect(sector.shuttleDock?.id).toBe("port:0:0");
  expect(sector.bands.map(band => band.length)).toEqual([1936, 2875, 4224, 4025, 3943, 4202, 1249]);
  expect(world.buildSector("vertical-regression", 0, 0, true)).toEqual(sector);
});
