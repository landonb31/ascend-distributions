import { describe, expect, it } from "vitest";
import { generateExportToken, hashExportToken } from "./export";

describe("export tokens", () => {
  it("hashes tokens stably and generates unique values", () => {
    const a = generateExportToken();
    const b = generateExportToken();
    expect(a).not.toBe(b);
    expect(hashExportToken(a)).toBe(hashExportToken(a));
    expect(hashExportToken(a)).not.toBe(hashExportToken(b));
  });
});
