// Phone-down mode: a black screen with only a dim clock, for studying from a book with
// the phone face-down. Keeps the screen on, because a locked phone stops the timer.

import { useEffect, useRef, useState } from "react";
import { FlapDigit } from "../../components/stamp";
import { vars } from "../../components/stamp/style";
import { plural } from "../../lib/format";
import { clock, getFocus, startFocus } from "../../lib/focus";
import { useAlias } from "../../lib/subjects";
import styles from "./PhoneDown.module.css";

type Props = { shownMs: number; subject: string | undefined; running: boolean; onExit: () => void };

const DOUBLE_TAP_MS = 600;

export function PhoneDown({ shownMs, subject, running, onExit }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [refused, setRefused] = useState(false);
  const lastTap = useRef(0);
  const alias = useAlias();
  const minute = Math.floor(shownMs / 60_000);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const keepAwake = async () => {
      if (document.hidden || over || (lock && !lock.released)) return;
      try {
        const got = await navigator.wakeLock.request("screen");
        if (over) return void got.release();
        lock = got;
        setRefused(false);
        got.addEventListener("release", () => !over && setRefused(true)); // low battery, or the tab was hidden
      } catch {
        if (!over) setRefused(true); // refused, or this browser can't
      }
    };
    void keepAwake();
    document.addEventListener("visibilitychange", keepAwake);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", keepAwake);
      void lock?.release();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
      const { run } = getFocus();
      if (run?.phoneDown) void startFocus({ kind: "focus", subject: run.subject });
    };
  }, []);

  // The timer ended somewhere else: a clock that stands still would lie.
  useEffect(() => {
    if (!running) onExit();
  }, [running, onExit]);

  const tap = () => {
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) onExit();
    lastTap.current = now;
  };

  return (
    <dialog
      ref={dialog}
      className={styles.dark}
      aria-label="Phone-down mode"
      onClick={tap}
      onCancel={(e) => {
        e.preventDefault();
        onExit();
      }}
    >
      {/* moves a little every minute, so the digits don't burn into the screen */}
      <div className={styles.middle} style={vars({ x: ((minute * 3) % 7) - 3, y: ((minute * 5) % 9) - 4 })}>
        <FlapDigit value={clock(shownMs, false)} label={`${plural(minute, "minute")} locked in`} className={styles.clock} />
        <p>{[alias, subject].filter(Boolean).join(" · ")}</p>
      </div>
      <div className={styles.foot}>
        <p role="status">{refused && "keep this screen open: locking your phone pauses the timer"}</p>
        {/* a keyboard or screen reader needs one press, a finger two */}
        <button type="button" onClick={(e) => e.detail === 0 && onExit()}>
          tap twice to exit
        </button>
      </div>
    </dialog>
  );
}
