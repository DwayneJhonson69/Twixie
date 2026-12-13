/**
 * Interactive Texture2D & Sprite previewer with zoom, pan, checkerboard transparency,
 * PNG download, and Pro Ultra channel isolation, pixel eyedropper, and WebP/JPEG export.
 */

import { downloadSingleAsset, sanitizeFilename, triggerBlobDownload } from "../export/export-manager.js";

function toHexByte(value) {
  return value.toString(16).padStart(2, "0");
}

function buildChannelPixels(rgba, channel) {
  if (channel === "rgba") return new Uint8ClampedArray(rgba);
  const out = new Uint8ClampedArray(rgba.length);
  const offset = channel === "r" ? 0 : channel === "g" ? 1 : channel === "b" ? 2 : 3;
  for (let i = 0; i < rgba.length; i += 4) {
    const v = rgba[i + offset];
    out[i] = v;
    out[i + 1] = v;
    out[i + 2] = v;
    out[i + 3] = 255;
  }
  return out;
}

export function mountTexturePreview(container, asset, options = {}) {
  const { isUltra = false, onOpenProPlans, onNotify } = options;
  const { width, height, rgba, formatName, mipCount, hasAlpha } = asset.previewData;

  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let startPanX = 0;
  let startPanY = 0;
  let activeChannel = "rgba";
  let lastPickedHex = null;
  let fitRafId = 0;

  const wrapper = document.createElement("div");
  wrapper.className = "preview-texture-shell";

  const ultraControlsHtml = isUltra
    ? `
      <div class="preview-toolbar-group" role="group" aria-label="Texture channels">
        <button type="button" class="btn-sm active" data-channel="rgba" aria-pressed="true">RGBA</button>
        <button type="button" class="btn-sm" data-channel="r" aria-pressed="false">R</button>
        <button type="button" class="btn-sm" data-channel="g" aria-pressed="false">G</button>
        <button type="button" class="btn-sm" data-channel="b" aria-pressed="false">B</button>
        <button type="button" class="btn-sm" data-channel="a" aria-pressed="false">A</button>
      </div>
    `
    : "";

  const ultraExportHtml = isUltra
    ? `
      <button type="button" class="btn-sm" data-action="download-webp">WebP</button>
      <button type="button" class="btn-sm" data-action="download-jpg">JPG</button>
    `
    : `<button type="button" class="btn-sm btn-ultra-upsell" data-action="upgrade-ultra">Ultra: Channels &amp; WebP</button>`;

  const toolbar = document.createElement("div");
  toolbar.className = "preview-toolbar";
  toolbar.innerHTML = `
    <div class="preview-toolbar-group">
      <span class="pill">${width} &times; ${height}</span>
      <span class="pill">${escapeHtml(formatName)}</span>
      <span class="pill">Mips: ${mipCount}</span>
      <span class="pill">${hasAlpha ? "Alpha: Yes" : "Opaque"}</span>
    </div>
    ${ultraControlsHtml}
    <div class="preview-toolbar-group">
      <button type="button" class="btn-sm" data-action="zoom-out" aria-label="Zoom out">-</button>
      <span class="zoom-readout" aria-live="off">100%</span>
      <button type="button" class="btn-sm" data-action="zoom-in" aria-label="Zoom in">+</button>
      <button type="button" class="btn-sm" data-action="fit">Fit</button>
      <button type="button" class="btn-sm" data-action="one-to-one">1:1</button>
      ${ultraExportHtml}
      <button type="button" class="btn-sm btn-primary" data-action="download">Download PNG</button>
    </div>
  `;

  const stage = document.createElement("div");
  stage.className = "texture-stage checkerboard";
  stage.tabIndex = 0;
  stage.setAttribute("role", "region");
  stage.setAttribute("aria-label", `Texture preview for ${asset.name}`);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.className = "texture-canvas";
  const ctx = canvas.getContext("2d");

  function renderChannel(channel) {
    activeChannel = channel;
    const pixels = buildChannelPixels(rgba, channel);
    const imgData = new ImageData(pixels, width, height);
    ctx.putImageData(imgData, 0, 0);
  }
  renderChannel("rgba");

  stage.appendChild(canvas);
  wrapper.appendChild(toolbar);
  wrapper.appendChild(stage);

  let eyedropperBar = null;
  let swatchEl = null;
  let readoutEl = null;
  if (isUltra) {
    eyedropperBar = document.createElement("div");
    eyedropperBar.className = "texture-pixel-bar";
    eyedropperBar.innerHTML = `
      <span class="pixel-swatch" aria-hidden="true"></span>
      <span class="pixel-readout">Hover over texture to inspect pixels (click canvas to copy hex)</span>
      <span class="pill pill-ultra">Ultra Eyedropper</span>
    `;
    swatchEl = eyedropperBar.querySelector(".pixel-swatch");
    readoutEl = eyedropperBar.querySelector(".pixel-readout");
    wrapper.appendChild(eyedropperBar);
  }

  container.replaceChildren(wrapper);

  const zoomReadout = toolbar.querySelector(".zoom-readout");

  function applyTransform() {
    canvas.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    canvas.style.imageRendering = zoom >= 2 ? "pixelated" : "auto";
    zoomReadout.textContent = `${Math.round(zoom * 100)}%`;
  }

  function fitToStage() {
    fitRafId = 0;
    const rect = stage.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const pad = 32;
      const fitZoom = Math.min((rect.width - pad) / width, (rect.height - pad) / height, 4);
      zoom = Math.max(0.05, Math.min(fitZoom, 1));
    } else {
      zoom = 1;
    }
    panX = 0;
    panY = 0;
    applyTransform();
  }

  fitRafId = requestAnimationFrame(fitToStage);

  async function exportEncodedFormat(mime, ext) {
    try {
      const offscreen = document.createElement("canvas");
      offscreen.width = width;
      offscreen.height = height;
      const offCtx = offscreen.getContext("2d");
      if (!offCtx) throw new Error("Canvas 2D context unavailable.");
      if (mime === "image/jpeg") {
        offCtx.fillStyle = "#101015";
        offCtx.fillRect(0, 0, width, height);
      }
      const sourceCanvas = document.createElement("canvas");
      sourceCanvas.width = width;
      sourceCanvas.height = height;
      sourceCanvas.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
      offCtx.drawImage(sourceCanvas, 0, 0);

      const blob = await new Promise((resolve, reject) => {
        offscreen.toBlob((b) => (b ? resolve(b) : reject(new Error(`Failed to encode ${ext.toUpperCase()}.`))), mime, 0.92);
      });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const stem = sanitizeFilename(String(asset.name || "texture").replace(/\.[^.]+$/, ""));
      triggerBlobDownload(bytes, mime, `${stem}.${ext}`);
      onNotify?.(`Exported ${stem}.${ext}.`);
    } catch (error) {
      onNotify?.(error instanceof Error ? error.message : String(error), true);
    }
  }

  toolbar.addEventListener("click", (e) => {
    const channelBtn = e.target.closest("button[data-channel]");
    if (channelBtn && isUltra) {
      const nextChannel = channelBtn.dataset.channel;
      renderChannel(nextChannel);
      for (const b of toolbar.querySelectorAll("button[data-channel]")) {
        const active = b.dataset.channel === nextChannel;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", String(active));
      }
      return;
    }

    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === "zoom-in") {
      zoom = Math.min(16, zoom * 1.25);
      applyTransform();
    } else if (action === "zoom-out") {
      zoom = Math.max(0.05, zoom / 1.25);
      applyTransform();
    } else if (action === "fit") {
      fitToStage();
    } else if (action === "one-to-one") {
      zoom = 1;
      panX = 0;
      panY = 0;
      applyTransform();
    } else if (action === "download") {
      try {
        downloadSingleAsset(asset);
        onNotify?.(`Exported ${asset.name}.`);
      } catch (error) {
        onNotify?.(error instanceof Error ? error.message : String(error), true);
      }
    } else if (action === "download-webp" && isUltra) {
      void exportEncodedFormat("image/webp", "webp");
    } else if (action === "download-jpg" && isUltra) {
      void exportEncodedFormat("image/jpeg", "jpg");
    } else if (action === "upgrade-ultra") {
      onOpenProPlans?.();
    }
  });

  stage.addEventListener("wheel", (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    zoom = Math.max(0.05, Math.min(16, zoom * factor));
    applyTransform();
  }, { passive: false });

  let movedDuringPointer = false;
  stage.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    isDragging = true;
    movedDuringPointer = false;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    startPanX = panX;
    startPanY = panY;
    stage.setPointerCapture(e.pointerId);
    stage.classList.add("grabbing");
  });

  stage.addEventListener("pointermove", (e) => {
    if (isDragging) {
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) movedDuringPointer = true;
      panX = startPanX + dx;
      panY = startPanY + dy;
      applyTransform();
      return;
    }

    if (isUltra && readoutEl && swatchEl) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && e.clientX >= rect.left && e.clientX < rect.right && e.clientY >= rect.top && e.clientY < rect.bottom) {
        const px = Math.min(width - 1, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * width)));
        const py = Math.min(height - 1, Math.max(0, Math.floor(((e.clientY - rect.top) / rect.height) * height)));
        const idx = (py * width + px) * 4;
        const r = rgba[idx];
        const g = rgba[idx + 1];
        const b = rgba[idx + 2];
        const a = rgba[idx + 3];
        const hex = `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}${toHexByte(a)}`.toUpperCase();
        lastPickedHex = hex;
        swatchEl.style.background = `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
        readoutEl.textContent = `(${px}, ${py})  rgba(${r}, ${g}, ${b}, ${a})  ${hex}  [${activeChannel.toUpperCase()}]`;
      }
    }
  });

  const endDrag = () => {
    const wasClick = isDragging && !movedDuringPointer;
    isDragging = false;
    stage.classList.remove("grabbing");
    if (wasClick && isUltra && lastPickedHex && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(lastPickedHex).then(() => {
        onNotify?.(`Copied pixel color ${lastPickedHex}.`);
      }).catch(() => {});
    }
  };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);

  return () => {
    if (fitRafId) cancelAnimationFrame(fitRafId);
  };
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
