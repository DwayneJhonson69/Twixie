/**
 * Pro Ultra exporters: Spine package bundling, batch Spine export,
 * sprite sheet archive export, and multi-bundle unified ZIP export.
 */

import { zipSync } from "../../vendor/fflate.js";
import {
  detectSpineVersion,
  findSpineCompanions,
  rescaleAtlasTextForTextures,
} from "../parsers/spine-utils.js";
import {
  buildExtractionReport,
  getAssetExportFilename,
  sanitizeFilename,
  triggerBlobDownload,
} from "./export-manager.js";

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8");

function addSpinePackageEntries(files, prefix, skeleton, allAssets) {
  if (!skeleton?.extracted || !(skeleton.exportBytes instanceof Uint8Array)) {
    throw new Error("Selected Spine skeleton does not have extractable binary bytes.");
  }

  const version = detectSpineVersion(skeleton.exportBytes);
  const { atlas, textures } = findSpineCompanions(skeleton, allAssets);
  if (!(atlas?.exportBytes instanceof Uint8Array)) {
    throw new Error("Companion Spine .atlas file has no extractable data.");
  }

  const skelFilename = getAssetExportFilename(skeleton);
  const atlasFilename = getAssetExportFilename(atlas);
  const rawAtlasText = utf8Decoder.decode(atlas.exportBytes);
  const rescaledAtlasText = version === "3.8"
    ? rescaleAtlasTextForTextures(rawAtlasText, textures)
    : rawAtlasText;

  files[`${prefix}${skelFilename}`] = skeleton.exportBytes;
  files[`${prefix}${atlasFilename}`] = version === "3.8"
    ? utf8Encoder.encode(rescaledAtlasText)
    : atlas.exportBytes;

  if (version === "3.8" && rescaledAtlasText !== rawAtlasText) {
    files[`${prefix}original_${atlasFilename}`] = atlas.exportBytes;
  }

  const exportedPages = [];
  for (const [pageName, texture] of textures.entries()) {
    if (!(texture?.exportBytes instanceof Uint8Array)) continue;
    const cleanPage = sanitizeFilename(pageName);
    files[`${prefix}${cleanPage}`] = texture.exportBytes;
    exportedPages.push({
      atlasPageName: pageName,
      exportedFile: cleanPage,
      sourceTexture: texture.name,
      width: texture.previewData?.width ?? null,
      height: texture.previewData?.height ?? null,
    });
  }

  const manifest = {
    tool: "Twixie Pro Ultra",
    exportedAt: new Date().toISOString(),
    spineVersion: version || "unknown",
    skeletonFile: skelFilename,
    atlasFile: atlasFilename,
    rescaledAtlasForUnityMaxSize: version === "3.8" && rescaledAtlasText !== rawAtlasText,
    serializedFile: skeleton.serializedFile,
    pathId: skeleton.pathId,
    texturePages: exportedPages,
  };
  files[`${prefix}spine-manifest.json`] = utf8Encoder.encode(JSON.stringify(manifest, null, 2));
  return manifest;
}

/**
 * Packages a single Spine skeleton + its companion .atlas + all texture pages + manifest into a ZIP.
 */
export function buildSpinePackageZipBytes(skeleton, allAssets) {
  const files = {};
  addSpinePackageEntries(files, "", skeleton, allAssets);
  return zipSync(files, { level: 6 });
}

export function downloadSpinePackageZip(skeleton, allAssets) {
  const zipBytes = buildSpinePackageZipBytes(skeleton, allAssets);
  const stem = sanitizeFilename(String(skeleton.name || "spine").replace(/\.(skel|bytes|json)$/i, ""));
  triggerBlobDownload(zipBytes, "application/zip", `${stem}_spine_package.zip`);
  return zipBytes;
}

/**
 * Packages all Spine skeletons in a parsed bundle into organized folders inside one ZIP.
 */
