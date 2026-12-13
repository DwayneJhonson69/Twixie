import test from "node:test";
import assert from "node:assert/strict";
import { unzipSync } from "../vendor/fflate.js";
import {
  analyzeBundle,
  buildBundleAuditCsv,
  diffBundles,
  fnv1aHashBytes,
} from "../src/lib/bundle-analytics.ts";
import {
  buildBatchSpinePackagesZipBytes,
  buildMultiBundleZipBytes,
  buildSpinePackageZipBytes,
  buildSpriteSheetZipBytes,
} from "../src/export/ultra-exporters.js";

const enc = new TextEncoder();
const dec = new TextDecoder();

function makeAsset(overrides = {}) {
  const bytes = overrides.exportBytes ?? new Uint8Array([1, 2, 3, 4]);
  return {
    id: overrides.id ?? "a1",
    name: overrides.name ?? "hero_tex",
    classId: overrides.classId ?? 28,
    className: overrides.className ?? "Texture2D",
    category: overrides.category ?? "Textures",
    pathId: overrides.pathId ?? "101",
    serializedFile: overrides.serializedFile ?? "CAB-main",
    byteOffset: 0,
    byteSize: overrides.byteSize ?? bytes.length,
    extracted: overrides.extracted ?? true,
    extension: overrides.extension ?? "png",
    mimeType: overrides.mimeType ?? "image/png",
    exportBytes: overrides.extracted === false ? null : bytes,
    reason: overrides.reason ?? null,
    dependencies: [],
    previewData: overrides.previewData ?? { kind: "texture", width: 256, height: 256 },
    metadata: {},
  };
}

function makeParsedBundle(fileName, assets) {
  return {
    bundle: {
      fileName,
      fileSize: assets.reduce((sum, a) => sum + a.byteSize, 0) + 128,
      signature: "UnityFS",
      formatVersion: 6,
      unityVersion: "5.x.x",
      engineVersion: "2022.3.10f1",
      headerCompression: "LZ4",
      blockCompressions: ["LZ4"],
      blockCount: 1,
    },
    serializedFiles: [{ name: "CAB-main", objectCount: assets.length }],
    assets,
    assetsById: new Map(assets.map((a) => [a.id, a])),
  };
}

test("analyzeBundle and buildBundleAuditCsv compute storage breakdown and RFC-4180 CSV", () => {
  const tex = makeAsset({ id: "t1", name: "ui,banner\"1", byteSize: 4000, category: "Textures" });
  const mesh = makeAsset({ id: "m1", name: "sword", className: "Mesh", category: "Meshes", byteSize: 1000, extension: "obj", previewData: { kind: "mesh" } });
  const meta = makeAsset({ id: "g1", name: "Root", className: "GameObject", category: "Other", byteSize: 200, extracted: false, previewData: { kind: "metadata" } });

  const bundle = makeParsedBundle("patch_v1.unity3d", [tex, mesh, meta]);
  const analysis = analyzeBundle(bundle);

  assert.equal(analysis.totalObjects, 3);
  assert.equal(analysis.extractedCount, 2);
  assert.equal(analysis.metadataOnlyCount, 1);
  assert.equal(analysis.categories[0].category, "Textures");
  assert.equal(analysis.largestAssets[0].id, "t1");

  const csv = buildBundleAuditCsv(bundle);
  assert.match(csv, /^Name,ClassName,ClassId,Category/);
  assert.ok(csv.includes('"ui,banner""1"'));
});

