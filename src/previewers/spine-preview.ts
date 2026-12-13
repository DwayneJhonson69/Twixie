import spine38CssUrl from "../../vendor/spine/3.8/spine-player.css?url";
import spine38RuntimeUrl from "../../vendor/spine/3.8/spine-player.js?url";
import {
  detectSpineVersion,
  findSpineCompanions,
  recomputeScaledAtlasMeshes,
  rescaleAtlasTextForTextures,
} from "../parsers/spine-utils.js";
import { sanitizeFilename, triggerBlobDownload } from "../export/export-manager.js";
import {
  downloadSpinePackageZip,
  downloadSpriteSheetZip,
} from "../export/ultra-exporters.js";
import type { AssetRecord } from "../types";

export { detectSpineVersion, findSpineCompanions };

type SpineRuntimeVersion = "3.8" | "4.0" | "4.1" | "4.2";

export interface SpinePreviewOptions {
  isUltra?: boolean;
  onOpenProPlans?: () => void;
  onNotify?: (message: string, isError?: boolean) => void;
}

interface SpineColorLike {
  r: number;
  g: number;
  b: number;
  a: number;
  setFromString?: (hex: string) => void;
}

interface SpineTrackEntryLike {
  animation?: { name?: string; duration?: number } | null;
  trackTime?: number;
}

interface SpineAnimationStateLike {
  getCurrent?: (trackIndex: number) => SpineTrackEntryLike | null;
  tracks?: Array<SpineTrackEntryLike | null>;
  apply?: (skeleton: unknown) => unknown;
}

interface SpineSkeletonLike {
  data?: {
    animations?: Array<{ name?: string; duration?: number }>;
  };
  updateWorldTransform?: (...args: unknown[]) => void;
}

interface SpinePlayerInstance {
  dispose?: () => void;
  stopRendering?: () => void;
  play?: () => void;
  pause?: () => void;
  paused?: boolean;
  canvas?: HTMLCanvasElement | null;
  bg?: SpineColorLike | null;
  sceneRenderer?: { dispose?: () => void } | null;
  assetManager?: { dispose?: () => void } | null;
  skeleton?: unknown;
  animationState?: unknown;
}

interface SpinePlayerConfig {
  skelUrl?: string;
  binaryUrl?: string;
  atlasUrl: string;
  rawDataURIs: Record<string, string>;
  showControls: boolean;
  premultipliedAlpha: boolean;
  alpha: boolean;
  backgroundColor: string;
  preserveDrawingBuffer: boolean;
  success?: (player: unknown) => void;
  error?: (player: unknown, message: string) => void;
}

interface SpinePlayerConstructor {
  new (parent: HTMLElement, config: SpinePlayerConfig): SpinePlayerInstance;
}

interface Spine38Namespace {
  SpinePlayer?: SpinePlayerConstructor;
}

declare global {
  interface Window {
    spine?: Spine38Namespace;
  }
}

const BACKDROP_PRESETS: Record<string, { label: string; hex: string; rgba: [number, number, number, number]; transparent?: boolean }> = {
  studio: { label: "Dark Studio", hex: "#15151cff", rgba: [0x15 / 255, 0x15 / 255, 0x1c / 255, 1] },
  transparent: { label: "Transparent", hex: "#00000000", rgba: [0, 0, 0, 0], transparent: true },
  chromaGreen: { label: "Chroma Green", hex: "#00ff00ff", rgba: [0, 1, 0, 1] },
  chromaBlue: { label: "Chroma Blue", hex: "#0000ffff", rgba: [0, 0, 1, 1] },
  white: { label: "Studio White", hex: "#ffffffff", rgba: [1, 1, 1, 1] },
};

let spine38RuntimePromise: Promise<SpinePlayerConstructor> | null = null;

function applyPlayerBackdrop(
  player: SpinePlayerInstance | null,
  playerHost: HTMLElement,
  presetKey: string,
): void {
  const preset = BACKDROP_PRESETS[presetKey] ?? BACKDROP_PRESETS.studio;
  playerHost.classList.toggle("is-transparent-backdrop", Boolean(preset.transparent));

  if (!player?.bg) return;
  const [r, g, b, a] = preset.rgba;
  if (typeof player.bg.setFromString === "function") {
    try {
      player.bg.setFromString(preset.hex.slice(1));
      player.bg.a = a;
      return;
    } catch {
      // Fallback to direct RGBA channel assignment below.
    }
  }
  player.bg.r = r;
  player.bg.g = g;
  player.bg.b = b;
  player.bg.a = a;
}

