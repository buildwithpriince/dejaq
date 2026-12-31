// /judge: the app for somebody who has two minutes and no papers. Seven stops, then how it is built.
// Anybody may open it, so it gives no access that other visitors don't have.

import { useEffect } from "react";
import { Link, useLocation } from "react-router";
import { ArrowRight, ChevronRight } from "../../components/Icons";
import { Disclaimer } from "../../components/Disclaimer";
import { cx } from "../../components/stamp/style";
import { setTour, STOPS } from "../../lib/tour";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import styles from "./Judge.module.css";

/** Only what is measured or tested (CLAUDE.md, "claims must be tested"). */
const BUILT: [string, string][] = [
  ["one app on Embarko", "A single Node process serves the API and the React app, with SQLite in Embarko's data folder. Logins and added subjects are kept at Supabase."],
  ["real papers", "Data Structures comes from real MSU Baroda papers. Marks are counted the way a student earns them: in an OR pair, only one side counts."],
  ["AI, checked", "Topic matching got 38 of 40 hand-labelled questions right on the first guess (one run, 17 Dec 2026). When it isn't sure, it asks the student."],
  ["private by default", "No login needed, aliases instead of names, and visitor numbers are totals only."],
  ["locked down", "Uploads are checked by their contents, not their name. Paper text goes to the AI as data, and answers in the wrong shape are thrown away."],
  ["works offline", "After the first visit, the radar, mock paper and wrapped open without a connection."],
  ["tested on every push", "Server tests, then a real browser at phone and PC sizes, with an accessibility check on every page."],
];

export default function Judge() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === "#built") document.getElementById("built")?.scrollIntoView();
  }, [hash]);

  return (
    <main className={you.page}>
      <PageTop />
      <h1 className={cx(you.title, styles.title)}>
        judging? start here<span>.</span>
      </h1>
      <p className={you.lead}>
        déjà q takes past exam papers and shows which questions keep coming back. Seven short stops, no login, nothing to add.
      </p>
      <Link to={STOPS[0]!.to} className={cx(you.primary, styles.start)} onClick={() => setTour(0)}>
        start the tour
        <ArrowRight />
      </Link>

      <section aria-labelledby="stops" className={styles.stops}>
        <h2 id="stops">or jump to one</h2>
        <ol>
          {STOPS.map((s, i) => (
            <li key={s.to}>
              <Link to={s.to} onClick={() => setTour(i)}>
                <i aria-hidden="true">{i + 1}</i>
                <span>
                  <b>{s.name}</b>
                  <small>{s.look}</small>
                </span>
                <ChevronRight />
              </Link>
            </li>
          ))}
        </ol>
        <p>The first four are the live app with real papers. Squad and passport show made-up people, because yours would be empty. That data is never saved.</p>
      </section>

      <section aria-labelledby="built" className={styles.built}>
        <h2 id="built">how it's built</h2>
        <dl>
          {BUILT.map(([name, text]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        <p>
          Want to add your own subject and papers? That part needs a Google login, so your papers stay yours.{" "}
          <Link to="/subjects" className={you.inText}>
            add a subject
          </Link>
        </p>
      </section>
      <Disclaimer className={you.disclaimer} />
    </main>
  );
}
