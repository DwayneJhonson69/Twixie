import { Download, Link2, Package, ScanSearch, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AssetRecord, BundleMetadata } from "@/types";

interface ObjectInspectorProps {
  asset: AssetRecord | null;
  bundle: BundleMetadata | null;
  isUltra: boolean;
  formatBytes: (value: number) => string;
  onSelectDependency: (serializedFile: string, pathId: string | number | bigint) => void;
  onExportAsset: (asset: AssetRecord) => void;
  onExportSpinePackage: (asset: AssetRecord) => void;
  onOpenProPlans: () => void;
  mobileActive: boolean;
}

function KeyValueList({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl className="inspector-kv">
      {rows.map(([key, value]) => (
        <div className="inspector-kv-row" key={key}>
          <dt>{key}</dt>
          <dd title={value}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ObjectInspector({
  asset,
  bundle,
  isUltra,
  formatBytes,
  onSelectDependency,
  onExportAsset,
  onExportSpinePackage,
  onOpenProPlans,
  mobileActive,
}: ObjectInspectorProps) {
  const isSpineSkeleton = Boolean(asset?.extracted && asset.previewData?.kind === "spine-skeleton");
  return (
    <aside
      id="inspector-pane"
      className="workspace-pane inspector-pane"
      data-mobile-active={mobileActive}
      aria-label="Object Inspector"
    >
      <div className="pane-heading">
        <div>
          <h2>Inspector</h2>
          <p>Object details and references</p>
        </div>
        {asset && <Badge variant={asset.extracted ? "secondary" : "outline"}>{asset.extracted ? "Extracted" : "Metadata only"}</Badge>}
      </div>
      <div className="inspector-scroll">
        {!bundle ? (
          <div className="pane-empty">
            <ScanSearch aria-hidden="true" size={20} />
            <p>Load a bundle to inspect its objects.</p>
          </div>
        ) : !asset ? (
          <div className="pane-empty">
            <ScanSearch aria-hidden="true" size={20} />
            <p>Select an object from the browser to inspect its properties and dependencies.</p>
          </div>
        ) : (
          <>
            <section className="inspector-block">
              <h3 className="inspector-asset-title">{asset.name}</h3>
              <KeyValueList
                rows={[
                  ["Type", `${asset.className} (${asset.classId})`],
                  ["Object PathID", String(asset.pathId)],
                  ["Serialized file", asset.serializedFile],
                  ["Byte size", formatBytes(asset.byteSize)],
                  ["Byte offset", `0x${asset.byteOffset.toString(16)}`],
                  ...(asset.previewData.width && asset.previewData.height
                    ? [["Dimensions", `${asset.previewData.width} × ${asset.previewData.height}`] as [string, string]]
                    : []),
                ]}
              />
              {asset.extracted && asset.exportBytes && (
                <div className="inspector-export-actions">
                  <Button className="inspector-export" size="sm" onClick={() => onExportAsset(asset)}>
                    <Download aria-hidden="true" />
                    Export .{asset.extension || "bin"}
                  </Button>
                  {isSpineSkeleton && (
                    isUltra ? (
                      <Button
                        className="inspector-export"
                        variant="outline"
                        size="sm"
                        onClick={() => onExportSpinePackage(asset)}
                      >
                        <Package aria-hidden="true" />
                        Spine Package (.zip)
                      </Button>
                    ) : (
                      <Button
                        className="inspector-export ultra-upsell-btn"
                        variant="outline"
                        size="sm"
                        onClick={onOpenProPlans}
                      >
                        <Sparkles aria-hidden="true" />
                        Spine Package (Pro Ultra)
                      </Button>
                    )
                  )}
                </div>
              )}
            </section>

            {Object.keys(asset.metadata).length > 0 && (
              <section className="inspector-block">
                <h3>Metadata</h3>
                <KeyValueList
                  rows={Object.entries(asset.metadata).map(([key, value]) => [
                    key,
                    typeof value === "object" && value !== null
                      ? JSON.stringify(value)
                      : String(value),
                  ])}
                />
              </section>
            )}

            {asset.dependencies.length > 0 && (
              <section className="inspector-block">
                <h3 className="dependency-heading">
                  Dependencies
                  <Badge variant="outline">{asset.dependencies.length}</Badge>
                </h3>
                <ul className="dependency-list">
                  {asset.dependencies.map((dependency, index) => (
                    <li key={`${dependency.fileId}:${dependency.pathId}:${index}`}>
                      {dependency.fileId === 0 ? (
                        <button
                          type="button"
                          className="dependency-link"
                          onClick={() => onSelectDependency(asset.serializedFile, dependency.pathId)}
                        >
                          <Link2 aria-hidden="true" size={13} />
                          <span>{dependency.slot}: {dependency.resolvedName || "Object"} ({dependency.pathId})</span>
                        </button>
                      ) : (
                        <span className="dependency-external">
                          {dependency.slot}: Ext#{dependency.fileId} ({dependency.pathId})
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
