// The way around the app: the same four places on every page. Phones and tablets get a
// full-width bar at the bottom. The Embarko badge always covers the bottom left corner, so
// on a phone it sits in the foot of the bar, under the links.
// A PC gets the same links in the top row of each page.

import { useEffect } from "react";
import { Link, Navigate, Outlet, ScrollRestoration, useLocation } from "react-router";
import { countPage } from "../../lib/count";
import { clock, useFocus } from "../../lib/focus";
import { PC, useMedia } from "../../lib/useMedia";
import { HomeIcon, HourglassIcon, PassportIcon, PeopleIcon } from "../Icons";
import { ScanDone } from "../scan/ScanDone";
import { cx } from "../stamp/style";
import styles from "./Nav.module.css";
import { TourBar } from "./TourBar";

const PLACES = [
  // On a PC the home page opens with the story, so this goes straight to the list.
  { label: "home", to: "/", pc: { label: "subjects", to: "/#subjects" }, under: /^\/($|s\/|subjects|upload|unlock)/, Icon: HomeIcon },
  { label: "focus", to: "/focus", under: /^\/(focus|break)/, Icon: HourglassIcon },
  { label: "squad", to: "/squad", under: /^\/squad/, Icon: PeopleIcon },
  { label: "passport", to: "/passport", under: /^\/(passport|account)/, Icon: PassportIcon },
];

/** Pages that are one task, with their own way out. */
const ON_ITS_OWN = /^\/(start|admin|i\/.*|squad\/join\/.*|s\/[^/]+\/wrapped)\/?$/;

/** Around every page: the bar on phones, and a new page starts at its top. */
export function Shell() {
  const { pathname } = useLocation();
  const pc = useMedia(PC);
  usePageTitle(pathname);
  // /s/DS is the same subject as /s/ds: codes are lower case, so a link typed with capitals still lands.
  const typed = /^\/s\/([^/]*[A-Z][^/]*)(\/.*)?$/.exec(pathname);
  useEffect(() => {
    if (!typed) countPage(pathname);
  }, [pathname]);
  if (typed) return <Navigate to={`/s/${typed[1]!.toLowerCase()}${typed[2] ?? ""}`} replace />;
  return (
    <>
      <TourBar />
      <Outlet />
      {!pc && !ON_ITS_OWN.test(pathname) && (
        <nav className={styles.bar} aria-label="Main">
          {PLACES.map(({ label, to, under, Icon }) => (
            <Link key={to} to={to} aria-current={current(pathname, to, under)}>
              <Icon size={22} />
              {to === "/focus" ? <FocusLabel label={label} /> : label}
            </Link>
          ))}
        </nav>
      )}
      <ScanDone />
      <ScrollRestoration />
    </>
  );
}

/** "focus", or the time while a focus is running, so it is never forgotten on another page. */
function FocusLabel({ label }: { label: string }) {
  const { run } = useFocus();
  if (!run) return <>{label}</>;
  return (
    <>
      <span aria-hidden="true">{run.kind === "focus" ? clock(run.shownMs) : "break"}</span>
      <span className="dq-sr">{label}</span>
    </>
  );
}

const TITLES: [RegExp, string][] = [
  [/^\/subjects\/new/, "new subject"],
  [/^\/subjects/, "your subjects"],
  [/^\/focus/, "lock in"],
  [/^\/break/, "brain break"],
  [/^\/squad/, "squad"],
  [/^\/passport\/stamps/, "my stamps"],
  [/^\/passport/, "passport"],
  [/^\/(start|account)/, "log in"],
  [/^\/unlock/, "declassify"],
  [/^\/upload/, "add a paper"],
  [/^\/privacy/, "privacy"],
  [/^\/judge/, "judge's tour"],
  [/^\/admin/, "admin"],
  [/^\/s\/[^/]+\/wrapped/, "wrapped"],
  [/^\/s\/[^/]+\/receipt/, "receipt"],
  [/^\/s\/[^/]+\/(add|topics)/, "add a paper"],
];

/** Every page names itself in the browser tab, history and recents. A subject names itself (SubjectLayout). */
function usePageTitle(pathname: string) {
  useEffect(() => {
    const hit = TITLES.find(([re]) => re.test(pathname));
    if (hit) document.title = `${hit[1]} · déjà q`;
    else if (pathname === "/") document.title = "déjà q";
  }, [pathname]);
}

/** The links in the top row of a page, on a PC only. */
export function TopLinks({ className }: { className?: string }) {
  const { pathname } = useLocation();
  const pc = useMedia(PC);
  if (!pc || ON_ITS_OWN.test(pathname)) return null;
  return (
    <nav className={cx(styles.links, className)} aria-label="Main">
      {PLACES.map(({ label, to, pc: onPc, under }) => (
        // At the top of home no place is open yet: it is the front door.
        <Link key={to} to={onPc?.to ?? to} aria-current={pathname === "/" ? undefined : current(pathname, to, under)}>
          {onPc?.label ?? label}
        </Link>
      ))}
    </nav>
  );
}

const current = (pathname: string, to: string, under: RegExp) => (pathname === to ? "page" : under.test(pathname) ? "true" : undefined);
