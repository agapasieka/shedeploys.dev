import { describe, it, expect } from "vitest";
import { readPrefill, buildSubmission } from "../public/js/contact.js";

const KEY = "e06de062-0ad1-4b12-830e-c7fbf73cb200";

describe("readPrefill", () => {
  it("keeps a valid listing ref", () => {
    expect(readPrefill("?ref=QmxhdWVy")).toEqual({ ref: "QmxhdWVy" });
  });

  it("returns an empty ref when none is given", () => {
    expect(readPrefill("")).toEqual({ ref: "" });
  });

  it("ignores a legacy topic param but keeps the ref", () => {
    expect(readPrefill("?topic=removal&ref=QQ")).toEqual({ ref: "QQ" });
  });

  it("drops a ref containing unsafe characters", () => {
    expect(readPrefill("?ref=<script>").ref).toBe("");
  });

  it("accepts a 200-char ref and rejects 201", () => {
    expect(readPrefill(`?ref=${"a".repeat(200)}`).ref).toHaveLength(200);
    expect(readPrefill(`?ref=${"a".repeat(201)}`).ref).toBe("");
  });
});

describe("buildSubmission", () => {
  it("builds a plain submission with the visitor's own message", () => {
    const fd = buildSubmission({ name: "A", email: "a@b.co", message: "hi", ref: "" }, KEY);
    expect(fd.get("access_key")).toBe(KEY);
    expect(fd.get("subject")).toBe("shedeploys.dev contact");
    expect(fd.get("from_name")).toBe("A");
    expect(fd.get("replyto")).toBe("a@b.co");
    expect(fd.get("email")).toBe("a@b.co");
    expect(fd.get("message")).toBe("hi");
    expect(fd.has("ref")).toBe(false);
    expect(fd.has("topic")).toBe(false);
  });

  it("tags the subject and includes ref when sent from a listing", () => {
    const fd = buildSubmission({ name: "A", email: "a@b.co", message: "hi", ref: "X1" }, KEY);
    expect(fd.get("subject")).toBe("shedeploys.dev contact — re: cyberattack listing");
    expect(fd.get("ref")).toBe("X1");
  });

  it("ignores an invalid ref", () => {
    const fd = buildSubmission({ name: "A", email: "a@b.co", message: "hi", ref: "<x>" }, KEY);
    expect(fd.get("subject")).toBe("shedeploys.dev contact");
    expect(fd.has("ref")).toBe(false);
  });
});
