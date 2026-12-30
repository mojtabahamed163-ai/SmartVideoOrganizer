import { describe, expect, it } from "vitest";

import { assertExactVideoSnapshot, assertSafeDestinationPath, UnsafeRestoreDestinationError, type MediaStoreSnapshot } from "./move-contract";

const valid: MediaStoreSnapshot = {
  id: "123",
  filename: "clip.mp4",
  relativePath: "Movies/فيديوهات_مرتبة - ألعاب/",
  fileSizeBytes: 3_000_000_001,
  mediaType: "video",
};

const expected = {
  id: "123",
  fileSizeBytes: 3_000_000_001,
  relativePath: "Movies/فيديوهات_مرتبة - ألعاب/",
};

describe("MediaStore move verification", () => {
  it("accepts the same video ID at the expected path and exact byte size", () => {
    expect(() => assertExactVideoSnapshot(valid, expected)).not.toThrow();
  });

  it.each([
    ["different row ID", { ...valid, id: "124" }],
    ["different destination", { ...valid, relativePath: "Movies/Other/" }],
    ["one-byte size change", { ...valid, fileSizeBytes: 3_000_000_000 }],
    ["non-video MIME classification", { ...valid, mediaType: "photo" as "video" }],
    ["unsafe imprecise size", { ...valid, fileSizeBytes: Number.MAX_SAFE_INTEGER + 1 }],
  ])("rejects %s without accepting a partial move", (_case, snapshot) => {
    expect(() => assertExactVideoSnapshot(snapshot as MediaStoreSnapshot, expected)).toThrow();
  });
});

describe("MediaStore destination paths", () => {
  it("keeps classified destinations under Movies", () => {
    expect(() => assertSafeDestinationPath("Movies/فيديوهات_مرتبة - ألعاب/", "category")).not.toThrow();
    expect(() => assertSafeDestinationPath("Movies/فيديوهات_مرتبة - مراجعات تقنية/", "category")).not.toThrow();
    expect(() => assertSafeDestinationPath("DCIM/Camera/", "category")).toThrow();
  });

  it("allows a safe original folder for Undo", () => {
    expect(() => assertSafeDestinationPath("DCIM/Camera/", "restore")).not.toThrow();
  });

  it("rejects a move from or back to the storage root when Android cannot guarantee that restore", () => {
    expect(() => assertSafeDestinationPath("", "restore")).toThrow(UnsafeRestoreDestinationError);
  });

  it.each(["../DCIM/", "DCIM/../Camera/", "/DCIM/Camera/", "DCIM\\Camera\\", "DCIM/Camera:backup/", "DCIM//Camera/"])(
    "rejects unsafe restore path %s",
    (path) => expect(() => assertSafeDestinationPath(path, "restore")).toThrow(),
  );

  it("rejects category paths that are not safe Movies folders", () => {
    expect(() => assertSafeDestinationPath("Movies/../DCIM/", "category")).toThrow();
    expect(() => assertSafeDestinationPath("Movies/فيديوهات_مرتبة - ../DCIM/", "category")).toThrow();
    expect(() => assertSafeDestinationPath(`Movies/فيديوهات_مرتبة - ${"x".repeat(49)}/`, "category")).toThrow();
    expect(() => assertSafeDestinationPath("Movies/Category", "category")).toThrow();
  });
});
