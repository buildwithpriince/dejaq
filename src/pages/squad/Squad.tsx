// /squad: the terminal. Who is locked in right now, who has the most aura, and what a
// squad needs: an invite link, leaving, and for its creator removing people.

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { SQUAD_CODE, SQUAD_MAX, SQUAD_NAME, SQUAD_NAME_MAX } from "@shared/squad";
import type { MySquadResponse } from "@shared/types";
import { ArrowRight } from "../../components/Icons";
import { cx } from "../../components/stamp/style";
import { getMine } from "../../lib/session";
import { enterSquad, useBoard } from "../../lib/squad";
import { useAlias, type Loadable } from "../../lib/subjects";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import { Live } from "./Live";
import styles from "./Squad.module.css";

export default function Squad() {
  const [mine, setMine] = useState<Loadable<string | null>>({ state: "loading" });
  const load = () => {
    getMine<MySquadResponse>("/api/squad").then(
      ({ squad }) => setMine({ state: "ready", data: squad?.id ?? null }),
      () => setMine({ state: "error", status: 0 }),
    );
  };
  useEffect(load, []);

  if (mine.state === "loading") return <Message>opening the terminal…</Message>;
  if (mine.state === "error") return <Message retry={load}>the terminal didn't load. check your connection.</Message>;
  if (!mine.data) return <NoSquad onIn={(id) => setMine({ state: "ready", data: id })} />;
  return <Terminal id={mine.data} onGone={() => setMine({ state: "ready", data: null })} />;
}

function Terminal({ id, onGone }: { id: string; onGone: () => void }) {
  const [board, reload] = useBoard(id);
  if (board.state === "ready") return <Live board={board.data} reload={reload} onGone={onGone} />;
  if (board.state === "loading") return <Message>opening the terminal…</Message>;
  if (board.status !== 403) return <Message retry={reload}>the board didn't load. check your connection.</Message>;
  return (
    <Message retry={onGone} label="find another">
      you're not in this squad anymore.
    </Message>
  );
}

function Message({ children, retry, label = "try again" }: { children: ReactNode; retry?: () => void; label?: string }) {
  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop />
      <h1 className={cx(you.title, styles.title)}>
        squad<span>.</span>
      </h1>
      <p className={you.lead} role="status">
        {children}
      </p>
      {retry && (
        <button type="button" className={cx(you.primary, styles.alone)} onClick={retry}>
          {label}
        </button>
      )}
    </main>
  );
}

function NoSquad({ onIn }: { onIn: (id: string) => void }) {
  const alias = useAlias();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const enter = async (path: "/api/squads" | "/api/squads/join", body: object) => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    const res = await enterSquad(path, body);
    if ("id" in res) return onIn(res.id);
    setProblem(res.refusal);
    setBusy(false);
  };
  const create = (e: FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!SQUAD_NAME.test(clean)) return setProblem("3 to 24 characters: letters, numbers, and single spaces or dashes between words.");
    void enter("/api/squads", { name: clean });
  };
  const join = (e: FormEvent) => {
    e.preventDefault();
    // Pasting the whole link works too.
    const clean = code.trim().split("/").at(-1)!.replace(/[\s-]/g, "").toUpperCase();
    if (!SQUAD_CODE.test(clean)) return setProblem("a code is 8 letters and numbers, like the end of the link.");
    void enter("/api/squads/join", { code: clean });
  };

  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop />
      <h1 className={cx(you.title, styles.title)}>
        nobody studies alone<span>.</span>
      </h1>
      <p className={you.lead}>See who is locked in right now, up to {SQUAD_MAX} people. Only your squad sees your alias, status and aura.</p>
      {alias === null ? (
        <div className={styles.needs}>
          <p>your squad needs something to call you.</p>
          <Link to="/start" state="/squad" className={you.primary}>
            pick your alias
            <ArrowRight />
          </Link>
        </div>
      ) : (
        <div className={styles.doors}>
          <form onSubmit={create} noValidate>
            <label htmlFor="squad-name">start a squad</label>
            <input
              id="squad-name"
              value={name}
              maxLength={SQUAD_NAME_MAX}
              placeholder="the backbenchers"
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
            />
            <button type="submit" className={you.primary} aria-disabled={busy}>
              open the terminal
            </button>
          </form>
          <form onSubmit={join} noValidate>
            <label htmlFor="squad-code">got a code?</label>
            <input
              id="squad-code"
              value={code}
              placeholder="8 characters"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(e) => setCode(e.target.value)}
            />
            <button type="submit" className={you.primary} aria-disabled={busy}>
              join
            </button>
          </form>
        </div>
      )}
      <p className={cx(you.problem, styles.problem)} role="status">
        {problem}
      </p>
    </main>
  );
}
