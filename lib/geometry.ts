export type Point = { x: number; y: number };

export function bounds(points: Point[]) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const { x, y } of points) {
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The smallest rectangle around some points, at any angle from -45 to 45 degrees. Corners start at the top left and go clockwise. */
export function smallestRectangle(points: Point[]): Point[] | null {
  if (points.length < 4) return null;
  let best: { area: number; corners: Point[] } | undefined;
  for (let degree = -45; degree < 45; degree++) {
    const angle = (degree * Math.PI) / 180, c = Math.cos(angle), s = Math.sin(angle);
    const box = bounds(points.map(({ x, y }) => ({ x: x * c + y * s, y: y * c - x * s })));
    const area = box.w * box.h;
    if (best && area >= best.area) continue;
    const corners = [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h]];
    best = { area, corners: corners.map(([x, y]) => ({ x: x * c - y * s, y: x * s + y * c })) };
  }
  return best!.corners;
}
