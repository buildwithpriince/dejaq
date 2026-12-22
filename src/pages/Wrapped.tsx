import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { Link, useNavigate } from "react-router";
import { ChevronLeft, ChevronRight, CloseIcon, ShareIcon } from "../components/Icons";
import { CardFrame } from "../components/share/CardFrame";
import { ShareSheet } from "../components/share/ShareSheet";
import { Campus } from "../components/stamp/PassportStamp";
import { cx, vars } from "../components/stamp/style";
import { useSubjectPage } from "../lib/subjects";
import { PC, useMedia } from "../lib/useMedia";
import NotFound from "./NotFound";
import { SLIDES, type WrappedData } from "./wrapped/content";
import styles from "./wrapped/Wrapped.module.css";
import { useSubjectBase, useSubjectCode } from "../lib/subjectCode";

export default function Wrapped() {
  const code = useSubjectCode();
  const base = useSubjectBase();
  const { entry, view, isOwn } = useSubjectPage(code);
  if (!entry) return <NotFound />;
  if (view.state !== "ready") {
    return (
      <main className={`${styles.slide} ${styles.night}`}>
        <p className={styles.lead}>
          {view.state === "loading" ? "loading your wrapped…" : "couldn't load this subject. head back and try again."}
        </p>
        <Link to={base} className={styles.ghost}>
          back to radar
        </Link>
      </main>
    );
  }
  return (
    <Campus.Provider value={isOwn ? "PYQ" : "MSU"}>
      <Story d={{ ...view.data, entry }} />
    </Campus.Provider>
  );
}

function Story({ d }: { d: WrappedData }) {
  const base = useSubjectBase();
  const [{ i, from }, setAt] = useState({ i: 0, from: 0 });
  const pc = useMedia(PC);
  const [sharing, setSharing] = useState(false);
  const navigate = useNavigate();
  const startX = useRef<number | null>(null);
  const swiped = useRef(false);
  const last = SLIDES.length - 1;
  const slide = SLIDES[i]!;
  const radarPath = `${base}`;

  const go = useCallback(
    (n: number) =>
      setAt((at) => {
        const to = Math.max(0, Math.min(last, at.i + n));
        return to === at.i ? at : { i: to, from: at.i };
      }),
    [last],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sharing) return;
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "Escape") navigate(radarPath);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, navigate, radarPath, sharing]);

  // Tap the left third to go back, anywhere else to go forward (story style).
  const onTap = (e: MouseEvent<HTMLDivElement>) => {
    if (swiped.current) {
      swiped.current = false; // the click that ends a swipe is not a tap
      return;
    }
    if ((e.target as HTMLElement).closest("a, button")) return;
    const box = e.currentTarget.getBoundingClientRect();
    go(e.clientX - box.left < box.width / 3 ? -1 : 1);
  };
  const onDown = (e: PointerEvent) => {
    startX.current = e.clientX;
  };
  const onUp = (e: PointerEvent) => {
    if (startX.current === null) return;
    const dx = e.clientX - startX.current;
    startX.current = null;
    if (Math.abs(dx) > 60) {
      swiped.current = true;
      go(dx < 0 ? 1 : -1);
    }
  };

  const Content = slide.Content;
  const kicker = `${d.entry.shortName.toUpperCase()} · WRAPPED`;

  return (
    <main className={`${styles.slide} ${styles[slide.theme]}`} onPointerDown={onDown} onPointerUp={onUp}>
      {/* PC: the next slide's colour grows over the last one from the side you are heading to. */}
      {pc && (
        <div className={styles.backdrop} aria-hidden="true">
          <div className={styles[SLIDES[from]!.theme]} />
          <div key={i} className={cx(styles.wash, styles[slide.theme])} style={vars({ from: i >= from ? "100%" : "0%" })} />
        </div>
      )}
      <div className={styles.progress} aria-hidden="true">
        {SLIDES.map((s, n) => (
          <span key={s.key} className={n <= i ? styles.barOn : styles.barOff} />
        ))}
      </div>

      <header className={styles.top}>
        <span className={styles.mark}>déjà q</span>
        <span className={styles.kicker}>{kicker}</span>
        <Link to={radarPath} className={styles.close} aria-label="Close wrapped">
          <CloseIcon />
        </Link>
      </header>

      <h1 className="dq-sr">
        {d.entry.name} wrapped
      </h1>
      <p className="dq-sr" aria-live="polite">
        Slide {i + 1} of {SLIDES.length}: {slide.label}
      </p>

      <div className={styles.body} onClick={onTap}>
        <div className={styles.content} key={slide.key} data-slide={slide.key}>
          <Content d={d} ink="live" />
        </div>
      </div>

      <footer className={styles.foot}>
        {slide.key === "repeat" ? (
          <Link to={`${radarPath}/practice`} className={styles.cta}>
            lock in on this one
          </Link>
        ) : slide.key === "receipt" ? (
          <Link to={radarPath} className={styles.cta}>
            lock in
          </Link>
        ) : null}
        <div className={styles.navRow}>
          <button type="button" className={styles.share} onClick={() => setSharing(true)}>
            <ShareIcon /> {slide.key === "receipt" ? "share my receipt" : "share this slide"}
          </button>
          <div className={styles.arrows}>
            <button type="button" className={styles.arrow} onClick={() => go(-1)} disabled={i === 0} aria-label="Previous slide">
              <ChevronLeft size={20} />
            </button>
            {i < last ? (
              <button type="button" className={styles.next} onClick={() => go(1)}>
                next<span className="dq-sr"> for the next slide</span> <ChevronRight />
              </button>
            ) : (
              <Link to={`${radarPath}/receipt`} className={styles.next}>
                full receipt <ChevronRight />
              </Link>
            )}
          </div>
        </div>
      </footer>

      <ShareSheet
        open={sharing}
        onClose={() => setSharing(false)}
        filename={`dejaq-${d.entry.code}-${slide.key}.png`}
        title={`my ${d.entry.shortName} wrapped`}
        card={
          <CardFrame theme={slide.theme} kicker={kicker} cta={slide.key === "receipt" ? "get your receipt" : "get yours"}>
            <div className={styles.cardContent}>
              <Content d={d} ink="print" />
            </div>
          </CardFrame>
        }
      />
    </main>
  );
}
