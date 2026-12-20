// The "+N aura" pops and the new-tier moment. Mounted once, above every screen.

import { useEffect, useRef, useState } from "react";
import { closeTier, useAura } from "../../lib/aura";
import { useFocus } from "../../lib/focus";
import { useAlias } from "../../lib/subjects";
import { CardFrame } from "../share/CardFrame";
import { ShareSheet } from "../share/ShareSheet";
import { InkStamp } from "../stamp";
import styles from "./Aura.module.css";

const LINE: Record<string, string> = {
  "side character": "the lore starts here.",
  "plot armor": "exams can't write you off now.",
  "final boss": "they have to get past you now.",
  "aura god": "there is nothing above this. W.",
};

export function Aura() {
  const { pops, tier, total } = useAura();
  const { run } = useFocus();
  return (
    <>
      <div className={styles.pops} aria-live="polite">
        {pops.map((p) => (
          <span key={p.id} className={styles.pop}>
            {p.text}
          </span>
        ))}
      </div>
      {tier && !run?.phoneDown && <TierUp tier={tier} total={total ?? 0} />}
    </>
  );
}

function TierUp({ tier, total }: { tier: string; total: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sharing, setSharing] = useState(false);
  const alias = useAlias();
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <>
      <dialog ref={dialog} className={styles.tier} aria-labelledby="tier-title" onClose={() => !sharing && closeTier()}>
        <p className={styles.kicker}>{total.toLocaleString("en-IN")} aura</p>
        <h2 id="tier-title">new tier just dropped.</h2>
        <InkStamp shape="double" tone="red" rotate={-6} land className={styles.stamp}>
          {tier}
        </InkStamp>
        <p>{LINE[tier]}</p>
        <div className={styles.buttons}>
          <button
            type="button"
            onClick={() => {
              setSharing(true);
              dialog.current?.close();
            }}
          >
            flex it
          </button>
          <button type="button" onClick={() => dialog.current?.close()}>
            back to it
          </button>
        </div>
      </dialog>
      <ShareSheet
        open={sharing}
        onClose={() => {
          setSharing(false);
          closeTier();
        }}
        filename="dejaq-tier.png"
        title={`just hit ${tier}`}
        card={
          <CardFrame theme="violet" kicker="TIER UP">
            <div className={styles.card}>
              <p>{alias ?? "someone"} just hit</p>
              <strong>{tier}</strong>
              <span>{total.toLocaleString("en-IN")} aura · earned by studying</span>
            </div>
          </CardFrame>
        }
      />
    </>
  );
}
