// /unlock: your invite link, how far you are, and the classified subjects (SPEC §5).

import { useState } from "react";
import { Link } from "react-router";
import { CATALOG } from "@shared/catalog";
import { COUNTED_PER_NETWORK_PER_DAY, INVITES_PER_UNLOCK, MAX_INVITE_UNLOCKS, RATINGS_TO_COUNT } from "@shared/invites";
import type { MeResponse } from "@shared/types";
import { ShareIcon } from "../../components/Icons";
import { cx, vars } from "../../components/stamp/style";
import { plural } from "../../lib/format";
import { declassify, useMe } from "../../lib/me";
import { useSubjects } from "../../lib/subjects";
import { PageTop } from "./PageTop";
import { Seats } from "./Seats";
import you from "./You.module.css";
import styles from "./Unlock.module.css";

const INVITE_TEXT = "past papers repeat. this app shows which questions keep coming back. come sit with me:";

export default function Unlock() {
  const [me, reload] = useMe();
  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop back={{ to: "/subjects", label: "all subjects" }} />
      <div className={styles.head}>
        <h1 className={cx(you.title, styles.title)}>
          declassify<span>.</span>
        </h1>
        <p className={cx(you.lead, styles.lead)}>Two friends in, one subject unlocked. Declassify means unlock. Legends only.</p>
      </div>

      <section className={styles.invite} aria-label="Invite friends">
        {me.state === "loading" && <p role="status">opening your file…</p>}
        {me.state === "error" && (
          <>
            <p role="status">your invites didn't load. check your connection.</p>
            <button type="button" className={you.primary} onClick={reload}>
              try again
            </button>
          </>
        )}
        {me.state === "ready" && <Invite me={me.data} />}
      </section>

      <Vault me={me.state === "ready" ? me.data : null} onChange={reload} />
    </main>
  );
}

function Invite({ me }: { me: MeResponse }) {
  const [said, setSaid] = useState("");
  const { counted, pending } = me.invites;
  const ready = me.unlocksAvailable;
  const maxed = counted >= INVITES_PER_UNLOCK * MAX_INVITE_UNLOCKS;
  const filled = ready > 0 || maxed ? INVITES_PER_UNLOCK : counted % INVITES_PER_UNLOCK;
  const path = `/i/${me.inviteCode}`;
  const url = `${location.origin}${path}?from=share`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setSaid("copied. now send it.");
    } catch {
      setSaid("couldn't copy. press and hold the link instead.");
    }
  };
  const share = async () => {
    if (!navigator.share) return copy();
    try {
      await navigator.share({ title: "déjà q", text: INVITE_TEXT, url });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) await copy();
    }
  };

  return (
    <>
      <Seats filled={filled} />
      <h2 className={styles.status}>
        {ready > 0
          ? `${plural(ready, "unlock")} ready.`
          : maxed
            ? "all 3 unlocks earned. W."
            : filled === 0
              ? "bring 2 friends."
              : "1 in. 1 to go."}
      </h2>
      {pending > 0 && (
        <p className={styles.pending}>
          {plural(pending, "friend")} opened your link and {pending === 1 ? "isn't" : "aren't"} done yet.
        </p>
      )}

      <p className={styles.link}>
        <span className="dq-sr">Your invite link: </span>
        {location.host}
        <b>{path}</b>
      </p>
      <div className={styles.buttons}>
        <button type="button" className={cx(you.primary, styles.send)} onClick={() => void share()}>
          <ShareIcon />
          send my link
        </button>
        <button type="button" className={styles.copy} onClick={() => void copy()}>
          copy
        </button>
      </div>
      <p className={styles.said} role="status">
        {said}
      </p>

      <details className={styles.rules}>
        <summary>what counts?</summary>
        <ul>
          <li>A friend who has never used déjà q opens your link.</li>
          <li>They pick an alias, open a radar and rate {RATINGS_TO_COUNT} practice questions.</li>
          <li>
            On one wifi or network, {COUNTED_PER_NETWORK_PER_DAY} friends can count per day. Anyone over that counts when they practise on another
            day.
          </li>
          <li>
            {INVITES_PER_UNLOCK} friends make one unlock, up to {MAX_INVITE_UNLOCKS} unlocks.
          </li>
        </ul>
      </details>
    </>
  );
}

/** The locked subjects: blacked out, waiting for papers, or yours. */
function Vault({ me, onChange }: { me: MeResponse | null; onChange: () => void }) {
  const subjects = useSubjects();
  const [busy, setBusy] = useState<string | null>(null);
  const [opened, setOpened] = useState<string[]>([]);
  const [problem, setProblem] = useState("");
  const locked = CATALOG.filter((c) => c.access === "locked").map((entry) => {
    const row = subjects.state === "ready" ? subjects.data.find((s) => s.code === entry.code) : undefined;
    return { ...entry, papers: row?.papers, mine: opened.includes(entry.code) || !!me?.unlocked.includes(entry.code) };
  });
  const empty = subjects.state === "ready" && locked.every((s) => !s.papers);

  const open = async (code: string) => {
    if (busy) return;
    setBusy(code);
    setProblem("");
    try {
      setOpened((await declassify(code)).unlocked);
      onChange();
    } catch {
      setProblem("that didn't open. try again.");
    }
    setBusy(null);
  };

  return (
    <section className={styles.vault} aria-labelledby="vault-title">
      <h2 id="vault-title">classified</h2>
      <ul>
        {locked.map((s, i) => (
          <li key={s.code} className={s.mine ? styles.mine : undefined} style={vars({ i })}>
            <span className={styles.name}>{s.name}</span>
            {s.mine && s.papers ? (
              <Link to={`/s/${s.code}`} className={styles.open}>
                open the radar
              </Link>
            ) : s.papers && me && me.unlocksAvailable > 0 ? (
              <button
                type="button"
                className={styles.open}
                aria-label={`declassify ${s.name}`}
                aria-disabled={busy !== null}
                onClick={() => void open(s.code)}
              >
                declassify
              </button>
            ) : (
              <span className={styles.fact}>{s.papers ? `${plural(s.papers, "paper")} inside` : "papers landing soon"}</span>
            )}
          </li>
        ))}
      </ul>
      <p className={you.problem} role="status">
        {problem}
      </p>
      {empty && <p className={styles.note}>No papers in these yet. Invites you collect now are saved until they land.</p>}
      <p className={styles.note}>
        Got a paper from 2022 or earlier? <Link to="/upload?for=unlock" className={you.inText}>Send it in</Link>: an approved one unlocks a subject too.
        {me && me.contributions.pending > 0 && ` ${plural(me.contributions.pending, "paper")} of yours ${me.contributions.pending === 1 ? "is" : "are"} in review.`}
        {me && me.contributions.approved > 0 && ` ${plural(me.contributions.approved, "paper")} approved. Legend.`}
      </p>
    </section>
  );
}