function getCanvasElement(player: SpinePlayerInstance | null, playerHost: HTMLElement): HTMLCanvasElement | null {
  return player?.canvas ?? playerHost.querySelector("canvas");
}

function canvasToBlob(canvas: HTMLCanvasElement, mime = "image/png"): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode canvas frame to image."));
    }, mime);
  });
}

function selectWebmMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

function invokeDrawFrame(player: SpinePlayerInstance): boolean {
  const maybe = (player as Record<string, unknown>).drawFrame;
  if (typeof maybe === "function") {
    maybe.call(player, false);
    return true;
  }
  return false;
}

function waitAnimationFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export async function mountSpinePreview(
  host: HTMLElement,
  skeleton: AssetRecord,
  assets: AssetRecord[],
  signal: AbortSignal,
  options: SpinePreviewOptions = {},
): Promise<() => void> {
  const { isUltra = false, onOpenProPlans, onNotify } = options;
  const bytes = skeleton.exportBytes;
  if (!bytes) throw new Error("This Spine skeleton has no binary data to play.");

  const version = detectSpineVersion(bytes);
  if (!isSpineRuntimeVersion(version)) {
    throw new Error(
      `Spine data version ${version ?? "unknown"} is not supported. Supported versions are 3.8.x, 4.0.x, 4.1.x, and 4.2.x.`,
    );
  }

  const { atlas, textures } = findSpineCompanions(skeleton, assets);
  const atlasBytes = atlas.exportBytes;
  if (!atlasBytes) throw new Error("The Spine atlas has no extractable text data.");

  await ensureSpineStyles(version);
  const Player = await loadPlayer(version);
  if (signal.aborted) return () => {};

  const shell = document.createElement("div");
  shell.className = "spine-preview-shell";

  const toolbar = document.createElement("div");
  toolbar.className = "preview-toolbar spine-ultra-toolbar";
  const cleanStem = sanitizeFilename(skeleton.name.replace(/\.(skel|bytes|json)$/i, ""));

  if (isUltra) {
    toolbar.innerHTML = `
      <div class="preview-toolbar-group">
        <span class="pill">Spine ${escapeHtml(version)}</span>
        <span class="pill pill-ultra">Pro Ultra Studio</span>
        <label class="spine-backdrop-label">
          <span>Backdrop</span>
          <select class="spine-backdrop-select" data-action="backdrop" aria-label="Canvas backdrop">
            ${Object.entries(BACKDROP_PRESETS)
              .map(([key, preset]) => `<option value="${key}">${escapeHtml(preset.label)}</option>`)
              .join("")}
          </select>
        </label>
      </div>
      <div class="preview-toolbar-group">
        <button type="button" class="btn-sm" data-action="snapshot">PNG Frame</button>
        <button type="button" class="btn-sm" data-action="record">Record WebM</button>
        <button type="button" class="btn-sm" data-action="spritesheet">Sprite Sheet</button>
        <button type="button" class="btn-sm btn-primary" data-action="package">Export Spine ZIP</button>
      </div>
    `;
  } else {
    toolbar.innerHTML = `
      <div class="preview-toolbar-group">
        <span class="pill">Spine ${escapeHtml(version)}</span>
        <span class="pill">Pro Player</span>
      </div>
      <div class="preview-toolbar-group">
        <button type="button" class="btn-sm btn-ultra-upsell" data-action="upgrade-ultra">
          Pro Ultra: PNG / WebM / Sprite Sheet / Spine ZIP
        </button>
      </div>
    `;
  }

  const playerHost = document.createElement("div");
  playerHost.className = "spine-player-host";
  const errorMessage = document.createElement("p");
  errorMessage.className = "spine-preview-error";
  errorMessage.setAttribute("role", "alert");

  const objectUrls: string[] = [];
  let player: SpinePlayerInstance | null = null;
  let disposed = false;
  let activeRecorder: MediaRecorder | null = null;
  let activeStream: MediaStream | null = null;
  let recordTimerId: number | null = null;
  let recordStartedAt = 0;
  let exportingSheet = false;

  const createObjectUrl = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    objectUrls.push(url);
    return url;
  };
  const showError = (message: string) => {
    if (disposed || signal.aborted) return;
    errorMessage.textContent = `Unable to play Spine animation: ${message}`;
    if (!errorMessage.isConnected) shell.appendChild(errorMessage);
  };

  const stopRecordingCleanup = (recordBtn?: HTMLButtonElement | null) => {
    if (recordTimerId !== null) {
      window.clearInterval(recordTimerId);
      recordTimerId = null;
    }
    if (activeStream) {
      for (const track of activeStream.getTracks()) track.stop();
      activeStream = null;
    }
    activeRecorder = null;
    if (recordBtn) {
      recordBtn.classList.remove("active", "is-recording");
      recordBtn.textContent = "Record WebM";
    }
  };

  const rawAtlasText = new TextDecoder("utf-8").decode(atlasBytes);
  const atlasText = version === "3.8"
    ? rescaleAtlasTextForTextures(rawAtlasText, textures)
    : rawAtlasText;
  const effectiveAtlasBytes = version === "3.8"
    ? new TextEncoder().encode(atlasText)
    : atlasBytes;

  const skeletonUrl = createObjectUrl(new Blob([toArrayBufferView(bytes)], { type: "application/octet-stream" }));
  const atlasUrl = createObjectUrl(new Blob([toArrayBufferView(effectiveAtlasBytes)], { type: "text/plain" }));
  const slashIndex = atlasUrl.lastIndexOf("/");
  const atlasDir = slashIndex >= 0 ? atlasUrl.slice(0, slashIndex + 1) : "";
  const rawDataURIs: Record<string, string> = {};
  for (const [pageName, texture] of textures) {
    if (!texture.exportBytes) continue;
    const textureUrl = createObjectUrl(
      new Blob([toArrayBufferView(texture.exportBytes)], { type: texture.mimeType || "image/png" }),
    );
    rawDataURIs[pageName] = textureUrl;
    if (atlasDir) rawDataURIs[`${atlasDir}${pageName}`] = textureUrl;
  }

  playerHost.style.width = "100%";
  playerHost.style.height = "100%";
  shell.append(toolbar, playerHost);
  host.replaceChildren(shell);

  const backdropSelect = toolbar.querySelector<HTMLSelectElement>('select[data-action="backdrop"]');
  backdropSelect?.addEventListener("change", () => {
    applyPlayerBackdrop(player, playerHost, backdropSelect.value);
  });

  toolbar.addEventListener("click", async (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const btn = target.closest<HTMLButtonElement>("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === "upgrade-ultra") {
      onOpenProPlans?.();
      return;
    }

    if (action === "package") {
      try {
        downloadSpinePackageZip(skeleton, assets);
        onNotify?.(`Exported complete Spine package for ${skeleton.name}.`);
      } catch (error) {
        onNotify?.(error instanceof Error ? error.message : String(error), true);
      }
      return;
    }

    const canvas = getCanvasElement(player, playerHost);
    if (!canvas) {
      onNotify?.("Spine canvas is not ready yet.", true);
      return;
    }

    if (action === "snapshot") {
      try {
        const blob = await canvasToBlob(canvas, "image/png");
        const buf = new Uint8Array(await blob.arrayBuffer());
        triggerBlobDownload(buf, "image/png", `${cleanStem}_frame.png`);
        onNotify?.(`Captured PNG snapshot for ${skeleton.name}.`);
      } catch (error) {
        onNotify?.(`Snapshot failed: ${error instanceof Error ? error.message : String(error)}`, true);
      }
      return;
    }

    if (action === "record") {
      if (activeRecorder && activeRecorder.state === "recording") {
        activeRecorder.stop();
        return;
      }

      if (typeof canvas.captureStream !== "function" || typeof MediaRecorder === "undefined") {
        onNotify?.("WebM canvas recording is not supported in this browser.", true);
        return;
      }

      try {
        const mimeType = selectWebmMimeType();
        const stream = canvas.captureStream(60);
        activeStream = stream;
        const chunks: Blob[] = [];
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 })
          : new MediaRecorder(stream);
        activeRecorder = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.onerror = () => {
          stopRecordingCleanup(btn);
          onNotify?.("Recording failed while capturing Spine frames.", true);
        };
        recorder.onstop = async () => {
          stopRecordingCleanup(btn);
          if (disposed || chunks.length === 0) return;
          const videoBlob = new Blob(chunks, { type: mimeType || "video/webm" });
          const videoBytes = new Uint8Array(await videoBlob.arrayBuffer());
          triggerBlobDownload(videoBytes, "video/webm", `${cleanStem}_animation.webm`);
          onNotify?.(`Saved WebM animation recording for ${skeleton.name}.`);
        };

        recordStartedAt = Date.now();
        recorder.start(250);
        btn.classList.add("active", "is-recording");
        btn.textContent = "Stop (0.0s)";
        recordTimerId = window.setInterval(() => {
          const secs = ((Date.now() - recordStartedAt) / 1000).toFixed(1);
          btn.textContent = `Stop (${secs}s)`;
        }, 150);
      } catch (error) {
        stopRecordingCleanup(btn);
        onNotify?.(`Unable to start recording: ${error instanceof Error ? error.message : String(error)}`, true);
      }
      return;
    }

    if (action === "spritesheet") {
      if (exportingSheet) return;
      const runtimeSkeleton = (player?.skeleton ?? null) as SpineSkeletonLike | null;
      const runtimeAnimState = (player?.animationState ?? null) as SpineAnimationStateLike | null;
      if (!player || !runtimeSkeleton || !runtimeAnimState) {
        onNotify?.("Wait for the Spine skeleton to finish loading before exporting a sprite sheet.", true);
        return;
      }

      exportingSheet = true;
      const originalLabel = btn.textContent || "Sprite Sheet";
      btn.disabled = true;
      btn.textContent = "Rendering...";

      const wasPaused = Boolean(player.paused);
      try {
        const track = runtimeAnimState.getCurrent?.(0) ?? runtimeAnimState.tracks?.[0] ?? null;
        const animName = track?.animation?.name ?? runtimeSkeleton.data?.animations?.[0]?.name ?? "animation";
        const duration = Math.max(0.25, Number(track?.animation?.duration ?? 1));
        const fps = 24;
        const frameCount = Math.max(2, Math.min(48, Math.ceil(duration * fps)));
        const cols = Math.ceil(Math.sqrt(frameCount));
        const rows = Math.ceil(frameCount / cols);

        const maxCell = 384;
        const srcW = Math.max(1, canvas.width);
        const srcH = Math.max(1, canvas.height);
        const scale = Math.min(1, maxCell / Math.max(srcW, srcH));
        const cellW = Math.max(16, Math.round(srcW * scale));
        const cellH = Math.max(16, Math.round(srcH * scale));

        const sheetCanvas = document.createElement("canvas");
        sheetCanvas.width = cols * cellW;
        sheetCanvas.height = rows * cellH;
        const sheetCtx = sheetCanvas.getContext("2d");
        if (!sheetCtx) throw new Error("2D canvas context is unavailable for sprite sheet export.");

        const originalTrackTime = track?.trackTime ?? 0;
        player.pause?.();

        const frames: Array<{ index: number; time: number; x: number; y: number; w: number; h: number }> = [];
        for (let i = 0; i < frameCount; i += 1) {
          if (disposed || signal.aborted) return;
          const time = (duration * i) / frameCount;
          if (track) track.trackTime = time;
          runtimeAnimState.apply?.(runtimeSkeleton);
          try {
            runtimeSkeleton.updateWorldTransform?.(2);
          } catch {
            runtimeSkeleton.updateWorldTransform?.();
          }

          if (!invokeDrawFrame(player)) {
            await waitAnimationFrame();
          }

          const col = i % cols;
          const row = Math.floor(i / cols);
          const x = col * cellW;
          const y = row * cellH;
          sheetCtx.clearRect(x, y, cellW, cellH);
          sheetCtx.drawImage(canvas, 0, 0, srcW, srcH, x, y, cellW, cellH);
          frames.push({ index: i, time: Number(time.toFixed(4)), x, y, w: cellW, h: cellH });
        }

        if (track) track.trackTime = originalTrackTime;
        if (!wasPaused) player.play?.();

        const pngBlob = await canvasToBlob(sheetCanvas, "image/png");
        const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
        downloadSpriteSheetZip(cleanStem, animName, pngBytes, {
          tool: "Twixie Pro Ultra",
          skeleton: skeleton.name,
          spineVersion: version,
          animation: animName,
          duration: Number(duration.toFixed(4)),
          fps,
          frameCount,
          cellWidth: cellW,
          cellHeight: cellH,
          columns: cols,
          rows,
          sheetWidth: sheetCanvas.width,
          sheetHeight: sheetCanvas.height,
          frames,
        });
        onNotify?.(`Exported ${frameCount}-frame sprite sheet for "${animName}".`);
      } catch (error) {
        if (!wasPaused) player.play?.();
        onNotify?.(`Sprite sheet export failed: ${error instanceof Error ? error.message : String(error)}`, true);
      } finally {
        exportingSheet = false;
        btn.disabled = false;
        btn.textContent = originalLabel;
      }
    }
  });

  try {
    const config: SpinePlayerConfig = {
      ...(version === "3.8" ? { skelUrl: skeletonUrl } : { binaryUrl: skeletonUrl }),
      atlasUrl,
      rawDataURIs,
      showControls: true,
      premultipliedAlpha: /(?:^|\n)\s*pma:\s*true\b/i.test(atlasText),
      alpha: true,
      backgroundColor: "#15151c",
      preserveDrawingBuffer: isUltra,
      success: (instance: unknown) => {
        if (disposed || signal.aborted) return;
        if (hasSkeletonData(instance)) {
          recomputeScaledAtlasMeshes(instance.skeleton.data);
        }
        if (backdropSelect) {
          applyPlayerBackdrop(player, playerHost, backdropSelect.value);
        }
      },
      error: (_instance: unknown, message: string) => showError(message),
    };
    player = new Player(playerHost, config);
  } catch (error) {
    for (const url of objectUrls) URL.revokeObjectURL(url);
    throw error;
  }

  return () => {
    disposed = true;
    if (activeRecorder && activeRecorder.state === "recording") {
      try {
        activeRecorder.stop();
      } catch {
        // Ignore recorder stop errors during unmount.
      }
    }
    stopRecordingCleanup();
    const canvas = playerHost.querySelector("canvas");
    player?.stopRendering?.();
    if (player?.dispose) {
      player.dispose();
    } else if (player) {
      player.sceneRenderer?.dispose?.();
      player.assetManager?.dispose?.();
    }
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    player = null;
    for (const url of objectUrls) URL.revokeObjectURL(url);
    playerHost.replaceChildren();
    errorMessage.remove();
  };
}

