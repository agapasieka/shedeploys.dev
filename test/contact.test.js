import { describe, it, expect } from "vitest";
import { readPrefill, buildSubmission } from "../public/js/contact.js";

const KEY = "e06de062-0ad1-4b12-830e-c7fbf73cb200";

describe("readPrefill", () => {
  it("selects the removal topic and keeps a valid ref", () => {
    expect(readPrefill("?topic=removal&ref=QmxhdWVy")).toEqual({ topic: "removal", ref: "QmxhdWVy" });
  });

  it("defaults to general with no ref", () => {
    expect(readPrefill("")).toEqual({ topic: "general", ref: "" });
  });

  it("falls back to general for an unknown topic", () => {
    expect(readPrefill("?topic=evil").topic).toBe("general");
  });

  it("drops a ref containing unsafe characters", () => {
    expect(readPrefill("?topic=removal&ref=<script>").ref).toBe("");
  });

  it("accepts a 200-char ref and rejects 201", () => {
    expect(readPrefill(`?ref=${"a".repeat(200)}`).ref).toHaveLength(200);
    expect(readPrefill(`?ref=${"a".repeat(201)}`).ref).toBe("");
  });
});

describe("buildSubmission", () => {
  it("builds a removal submission with ref", () => {
    const fd = buildSubmission(
      { name: "A", email: "a@b.co", topic: "removal", message: "hi", ref: "X1", botcheck: false },
      KEY,
    );
    expect(fd.get("access_key")).toBe(KEY);
    expect(fd.get("subject")).toBe("shedeploys.dev contact — Cyberattack listing: correction or removal");
    expect(fd.get("from_name")).toBe("A");
    expect(fd.get("replyto")).toBe("a@b.co");
    expect(fd.get("email")).toBe("a@b.co");
    expect(fd.get("message")).toBe("hi");
    expect(fd.get("ref")).toBe("X1");
  });

  it("builds a general submission without ref", () => {
    const fd = buildSubmission(
      { name: "A", email: "a@b.co", topic: "general", message: "hi", ref: "", botcheck: false },
      KEY,
    );
    expect(fd.get("subject")).toBe("shedeploys.dev contact — General");
    expect(fd.has("ref")).toBe(false);
  });
});
