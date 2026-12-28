import { describe, it, expect } from "vitest";
import { project } from "../public/js/globe2d.js";

const close = (p, q) => { for (const k of ["x", "y", "z"]) expect(p[k]).toBeCloseTo(q[k], 6); };

describe("project (orthographic)", () => {
  it("puts lat 0 / lng 0 at the centre facing the viewer", () => close(project(0, 0, 0, 0), { x: 0, y: 0, z: 1 }));
  it("puts lng 90°E on the right edge", () => close(project(0, 90, 0, 0), { x: 1, y: 0, z: 0 }));
  it("puts the north pole at the top", () => close(project(90, 0, 0, 0), { x: 0, y: 1, z: 0 }));
  it("puts lng 180 behind the globe (not visible)", () => expect(project(0, 180, 0, 0).z).toBeCloseTo(-1, 6));
  it("rotation phi brings a longitude to the front", () => close(project(0, 90, -Math.PI / 2, 0), { x: 0, y: 0, z: 1 }));
  it("tilt theta lifts the equator", () => {
    const p = project(0, 0, 0, Math.PI / 2);
    expect(p.y).toBeCloseTo(-1, 6);
    expect(p.z).toBeCloseTo(0, 6);
  });
});