function escapeHtml(value: string): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function hasSkeletonData(value: unknown): value is { skeleton: { data: unknown } } {
  if (typeof value !== "object" || value === null || !("skeleton" in value)) return false;
  const { skeleton } = value;
  return typeof skeleton === "object" && skeleton !== null && "data" in skeleton && skeleton.data !== undefined;
}

function toArrayBufferView(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  if (bytes.buffer instanceof ArrayBuffer) {
    return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  return new Uint8Array(bytes);
}

function isSpineRuntimeVersion(version: string | null): version is SpineRuntimeVersion {
  return version === "3.8" || version === "4.0" || version === "4.1" || version === "4.2";
}

async function ensureSpineStyles(version: SpineRuntimeVersion): Promise<void> {
  const cssUrl = version === "3.8"
    ? spine38CssUrl
    : version === "4.0"
      ? (await import("@esotericsoftware/spine-player-4.0/dist/spine-player.css?url")).default
      : version === "4.1"
        ? (await import("@esotericsoftware/spine-player-4.1/dist/spine-player.css?url")).default
        : (await import("@esotericsoftware/spine-player-4.2/dist/spine-player.css?url")).default;

  const activeId = `spine-player-style-${version.replace(".", "-")}`;
  for (const existing of document.querySelectorAll<HTMLLinkElement>("link[data-spine-player-style]")) {
    existing.disabled = existing.id !== activeId;
  }

  const existingLink = document.getElementById(activeId) as HTMLLinkElement | null;
  if (existingLink) {
    existingLink.disabled = false;
    return;
  }

  await new Promise<void>((resolve) => {
    const link = document.createElement("link");
    link.id = activeId;
    link.rel = "stylesheet";
    link.href = cssUrl;
    link.dataset.spinePlayerStyle = version;
    link.onload = () => resolve();
    link.onerror = () => resolve();
    document.head.appendChild(link);
  });
}

async function loadPlayer(version: SpineRuntimeVersion): Promise<SpinePlayerConstructor> {
  if (version === "3.8") {
    if (!spine38RuntimePromise) {
      spine38RuntimePromise = new Promise<SpinePlayerConstructor>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = spine38RuntimeUrl;
        script.async = true;
        script.onload = () => {
          const Player = window.spine?.SpinePlayer;
          if (Player) resolve(Player);
          else reject(new Error("The Spine 3.8 runtime did not expose its player."));
        };
        script.onerror = () => reject(new Error("The official Spine 3.8 runtime could not be loaded."));
        document.head.appendChild(script);
      }).catch((error: unknown) => {
        spine38RuntimePromise = null;
        throw error;
      });
    }
    return spine38RuntimePromise;
  }

  if (version === "4.0") {
    return (await import("@esotericsoftware/spine-player-4.0")).SpinePlayer;
  }
  if (version === "4.1") {
    return (await import("@esotericsoftware/spine-player-4.1")).SpinePlayer;
  }
  return (await import("@esotericsoftware/spine-player-4.2")).SpinePlayer;
}
