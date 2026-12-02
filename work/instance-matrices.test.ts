import { expect, test } from "bun:test";
import { Matrix4, Object3D } from "three";
import { createMatrixComposer } from "./instance-matrices.ts";

test("WASM batches match Three.js instance transforms", async () => {
  const bytes = await Bun.file(new URL("./instance-matrices.wasm", import.meta.url)).arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes);
  const compose = createMatrixComposer(instance);
  const examples = [
    { x: 10, y: 120, z: -30, w: 2, h: 3, d: 4, angle: 0, roll: 0 },
    { x: -40, y: 115, z: 50, w: 7, h: 11, d: 13, angle: 1.17, roll: -.42 },
    { x: 70, y: 83, z: -90, w: 23, h: 17, d: 19, angle: -Math.PI / 2, roll: Math.PI },
  ];
  const boxes = Array.from({ length: 480 }, (_, index) => examples[index % examples.length]);
  const baseY = 100;
  const target = new Float32Array(boxes.length * 16);
  const object = new Object3D();
  compose(boxes, baseY, target);

  for (const index of [0, 1, 2, 477, 478, 479]) {
    const box = boxes[index];
    object.position.set(box.x, box.y - baseY, box.z);
    object.rotation.set(0, box.angle, box.roll, "YXZ");
    object.scale.set(box.w, box.h, box.d);
    object.updateMatrix();
    const matrix = new Matrix4().fromArray(target, index * 16);
    for (const [element, value] of matrix.elements.entries()) {
      expect(value).toBeCloseTo(object.matrix.elements[element], 5);
    }
  }
});
