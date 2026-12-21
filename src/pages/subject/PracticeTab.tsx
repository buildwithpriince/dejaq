import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildDeck, coverage, nextCard, type PracticeState, type Rating } from "@shared/practice";
import { DAY_MS, istDayStart } from "@shared/time";
import type { PracticeRateResponse, PracticeResponse } from "@shared/types";
import { Disclaimer } from "../../components/Disclaimer";
import { Report } from "../../components/report/Report";
import { InkStamp } from "../../components/stamp";
import { vars } from "../../components/stamp/style";
import { showAura } from "../../lib/aura";
import { RATED } from "../../lib/me";
import { getMine, postMine } from "../../lib/session";
import { forgetList } from "../../lib/subjects";
import { PC, useMedia } from "../../lib/useMedia";
import { useSubjectContext } from "./context";
import { Figure, KeyPoints, SourceTag } from "./QuestionBits";
import styles from "./Practice.module.css";
import shared from "./Subject.module.css";

const BUTTONS: { rating: Rating; label: string; className: string | undefined }[] = [
  { rating: "cooked", label: "cooked", className: styles.cooked },
  { rating: "kinda", label: "kinda", className: styles.kinda },
  { rating: "nailed", label: "nailed it", className: styles.nailed },
];

type Save = { kind: "idle" | "busy" | "saved" | "error"; text?: string };

