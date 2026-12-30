import { describe, expect, it } from "vitest";

import { getAndroidMediaPermissionMode, isAndroidMediaLibrarySupported } from "./android-media-compat";

describe("Android video library compatibility", () => {
  it.each([30, 31, 32, 33, 35])("supports safe MediaStore operations at API %i", (apiLevel) => {
    expect(isAndroidMediaLibrarySupported("android", apiLevel)).toBe(true);
  });

  it("supports Android 12 with the legacy shared-media permission", () => {
    expect(isAndroidMediaLibrarySupported("android", 31)).toBe(true);
    expect(getAndroidMediaPermissionMode(31)).toBe("legacy-shared-media");
    expect(getAndroidMediaPermissionMode(32)).toBe("legacy-shared-media");
  });

  it("uses a dedicated video permission from Android 13", () => {
    expect(getAndroidMediaPermissionMode(33)).toBe("video-only");
  });

  it("rejects unsupported API levels and non-Android platforms", () => {
    expect(isAndroidMediaLibrarySupported("android", 29)).toBe(false);
    expect(isAndroidMediaLibrarySupported("ios", 35)).toBe(false);
    expect(isAndroidMediaLibrarySupported("web", 35)).toBe(false);
  });
});
