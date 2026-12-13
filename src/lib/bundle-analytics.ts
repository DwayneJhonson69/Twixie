import type { AssetRecord, ParsedBundle } from "../types";

export interface CategoryStat {
  category: string;
  count: number;
  extractedCount: number;
  totalBytes: number;
  percentOfAssets: number;
}

export interface BundleAnalysis {
  fileName: string;
  fileSize: number;
  totalObjects: number;
  extractedCount: number;
  metadataOnlyCount: number;
  totalAssetBytes: number;
  spineCount: number;
  categories: CategoryStat[];
  largestAssets: AssetRecord[];
}

export type DiffStatus = "added" | "removed" | "modified" | "unchanged";

export interface BundleDiffEntry {
  key: string;
  name: string;
  className: string;
  category: string;
  status: DiffStatus;
  baseAsset: AssetRecord | null;
  targetAsset: AssetRecord | null;
  sizeDelta: number;
  changes: string[];
}

export interface BundleDiffResult {
  baseName: string;
  targetName: string;
  summary: {
    added: number;
    removed: number;
    modified: number;
    unchanged: number;
    total: number;
  };
  entries: BundleDiffEntry[];
}

export function fnv1aHashBytes(bytes: Uint8Array): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function analyzeBundle(parsedBundle: ParsedBundle): BundleAnalysis {
  const assets = parsedBundle.assets;
  const byCategory = new Map<string, { count: number; extractedCount: number; totalBytes: number }>();
  let extractedCount = 0;
  let totalAssetBytes = 0;
  let spineCount = 0;

  for (const asset of assets) {
    const size = Math.max(0, Number(asset.byteSize) || 0);
    totalAssetBytes += size;
    if (asset.extracted) extractedCount += 1;
    if (asset.extracted && asset.previewData?.kind === "spine-skeleton") spineCount += 1;

    const bucket = byCategory.get(asset.category) ?? { count: 0, extractedCount: 0, totalBytes: 0 };
    bucket.count += 1;
    if (asset.extracted) bucket.extractedCount += 1;
    bucket.totalBytes += size;
    byCategory.set(asset.category, bucket);
  }

  const denominator = totalAssetBytes > 0 ? totalAssetBytes : 1;
  const categories: CategoryStat[] = [...byCategory.entries()]
    .map(([category, stat]) => ({
      category,
      count: stat.count,
      extractedCount: stat.extractedCount,
      totalBytes: stat.totalBytes,
      percentOfAssets: (stat.totalBytes / denominator) * 100,
    }))
    .sort((a, b) => b.totalBytes - a.totalBytes || b.count - a.count);

  const largestAssets = [...assets]
    .sort((a, b) => (b.byteSize || 0) - (a.byteSize || 0))
    .slice(0, 15);

  return {
    fileName: parsedBundle.bundle.fileName,
    fileSize: parsedBundle.bundle.fileSize,
    totalObjects: assets.length,
    extractedCount,
    metadataOnlyCount: assets.length - extractedCount,
    totalAssetBytes,
    spineCount,
    categories,
    largestAssets,
  };
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function buildBundleAuditCsv(parsedBundle: ParsedBundle): string {
  const header = [
    "Name",
    "ClassName",
    "ClassId",
    "Category",
    "SerializedFile",
    "PathID",
    "ByteSize",
    "Status",
    "Extension",
    "Dimensions",
    "Reason",
  ];
  const rows = [header.join(",")];

  for (const asset of parsedBundle.assets) {
    const dims =
      asset.previewData?.width && asset.previewData?.height
        ? `${asset.previewData.width}x${asset.previewData.height}`
        : "";
    rows.push(
      [
        asset.name,
        asset.className,
        asset.classId,
        asset.category,
        asset.serializedFile,
        asset.pathId,
        asset.byteSize,
        asset.extracted ? "extracted" : "metadata_only",
        asset.extension ?? "",
        dims,
        asset.reason ?? "",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  return rows.join("\r\n");
}

function buildIndexedAssetMap(assets: AssetRecord[]): Map<string, AssetRecord> {
  const seen = new Map<string, number>();
  const indexed = new Map<string, AssetRecord>();

  for (const asset of assets) {
    const baseKey = `${asset.className}::${asset.name}`;
    const count = (seen.get(baseKey) ?? 0) + 1;
    seen.set(baseKey, count);
    const key = count === 1 ? baseKey : `${baseKey}#${count}`;
    indexed.set(key, asset);
  }

  return indexed;
}

function formatByteDelta(delta: number): string {
  const sign = delta > 0 ? "+" : "-";
  const abs = Math.abs(delta);
  if (abs < 1024) return `${sign}${abs} B`;
  if (abs < 1024 * 1024) return `${sign}${(abs / 1024).toFixed(1)} KB`;
  return `${sign}${(abs / (1024 * 1024)).toFixed(2)} MB`;
}

export function diffBundles(baseBundle: ParsedBundle, targetBundle: ParsedBundle): BundleDiffResult {
  const baseMap = buildIndexedAssetMap(baseBundle.assets);
  const targetMap = buildIndexedAssetMap(targetBundle.assets);
  const allKeys = new Set<string>([...baseMap.keys(), ...targetMap.keys()]);

  const entries: BundleDiffEntry[] = [];
  let added = 0;
  let removed = 0;
  let modified = 0;
  let unchanged = 0;

  for (const key of allKeys) {
    const baseAsset = baseMap.get(key) ?? null;
    const targetAsset = targetMap.get(key) ?? null;

    if (!baseAsset && targetAsset) {
      added += 1;
      entries.push({
        key,
        name: targetAsset.name,
        className: targetAsset.className,
        category: targetAsset.category,
        status: "added",
        baseAsset: null,
        targetAsset,
        sizeDelta: targetAsset.byteSize,
        changes: ["New asset in target bundle"],
      });
      continue;
    }

    if (baseAsset && !targetAsset) {
      removed += 1;
      entries.push({
        key,
        name: baseAsset.name,
        className: baseAsset.className,
        category: baseAsset.category,
        status: "removed",
        baseAsset,
        targetAsset: null,
        sizeDelta: -baseAsset.byteSize,
        changes: ["Removed from target bundle"],
      });
      continue;
    }

    if (!baseAsset || !targetAsset) continue;

    const changes: string[] = [];
    const sizeDelta = targetAsset.byteSize - baseAsset.byteSize;
    if (sizeDelta !== 0) {
      changes.push(`Size ${formatByteDelta(sizeDelta)}`);
    }
    if (baseAsset.extracted !== targetAsset.extracted) {
      changes.push(`Status ${baseAsset.extracted ? "extracted" : "metadata"} → ${targetAsset.extracted ? "extracted" : "metadata"}`);
    }
    if ((baseAsset.extension ?? "") !== (targetAsset.extension ?? "")) {
      changes.push(`Format .${baseAsset.extension || "bin"} → .${targetAsset.extension || "bin"}`);
    }

    const baseW = Number(baseAsset.previewData?.width ?? 0);
    const baseH = Number(baseAsset.previewData?.height ?? 0);
    const targetW = Number(targetAsset.previewData?.width ?? 0);
    const targetH = Number(targetAsset.previewData?.height ?? 0);
    if ((baseW || baseH || targetW || targetH) && (baseW !== targetW || baseH !== targetH)) {
      changes.push(`Dimensions ${baseW}×${baseH} → ${targetW}×${targetH}`);
    }

    if (baseAsset.exportBytes && targetAsset.exportBytes) {
      if (
        baseAsset.exportBytes.byteLength !== targetAsset.exportBytes.byteLength ||
        fnv1aHashBytes(baseAsset.exportBytes) !== fnv1aHashBytes(targetAsset.exportBytes)
      ) {
        changes.push("Extracted payload bytes changed");
      }
    }

    const status: DiffStatus = changes.length > 0 ? "modified" : "unchanged";
    if (status === "modified") modified += 1;
    else unchanged += 1;

    entries.push({
      key,
      name: targetAsset.name,
      className: targetAsset.className,
      category: targetAsset.category,
      status,
      baseAsset,
      targetAsset,
      sizeDelta,
      changes,
    });
  }

  const order: Record<DiffStatus, number> = { added: 0, modified: 1, removed: 2, unchanged: 3 };
  entries.sort((a, b) => order[a.status] - order[b.status] || Math.abs(b.sizeDelta) - Math.abs(a.sizeDelta) || a.name.localeCompare(b.name));

  return {
    baseName: baseBundle.bundle.fileName,
    targetName: targetBundle.bundle.fileName,
    summary: {
      added,
      removed,
      modified,
      unchanged,
      total: entries.length,
    },
    entries,
  };
}
