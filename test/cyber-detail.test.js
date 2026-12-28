import { describe, it, expect } from "vitest";
import { idFromPath } from "../public/js/cyber-detail.js";

describe("idFromPath", () => {
  it("extracts the claim id", () => expect(idFromPath("/cyberattacks/QmxhdWVy")).toBe("QmxhdWVy"));
  it("tolerates a trailing slash", () => expect(idFromPath("/cyberattacks/QmxhdWVy/")).toBe("QmxhdWVy"));
  it.each(["/cyberattacks/", "/cyberattacks", "/cyberattacks/a%2Fb", "/cyberattacks/<x>", "/other/QmxhdWVy",
    `/cyberattacks/${"a".repeat(201)}`])("rejects %s", (p) => expect(idFromPath(p)).toBeNull());
});
