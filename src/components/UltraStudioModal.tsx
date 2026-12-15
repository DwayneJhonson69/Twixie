import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  BarChart3,
  Crown,
  Download,
  FileSpreadsheet,
  GitCompareArrows,
  Lock,
  Search,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { config } from "@/lib/config";
import {
  analyzeBundle,
  buildBundleAuditCsv,
  diffBundles,
  type DiffStatus,
} from "@/lib/bundle-analytics";
import {
  downloadAssetsZip,
  sanitizeFilename,
  triggerBlobDownload,
} from "@/export/export-manager.js";
import {
  downloadBatchSpinePackagesZip,
  downloadMultiBundleZip,
} from "@/export/ultra-exporters.js";
import type { AuthState, ParsedBundle } from "@/types";

interface UltraStudioModalProps {
  open: boolean;
  auth: AuthState;
  bundles: ParsedBundle[];
  activeBundleIdx: number;
  formatBytes: (bytes: number) => string;
  onClose: () => void;
  onOpenProPlans: () => void;
  onOpenFiles: () => void;
  onJumpToAsset: (bundleIdx: number, assetId: string) => void;
  onNotify: (message: string, isError?: boolean) => void;
}

type StudioTab = "analytics" | "diff";

export function UltraStudioModal({
  open,
  auth,
  bundles,
  activeBundleIdx,
  formatBytes,
  onClose,
  onOpenProPlans,
  onOpenFiles,
  onJumpToAsset,
  onNotify,
}: UltraStudioModalProps) {
  const [tab, setTab] = useState<StudioTab>("analytics");
  const [baseIdx, setBaseIdx] = useState(0);
  const [targetIdx, setTargetIdx] = useState(1);
  const [diffFilter, setDiffFilter] = useState<"all" | DiffStatus>("all");
  const [diffQuery, setDiffQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (bundles.length >= 2) {
      if (baseIdx >= bundles.length) setBaseIdx(0);
      if (targetIdx >= bundles.length || targetIdx === baseIdx) {
        setTargetIdx(baseIdx === 0 ? 1 : 0);
      }
    }
  }, [bundles.length, baseIdx, targetIdx]);

  const activeBundle = bundles[activeBundleIdx] ?? bundles[0] ?? null;
  const analysis = useMemo(
    () => (activeBundle ? analyzeBundle(activeBundle) : null),
    [activeBundle],
  );

  const safeBaseIdx = Math.min(baseIdx, Math.max(0, bundles.length - 1));
  const safeTargetIdx = Math.min(targetIdx, Math.max(0, bundles.length - 1));
  const diffResult = useMemo(() => {
    if (bundles.length < 2 || safeBaseIdx === safeTargetIdx) return null;
    return diffBundles(bundles[safeBaseIdx], bundles[safeTargetIdx]);
  }, [bundles, safeBaseIdx, safeTargetIdx]);

  const filteredDiffEntries = useMemo(() => {
    if (!diffResult) return [];
    const q = diffQuery.trim().toLowerCase();
    return diffResult.entries.filter((entry) => {
      if (diffFilter !== "all" && entry.status !== diffFilter) return false;
      if (q && !`${entry.name} ${entry.className} ${entry.category}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [diffResult, diffFilter, diffQuery]);

  if (!open) return null;

  const isUltra = auth.isLoaded && auth.isSignedIn && auth.isUltra;

  const handleExportAuditCsv = () => {
    if (!activeBundle) return;
    try {
      const csv = buildBundleAuditCsv(activeBundle);
      const stem = sanitizeFilename(activeBundle.bundle.fileName.replace(/\.(unity3d|bundle|assets)$/i, ""));
      triggerBlobDownload(new TextEncoder().encode(csv), "text/csv; charset=utf-8", `${stem}_audit.csv`);
      onNotify(`Exported CSV audit for ${activeBundle.bundle.fileName}.`);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error), true);
    }
  };

  const handleExportAuditJson = () => {
    if (!activeBundle || !analysis) return;
    try {
      const stem = sanitizeFilename(activeBundle.bundle.fileName.replace(/\.(unity3d|bundle|assets)$/i, ""));
      const payload = {
        tool: "Twixie Pro Ultra",
        generatedAt: new Date().toISOString(),
        bundle: activeBundle.bundle,
        summary: {
          totalObjects: analysis.totalObjects,
          extractedCount: analysis.extractedCount,
          metadataOnlyCount: analysis.metadataOnlyCount,
          totalAssetBytes: analysis.totalAssetBytes,
          spineCount: analysis.spineCount,
        },
        categories: analysis.categories,
        largestAssets: analysis.largestAssets.map((a) => ({
          name: a.name,
          className: a.className,
          category: a.category,
          byteSize: a.byteSize,
          pathId: a.pathId,
          serializedFile: a.serializedFile,
        })),
      };
      triggerBlobDownload(
        new TextEncoder().encode(JSON.stringify(payload, null, 2)),
        "application/json; charset=utf-8",
        `${stem}_analytics.json`,
      );
      onNotify(`Exported analytics JSON for ${activeBundle.bundle.fileName}.`);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error), true);
    }
  };

  const handleBatchSpineExport = () => {
    if (!activeBundle) return;
    try {
      downloadBatchSpinePackagesZip(activeBundle);
      onNotify(`Exported all Spine packages for ${activeBundle.bundle.fileName}.`);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error), true);
    }
  };

  const handleMultiBundleExport = () => {
    try {
      downloadMultiBundleZip(bundles, true);
      onNotify(`Exported unified ZIP across ${bundles.length} bundles.`);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error), true);
    }
  };

  const handleExportDiffJson = () => {
    if (!diffResult) return;
    const payload = {
      tool: "Twixie Pro Ultra",
      generatedAt: new Date().toISOString(),
      baseBundle: diffResult.baseName,
      targetBundle: diffResult.targetName,
      summary: diffResult.summary,
      entries: diffResult.entries.map((entry) => ({
        status: entry.status,
        name: entry.name,
        className: entry.className,
        category: entry.category,
        sizeDelta: entry.sizeDelta,
        changes: entry.changes,
        basePathId: entry.baseAsset?.pathId ?? null,
        targetPathId: entry.targetAsset?.pathId ?? null,
      })),
    };
    const stemA = sanitizeFilename(diffResult.baseName.replace(/\.(unity3d|bundle|assets)$/i, ""));
    const stemB = sanitizeFilename(diffResult.targetName.replace(/\.(unity3d|bundle|assets)$/i, ""));
    triggerBlobDownload(
      new TextEncoder().encode(JSON.stringify(payload, null, 2)),
      "application/json; charset=utf-8",
      `diff_${stemA}_vs_${stemB}.json`,
    );
    onNotify("Exported bundle diff JSON report.");
  };

  const handleExportChangedZip = () => {
    if (!diffResult) return;
    const targetBundle = bundles[safeTargetIdx];
    const changedTargets = diffResult.entries
      .filter((entry) => (entry.status === "added" || entry.status === "modified") && entry.targetAsset?.extracted)
      .map((entry) => entry.targetAsset!);
    if (changedTargets.length === 0) {
      onNotify("No extractable Added or Modified assets to export.", true);
      return;
    }
    const stemB = sanitizeFilename(targetBundle.bundle.fileName.replace(/\.(unity3d|bundle|assets)$/i, ""));
    try {
      downloadAssetsZip(
        changedTargets,
        { bundles: [targetBundle.bundle], assets: targetBundle.assets },
        `${stemB}_changed_assets.zip`,
        true,
      );
      onNotify(`Exported ${changedTargets.length} Added/Modified assets.`);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error), true);
    }
  };

  return (
    <div
      className="terms-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="ultra-studio-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ultra-studio-title"
      >
        <div className="terms-dialog-header">
          <div className="ultra-studio-title-group">
            <Badge variant="secondary" className="ultra-account-badge">
              <Sparkles aria-hidden="true" size={12} />
              Pro Ultra
            </Badge>
            <h2 id="ultra-studio-title">Ultra Studio Tools</h2>
          </div>
          <Button variant="ghost" size="icon-sm" aria-label="Close Ultra Studio" onClick={onClose}>
            <X aria-hidden="true" />
          </Button>
        </div>

        {!isUltra ? (
          <div className="ultra-locked-body">
            <div className="ultra-locked-hero">
              <div className="state-icon ultra-locked-icon">
                <Lock aria-hidden="true" size={20} />
              </div>
              <h3>
                Unlock Ultra Studio (<s className="price-original-inline">$30</s> {config.proUltraPriceLabel})
              </h3>
              <p>
                Analyze bundle storage breakdowns, diff two Unity AssetBundles across patches, batch export complete
                Spine packages, and export unified multi-bundle ZIP archives locally in your browser.
              </p>
            </div>

            {analysis && (
              <div className="ultra-kpi-grid is-preview">
                <div className="ultra-kpi-card">
                  <span>Active Bundle</span>
                  <strong title={analysis.fileName}>{analysis.fileName}</strong>
                </div>
                <div className="ultra-kpi-card">
                  <span>Objects Detected</span>
                  <strong>{analysis.totalObjects.toLocaleString()}</strong>
                </div>
                <div className="ultra-kpi-card">
                  <span>Spine Skeletons</span>
                  <strong>{analysis.spineCount}</strong>
                </div>
                <div className="ultra-kpi-card">
                  <span>Loaded Bundles</span>
                  <strong>{bundles.length}</strong>
                </div>
              </div>
            )}

            <div className="ultra-locked-actions">
              <Button
                className="ultra-cta-btn"
                onClick={() => {
                  onClose();
                  onOpenProPlans();
                }}
              >
                <Sparkles aria-hidden="true" />
                View Pro Ultra Plans ({config.proUltraPriceLabel})
              </Button>
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        ) : (
          <div className="ultra-studio-body">
            <div className="ultra-studio-tabs-row">
              <Tabs value={tab} onValueChange={(v) => setTab(v as StudioTab)}>
                <TabsList>
                  <TabsTrigger value="analytics">
                    <BarChart3 aria-hidden="true" size={14} />
                    Bundle Analytics &amp; Batch Export
                  </TabsTrigger>
                  <TabsTrigger value="diff">
                    <GitCompareArrows aria-hidden="true" size={14} />
                    Multi-Bundle Diff ({bundles.length})
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            {tab === "analytics" ? (
              !analysis || !activeBundle ? (
                <div className="pane-empty">
                  <p>Open a Unity AssetBundle to inspect its storage breakdown and run batch exports.</p>
                </div>
              ) : (
                <div className="ultra-studio-scroll">
                  <div className="ultra-kpi-grid">
                    <div className="ultra-kpi-card">
                      <span>Objects</span>
                      <strong>{analysis.totalObjects.toLocaleString()}</strong>
                    </div>
                    <div className="ultra-kpi-card">
                      <span>Extractable</span>
                      <strong>
                        {analysis.extractedCount.toLocaleString()} (
                        {analysis.totalObjects > 0
                          ? Math.round((analysis.extractedCount / analysis.totalObjects) * 100)
                          : 0}
                        %)
                      </strong>
                    </div>
                    <div className="ultra-kpi-card">
                      <span>Bundle File Size</span>
                      <strong>{formatBytes(analysis.fileSize)}</strong>
                    </div>
                    <div className="ultra-kpi-card">
                      <span>Spine Skeletons</span>
                      <strong>{analysis.spineCount}</strong>
                    </div>
                  </div>

                  <div className="ultra-action-bar">
                    <Button size="sm" variant="outline" onClick={handleExportAuditCsv}>
                      <FileSpreadsheet aria-hidden="true" />
                      Export Audit CSV
                    </Button>
                    <Button size="sm" variant="outline" onClick={handleExportAuditJson}>
                      <Download aria-hidden="true" />
                      Export Analytics JSON
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={analysis.spineCount === 0}
                      onClick={handleBatchSpineExport}
                    >
                      <Crown aria-hidden="true" />
                      Batch Spine Packages ({analysis.spineCount})
                    </Button>
                    <Button
                      size="sm"
                      variant="default"
                      disabled={bundles.length === 0}
                      onClick={handleMultiBundleExport}
                    >
                      <Archive aria-hidden="true" />
                      Export All Loaded Bundles ({bundles.length})
                    </Button>
                  </div>

                  <section className="ultra-section">
                    <h3>Storage Breakdown by Category</h3>
                    <div className="ultra-bars">
                      {analysis.categories.map((cat) => (
                        <div className="ultra-bar-row" key={cat.category}>
                          <div className="ultra-bar-meta">
                            <span>{cat.category}</span>
                            <span>
                              {cat.count.toLocaleString()} objs · {formatBytes(cat.totalBytes)} (
                              {cat.percentOfAssets.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="ultra-bar-track">
                            <div
                              className="ultra-bar-fill"
                              style={{ width: `${Math.max(2, Math.min(100, cat.percentOfAssets))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="ultra-section">
                    <h3>Largest Assets (click to inspect)</h3>
                    <div className="ultra-table-wrap">
                      <table className="asset-table">
                        <thead>
                          <tr>
                            <th scope="col">Asset Name</th>
                            <th scope="col">Type</th>
                            <th scope="col">Status</th>
                            <th scope="col" className="col-size">Size</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analysis.largestAssets.map((asset) => (
                            <tr key={asset.id} className="asset-row">
                              <td>
                                <button
                                  type="button"
                                  className="asset-name-btn"
                                  onClick={() => {
                                    onJumpToAsset(activeBundleIdx, asset.id);
                                    onClose();
                                  }}
                                >
                                  {asset.name}
                                </button>
                              </td>
                              <td><Badge variant="outline" className="type-pill">{asset.className}</Badge></td>
                              <td>{asset.extracted ? "Extracted" : "Metadata"}</td>
                              <td className="col-size">{formatBytes(asset.byteSize)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>
              )
            ) : (
              <div className="ultra-studio-scroll">
                {bundles.length < 2 ? (
                  <div className="ultra-diff-empty">
                    <GitCompareArrows aria-hidden="true" size={26} />
                    <h3>Load a second bundle to compare</h3>
                    <p>
                      Open two versions of a Unity AssetBundle to detect added, removed, and modified textures,
                      meshes, audio clips, and Spine skeletons.
                    </p>
                    <Button size="sm" onClick={onOpenFiles}>
                      <Upload aria-hidden="true" />
                      Open another bundle
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="ultra-diff-controls">
                      <div className="ultra-diff-picker">
                        <label>Base bundle (A)</label>
                        <Select value={String(safeBaseIdx)} onValueChange={(v) => setBaseIdx(Number(v))}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {bundles.map((b, i) => (
                              <SelectItem key={`base:${b.bundle.fileName}:${i}`} value={String(i)}>
                                {b.bundle.fileName} ({b.assets.length})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="ultra-diff-picker">
                        <label>Target bundle (B)</label>
                        <Select value={String(safeTargetIdx)} onValueChange={(v) => setTargetIdx(Number(v))}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {bundles.map((b, i) => (
                              <SelectItem key={`target:${b.bundle.fileName}:${i}`} value={String(i)}>
                                {b.bundle.fileName} ({b.assets.length})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {!diffResult ? (
                      <p className="pro-gate-note">Choose two different loaded bundles to compute their diff.</p>
                    ) : (
                      <>
                        <div className="ultra-diff-summary">
                          <button
                            type="button"
                            className={`diff-pill ${diffFilter === "all" ? "is-active" : ""}`}
                            onClick={() => setDiffFilter("all")}
                          >
                            All ({diffResult.summary.total})
                          </button>
                          <button
                            type="button"
                            className={`diff-pill is-added ${diffFilter === "added" ? "is-active" : ""}`}
                            onClick={() => setDiffFilter("added")}
                          >
                            Added ({diffResult.summary.added})
                          </button>
                          <button
                            type="button"
                            className={`diff-pill is-modified ${diffFilter === "modified" ? "is-active" : ""}`}
                            onClick={() => setDiffFilter("modified")}
                          >
                            Modified ({diffResult.summary.modified})
                          </button>
                          <button
                            type="button"
                            className={`diff-pill is-removed ${diffFilter === "removed" ? "is-active" : ""}`}
                            onClick={() => setDiffFilter("removed")}
                          >
                            Removed ({diffResult.summary.removed})
                          </button>
                          <button
                            type="button"
                            className={`diff-pill ${diffFilter === "unchanged" ? "is-active" : ""}`}
                            onClick={() => setDiffFilter("unchanged")}
                          >
                            Unchanged ({diffResult.summary.unchanged})
                          </button>
                        </div>

                        <div className="ultra-diff-toolbar">
                          <label className="search-field">
                            <Search aria-hidden="true" size={14} />
                            <Input
                              type="search"
                              placeholder="Filter diff results..."
                              value={diffQuery}
                              onChange={(e) => setDiffQuery(e.currentTarget.value)}
                            />
                          </label>
                          <div className="ultra-action-bar">
                            <Button size="sm" variant="outline" onClick={handleExportDiffJson}>
                              <Download aria-hidden="true" />
                              Diff JSON
                            </Button>
                            <Button size="sm" onClick={handleExportChangedZip}>
                              <Archive aria-hidden="true" />
                              Export Changed ZIP
                            </Button>
                          </div>
                        </div>

                        <div className="ultra-table-wrap">
                          <table className="asset-table">
                            <thead>
                              <tr>
                                <th scope="col" style={{ width: "88px" }}>Status</th>
                                <th scope="col">Asset</th>
                                <th scope="col" style={{ width: "115px" }}>Type</th>
                                <th scope="col">Changes</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filteredDiffEntries.slice(0, 250).map((entry) => (
                                <tr key={entry.key} className="asset-row">
                                  <td>
                                    <span className={`diff-status-tag is-${entry.status}`}>{entry.status}</span>
                                  </td>
                                  <td>
                                    {entry.targetAsset ? (
                                      <button
                                        type="button"
                                        className="asset-name-btn"
                                        onClick={() => {
                                          onJumpToAsset(safeTargetIdx, entry.targetAsset!.id);
                                          onClose();
                                        }}
                                      >
                                        {entry.name}
                                      </button>
                                    ) : (
                                      <span title={entry.name}>{entry.name}</span>
                                    )}
                                  </td>
                                  <td><Badge variant="outline" className="type-pill">{entry.className}</Badge></td>
                                  <td title={entry.changes.join("; ")}>
                                    {entry.changes.length > 0 ? entry.changes.join(" · ") : "Identical"}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
