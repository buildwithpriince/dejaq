// The way around the app: the same four places on every page. Phones and tablets get a
// full-width bar at the bottom. The Embarko badge always covers the bottom left corner, so
// on a phone it sits in the foot of the bar, under the links.
// A PC gets the same links in the top row of each page.

import { Link, Outlet, ScrollRestoration, useLocation } from "react-router";
import { PC, useMedia } from "../../lib/useMedia";
import { HomeIcon, HourglassIcon, PassportIcon, PeopleIcon } from "../Icons";
import { ScanDone } from "../scan/ScanDone";
import { cx } from "../stamp/style";
import styles from "./Nav.module.css";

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
  return (
    <>
      <Outlet />
      {!pc && !ON_ITS_OWN.test(pathname) && (
        <nav className={styles.bar} aria-label="Main">
          {PLACES.map(({ label, to, under, Icon }) => (
            <Link key={to} to={to} aria-current={current(pathname, to, under)}>
              <Icon size={22} />
              {label}
            </Link>
          ))}
        </nav>
      )}
      <ScanDone />
      <ScrollRestoration />
    </>
  );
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
