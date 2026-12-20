// /squad/join/<code>: what a friend sees when they open a squad link. Joining takes a
// tap, because from then on the squad sees your alias.

import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { SQUAD_CODE } from "@shared/squad";
import { ArrowRight } from "../../components/Icons";
import { cx } from "../../components/stamp/style";
import { enterSquad } from "../../lib/squad";
import { useAlias } from "../../lib/subjects";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import styles from "./Squad.module.css";

export default function Join() {
  const { code = "" } = useParams();
  const alias = useAlias();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const clean = code.toUpperCase();
  const valid = SQUAD_CODE.test(clean);
  const back = `/squad/join/${clean}`;

  const join = async () => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    const res = await enterSquad("/api/squads/join", { code: clean });
    if ("id" in res) return navigate("/squad", { replace: true });
    if (res.noAlias) return navigate("/start", { state: back });
    setProblem(res.refusal);
    setBusy(false);
  };

  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop />
      <h1 className={cx(you.title, styles.title)}>
        {valid ? "your squad is boarding" : "this link is broken"}
        <span>.</span>
      </h1>
      <p className={you.lead}>
        {valid
          ? "Lock in together and see who's studying right now. Your squad sees your alias, your status and your aura. Nobody else does."
          : "Ask your friend to send it again, or type the code in yourself."}
      </p>
      <p className={cx(you.problem, styles.problem)} role="status">
        {problem}
      </p>
      <div className={styles.alone}>
        {!valid ? (
          <Link to="/squad" className={you.primary}>
            go to squad
          </Link>
        ) : alias === null ? (
          <Link to="/start" state={back} className={you.primary}>
            pick your alias
            <ArrowRight />
          </Link>
        ) : (
          <button type="button" className={you.primary} aria-disabled={busy} onClick={() => void join()}>
            {alias ? `join as ${alias}` : "join"}
            <ArrowRight />
          </button>
        )}
      </div>
    </main>
  );
}
