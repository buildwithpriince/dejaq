import { useEffect, useRef } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation, useParams } from "react-router";
import { MineButton } from "../../components/MineButton";
import { TopLinks } from "../../components/nav/Nav";
import { Sticker } from "../../components/stamp";
import { cx } from "../../components/stamp/style";
import { Back, Steps } from "../../components/steps/Steps";
import { Campus } from "../../components/stamp/PassportStamp";
import { clock, useFocus } from "../../lib/focus";
import { useOwn } from "../../lib/own";
import { useSubjectPage, useSubjects } from "../../lib/subjects";
import { PC, useMedia } from "../../lib/useMedia";
import NotFound from "../NotFound";
import { NotNow } from "../own/Subjects";
import { InviteStrip } from "../you/InviteStrip";
import type { SubjectContext } from "./context";
import styles from "./Subject.module.css";

type Tab = { to: string; label: string; short?: string; end: boolean; title: string };
const TABS: Tab[] = [
  { to: "", label: "radar", end: true, title: "what keeps coming back" },
  { to: "repeats", label: "repeat offenders", short: "repeats", end: false, title: "seen these q’s before" },
  { to: "mock", label: "mock paper", short: "mock", end: false, title: "your practice paper" },
  { to: "practice", label: "practice", end: false, title: "lock in" },
];
/** Only a subject a student added has papers you can look at and add to. */
const PAPERS: Tab = { to: "papers", label: "papers", end: false, title: "what it's built on" };

export default function SubjectLayout() {
  const { code } = useParams();
  const { entry, view, isOwn } = useSubjectPage(code);
  const own = useOwn(isOwn ? code : undefined);
  const tabs = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const pc = useMedia(PC);
  const { run } = useFocus();
  const subjects = useSubjects();

  // The tab row can scroll sideways on a very narrow phone: bring the open tab into view.
  useEffect(() => {
    const row = tabs.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && tab) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [pathname, view.state]);

  const onPapers = pathname.endsWith("/papers");
  if (!entry || (onPapers && !isOwn)) return <NotFound />;
  // Nothing to count yet: its papers page is the only page it has.
  const empty = isOwn && own.state === "ready" && view.state === "error";
  if (empty && !onPapers) return <Navigate to={`/s/${entry.code}/papers`} replace />;

  const listed = !isOwn && subjects.state === "ready" ? subjects.data.find((s) => s.code === entry.code) : undefined;

  // On a PC every tab has its own headline; phones keep the subject's name.
  const tabList = isOwn ? [...TABS, PAPERS] : TABS;
  const tab = tabList.find((t) => t.to && pathname.includes(`/${t.to}`)) ?? TABS[0]!;

  // The tabs are in the order you'd use them, so each one leads to the next.
  const at = tabList.indexOf(tab);
  const step = (i: number) => {
    const t = tabList[i];
    return t && { to: t.to ? `/s/${entry.code}/${t.to}` : `/s/${entry.code}`, label: t.label };
  };

  return (
    <Campus.Provider value={isOwn ? "PYQ" : "MSU"}>
      {!isOwn && <InviteStrip code={entry.code} />}
      <main className={styles.page}>
        <div className={styles.topBar}>
          {pc && (
            <Link to="/" aria-label="déjà q, back to home" className={styles.home}>
              <span className={styles.brand}>
                déjà <span>q</span>
              </span>
            </Link>
          )}
          <TopLinks className={styles.places} />
          <div className={styles.crumbs}>
            <Back to="/subjects" label="all subjects" />
            {pc && !empty && <span className={styles.badge}>{entry.name}</span>}
          </div>
        </div>

        <h1 className={cx(styles.title, empty && styles.wraps)}>
          {pc && !empty ? tab.title : entry.name}
          <span className={styles.dot}>.</span>
        </h1>

        {view.state === "loading" && <p className={styles.status}>stamping the papers…</p>}
        {isOwn && own.state === "error" && <NotNow status={own.status} next={`/s/${entry.code}`} />}
        {empty && <Outlet />}
        {!isOwn && view.state === "error" && (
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
              {listed && <MineButton code={entry.code} name={entry.name} mine={listed.mine === true} className={styles.mine} />}
            </div>

            <nav ref={tabs} aria-label={`${entry.shortName} sections`} className={styles.tabs}>
              {tabList.map((t) => (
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
            <Steps label="Before and after this page" back={step(at - 1)} next={step(at + 1)} />
          </>
        )}
      </main>
    </Campus.Provider>
  );
}
