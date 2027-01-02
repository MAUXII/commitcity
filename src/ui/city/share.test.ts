import { describe, expect, it } from "vitest";
import { pictureName } from "./share";

describe("pictureName", () => {
  it("names the picture after the login", () => {
    expect(pictureName("MAUXII")).toBe("commitcity-mauxii.png");
  });

  it("keeps only characters a login may have", () => {
    expect(pictureName("a/../b c")).toBe("commitcity-abc.png");
    expect(pictureName("///")).toBe("commitcity-city.png");
  });
});
