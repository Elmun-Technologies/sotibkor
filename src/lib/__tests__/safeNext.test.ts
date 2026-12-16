import { describe, expect, it } from "vitest";
import { safeNext } from "../safeNext";

describe("safeNext", () => {
  it("ilova ichidagi yo'lni qaytaradi", () => {
    expect(safeNext("/trener?soha=bank")).toBe("/trener?soha=bank");
    expect(safeNext("/home#x")).toBe("/home#x");
  });

  it("tashqi hostga olib boradigan shakllarni rad etadi", () => {
    for (const raw of [
      "//evil.com",
      "/\\evil.com",
      "/\t/evil.com",
      "/\n/evil.com",
      "https://evil.com",
      "evil.com",
      "",
      null,
      undefined,
    ]) {
      expect(safeNext(raw)).toBe("/home");
    }
  });
});
