import { describe, expect, it } from "vitest";
import {
  moduleWorldTransforms,
  panelSizeMeters,
  parseReworldParams,
  seamPolyline,
  totalModuleCount,
  type ReworldLayoutParams
} from "../src/reworldLayout";
import type { ActorNode, ParameterValues } from "../src/contracts";

const DEG_TO_RAD = Math.PI / 180;

function makeActor(params: ParameterValues): ActorNode {
  return {
    id: "a",
    name: "Reworld",
    enabled: true,
    actorType: "plugin",
    pluginType: "plugin.reworld.layout",
    parentActorId: null,
    childActorIds: [],
    componentIds: [],
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    params
  };
}

function defaults(): ReworldLayoutParams {
  return parseReworldParams(makeActor({}));
}

function moduleIndex(
  p: ReworldLayoutParams,
  c: number,
  pr: number,
  i: number,
  j: number
): number {
  return ((c * p.panelsY + pr) * p.modulesPerPanelX + i) * p.modulesPerPanelY + j;
}

describe("parseReworldParams", () => {
  it("applies documented defaults for empty params", () => {
    expect(defaults()).toEqual({
      modulesPerPanelX: 3,
      modulesPerPanelY: 3,
      panelsX: 6,
      panelsY: 6,
      modulePitchMm: 140,
      moduleDiameterMm: 120,
      panelCurvatureDegrees: 4,
      circleSegments: 48,
      moduleColor: "#ffffff"
    });
  });

  it("clamps counts to integers >= 1 and keeps signed curvature", () => {
    const p = parseReworldParams(
      makeActor({ panelsX: 0, modulesPerPanelX: 2.7, panelCurvatureDegrees: -4 })
    );
    expect(p.panelsX).toBe(1);
    expect(p.modulesPerPanelX).toBe(3);
    expect(p.panelCurvatureDegrees).toBe(-4);
  });
});

describe("panelSizeMeters", () => {
  it("derives a 3x3 / 140mm panel as 0.42 x 0.42 m", () => {
    const { width, height } = panelSizeMeters(defaults());
    expect(width).toBeCloseTo(0.42, 9);
    expect(height).toBeCloseTo(0.42, 9);
  });
});

describe("totalModuleCount", () => {
  it("is panelsX * panelsY * modulesPerPanelX * modulesPerPanelY", () => {
    expect(totalModuleCount(defaults())).toBe(6 * 6 * 3 * 3);
    expect(totalModuleCount(defaults())).toBe(324);
  });
});

describe("seamPolyline", () => {
  it("starts at the origin with one seam per panel column", () => {
    const p = defaults();
    const seams = seamPolyline(p);
    expect(seams).toHaveLength(p.panelsX);
    expect(seams[0]).toEqual({ x: 0, z: 0 });
  });

  it("keeps column 1 in the XY plane (column 0 has zero yaw) then turns", () => {
    const p = defaults();
    const { width } = panelSizeMeters(p);
    const seams = seamPolyline(p);
    // Seam 1 uses column-0 yaw (= 0), so it lies straight along +X, z = 0.
    expect(seams[1]!.x).toBeCloseTo(width, 9);
    expect(seams[1]!.z).toBeCloseTo(0, 9);
    // Seam 2 picks up column-1 yaw (4 deg) -> z goes negative.
    expect(seams[2]!.z).toBeLessThan(0);
  });

  it("mirrors the fan direction when curvature is negative", () => {
    const pos = seamPolyline(parseReworldParams(makeActor({ panelCurvatureDegrees: 4 })));
    const neg = seamPolyline(parseReworldParams(makeActor({ panelCurvatureDegrees: -4 })));
    expect(neg[2]!.z).toBeCloseTo(-pos[2]!.z, 9);
    expect(neg[2]!.x).toBeCloseTo(pos[2]!.x, 9);
  });
});

describe("moduleWorldTransforms", () => {
  it("produces one transform per module", () => {
    const p = defaults();
    expect(moduleWorldTransforms(p)).toHaveLength(totalModuleCount(p));
  });

  it("places column-0 modules flat in the XY plane (z = 0, yaw = 0)", () => {
    const p = defaults();
    const pitch = p.modulePitchMm / 1000;
    const transforms = moduleWorldTransforms(p);
    const first = transforms[moduleIndex(p, 0, 0, 0, 0)]!;
    expect(first.yaw).toBe(0);
    expect(first.position[0]).toBeCloseTo(0.5 * pitch, 9);
    expect(first.position[1]).toBeCloseTo(0.5 * pitch, 9);
    expect(first.position[2]).toBeCloseTo(0, 9);

    const second = transforms[moduleIndex(p, 0, 0, 1, 0)]!;
    expect(second.position[0]).toBeCloseTo(1.5 * pitch, 9);
    expect(second.position[2]).toBeCloseTo(0, 9);
  });

  it("rotates column 1 by the seam angle and pushes it off the XY plane", () => {
    const p = defaults();
    const transforms = moduleWorldTransforms(p);
    const m = transforms[moduleIndex(p, 1, 0, 0, 0)]!;
    expect(m.yaw).toBeCloseTo(4 * DEG_TO_RAD, 12);
    expect(m.position[2]).toBeLessThan(0);
  });

  it("does not rotate panels stacked vertically (rows share column yaw)", () => {
    const p = defaults();
    const { height } = panelSizeMeters(p);
    const transforms = moduleWorldTransforms(p);
    const row0 = transforms[moduleIndex(p, 1, 0, 0, 0)]!;
    const row1 = transforms[moduleIndex(p, 1, 1, 0, 0)]!;
    expect(row1.yaw).toBe(row0.yaw);
    expect(row1.position[0]).toBeCloseTo(row0.position[0], 9);
    expect(row1.position[2]).toBeCloseTo(row0.position[2], 9);
    expect(row1.position[1] - row0.position[1]).toBeCloseTo(height, 9);
  });
});
