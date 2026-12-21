import { useMemo } from "react";
import { canPrint } from "../../platform/print";
import { Button, DocumentIcon } from "../../ui";
import { TAG } from "../words";
import { qrMatrix, qrPath, tagAddress } from "./qr";

/** Modules of light margin around the code, as the QR standard asks. */
const QUIET_ZONE = 4;

/**
 * Prints the tag alone: a marker on the document root tells the print styles to hide everything
 * else, and is taken off once the print dialog closes.
 */
function printTag(): void {
  const root = document.documentElement;
  const clear = () => {
    delete root.dataset.print;
    window.removeEventListener("afterprint", clear);
  };
  root.dataset.print = "tag";
  window.addEventListener("afterprint", clear);
  window.print();
}

/** The QR code that opens Preflight, drawn as one SVG path. */
export function TagCode({ address }: { readonly address: string }) {
  const matrix = useMemo(() => qrMatrix(address), [address]);
  const size = matrix.length + QUIET_ZONE * 2;
  return (
    <svg aria-label={TAG.imageLabel} className="bf-tag__code" role="img" shapeRendering="crispEdges" viewBox={`0 0 ${String(size)} ${String(size)}`}>
      <rect className="bf-tag__paper" height={size} width={size} x="0" y="0" />
      <path className="bf-tag__ink" d={qrPath(matrix, QUIET_ZONE)} />
    </svg>
  );
}

/** Settings' Preflight tag group: what the code holds, the code itself, and a print of it alone. */
export function TagPanel() {
  const address = tagAddress(window.location);
  return (
    <div className="bf-tag">
      <p className="bf-panel__note">{TAG.intro}</p>
      <figure className="bf-tag__figure">
        <TagCode address={address} />
        <figcaption className="bf-tag__caption">{TAG.printCaption}</figcaption>
      </figure>
      <dl className="bf-facts">
        <div>
          <dt>{TAG.addressLabel}</dt>
          <dd><span className="bf-reading bf-tag__address">{address}</span></dd>
          <dd className="bf-field__hint">{TAG.addressHint}</dd>
        </div>
      </dl>
      {canPrint() && (
        <div className="bf-export__item">
          <Button icon={<DocumentIcon />} onClick={printTag} variant="secondary">{TAG.print}</Button>
          <p className="bf-field__hint">{TAG.printHint}</p>
        </div>
      )}
    </div>
  );
}
