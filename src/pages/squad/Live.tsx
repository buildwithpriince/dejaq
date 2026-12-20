// The squad's live board (docs/design/B2-Squad): departures, top flyers, settings.

import { useEffect, useState } from "react";
import { Link } from "react-router";
import { tierOf } from "@shared/aura";
import type { BoardStatus } from "@shared/focus";
import type { SquadMember, Title } from "@shared/types";
import { ArrowRight, ShareIcon } from "../../components/Icons";
import { Report } from "../../components/report/Report";
import { FlapDigit, InkStamp } from "../../components/stamp";
import { cx } from "../../components/stamp/style";
import { plural } from "../../lib/format";
import { postMine, send } from "../../lib/session";
import type { Board } from "../../lib/squad";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import styles from "./Squad.module.css";

const FLYING: BoardStatus[] = ["boarding", "in flight", "phone down"];
const NO_ALIAS = "no alias yet";

/** 4 320 000 → "1:12". */
const hm = (ms: number) => `${Math.floor(ms / 3_600_000)}:${String(Math.floor(ms / 60_000) % 60).padStart(2, "0")}`;
const num = (n: number) => n.toLocaleString("en-IN");

function statusText(m: SquadMember, sinceMs: number): string {
  if (m.status === "break") return "DELAYED · BREAK";
  if (m.status === "in flight" || m.status === "phone down") return `${m.status.toUpperCase()} ${hm(m.elapsedMs + sinceMs)}`;
  return m.status.toUpperCase();
}

type Props = { board: Board; reload: () => void; onGone: () => void };

