import { useEffect, useRef, useState, type ReactNode } from "react";
import { countAction } from "../../lib/count";
import { CloseIcon, ShareIcon } from "../Icons";
import { canShareFiles, downloadImage, renderCard, shareImage } from "../../lib/share";
import styles from "./ShareSheet.module.css";

type Props = {
  open: boolean;
  onClose: () => void;
  /** The 360×640 card (a <CardFrame/>). */
  card: ReactNode;
  filename: string;
  title: string;
};

type Status = { kind: "idle" } | { kind: "busy"; label: string } | { kind: "done"; label: string } | { kind: "error" };

/** Modal preview of a share card with "share" (Web Share API) and "save image". */
export function ShareSheet({ open, onClose, card, filename, title }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [scale, setScale] = useState(1);
  const shareable = canShareFiles();

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      setStatus({ kind: "idle" });
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  // Fit the 360×640 card into the viewport (the rendered PNG is unaffected).
  useEffect(() => {
    if (!open) return;
    const fit = () => setScale(Math.min(1, (window.innerWidth - 48) / 360, (window.innerHeight - 190) / 640));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [open]);

  async function run(mode: "share" | "save") {
    const node = cardRef.current?.firstElementChild;
    if (!(node instanceof HTMLElement)) return;
    setStatus({ kind: "busy", label: "printing your card…" });
    try {
      const blob = await renderCard(node);
      if (mode === "save") {
        downloadImage(blob, filename);
        countAction("share");
        setStatus({ kind: "done", label: "saved. post it to your story." });
        return;
      }
      const result = await shareImage(blob, filename, title);
      if (result !== "cancelled") countAction("share");
      setStatus(
        result === "cancelled"
          ? { kind: "idle" }
          : { kind: "done", label: result === "shared" ? "sent. W." : "saved. post it to your story." },
      );
    } catch (err) {
      console.error("[share] render failed", err);
      setStatus({ kind: "error" });
    }
  }

  return (
    <dialog ref={dialog} className={styles.sheet} onClose={onClose} aria-labelledby="share-title">
      <div className={styles.head}>
        <h2 id="share-title" className={styles.title}>
          your card
        </h2>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
          <CloseIcon />
        </button>
      </div>
      <div className={styles.stage} style={{ width: 360 * scale, height: 640 * scale }}>
        <div ref={cardRef} className={styles.scaler} style={{ transform: `scale(${scale})` }}>
          {open ? card : null}
        </div>
      </div>
      <div className={styles.actions}>
        {shareable && (
          <button type="button" className={styles.primary} onClick={() => run("share")} disabled={status.kind === "busy"}>
            <ShareIcon /> share
          </button>
        )}
        <button
          type="button"
          className={shareable ? styles.secondary : styles.primary}
          onClick={() => run("save")}
          disabled={status.kind === "busy"}
        >
          save image
        </button>
      </div>
      <p className={styles.status} role="status" aria-live="polite">
        {status.kind === "busy" || status.kind === "done" ? status.label : null}
        {status.kind === "error" ? "couldn't print the card. try again." : null}
      </p>
    </dialog>
  );
}
