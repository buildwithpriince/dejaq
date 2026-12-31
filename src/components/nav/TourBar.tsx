// The strip on top of every page while the judge's tour is on: where you are, what to look at, next.

import { useEffect } from "react";
import { Link, useLocation } from "react-router";
import { setTour, stopAt, STOPS, useTour } from "../../lib/tour";
import { ArrowRight, CloseIcon } from "../Icons";
import styles from "./TourBar.module.css";

export function TourBar() {
  const { pathname } = useLocation();
  const seen = useTour();
  const here = stopAt(pathname);
  // The sample pages are only for the tour, so a link straight to one starts it.
  const on = seen !== null || pathname.startsWith("/judge/");
  useEffect(() => {
    if (on && here >= 0) setTour(here);
  }, [on, here]);

  if (!on || /^\/(judge|admin)\/?$/.test(pathname)) return null;
  const at = here >= 0 ? here : (seen ?? 0);
  const next = STOPS[here >= 0 ? at + 1 : at];
  return (
    <nav className={styles.bar} aria-label="Judge's tour">
      <p>
        <b>{here >= 0 ? `${at + 1} of ${STOPS.length} · ${STOPS[at]!.name}` : "judge's tour"}</b>
        <span>{here >= 0 ? STOPS[at]!.look : "look around, the tour waits here"}</span>
      </p>
      <Link to={next ? next.to : "/judge#built"} className={styles.next}>
        {here < 0 ? "back to it" : next ? "next" : "finish"}
        <ArrowRight />
      </Link>
      <Link to="/judge" className={styles.end} aria-label="end the tour" onClick={() => setTour(null)}>
        <CloseIcon />
      </Link>
    </nav>
  );
}