test("diffBundles classifies added, removed, modified, and unchanged assets accurately", () => {
  const sharedSame = makeAsset({ id: "1", name: "bg", exportBytes: new Uint8Array([10, 20, 30]), byteSize: 300 });
  const sharedChanged = makeAsset({ id: "2", name: "hero", exportBytes: new Uint8Array([1, 2, 3]), byteSize: 500, previewData: { kind: "texture", width: 256, height: 256 } });
  const removedAsset = makeAsset({ id: "3", name: "old_icon", byteSize: 120 });

  const sharedChangedV2 = makeAsset({ id: "2b", name: "hero", exportBytes: new Uint8Array([9, 8, 7]), byteSize: 900, previewData: { kind: "texture", width: 512, height: 512 } });
  const addedAsset = makeAsset({ id: "4", name: "new_boss", byteSize: 2048 });

  const bundleA = makeParsedBundle("v1.bundle", [sharedSame, sharedChanged, removedAsset]);
  const bundleB = makeParsedBundle("v2.bundle", [sharedSame, sharedChangedV2, addedAsset]);

  assert.notEqual(fnv1aHashBytes(new Uint8Array([1, 2, 3])), fnv1aHashBytes(new Uint8Array([9, 8, 7])));

  const diff = diffBundles(bundleA, bundleB);
  assert.deepEqual(diff.summary, { added: 1, removed: 1, modified: 1, unchanged: 1, total: 4 });

  const modEntry = diff.entries.find((e) => e.name === "hero");
  assert.equal(modEntry?.status, "modified");
  assert.equal(modEntry?.sizeDelta, 400);
  assert.ok(modEntry?.changes.some((c) => c.includes("Dimensions 256×256 → 512×512")));
  assert.ok(modEntry?.changes.some((c) => c.includes("Extracted payload bytes changed")));
});

test("buildSpinePackageZipBytes and buildBatchSpinePackagesZipBytes bundle skeleton, atlas, textures, and manifest", () => {
  // Synthetic Spine 4.1 binary header: 8-byte hash + varint len(7 => "4.1.24" = 6 chars -> 6+1=7)
  const skelBytes = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 7, ...enc.encode("4.1.24")]);
  const atlasText = "\nhero.png\nsize: 512, 512\nfilter: Linear, Linear\nhead\n  bounds: 0, 0, 64, 64\n";
  const skeleton = makeAsset({
    id: "sk1",
    name: "hero.skel",
    className: "TextAsset",
    category: "Text",
    extension: "skel",
    exportBytes: skelBytes,
    previewData: { kind: "spine-skeleton" },
  });
  const atlas = makeAsset({
    id: "at1",
    name: "hero.atlas",
    className: "TextAsset",
    category: "Text",
    extension: "atlas",
    exportBytes: enc.encode(atlasText),
    previewData: { kind: "text" },
  });
  const texture = makeAsset({
    id: "tx1",
    name: "hero",
    className: "Texture2D",
    category: "Textures",
    extension: "png",
    exportBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    previewData: { kind: "texture", width: 512, height: 512 },
  });

  const singleZip = unzipSync(buildSpinePackageZipBytes(skeleton, [skeleton, atlas, texture]));
  assert.ok(singleZip["hero.skel"]);
  assert.ok(singleZip["hero.atlas"]);
  assert.ok(singleZip["hero.png"]);
  assert.ok(singleZip["spine-manifest.json"]);
  const manifest = JSON.parse(dec.decode(singleZip["spine-manifest.json"]));
  assert.equal(manifest.spineVersion, "4.1");
  assert.equal(manifest.texturePages.length, 1);

  const bundle = makeParsedBundle("spine_pack.bundle", [skeleton, atlas, texture]);
  const batchZip = unzipSync(buildBatchSpinePackagesZipBytes(bundle));
  assert.ok(batchZip["hero/hero.skel"]);
  assert.ok(batchZip["hero/hero.atlas"]);
  assert.ok(batchZip["hero/hero.png"]);
  assert.ok(batchZip["spine-batch-report.json"]);

  const sheetZip = unzipSync(buildSpriteSheetZipBytes("hero", "idle", new Uint8Array([1, 2, 3]), { frameCount: 8 }));
  assert.ok(sheetZip["hero_idle_spritesheet.png"]);
  assert.ok(sheetZip["hero_idle_spritesheet.json"]);
});

test("buildMultiBundleZipBytes combines multiple loaded bundles cleanly", () => {
  const b1 = makeParsedBundle("alpha.unity3d", [makeAsset({ id: "a1", name: "tex1" })]);
  const b2 = makeParsedBundle("beta.unity3d", [makeAsset({ id: "b1", name: "tex2" })]);

  const zip = unzipSync(buildMultiBundleZipBytes([b1, b2], true));
  assert.ok(zip["alpha/Textures/tex1.png"]);
  assert.ok(zip["beta/Textures/tex2.png"]);
  assert.ok(zip["twixie-multi-bundle-report.json"]);
});
