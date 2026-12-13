import type { RefObject } from "react";
import {
  AlertCircle,
  Archive,
  Ban,
  Check,
  Crown,
  Download,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { AuthControls } from "@/components/AuthControls";
import type { AppState, AuthState, ParsedBundle } from "@/types";

interface AppHeaderProps {
  state: AppState;
  activeBundle: ParsedBundle | null;
  auth: AuthState;
  authError: string | null;
  selectedCount: number;
  exportableCount: number;
  includeReport: boolean;
  announcement: string;
  announcementIsError: boolean;
  proPageOpen: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onOpen: () => void;
  onFilesSelected: (files: FileList) => void;
  onCancel: () => void;
  onClear: () => void;
  onSelectBundle: (index: number) => void;
  onExportSelected: () => void;
  onExportAll: () => void;
  onIncludeReportChange: (include: boolean) => void;
  onToggleProPage: () => void;
  onOpenProPage: () => void;
  onOpenUltraStudio: () => void;
}

export function AppHeader({
  state,
  activeBundle,
  auth,
  authError,
  selectedCount,
  exportableCount,
  includeReport,
  announcement,
  announcementIsError,
  proPageOpen,
  fileInputRef,
  onOpen,
  onFilesSelected,
  onCancel,
  onClear,
  onSelectBundle,
  onExportSelected,
  onExportAll,
  onIncludeReportChange,
  onToggleProPage,
  onOpenProPage,
  onOpenUltraStudio,
}: AppHeaderProps) {
  const status = state.loading.active
    ? { label: "Loading", className: "status-loading" }
    : state.error
      ? { label: "Error", className: "status-error" }
      : activeBundle
        ? { label: "Ready", className: "status-ready" }
        : { label: "Idle", className: "status-idle" };

  return (
    <header className="app-header">
      <div className="brand-group" aria-label="Twixie">
        <button
          type="button"
          className="brand-home-btn"
          onClick={() => {
            if (proPageOpen) onToggleProPage();
          }}
          aria-label="Twixie workspace"
        >
          <img
            src={`${import.meta.env.BASE_URL}Glossy%20Twixie%20Cube%20Mascot%20Logo.png`}
            alt="Twixie"
            className="brand-logo"
            width="148"
            height="42"
          />
        </button>
        <span className="brand-sub">Unity AssetBundle Studio</span>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        className="sr-only"
        multiple
        accept=".unity3d,.bundle,.assets"
        aria-label="Choose Unity AssetBundle files"
        onChange={(event) => {
          if (event.currentTarget.files?.length) onFilesSelected(event.currentTarget.files);
          event.currentTarget.value = "";
        }}
      />

      <div className="header-bundle-meta">
        {state.bundles.length > 1 ? (
          <Select
            value={String(state.activeBundleIdx)}
            onValueChange={(value) => onSelectBundle(Number(value))}
            disabled={state.loading.active}
          >
            <SelectTrigger className="bundle-select" aria-label="Switch loaded bundle">
              <SelectValue placeholder="Select bundle" />
            </SelectTrigger>
            <SelectContent>
              {state.bundles.map((bundle, index) => (
                <SelectItem key={`${bundle.bundle.fileName}:${index}`} value={String(index)}>
                  {bundle.bundle.fileName} ({bundle.assets.length})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="bundle-name-pill" title={activeBundle?.bundle.fileName || undefined}>
            {activeBundle?.bundle.fileName || "No bundle loaded"}
          </span>
        )}
        <Badge className={`status-badge ${status.className}`} variant="outline">
          {status.label}
        </Badge>
      </div>

      <div className="header-actions">
        {state.loading.active ? (
          <Button variant="outline" size="sm" onClick={onCancel}>
            <Ban aria-hidden="true" />
            Cancel
          </Button>
        ) : (
          <Button size="sm" onClick={onOpen}>
            <Upload aria-hidden="true" />
            Open bundle
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          disabled={selectedCount === 0 || !activeBundle}
          onClick={onExportSelected}
        >
          <Download aria-hidden="true" />
          Selected ({selectedCount})
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={exportableCount === 0 || !activeBundle}
          onClick={onExportAll}
        >
          <Archive aria-hidden="true" />
          Export ZIP
        </Button>
        {activeBundle && (
          <Button
            variant="outline"
            size="sm"
            className="ultra-studio-trigger"
            onClick={onOpenUltraStudio}
            title="Bundle Analytics, Multi-Bundle Diff & Batch Exports (Pro Ultra)"
          >
            <Sparkles aria-hidden="true" />
            Ultra Studio
          </Button>
        )}
        <label className="report-toggle" htmlFor="include-report">
          <Checkbox
            id="include-report"
            checked={includeReport}
            onCheckedChange={(checked) => onIncludeReportChange(checked === true)}
          />
          <span>Report</span>
        </label>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Clear workspace"
          title="Clear workspace"
          disabled={!activeBundle && !state.error}
          onClick={onClear}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </div>

      <div className="header-account">
        {!auth.isPaid ? (
          <Button
            size="sm"
            variant={proPageOpen ? "default" : "secondary"}
            className="header-pro-btn"
            aria-current={proPageOpen ? "page" : undefined}
            onClick={onToggleProPage}
          >
            <Crown aria-hidden="true" />
            Pro
          </Button>
        ) : !auth.isUltra ? (
          <Button
            size="sm"
            variant={proPageOpen ? "default" : "outline"}
            className="header-ultra-btn"
            aria-current={proPageOpen ? "page" : undefined}
            onClick={onToggleProPage}
          >
            <Sparkles aria-hidden="true" />
            Go Ultra
          </Button>
        ) : null}
        <AuthControls error={authError} onOpenProPlans={onOpenProPage} />
      </div>

      <div className="header-announcement" data-error={announcementIsError ? "true" : undefined}>
        {announcement && (
          <>
            {announcementIsError
              ? <AlertCircle aria-hidden="true" size={14} />
              : <Check aria-hidden="true" size={14} />}
            <span>{announcement}</span>
          </>
        )}
      </div>
    </header>
  );
}
