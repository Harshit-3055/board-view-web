import type { PinLayout } from "../layouts";
import { type Pose, pointOn } from "./pose";

/** How bright a picture is at a position, from 0 to 255. Positions run from 0 to 1. */
export type Brightness = (x: number, y: number) => number;
type Spot = { x: number; y: number };
type Shift = { grow: number; x: number; y: number };

const PITCH = 2.54;

/**
 * Sockets stand about 8.5 mm above the board, so a camera sees them a little further apart than the board under them.
 * This looks for the black sockets near their expected places and moves the pins onto them. When they aren't clear, the pose stays as it was.
 */
export function alignToSockets(pose: Pose, layout: PinLayout, brightness: Brightness): Pose {
  const pins = layout.pins.map((pin) => ({ x: (pin.x - 0.5) * layout.width, y: (pin.y - 0.5) * layout.height }));
  const near = (spot: Spot, reach: number) => pins.some((pin) => Math.max(Math.abs(pin.x - spot.x), Math.abs(pin.y - spot.y)) < reach);
  const around = (reach: number) => pins.flatMap((pin) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => ({ x: pin.x + i * reach, y: pin.y + j * reach })))).filter((spot, i) => i % 9 !== 4);
  // The plastic between the holes, and the board just outside it.
  const plastic = around(PITCH * 0.42), outside = around(PITCH * 0.86).filter((spot) => !near(spot, PITCH * 0.7));

  const at = (spot: Spot, shift: Shift) => pointOn(pose, (spot.x * shift.grow + shift.x) / layout.width + 0.5, (spot.y * shift.grow + shift.y) / layout.height + 0.5);
  const light = (spots: Spot[], shift: Shift) => spots.reduce((sum, spot) => {
    const point = at(spot, shift);
    return sum + Math.min(160, brightness(point.x, point.y));
  }, 0) / spots.length;
  /** Best when dark holes sit in lighter plastic, which sits on a lighter board. */
  const measure = (shift: Shift) => {
    const holes = light(pins, shift), body = light(plastic, shift), board = light(outside, shift);
    return { contrast: board - body, score: board - body + (body - holes) - 1.2 * Math.hypot(shift.x, shift.y) };
  };

  const search = (from: Shift, steps: number[], sizes: Shift) => {
    let best = { shift: from, ...measure(from) };
    for (const g of steps) for (const x of steps) for (const y of steps) {
      const shift = { grow: from.grow + g * sizes.grow, x: from.x + x * sizes.x, y: from.y + y * sizes.y };
      if (shift.grow < 0.985 || shift.grow > 1.09) continue;
      const found = measure(shift);
      if (found.score > best.score) best = { shift, ...found };
    }
    return best;
  };
  const start = measure({ grow: 1, x: 0, y: 0 });
  const rough = search({ grow: 1.035, x: 0, y: 0 }, [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5], { grow: 0.01, x: 0.4, y: 0.4 });
  const best = search(rough.shift, [-3, -2, -1, 0, 1, 2, 3], { grow: 0.0025, x: 0.12, y: 0.12 });
  if (best.contrast < 14 || best.score < start.score + 4) return pose;
  const [x, y] = [layout.width / 2, layout.height / 2];
  return [{ x: -x, y: -y }, { x, y: -y }, { x, y }, { x: -x, y }].map((corner) => at(corner, best.shift));
}
