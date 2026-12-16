// /i/<code>: what a friend sees when they open an invite link.

import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { CATALOG } from "@shared/catalog";
import { INVITE_CODE, RATINGS_TO_COUNT } from "@shared/invites";
import type { ClaimResponse, MeResponse } from "@shared/types";
import { Disclaimer } from "../../components/Disclaimer";
import { ArrowRight } from "../../components/Icons";
import { cx } from "../../components/stamp/style";
import { claimInvite, getMe } from "../../lib/me";
import { HttpError } from "../../lib/subjects";
import { PageTop } from "./PageTop";
import { Seats } from "./Seats";
import you from "./You.module.css";
import styles from "./Invited.module.css";

const FIRST = CATALOG.find((c) => c.access === "open")!.code;

type Status = ClaimResponse["status"] | "loading" | "broken" | "offline";

const COPY: Record<Status, { title: string; text: string; cta?: [label: string, to: string] }> = {
  loading: { title: "checking your invite…", text: "" },
  welcome: {
    title: "your friend saved you a seat.",
    text: "déjà q reads past papers and shows you which questions keep coming back. Free, no sign-up, no phone number.",
    cta: ["pick your alias", "/start"],
  },
  known: {
    title: "you're already in.",
    text: "Invites only count for people who are new here. Your own link is waiting for you, though.",
    cta: ["get my link", "/unlock"],
  },
  own: {
    title: "that's your own link.",
    text: "Opening it yourself doesn't count, nice try. Send it to a friend who hasn't been here yet.",
    cta: ["get my link", "/unlock"],
  },
  broken: {
    title: "this link is broken.",
    text: "Ask your friend to send it again. You can still look around, everything open is free.",
    cta: ["take me in", "/"],
  },
  offline: { title: "the invite didn't load.", text: "Check your connection and try again." },
};

export default function Invited() {
  const { code = "" } = useParams();
  const [status, setStatus] = useState<Status>("loading");
  const [done, setDone] = useState<MeResponse["invited"]>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!INVITE_CODE.test(code)) return setStatus("broken");
    let live = true;
    claimInvite(code).then(
      async (res) => {
        const me = res.status === "welcome" ? await getMe().catch(() => null) : null;
        if (!live) return;
        setDone(me?.invited ?? null);
        setStatus(res.status);
      },
      (err: unknown) => live && setStatus(err instanceof HttpError && err.status === 404 ? "broken" : "offline"),
    );
    return () => {
      live = false;
    };
  }, [code, attempt]);

  const copy = COPY[status];
  const welcome = status === "welcome";
  const cta = welcome && done?.counted ? (["get my own link", "/unlock"] as const) : welcome && done?.alias ? (["keep going", `/s/${FIRST}/practice`] as const) : copy.cta;

  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop />
      {welcome && <Seats filled={1} joining />}
      <p className={you.kicker}>{welcome ? "YOU'RE INVITED" : "INVITE"}</p>
      <h1 className={cx(you.title, styles.title)} role={status === "loading" ? "status" : undefined}>
        {welcome && done?.counted ? "you're in. it counted." : copy.title}
      </h1>
      <p className={you.lead}>{copy.text}</p>

      {welcome && (
        <ol className={styles.steps} aria-label="What makes the invite count">
          <li className={done?.alias ? styles.ticked : undefined}>pick an alias</li>
          <li className={done?.radar ? styles.ticked : undefined}>open a radar</li>
          <li className={done && done.rated >= RATINGS_TO_COUNT ? styles.ticked : undefined}>rate {RATINGS_TO_COUNT} practice questions</li>
        </ol>
      )}
      {welcome && !done?.counted && <p className={styles.then}>Do all three and it counts towards your friend's next subject.</p>}

      <div className={styles.go}>
        {cta && (
          <Link to={cta[1]} className={you.primary}>
            {cta[0]}
            <ArrowRight />
          </Link>
        )}
        {status === "offline" && (
          <button type="button" className={you.primary} onClick={() => (setStatus("loading"), setAttempt(attempt + 1))}>
            try again
          </button>
        )}
        {welcome && (
          <Link to="/privacy" className={you.textLink}>
            what we store
          </Link>
        )}
      </div>
      <Disclaimer className={you.disclaimer} />
    </main>
  );
}
