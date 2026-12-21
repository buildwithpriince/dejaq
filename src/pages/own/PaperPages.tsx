// The pages of a paper, one at a time and small enough to fit the screen, next to what you do with
// it. "look closer" opens the same page as big as the window.

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, CloseIcon, ZoomIcon } from "../../components/Icons";
import { cx } from "../../components/stamp/style";
import { pageUrl } from "../../lib/own";
import styles from "./Own.module.css";

export function PaperPages({ id, count }: { id: string; count: number }) {
  const [page, setPage] = useState(1);
  const [opened, setOpened] = useState([1]); // a page you have seen isn't loaded again
  const [close, setClose] = useState(false);
  const go = (to: number) => {
    setPage(to);
    setOpened((list) => (list.includes(to) ? list : [...list, to]));
  };
  return (
    <section className={styles.viewer} aria-label="The pages">
      <div className={styles.sheet}>
        {opened.map((n) => (
          <img key={n} src={pageUrl(id, n)} alt={`Page ${n} of the paper`} hidden={n !== page} />
        ))}
        <button type="button" onClick={() => setClose(true)}>
          <span>
            <ZoomIcon /> look closer
          </span>
        </button>
      </div>
      {count > 1 && <Turn page={page} count={count} onPage={go} />}
      {close && <Closer id={id} page={page} count={count} onPage={go} onClose={() => setClose(false)} />}
    </section>
  );
}

function Turn({ page, count, onPage }: { page: number; count: number; onPage: (page: number) => void }) {
  return (
    <div className={styles.turn} role="group" aria-label="Turn the page">
      <button type="button" aria-label="page before" disabled={page === 1} onClick={() => onPage(page - 1)}>
        <ChevronLeft />
      </button>
      <p role="status">
        page {page} of {count}
      </p>
      <button type="button" aria-label="next page" disabled={page === count} onClick={() => onPage(page + 1)}>
        <ChevronRight size={22} />
      </button>
    </div>
  );
}

type CloserProps = { id: string; page: number; count: number; onPage: (page: number) => void; onClose: () => void };

function Closer({ id, page, count, onPage, onClose }: CloserProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const desk = useRef<HTMLDivElement>(null);
  const [big, setBig] = useState(false);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  useEffect(() => {
    desk.current?.scrollTo(0, 0);
  }, [page]);
  return (
    <dialog ref={dialog} className={styles.closer} aria-label={`Page ${page}, big`} onClose={onClose}>
      <header>
        {count > 1 && <Turn page={page} count={count} onPage={onPage} />}
        <button type="button" className={styles.pill} aria-pressed={big} onClick={() => setBig(!big)}>
          <ZoomIcon /> {big ? "smaller" : "bigger"}
        </button>
        <button type="button" className={styles.pill} aria-label="Close" onClick={() => dialog.current?.close()}>
          <CloseIcon />
        </button>
      </header>
      {/* focusable, so the arrow keys scroll it */}
      <div ref={desk} className={styles.desk} tabIndex={0} role="group" aria-label="The page">
        <img key={page} src={pageUrl(id, page)} alt={`Page ${page}, close up`} className={cx(big && styles.big_)} />
      </div>
    </dialog>
  );
}
