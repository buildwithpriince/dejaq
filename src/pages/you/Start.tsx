// Alias onboarding (docs/design/B2-Alias). An alias is already rolled when the page
// opens, so "that's me" is one tap, and "skip" is always there.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { ALIAS, ALIAS_MAX, rollAlias, rollAliases } from "@shared/alias";
import { ArrowRight, DiceIcon } from "../../components/Icons";
import { cx, vars } from "../../components/stamp/style";
import { getMe, isInvited, saveAlias } from "../../lib/me";
import { HttpError, useAccountsOn, useAlias, useSubjects } from "../../lib/subjects";
import { PageTop } from "./PageTop";
import you from "./You.module.css";
import styles from "./Start.module.css";

const PROBLEM: Record<number, string> = {
  409: "someone already has that one. add a number or roll again.",
  422: "that one won't fly. pick another.",
  429: "that's a lot of names. try again in an hour.",
};

export default function Start() {
  const [alias, setAlias] = useState(rollAlias);
  const [real, setReal] = useState(false);
  const [chips] = useState(() => rollAliases(5).sort((a, b) => a.length - b.length));
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [rolling, setRolling] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const touched = useRef(false);
  const timer = useRef(0);
  const invited = isInvited();
  const current = useAlias();
  const accounts = useAccountsOn();
  const subjects = useSubjects();
  const navigate = useNavigate();
  const { state } = useLocation();

  const open = subjects.state === "ready" ? subjects.data.find((s) => s.status === "open") : undefined;
  // Back to the screen that asked, else on to the next invite step, else home.
  const next = typeof state === "string" && state.startsWith("/") ? state : invited && open ? `/s/${open.code}` : "/";

  // Changing an alias starts from the one you have.
  useEffect(() => {
    if (!current) return;
    getMe().then(
      (me) => {
        if (touched.current || !me.alias) return;
        setAlias(me.alias);
        setReal(me.usesRealName);
      },
      () => undefined,
    );
  }, [current]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const pick = (name: string) => {
    touched.current = true;
    window.clearTimeout(timer.current);
    setRolling(false);
    setProblem("");
    setAlias(name);
  };

  /** The name runs through a few others before it lands. */
  const roll = () => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    pick(rollAlias());
    if (still) return;
    setRolling(true);
    let left = 6;
    const tick = () => {
      setAlias(rollAlias());
      if (--left > 0) timer.current = window.setTimeout(tick, 30 + (6 - left) * 14);
      else setRolling(false);
    };
    timer.current = window.setTimeout(tick, 30);
  };

  const toggleReal = () => {
    const on = !real;
    pick(on ? "" : rollAlias());
    setReal(on);
    if (on) input.current?.focus();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || rolling) return;
    if (!ALIAS.test(alias)) {
      setProblem("3 to 20 characters: letters, numbers and _.");
      input.current?.focus();
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      await saveAlias({ alias, usesRealName: real });
      navigate(next);
    } catch (err) {
      setProblem(PROBLEM[err instanceof HttpError ? err.status : 0] ?? "that didn't save. check your connection and try again.");
      setBusy(false);
    }
  };

  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop>
        <button type="button" className={you.quiet} onClick={() => navigate(next)}>
          skip
        </button>
      </PageTop>

      <p className={cx(you.kicker, styles.kicker)}>{invited ? "STEP 1 / 3 · PICK YOUR ALIAS" : "PICK YOUR ALIAS"}</p>
      <h1 className={cx(you.title, styles.title)}>who are you on the leaderboard?</h1>
      <p className={you.lead}>An alias keeps you private. Other students see this name, not your real one.
        {accounts && current === null && (
          <>
            {" "}
            <Link to="/account" className={you.inText}>
              Been here before? Log in.
            </Link>
          </>
        )}
      </p>

      <form className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
        <div className={cx(styles.name, rolling && styles.rolling)}>
          <label htmlFor="alias" className="dq-sr">
            {real ? "Your name" : "Alias"}
          </label>
          <input
            ref={input}
            id="alias"
            value={alias}
            style={vars({ chars: alias.length })}
            onChange={(e) => pick(e.target.value.replace(/[\s-]+/g, "_").replace(/[^A-Za-z0-9_]/g, "").slice(0, ALIAS_MAX))}
            placeholder={real ? "first_last" : ""}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby="alias-rules alias-problem"
            aria-invalid={problem !== ""}
          />
          {!real && (
            <button type="button" onClick={roll} aria-label="Roll one for me" className={styles.dice}>
              <DiceIcon />
            </button>
          )}
        </div>
        <p id="alias-rules" className={styles.rules}>
          {real ? "letters, numbers, _ only." : "tap the dice if you don't want to think. letters, numbers, _ only."}
        </p>
        <p id="alias-problem" role="status" className={cx(you.problem, styles.problem)}>
          {problem}
        </p>

        <div className={styles.rest}>
          {!real && (
            <div className={styles.steal}>
              <h2>or steal one</h2>
              <div className={styles.chips}>
                {chips.map((name) => (
                  <button key={name} type="button" onClick={() => pick(name)} aria-pressed={alias === name}>
                    {name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button type="button" role="switch" aria-checked={real} onClick={toggleReal} className={styles.real}>
            <span className={styles.track} aria-hidden="true">
              <span />
            </span>
            <span>
              use my real name instead
              <small>{real ? "your squad will see this name" : "off · recommended for privacy"}</small>
            </span>
          </button>
          <button type="submit" className={cx(you.primary, styles.submit)} aria-disabled={busy}>
            that's me
            <ArrowRight />
          </button>
        </div>
      </form>
    </main>
  );
}
