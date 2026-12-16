import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { RATINGS_TO_COUNT } from "@shared/invites";
import type { MeResponse } from "@shared/types";
import { plural } from "../../lib/format";
import { getMe, isInvited, RATED, rememberInvited } from "../../lib/me";
import styles from "./InviteStrip.module.css";

/** For a device that came through an invite link: the next step until the invite counts. */
export function InviteStrip({ code }: { code: string }) {
  const { pathname } = useLocation();
  const [active] = useState(isInvited);
  const [done, setDone] = useState<MeResponse["invited"]>(null);

  useEffect(() => {
    if (!active) return;
    let live = true;
    const load = () =>
      void getMe().then(
        (me) => {
          if (!me.invited || me.invited.counted) rememberInvited(false);
          if (live) setDone(me.invited);
        },
        () => undefined, // only a reminder: say nothing when it can't load
      );
    load();
    window.addEventListener(RATED, load);
    return () => {
      live = false;
      window.removeEventListener(RATED, load);
    };
  }, [active, pathname]);

  if (!done) return null;
  const left = RATINGS_TO_COUNT - done.rated;
  return (
    <aside className={styles.strip} aria-label="Your invite">
      <p role="status">
        {done.counted ? (
          <>
            that counted for your friend. <Link to="/unlock">get your own link</Link>
          </>
        ) : !done.alias ? (
          <>
            your friend's invite needs a name from you. <Link to="/start">pick your alias</Link>
          </>
        ) : left > 0 ? (
          <>
            {plural(left, "practice question")} to go and your friend's invite counts.{" "}
            {!pathname.endsWith("/practice") && <Link to={`/s/${code}/practice`}>practise</Link>}
          </>
        ) : (
          "you're done. this network is full for today, so it counts when you practise on another day."
        )}
      </p>
    </aside>
  );
}
