import matrixModuleUrl from "./instance-matrices.wasm" with { type: "file" };
import type { WorldBox } from "../world/world-types.ts";

type InstanceBox = Pick<WorldBox, "x" | "y" | "z" | "w" | "h" | "d" | "angle" | "roll">;
type MatrixComposer = (boxes: readonly InstanceBox[], baseY: number, target: Float32Array) => void;

function createMatrixComposer(instance: WebAssembly.Instance): MatrixComposer {
  const { memory, compose } = instance.exports as { memory: WebAssembly.Memory; compose: (count: number) => void };
  return (boxes, baseY, target) => {
    const inputLength = boxes.length * 10;
    const inputBytes = inputLength * Float64Array.BYTES_PER_ELEMENT;
    const outputLength = boxes.length * 16;
    const bytes = inputBytes + outputLength * Float32Array.BYTES_PER_ELEMENT;
    if (bytes > memory.buffer.byteLength) memory.grow(Math.ceil((bytes - memory.buffer.byteLength) / 65536));
    const input = new Float64Array(memory.buffer, 0, inputLength);
    for (let i = 0, offset = 0; i < boxes.length; i++, offset += 10) {
      const box = boxes[i];
      input[offset] = box.x;
      input[offset + 1] = box.y - baseY;
      input[offset + 2] = box.z;
      input[offset + 3] = box.w;
      input[offset + 4] = box.h;
      input[offset + 5] = box.d;
      input[offset + 6] = Math.sin(box.angle);
      input[offset + 7] = Math.cos(box.angle);
      input[offset + 8] = Math.sin(box.roll);
      input[offset + 9] = Math.cos(box.roll);
    }
    compose(boxes.length);
    target.set(new Float32Array(memory.buffer, inputBytes, outputLength));
  };
}

async function loadMatrixComposer(): Promise<MatrixComposer | undefined> {
  if (typeof WebAssembly === "undefined") return;
  try {
    const response = await fetch(matrixModuleUrl);
    const { instance } = await WebAssembly.instantiate(await response.arrayBuffer());
    return createMatrixComposer(instance);
  } catch {
    // Keep the Three.js path when the browser blocks compilation or loading.
  }
}

export { createMatrixComposer, loadMatrixComposer };
export type { MatrixComposer };
