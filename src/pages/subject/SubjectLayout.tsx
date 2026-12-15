import { useEffect, useRef } from "react";
import { Link, NavLink, Outlet, useLocation, useParams } from "react-router";
import { CATALOG } from "@shared/catalog";
import { ChevronLeft } from "../../components/Icons";
import { Sticker } from "../../components/stamp";
import { useSubject } from "../../lib/subjects";
import NotFound from "../NotFound";
import type { SubjectContext } from "./context";
import styles from "./Subject.module.css";

const TABS = [
  { to: "", label: "radar", end: true },
  { to: "repeats", label: "repeat offenders", end: false },
  { to: "mock", label: "mock paper", end: false },
  { to: "practice", label: "practice", end: false },
];

export default function SubjectLayout() {
  const { code } = useParams();
  const entry = CATALOG.find((c) => c.code === code);
  const view = useSubject(entry ? code : undefined);
  const tabs = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  // The tab row scrolls sideways on phones: bring the open tab into view.
  useEffect(() => {
    const row = tabs.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && tab) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [pathname, view.state]);

  if (!entry) return <NotFound />;

  return (
    <main className={styles.page}>
      <div className={styles.topBar}>
        <Link to="/" aria-label="Back to home" className={styles.back}>
          <ChevronLeft />
        </Link>
        <Sticker tone="ink" shape="tag" rotate={2} className={styles.badge}>
          {entry.shortName} · radar
        </Sticker>
      </div>

      <h1 className={styles.title}>
        the lore,
        <br />
        stamped<span className={styles.dot}>.</span>
      </h1>

      {view.state === "loading" && <p className={styles.status}>stamping the papers…</p>}
      {view.state === "error" && (
        <p className={styles.status}>
          {view.status === 403
            ? "this subject is classified. declassify it from home."
            : view.status === 404
              ? "papers for this subject are landing soon."
              : "the lore didn't load. check your connection and refresh."}
        </p>
      )}

      {view.state === "ready" && (
        <>
          <div className={styles.extras}>
            <Sticker tone="lime" mono rotate={-2} to={`/s/${entry.code}/wrapped`}>
              PLAY WRAPPED
            </Sticker>
            <Sticker tone="white" mono rotate={1.5} to={`/s/${entry.code}/receipt`}>
              PRINT RECEIPT
            </Sticker>
          </div>

          <nav ref={tabs} aria-label={`${entry.shortName} sections`} className={styles.tabs}>
            {TABS.map((t) => (
              <NavLink
                key={t.label}
                to={t.to ? `/s/${entry.code}/${t.to}` : `/s/${entry.code}`}
                end={t.end}
                className={({ isActive }) => (isActive ? `${styles.tab} ${styles.tabActive}` : styles.tab)}
              >
                {t.label}
              </NavLink>
            ))}
          </nav>

          <Outlet context={{ ...view.data, entry } satisfies SubjectContext} />
        </>
      )}
    </main>
  );
}