export default function PracticeTab() {
  const { subject, radar, entry, own } = useSubjectContext();
  const deck = useMemo(() => buildDeck(subject, radar), [subject, radar]);
  const [states, setStates] = useState<ReadonlyMap<string, PracticeState> | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [revealed, setRevealed] = useState(false);
  const [early, setEarly] = useState(false); // "practise anyway" when nothing is due
  const [save, setSave] = useState<Save>({ kind: "idle" });
  const heading = useRef<HTMLHeadingElement>(null);
  const pointsTitle = useRef<HTMLHeadingElement>(null);
  const pc = useMedia(PC);

  const load = useCallback(() => {
    setLoadFailed(false);
    getMine<PracticeResponse>(`/api/practice/${entry.code}`).then(
      (res) => {
        setNow(Date.now());
        setStates(new Map(res.states.map((s) => [s.questionId, s])));
      },
      () => setLoadFailed(true),
    );
  }, [entry.code]);
  useEffect(load, [load]);

  if (!states) {
    return (
      <section aria-label="Practice" className={shared.tabPanel}>
        <p className={shared.status} role="status">
          {loadFailed ? "your practice pile didn't load. check your connection." : "shuffling your pile…"}
        </p>
        {loadFailed && (
          <button type="button" className={shared.more} onClick={load}>
            try again
          </button>
        )}
        <Disclaimer className={shared.disclaimer} />
      </section>
    );
  }

  const next = nextCard(deck, states, now);
  const cover = coverage(subject, states);
  const card = next.kind === "empty" || (next.kind === "caught-up" && !early) ? null : next.card;
  const points = card ? subject.keyPoints[card.question.id] : undefined;

  const rate = async (rating: Rating) => {
    if (!card || save.kind === "busy") return;
    setSave({ kind: "busy" });
    try {
      const { state, aura } = await postMine<PracticeRateResponse>("/api/practice/rate", {
        questionId: card.question.id,
        rating,
      });
      showAura(aura);
      forgetList();
      window.dispatchEvent(new Event(RATED));
      const at = Date.now();
      setStates(new Map(states).set(state.questionId, state));
      setNow(at);
      setRevealed(false);
      setEarly(false);
      setSave({ kind: "saved", text: `stamped. that one's back ${when(state.dueAt, at)}.${aura.gained === 0 ? " no aura, it wasn't due yet." : ""}` });
      requestAnimationFrame(() => {
        window.scrollTo(0, 0);
        heading.current?.focus({ preventScroll: true });
      });
    } catch {
      setSave({ kind: "error", text: "that rating didn't save. tap it again." });
    }
  };

  const reveal = () => {
    setRevealed(true);
    setSave({ kind: "idle" });
    requestAnimationFrame(() => pointsTitle.current?.focus());
  };

  const progress = (
    <>
      <p className={styles.coverText} id="coverage">
        <b>{cover.done}</b> of {cover.total} syllabus topics practised
      </p>
      <progress className={styles.bar} value={cover.done} max={cover.total} aria-labelledby="coverage" />
    </>
  );

  const saved = (
    <p className={save.kind === "error" ? `${styles.save} ${styles.saveError}` : styles.save} role="status">
      {save.text}
    </p>
  );

  const keyPoints = card && revealed && (
    <div className={styles.reveal}>
      <h3 ref={pointsTitle} tabIndex={-1} className={styles.revealTitle}>
        key points
      </h3>
      {points ? <KeyPoints points={points} /> : <p className={styles.meta}>none for this one yet. check your notes.</p>}
    </div>
  );

  const question = card ? (
    <article
      key={card.question.id}
      className={styles.card}
      style={pc ? vars({ fit: card.question.text.length < 80 ? 1 : card.question.text.length < 170 ? 0.76 : 0.58 }) : undefined}
    >
      <p className={styles.kicker}>
        <SourceTag years={card.years} sideQuest={card.sideQuest} />
        {states.has(card.question.id) && <span className={styles.again}>you've seen this one before</span>}
      </p>
      <h2 ref={heading} tabIndex={-1} className={styles.text}>
        {card.question.text}
      </h2>
      <Figure question={card.question} />
      {card.question.unclear && <p className={styles.meta}>[?] means the scan was hard to read there.</p>}
      <p className={styles.meta}>
        {card.question.topic} · {card.question.marks} marks
        {/* in a student's subject the whole paper is reported, on its own page */}
        {!own && <Report type="question" id={card.question.id} className={styles.flag} />}
      </p>
      {!pc && keyPoints}
    </article>
  ) : (
    <div className={`${styles.card} ${styles.done}`}>
      <InkStamp shape="double" tone="green" rotate={-4} land className={styles.doneStamp}>
        ALL CAUGHT UP
      </InkStamp>
      <h2 ref={heading} tabIndex={-1} className={styles.text}>
        {next.kind === "caught-up"
          ? `nothing to review. the next one is back ${when(next.dueAt, now)}.`
          : "no practice questions here yet."}
      </h2>
    </div>
  );

  const buttons = next.kind !== "empty" && (
    <div className={shared.actions}>
      {!card ? (
        <button type="button" className={shared.primary} onClick={() => setEarly(true)}>
          practise anyway
        </button>
      ) : !revealed ? (
        <button type="button" className={shared.primary} onClick={reveal}>
          show key points
        </button>
      ) : (
        <div className={styles.rate} role="group" aria-label="How did it go?">
          {BUTTONS.map((b) => (
            <button key={b.rating} type="button" className={`${styles.rateBtn} ${b.className}`} onClick={() => void rate(b.rating)}>
              {b.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  // On a PC the question stays put and everything you do with it happens beside it.
  if (pc) {
    return (
      <section aria-label="Practice" className={`${shared.tabPanel} ${styles.table}`}>
        {question}
        <div className={styles.side}>
          <div className={styles.progress}>
            {progress}
            {saved}
          </div>
          {keyPoints}
          <div className={styles.next}>
            <p>{!card ? "take the W. or keep going." : revealed ? "how did it go?" : "answer it first. then check."}</p>
            {buttons}
          </div>
        </div>
        <Disclaimer className={shared.disclaimer} />
      </section>
    );
  }

  return (
    <section aria-label="Practice" className={shared.tabPanel}>
      {progress}
      {saved}
      {question}
      <Disclaimer className={shared.disclaimer} />
      {buttons}
    </section>
  );
}

/** "in 10 min", "tomorrow", "in 3 days". Days are IST days, like the schedule. */
function when(dueAt: number, now: number): string {
  if (dueAt - now < 60 * 60_000) return `in ${Math.max(1, Math.round((dueAt - now) / 60_000))} min`;
  const days = Math.round((istDayStart(dueAt) - istDayStart(now)) / DAY_MS);
  return days <= 1 ? "tomorrow" : `in ${days} days`;
}