export function Live({ board, reload, onGone }: Props) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const since = Math.max(0, now - board.at);
  const flying = board.members.filter((m) => FLYING.includes(m.status)).length;
  const seconds = board.todaySeconds + flying * Math.floor(since / 1000);
  const [h, m] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60];
  const total = [h, m, seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");

  return (
    <main className={cx(you.page, styles.page, styles.live)}>
      <PageTop>
        <InviteLink code={board.code} name={board.name} />
      </PageTop>
      <div className={styles.head}>
        <p className={styles.gate}>TERMINAL {board.code} · SQUAD ONLY</p>
        <h1 className={cx(you.title, styles.name)}>
          {board.name}
          <span>.</span>
        </h1>
      </div>

      <section className={styles.board} aria-label="Who is locked in">
        <p className={styles.boardTop}>
          <span>LOCKED IN TOGETHER TODAY</span>
          <span>{flying > 0 ? `${flying} LIVE` : "QUIET"}</span>
        </p>
        <FlapDigit value={total} label={`${h} hours ${m} minutes together today`} className={styles.clock} />
        <table className={styles.rows}>
          <thead>
            <tr>
              <th scope="col">ALIAS</th>
              <th scope="col">SUBJ</th>
              <th scope="col">STATUS</th>
            </tr>
          </thead>
          <tbody>
            {board.members.map((p) => (
              <tr key={p.ref} data-status={p.status}>
                <th scope="row">
                  {p.alias ?? NO_ALIAS}
                  {p.you && <i> (you)</i>}
                </th>
                <td>{p.subject?.toUpperCase() ?? "—"}</td>
                <td>{statusText(p, since)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className={styles.side}>
        <Flyers board={board} />
        <Link to="/focus" className={styles.boardIt}>
          board the session
          <span>
            <ArrowRight />
          </span>
        </Link>
        <Manage board={board} reload={reload} onGone={onGone} />
      </div>
    </main>
  );
}

function InviteLink({ code, name }: { code: string; name: string }) {
  const [said, setSaid] = useState("");
  const url = `${location.origin}/squad/join/${code}`;
  const share = async () => {
    try {
      if (navigator.share) return await navigator.share({ title: "déjà q", text: `come lock in with ${name}:`, url });
      await navigator.clipboard.writeText(url);
      setSaid("link copied");
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) setSaid(`code ${code}`);
    }
  };
  return (
    <button type="button" className={styles.invite} onClick={() => void share()}>
      <ShareIcon size={15} />
      <span aria-live="polite">{said || "invite"}</span>
    </button>
  );
}

// ---------------------------------------------------------------- top flyers

const seat = (i: number) => `${i + 1}${"ABCDEF"[i % 6]}`;

function Flyers({ board }: { board: Board }) {
  const [week, setWeek] = useState(false);
  const score = (m: SquadMember) => (week ? m.weekAura : m.aura);
  const ranked = [...board.members].sort((a, b) => score(b) - score(a));
  const { solved, improved, streak } = board.titles;
  const titles: [string, Title, (n: number) => string][] = [
    ["most solved", solved, (n) => plural(n, "question")],
    ["most improved", improved, (n) => `+${num(n)} on last week`],
    ["longest streak", streak, (n) => plural(n, "day")],
  ];

  return (
    <section className={styles.flyers} aria-labelledby="flyers">
      <div className={styles.flyersTop}>
        <h2 id="flyers">top flyers · aura</h2>
        <div role="group" aria-label="Aura from" className={styles.tabs}>
          <button type="button" aria-pressed={!week} onClick={() => setWeek(false)}>
            all-time
          </button>
          <button type="button" aria-pressed={week} onClick={() => setWeek(true)}>
            this week
          </button>
        </div>
      </div>
      <ol className={styles.passes}>
        {ranked.map((m, i) => (
          <li key={m.ref}>
            {i === 0 && (
              <>
                <p className={styles.route} aria-hidden="true">
                  COOKED → NOT COOKED
                </p>
                <InkStamp shape="box" tone="red" rotate={-9} className={styles.first}>
                  first class
                </InkStamp>
              </>
            )}
            <p className={styles.seat}>SEAT {seat(i)}</p>
            <p className={styles.flyer}>
              {m.alias ?? NO_ALIAS}
              {m.you && <i> (you)</i>}
            </p>
            <p className={styles.facts}>
              <span>AURA {num(score(m))}</span>
              <span>{tierOf(m.aura).toUpperCase()}</span>
            </p>
            <span className={styles.rank} aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
          </li>
        ))}
      </ol>
      {titles.some(([, t]) => t) && (
        <dl className={styles.titles}>
          {titles.map(
            ([name, t, text]) =>
              t && (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>
                    <b>{board.members.find((m) => m.ref === t.ref)?.alias ?? NO_ALIAS}</b> {text(t.value)}
                  </dd>
                </div>
              ),
          )}
        </dl>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- people

function Manage({ board, reload, onGone }: Props) {
  const [said, setSaid] = useState("");
  const boss = board.members.some((m) => m.you && m.creator);
  const base = `/api/squads/${board.id}`;

  /** Asks first, then does it. */
  const ask = async (question: string, work: () => Promise<unknown>, done: () => void) => {
    if (!window.confirm(question)) return;
    try {
      await work();
      done();
    } catch {
      setSaid("that didn't work. try again.");
    }
  };
  const tell = (text: string) => () => {
    setSaid(text);
    reload();
  };

  return (
    <details className={styles.manage}>
      <summary>squad settings</summary>
      <ul>
        {board.members.map((m) => {
          const name = m.alias ?? "this member";
          return (
            <li key={m.ref}>
              <span>
                {m.alias ?? NO_ALIAS}
                {m.creator && <small> runs this squad</small>}
              </span>
              {!m.you && m.alias && <Report type="alias" id={m.ref} label={`report ${name}`} />}
              {boss && !m.you && (
                <button
                  type="button"
                  aria-label={`remove ${name}`}
                  onClick={() =>
                    void ask(
                      `Remove ${name}? The old join link stops working too.`,
                      () => send("DELETE", `${base}/members/${m.ref}`),
                      tell("removed. the old link is dead, so send the new one."),
                    )
                  }
                >
                  remove
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className={styles.tools}>
        {boss && (
          <button
            type="button"
            onClick={() =>
              void ask(
                "Make a new join link? The old one stops working.",
                () => postMine(`${base}/rotate-code`, {}),
                tell("new code, same squad."),
              )
            }
          >
            new join code
          </button>
        )}
        <button
          type="button"
          onClick={() => void ask(`Leave ${board.name}? You need the link to come back.`, () => send("DELETE", `${base}/members/me`), onGone)}
        >
          leave squad
        </button>
      </p>
      <p role="status" className={styles.said}>
        {said}
      </p>
    </details>
  );
}
