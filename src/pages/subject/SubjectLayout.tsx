import { useEffect, useRef } from "react";
import { Link, NavLink, Outlet, useLocation, useParams } from "react-router";
import { CATALOG } from "@shared/catalog";
import { ChevronLeft } from "../../components/Icons";
import { TopLinks } from "../../components/nav/Nav";
import { Sticker } from "../../components/stamp";
import { clock, useFocus } from "../../lib/focus";
import { useSubject } from "../../lib/subjects";
import { PC, useMedia } from "../../lib/useMedia";
import NotFound from "../NotFound";
import { InviteStrip } from "../you/InviteStrip";
import type { SubjectContext } from "./context";
import styles from "./Subject.module.css";

const TABS = [
  { to: "", label: "radar", end: true, title: "what keeps coming back" },
  { to: "repeats", label: "repeat offenders", short: "repeats", end: false, title: "seen these q’s before" },
  { to: "mock", label: "mock paper", short: "mock", end: false, title: "your practice paper" },
  { to: "practice", label: "practice", end: false, title: "lock in" },
];

export default function SubjectLayout() {
  const { code } = useParams();
  const entry = CATALOG.find((c) => c.code === code);
  const view = useSubject(entry ? code : undefined);
  const tabs = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const pc = useMedia(PC);
  const { run } = useFocus();

  // The tab row can scroll sideways on a very narrow phone: bring the open tab into view.
  useEffect(() => {
    const row = tabs.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && tab) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [pathname, view.state]);

  if (!entry) return <NotFound />;

  // On a PC every tab has its own headline; phones keep the subject's name.
  const tab = TABS.find((t) => t.to && pathname.includes(`/${t.to}`)) ?? TABS[0]!;

  return (
    <>
      <InviteStrip code={entry.code} />
      <main className={styles.page}>
        <div className={styles.topBar}>
          <Link to="/" aria-label="déjà q, back to home" className={styles.back}>
            {pc ? (
              <span className={styles.brand}>
                déjà <span>q</span>
              </span>
            ) : (
              <ChevronLeft />
            )}
          </Link>
          <TopLinks className={styles.places} />
          {pc && (
            <Sticker tone="ink" shape="tag" rotate={2} className={styles.badge}>
              {entry.name}
            </Sticker>
          )}
        </div>

        <h1 className={styles.title}>
          {pc ? tab.title : entry.name}
          <span className={styles.dot}>.</span>
        </h1>

        {view.state === "loading" && <p className={styles.status}>stamping the papers…</p>}
        {view.state === "error" && (
          <p className={styles.status}>
            {view.status === 403 ? (
              <>
                this subject is classified. <Link to="/unlock">declassify it</Link>
              </>
            ) : view.status === 404 ? (
              "papers for this subject are landing soon."
            ) : (
              "the lore didn't load. check your connection and refresh."
            )}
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
              <Sticker tone="ink" mono rotate={-1} to="/focus" state={{ subject: entry.code }}>
                {run?.kind === "focus" ? clock(run.shownMs) : run ? "ON BREAK" : "FOCUS"}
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
                  {pc ? t.label : (t.short ?? t.label)}
                </NavLink>
              ))}
            </nav>

            <Outlet context={{ ...view.data, entry } satisfies SubjectContext} />
          </>
        )}
      </main>
    </>
  );
}
