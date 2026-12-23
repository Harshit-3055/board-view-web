import { type PinRole, pinRole } from "./catalog";
import type { Project, Wire } from "./project";

const SIGNALS = ["#ffcc4d", "#59b8ff", "#6bed9e", "#c791ff", "#ff9952", "#ff8fc2", "#6be6eb"];

export function wireRole(wire: Wire): PinRole {
  const ends = [pinRole(wire.pin), pinRole(wire.toPin)];
  return ends.includes("ground") ? "ground" : ends.includes("power") ? "power" : "signal";
}

/** The same wire has the same color on the map and in the list. */
export function wireColor(project: Project, index: number): string {
  const role = wireRole(project.wires[index]);
  if (role === "power") return "#ff6560";
  if (role === "ground") return "#a3a8ab";
  return SIGNALS[project.wires.slice(0, index).filter((wire) => wireRole(wire) === "signal").length % SIGNALS.length];
}
