// /privacy: what is stored, what never is, and the button that deletes it (SPEC §4).
// Every line here has to be true of the code. Change both together.

import { useState } from "react";
import { Link } from "react-router";
import { cx } from "../../components/stamp/style";
import { deleteMyData } from "../../lib/me";
import { PageTop } from "./PageTop";
import you from "./You.module.css";
import styles from "./Privacy.module.css";

export default function Privacy() {
  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop />
      <h1 className={cx(you.title, styles.title)}>
        we barely know you<span>.</span>
      </h1>
      <p className={cx(you.lead, styles.lead)}>No account, no tracking, no ads. This is all of it.</p>

      <div className={styles.panels}>
        <section className={styles.never}>
          <h2>never asked</h2>
          <ul>
            <li>
              <s>phone number</s>
            </li>
            <li>
              <s>email</s>
            </li>
            <li>
              <s>location</s>
            </li>
          </ul>
          <p>Your real name too, unless you choose to type it as your alias.</p>
        </section>

        <section className={styles.kept}>
          <h2>what we keep</h2>
          <dl>
            <div>
              <dt>your alias</dt>
              <dd>The name you picked, and whether you said it's your real one.</dd>
            </div>
            <div>
              <dt>a random id</dt>
              <dd>A cookie tells the server it's the same browser. We only store a scrambled copy (a hash) of it.</dd>
            </div>
            <div>
              <dt>your practice</dt>
              <dd>How you rated each question and when it comes back.</dd>
            </div>
            <div>
              <dt>your invites</dt>
              <dd>Whose link you opened, who opened yours, and what you unlocked. Nobody sees who it was, only how many.</dd>
            </div>
            <div>
              <dt>your network, briefly</dt>
              <dd>
                When an invite counts, a scrambled version of part of your IP address stops the same wifi from being used over and over. It's
                deleted after about a week. The full address is never saved by us.
              </dd>
            </div>
          </dl>
          <p>
            Your mock papers, your marks and a copy of the open subjects stay in this browser. Our host, Embarko, runs the server and handles the
            connection.
          </p>
        </section>

        <Delete />
      </div>

      <p className={styles.about}>
        déjà q is a student project, not affiliated with MSU Baroda. Papers are shared by students for revision.
      </p>
    </main>
  );
}

type State = "idle" | "sure" | "busy" | "gone" | "nothing" | "failed";

function Delete() {
  const [state, setState] = useState<State>("idle");
  const run = async () => {
    setState("busy");
    try {
      setState((await deleteMyData()) ? "gone" : "nothing");
    } catch {
      setState("failed");
    }
  };
  const over = state === "gone" || state === "nothing";
  return (
    <section className={styles.erase}>
      <h2>{over ? "gone." : "delete it all"}</h2>
      <p role="status">
        {state === "gone"
          ? "Everything about this browser is deleted. We don't know you anymore."
          : state === "nothing"
            ? "The server had nothing on you. This browser is clean now too."
            : state === "failed"
              ? "that didn't work, nothing was deleted. check your connection and try again."
              : state === "idle"
                ? "Alias, practice, invites and unlocks, in one go."
                : "This can't be undone. Your alias becomes free for anyone, your unlocks are gone, and invites you counted for stop counting."}
      </p>
      <div className={styles.choices}>
        {over ? (
          <Link to="/" className={you.primary}>
            back to home
          </Link>
        ) : state === "idle" ? (
          <button type="button" className={you.primary} onClick={() => setState("sure")}>
            delete my data
          </button>
        ) : (
          <>
            <button type="button" className={cx(you.primary, styles.yes)} aria-disabled={state === "busy"} onClick={() => state !== "busy" && void run()}>
              {state === "busy" ? "deleting…" : "yes, delete it all"}
            </button>
            <button type="button" className={you.quiet} onClick={() => setState("idle")}>
              keep it
            </button>
          </>
        )}
      </div>
    </section>
  );
}
