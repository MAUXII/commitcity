"use client";

import { useRef, useState } from "react";
import { cue } from "@/ui/sound/sound";
import { pictureName } from "./share";

/**
 * Sharing the city, on parchment: its link (which keeps the rotation and the
 * selected building), the system share sheet where there is one, and a picture
 * of the view as it is on screen.
 */
export function SharePanel({
  owner,
  query,
  snapshot,
  onClose,
}: {
  owner: string;
  /** The view's query string (rotation, selection), as the address bar shows it. */
  query: string;
  snapshot: () => HTMLCanvasElement | null;
  onClose: () => void;
}) {
  // The card opens only on a click, so the browser's address and features are known here.
  const url = `${window.location.origin}${window.location.pathname}${query ? `?${query}` : ""}`;
  const canShare = typeof navigator.share === "function";
  // "Copied" holds for the link that was copied, not for the next view.
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const copied = copiedUrl === url;
  const [saved, setSaved] = useState(false);
  const fieldRef = useRef<HTMLInputElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // No clipboard permission: leave the link selected for Ctrl+C.
      fieldRef.current?.select();
      return;
    }
    setCopiedUrl(url);
    cue("select");
  };

  const share = () => {
    navigator.share({ title: `${owner} · CommitCity`, url }).catch(() => {
      // Cancelled by the viewer, or not allowed here: nothing to do.
    });
  };

  const save = () => {
    const picture = snapshot();
    if (!picture) return;
    caption(picture, owner);
    picture.toBlob((blob) => {
      if (!blob) return;
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = pictureName(owner);
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
      setSaved(true);
      cue("select");
    }, "image/png");
  };

  return (
    <aside className="city-card city-share ui-parchment" aria-label="Share this city">
      <header className="city-card-head">
        <h2>Share this city</h2>
        <button
          type="button"
          className="ui-button ui-button--icon"
          onClick={onClose}
          aria-label="Close"
          data-cuelume-close
        >
          <span className="ui-icon ui-icon--close" aria-hidden="true" />
        </button>
      </header>
      <p>Anyone with the link sees the same city, turned the same way.</p>
      <input
        ref={fieldRef}
        className="ui-field city-share-link"
        value={url}
        readOnly
        aria-label="Link to this city"
        onFocus={(e) => e.currentTarget.select()}
      />
      <div className="city-share-actions">
        <button type="button" className="ui-button ui-button--gold" onClick={copy}>
          {copied ? "Copied" : "Copy link"}
        </button>
        {canShare && (
          <button type="button" className="ui-button" onClick={share}>
            Share…
          </button>
        )}
        <button type="button" className="ui-button" onClick={save}>
          {saved ? "Saved" : "Save picture"}
        </button>
      </div>
    </aside>
  );
}

/** Writes "owner · CommitCity" on a small dark plate in the picture's lower-left corner. */
function caption(picture: HTMLCanvasElement, owner: string) {
  const context = picture.getContext("2d");
  if (!context) return;
  const scale = Math.max(1, Math.round(picture.width / 900));
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-pixel");
  const size = 16 * scale;
  const pad = 6 * scale;
  context.font = `${size}px ${family || "monospace"}`;
  context.textBaseline = "middle";
  const name = owner;
  const brand = " · CommitCity";
  const width = context.measureText(name + brand).width;
  const x = 8 * scale;
  const height = size + 2 * pad;
  const y = picture.height - 8 * scale - height;
  // Palette: dark wood plate, parchment text, gold brand (ART_DIRECTION.md §16).
  context.fillStyle = "#4c3e24";
  context.fillRect(x, y, Math.ceil(width) + 2 * pad, height);
  context.fillStyle = "#2e222f";
  context.fillRect(x, y + height, Math.ceil(width) + 2 * pad, scale);
  context.fillStyle = "#fdcbb0";
  context.fillText(name, x + pad, y + height / 2);
  context.fillStyle = "#f9c22b";
  context.fillText(brand, x + pad + context.measureText(name).width, y + height / 2);
}