export function buildBatchSpinePackagesZipBytes(parsedBundle) {
  const skeletons = (parsedBundle?.assets ?? []).filter(
    (asset) => asset.extracted && asset.previewData?.kind === "spine-skeleton",
  );
  if (skeletons.length === 0) {
    throw new Error("No Spine skeletons were found in the active bundle.");
  }

  const files = {};
  const usedFolders = new Set();
  const report = {
    tool: "Twixie Pro Ultra",
    bundle: parsedBundle.bundle.fileName,
    generatedAt: new Date().toISOString(),
    succeeded: [],
    failed: [],
  };

  for (const skeleton of skeletons) {
    let folder = sanitizeFilename(String(skeleton.name || "spine").replace(/\.(skel|bytes|json)$/i, ""));
    if (usedFolders.has(folder.toLowerCase())) {
      folder = `${folder}_${skeleton.pathId}`;
    }
    usedFolders.add(folder.toLowerCase());

    try {
      const manifest = addSpinePackageEntries(files, `${folder}/`, skeleton, parsedBundle.assets);
      report.succeeded.push({ folder, skeleton: skeleton.name, spineVersion: manifest.spineVersion });
    } catch (err) {
      report.failed.push({
        skeleton: skeleton.name,
        pathId: skeleton.pathId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (report.succeeded.length === 0) {
    throw new Error(report.failed[0]?.error || "Could not package any Spine skeletons in this bundle.");
  }

  files["spine-batch-report.json"] = utf8Encoder.encode(JSON.stringify(report, null, 2));
  return zipSync(files, { level: 6 });
}

export function downloadBatchSpinePackagesZip(parsedBundle) {
  const zipBytes = buildBatchSpinePackagesZipBytes(parsedBundle);
  const stem = sanitizeFilename(
    parsedBundle.bundle.fileName.replace(/\.(unity3d|bundle|assets)$/i, ""),
  );
  triggerBlobDownload(zipBytes, "application/zip", `${stem}_all_spine_packages.zip`);
  return zipBytes;
}

/**
 * Packages a Spine sprite sheet PNG + JSON frame atlas into a ZIP archive.
 */
export function buildSpriteSheetZipBytes(stem, animationName, pngBytes, metadata) {
  const cleanStem = sanitizeFilename(`${stem}_${animationName || "animation"}`);
  const files = {
    [`${cleanStem}_spritesheet.png`]: pngBytes,
    [`${cleanStem}_spritesheet.json`]: utf8Encoder.encode(JSON.stringify(metadata, null, 2)),
  };
  return zipSync(files, { level: 6 });
}

export function downloadSpriteSheetZip(stem, animationName, pngBytes, metadata) {
  const zipBytes = buildSpriteSheetZipBytes(stem, animationName, pngBytes, metadata);
  const cleanStem = sanitizeFilename(`${stem}_${animationName || "animation"}`);
  triggerBlobDownload(zipBytes, "application/zip", `${cleanStem}_spritesheet.zip`);
  return zipBytes;
}

/**
 * Exports all loaded bundles into a single organized multi-bundle ZIP archive.
 */
export function buildMultiBundleZipBytes(parsedBundles, includeReport = true) {
  if (!Array.isArray(parsedBundles) || parsedBundles.length === 0) {
    throw new Error("No bundles are loaded to export.");
  }

  const files = {};
  const usedBundleFolders = new Set();
  const allBundlesMeta = [];
  const allAssets = [];
  const allExported = [];

  for (const parsed of parsedBundles) {
    let bundleFolder = sanitizeFilename(
      parsed.bundle.fileName.replace(/\.(unity3d|bundle|assets)$/i, ""),
    );
    if (usedBundleFolders.has(bundleFolder.toLowerCase())) {
      bundleFolder = `${bundleFolder}_${usedBundleFolders.size + 1}`;
    }
    usedBundleFolders.add(bundleFolder.toLowerCase());

    allBundlesMeta.push(parsed.bundle);
    const usedPaths = new Set();

    for (const asset of parsed.assets) {
      allAssets.push(asset);
      if (!asset.extracted || !(asset.exportBytes instanceof Uint8Array)) continue;

      const categoryFolder = sanitizeFilename(asset.category || "Other");
      const rawName = getAssetExportFilename(asset);
      let candidate = `${bundleFolder}/${categoryFolder}/${rawName}`;
      if (usedPaths.has(candidate.toLowerCase())) {
        const dot = rawName.lastIndexOf(".");
        const stem = dot > 0 ? rawName.slice(0, dot) : rawName;
        const ext = dot > 0 ? rawName.slice(dot) : "";
        candidate = `${bundleFolder}/${categoryFolder}/${stem}_${asset.pathId}${ext}`;
      }
      usedPaths.add(candidate.toLowerCase());
      files[candidate] = asset.exportBytes;
      allExported.push(asset);
    }
  }

  if (includeReport) {
    const report = buildExtractionReport({ bundles: allBundlesMeta, assets: allAssets }, allExported);
    files["twixie-multi-bundle-report.json"] = utf8Encoder.encode(JSON.stringify(report, null, 2));
  }

  if (Object.keys(files).length === 0) {
    throw new Error("No extractable assets were found across the loaded bundles.");
  }

  return zipSync(files, { level: 6 });
}

export function downloadMultiBundleZip(parsedBundles, includeReport = true) {
  const zipBytes = buildMultiBundleZipBytes(parsedBundles, includeReport);
  triggerBlobDownload(zipBytes, "application/zip", `twixie_workspace_${parsedBundles.length}_bundles.zip`);
  return zipBytes;
}
