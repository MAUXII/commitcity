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
  building,
  query,
  snapshot,
  onClose,
}: {
  owner: string;
  /** The selected building's repository, which the link opens with; null for the whole city. */
  building: string | null;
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
  const heading = building ? "Share this building" : "Share this city";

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

  const save = async () => {
    const picture = snapshot();
    if (!picture) return;
    await sign(picture, owner);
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
    <aside className="city-card city-share ui-parchment" aria-label={heading}>
      <header className="city-card-head">
        <h2>{heading}</h2>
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
      <p>
        {building ? (
          <>
            The link opens {owner}&apos;s city with this building selected:
            <b className="city-share-repo">{building}</b>
          </>
        ) : (
          <>The link opens {owner}&apos;s city, turned the way you see it now.</>
        )}
      </p>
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

/** The interface's wood panel (ui.css `.ui-panel`): a nine-slice with an 8-pixel border. */
const PANEL_URL = "/generated/ui/panel-wood.png";
const INSET = 8;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

/**
 * Puts a sign in the picture's lower-left corner, in the interface's wood panel:
 * "CommitCity" in gold blackletter and the login in parchment. It is sized from the
 * picture's height, so it still reads once the picture is shrunk in a feed.
 */
async function sign(picture: HTMLCanvasElement, owner: string) {
  const context = picture.getContext("2d");
  if (!context) return;
  const panel = await loadImage(PANEL_URL).catch(() => null);
  // Interface pixels per art pixel: about one 250th of the picture's height.
  const px = Math.max(2, Math.round(picture.height / 250));
  const root = getComputedStyle(document.documentElement);
  const pixel = root.getPropertyValue("--font-pixel") || "monospace";
  const blackletter = root.getPropertyValue("--font-blackletter") || pixel;
  const brandFont = `${15 * px}px ${blackletter}`;
  const nameFont = `${11 * px}px ${pixel}`;
  context.font = brandFont;
  const brandWidth = context.measureText("CommitCity").width;
  context.font = nameFont;
  // Long logins are cut with an ellipsis rather than making the sign cover the city.
  let name = owner;
  const maxName = picture.width * 0.45;
  while (name.length > 4 && context.measureText(name).width > maxName)
    name = `${name.slice(0, -2)}…`;
  const nameWidth = context.measureText(name).width;
  const gap = 5 * px;
  const pad = (INSET + 2) * px;
  const width = Math.ceil(brandWidth + gap + nameWidth + 2 * pad);
  const height = Math.max(2 * INSET * px + 2 * px, 30 * px);
  const x = 6 * px;
  const y = picture.height - 6 * px - height;

  if (panel) {
    context.imageSmoothingEnabled = false;
    const e = INSET * px;
    const sw = panel.width - 2 * INSET;
    const sh = panel.height - 2 * INSET;
    const cols: [number, number, number, number][] = [
      [0, INSET, x, e],
      [INSET, sw, x + e, width - 2 * e],
      [panel.width - INSET, INSET, x + width - e, e],
    ];
    const rows: [number, number, number, number][] = [
      [0, INSET, y, e],
      [INSET, sh, y + e, height - 2 * e],
      [panel.height - INSET, INSET, y + height - e, e],
    ];
    for (const [sx, sWidth, dx, dWidth] of cols)
      for (const [sy, sHeight, dy, dHeight] of rows)
        context.drawImage(panel, sx, sy, sWidth, sHeight, dx, dy, dWidth, dHeight);
  } else {
    context.fillStyle = "#4c3e24";
    context.fillRect(x, y, width, height);
  }
  context.textBaseline = "middle";
  const mid = y + height / 2;
  // Ink shadow one art pixel down, as on the interface's text.
  const text = (value: string, font: string, color: string, at: number) => {
    context.font = font;
    context.fillStyle = "#2e222f";
    context.fillText(value, at, mid + px);
    context.fillStyle = color;
    context.fillText(value, at, mid);
  };
  text("CommitCity", brandFont, "#f9c22b", x + pad);
  text(name, nameFont, "#fdcbb0", x + pad + brandWidth + gap);
}
