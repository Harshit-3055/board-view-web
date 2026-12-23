// The website has to give the same answers as the iPhone app. The app's answers come from tools/sync-from-app.sh.
import { describe, expect, test } from "vitest";
import answers from "@/tests/fixtures/app-answers.json";
import { boards, findBoard, matchesQuery, pinLabels, readBadge, readMark } from "@/lib/catalog";
import { boardPin, findController } from "@/lib/controllers";
import { commonChecks, spoken, stepInstructions, wireInstructions } from "@/lib/guidance";
import { type Project, basicPart, builtInProjects, matchesIdea, missingParts } from "@/lib/project";
import { checkWiring } from "@/lib/wiring";
import { simulate } from "@/lib/wokwi";

type Op = (string | number | string[][])[];
const byId = Object.fromEntries(builtInProjects.map((project) => [project.id, project]));

/** Make the same changes to a project as tools/export.swift. */
function change(project: Project, ops: Op[]): Project {
  let controller = project.parts.find((part) => part.ref === project.controller)!.board!;
  const parts = project.parts.map((part) => ({ ...part }));
  const wires = project.wires.map((wire) => ({ ...wire }));
  let { code } = project;
  for (const op of ops) {
    const at = wires.length ? (op[1] as number) % wires.length : -1;
    if (op[0] === "drop" && at >= 0) wires.splice(at, 1);
    if (op[0] === "move" && at >= 0) wires[at].toPin = op[2] as string;
    if (op[0] === "label" && at >= 0) wires[at].pin = op[2] as string;
    if (op[0] === "ghost") wires.push({ part: "ghost", pin: "OUT", to: "board", toPin: "D3" });
    if (op[0] === "board") controller = op[1] as string;
    if (op[0] === "code") code = code.replaceAll(op[1] as string, op[2] as string);
    if (op[0] === "nocode") code = "";
    if (op[0] === "add") {
      const ref = `extra${parts.length}`;
      parts.push({ ref, board: (op[1] as string) || null, name: op[2] as string, quantity: 1, note: null });
      for (const [pin, toPin] of op[3] as string[][]) wires.push({ part: ref, pin, to: "board", toPin });
    }
  }
  parts.find((part) => part.ref === project.controller)!.board = controller;
  return { ...project, parts, wires, code };
}

const order = (rows: unknown[][]) => rows.map((row) => JSON.stringify(row)).sort();

describe("same answers as the iPhone app", () => {
  test(`${answers.circuits.length} circuits`, () => {
    const wrong = answers.circuits.flatMap((circuit) => {
      const result = checkWiring(change(byId[circuit.project], circuit.ops as Op[]));
      const mine = order(result.issues.map((issue) => [issue.level, issue.text, issue.wire ?? -1]));
      const app = order(circuit.issues as unknown[][]);
      return result.isSupported === circuit.supported && JSON.stringify(mine) === JSON.stringify(app) ? [] : [{ circuit: { project: circuit.project, ops: circuit.ops }, mine, app }];
    });
    expect(wrong.slice(0, 3)).toEqual([]);
    expect(wrong.length).toBe(0);
  });

  test("simulator files", () => {
    for (const [id, app] of Object.entries(answers.simulations)) {
      const mine = simulate(byId[id]);
      expect(mine && { ...mine, diagram: JSON.parse(mine.diagram) }, id).toEqual(app);
    }
  });

  test("missing parts", () => {
    builtInProjects.forEach((project, index) => answers.kits.forEach((kit, k) => {
      expect(missingParts(project, kit as Record<string, number>).map((need) => [need.id, need.count]), project.id).toEqual(answers.missing[index][k]);
    }));
  });

  test("printed names", () => {
    for (const [line, mark, badge] of answers.printed) expect([line, readMark(line)?.id ?? "", readBadge(line)?.id ?? ""]).toEqual([line, mark, badge]);
  });

  test("searching the catalog and the projects", () => {
    for (const [query, ids] of answers.search) expect(boards.filter((board) => matchesQuery(board, query as string)).map((board) => board.id), query as string).toEqual(ids);
    for (const [query, ids] of answers.ideas) expect(builtInProjects.filter((project) => matchesIdea(project, query as string)).map((project) => project.id), query as string).toEqual(ids);
  });

  test("instructions and how they're read aloud", () => {
    const texts = builtInProjects.flatMap((project) => [...wireInstructions(project), ...stepInstructions(project)]).map((item) => item.text);
    expect(texts).toEqual(answers.spoken.map(([text]) => text));
    for (const [text, sound] of answers.spoken) expect(spoken(text)).toBe(sound);
  });

  test("first checks when something doesn't work", () => {
    for (const [id, checks] of Object.entries(answers.checks)) {
      expect(commonChecks(byId[id], byId[id].wires.slice(0, 2)).map((check) => [check.title, check.action, check.result]), id).toEqual(checks);
    }
  });

  test("basic parts and pin spellings", () => {
    for (const [name, id] of answers.basics) expect([name, basicPart({ ref: "x", board: null, name, quantity: 1, note: null }) ?? ""]).toEqual([name, id]);
    for (const [id, pins] of Object.entries(answers.pins)) for (const [raw, pin] of pins) expect([id, raw, boardPin(findController(id)!, raw) ?? ""]).toEqual([id, raw, pin]);
    for (const [id, labels] of Object.entries(answers.pinLabels)) expect(Object.fromEntries(pinLabels(findBoard(id)!)), id).toEqual(labels);
  });
});
