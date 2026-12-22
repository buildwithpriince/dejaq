import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { APP_HOST, APP_NAME } from "@shared/brand";
import { MOCK_MARKS, mockSlots, scoreMock, tryMock, type Mock, type MockSlot } from "@shared/mock";
import { mockFile, papersNow } from "@shared/own";
import { computeRadar } from "@shared/radar";
import type { MockFinishResponse, MockStartResponse } from "@shared/types";
import { withUploads } from "@shared/upload";
import { countAction } from "../../lib/count";
import { Disclaimer } from "../../components/Disclaimer";
import { FlapDigit } from "../../components/stamp";
import { showAura } from "../../lib/aura";
import { startFocus, stopFocus } from "../../lib/focus";
import { freshAttempt, loadAttempt, newSeed, saveAttempt, type MockAttempt } from "../../lib/mockAttempt";
import { postMine } from "../../lib/session";
import { forgetList, HttpError } from "../../lib/subjects";
import { papersOf } from "../../lib/uploads";
import { useSubjectContext } from "./context";
import { Figure, KeyPoints, SourceTag } from "./QuestionBits";
import styles from "./Mock.module.css";
import shared from "./Subject.module.css";
import { useSubjectBase } from "../../lib/subjectCode";

export default function MockTab() {
  const base = useSubjectBase();
  const { subject, radar, entry, own } = useSubjectContext();
  const [attempt, setAttempt] = useState<MockAttempt>(() => loadAttempt(entry.code));
  const { marks, seed, startedAt, endedAt, scored, scores } = attempt;
  // Your own papers join in. Once the clock runs, the ones it started with stay, whatever you upload meanwhile.
  // In a subject you added they are all the papers there are.
  const [now] = useState(() => (own ? papersNow(own) : papersOf(entry.code)));
  const papers = startedAt === null ? now : attempt.papers;
  const pool = useMemo(() => {
    const merged = own ? mockFile(own, papers) : withUploads(subject, papers, { sureOnly: true });
    return merged === subject ? { subject, radar } : { subject: merged, radar: computeRadar(merged) };
  }, [subject, radar, own, papers]);
  const mock = useMemo(() => tryMock(pool.subject, pool.radar, { marks, seed }), [pool, marks, seed]);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => saveAttempt(entry.code, attempt), [entry.code, attempt]);

  // null: too few questions for these marks, which only happens in a subject you added.
  const phase = startedAt === null || !mock ? "preview" : endedAt === null ? "running" : scored ? "result" : "marking";
  const deadline = (startedAt ?? 0) + (mock?.minutes ?? 0) * 60_000;

  const update = (patch: Partial<MockAttempt>) => setAttempt((a) => ({ ...a, ...patch }));

  /** Moves on to another step and puts the reader (and the screen reader) at its start. */
  const go = (patch: Partial<MockAttempt>) => {
    update(patch);
    requestAnimationFrame(() => {
      top.current?.scrollIntoView();
      top.current?.focus({ preventScroll: true });
    });
  };

  /** The clock, the focus timer and the server's own start time, all from the same tap. */
  const begin = () => {
    const startedAt = Date.now();
    countAction("start-mock");
    go({ startedAt, papers, runId: null, aura: null });
    void startFocus({ kind: "focus", subject: own ? null : entry.code, byMock: true });
    postMine<MockStartResponse>("/api/mock/start", { subject: entry.code }).then(
      // Only for this paper: you may have quit and started another meanwhile.
      ({ id }) => setAttempt((a) => (a.startedAt === startedAt ? { ...a, runId: id } : a)),
      () => undefined, // the paper works without it, it just brings no aura
    );
  };
  const finish = (at: number) => {
    go({ endedAt: at });
    void stopFocus();
  };
  const quit = () => {
    if (!window.confirm("Quit this paper? The clock resets.")) return;
    go({ startedAt: null, runId: null });
    void stopFocus();
  };

  // Your first score of a paper goes in once. If that fails, it goes the next time you are here.
  const score = mock ? scoreMock(mock, scores) : { obtained: 0, total: marks, percent: 0 };
  const sending = useRef<string | null>(null);
  const { runId } = attempt;
  useEffect(() => {
    if (!mock || phase !== "result" || !runId || sending.current === runId) return;
    sending.current = runId;
    postMine<MockFinishResponse>("/api/mock/finish", { mockId: runId, marksObtained: score.obtained, marksTotal: score.total }).then(
      (res) => {
        countAction("finish-mock");
        showAura(res.aura);
        forgetList();
        setAttempt((a) => (a.runId === runId ? { ...a, runId: null, aura: res.aura.gained } : a));
      },
      (err: unknown) => {
        sending.current = null;
        if (err instanceof HttpError && err.status === 404) setAttempt((a) => (a.runId === runId ? { ...a, runId: null } : a));
      },
    );
  }, [mock, phase, runId, score.obtained, score.total]);

  const setScore = (id: string, value: number | null) =>
    setAttempt((a) => {
      const next = { ...a.scores };
      if (value === null) delete next[id];
      else next[id] = value;
      return { ...a, scores: next };
    });

  return (
    <section aria-label="Mock paper" className={shared.tabPanel}>
      <div ref={top} tabIndex={-1} className={styles.top} />

      {phase === "preview" && (
        <div className={styles.layout}>
          <div className={styles.desk}>
            <div className={styles.controls}>
              <p className={styles.deskTitle}>pick your marks.</p>
              <fieldset className={styles.marksPick}>
                <legend className="dq-sr">Marks</legend>
                {MOCK_MARKS.map((m) => (
                  <label key={m} className={m === marks ? `${styles.pill} ${styles.pillOn}` : styles.pill}>
                    <input
                      type="radio"
                      name="marks"
                      value={m}
                      checked={m === marks}
                      onChange={() => update({ marks: m, seed: newSeed() })}
                    />
                    {m}
                    <span className="dq-sr"> marks</span>
                  </label>
                ))}
              </fieldset>
              <button type="button" className={styles.shuffle} onClick={() => update({ seed: newSeed() })}>
                shuffle
              </button>
            </div>
            {!mock && (
              <p role="status" className={shared.status}>
                not enough questions for a paper of {marks} marks yet. try fewer marks, or <Link to={`${base}/add`}>add another paper</Link>.
              </p>
            )}
            {mock && <div className={`${shared.actions} ${styles.noPrint}`}>
              <button type="button" className={shared.primary} onClick={begin}>
                lock in · {hours(mock.minutes)}
              </button>
              <button type="button" className={shared.secondary} onClick={() => window.print()}>
                print
              </button>
            </div>}
          </div>
          {mock && <Paper key={`${marks}-${seed}`} mock={mock} name={entry.name} />}
        </div>
      )}

      {mock && phase === "running" && (
        <div className={styles.layout} data-one-task="">
          <div className={styles.desk}>
            <Timer deadline={deadline} onEnd={() => finish(deadline)} />
            <div className={`${shared.actions} ${styles.noPrint}`}>
              <button type="button" className={shared.primary} onClick={() => finish(Date.now())}>
                done, mark it
              </button>
              <button type="button" className={shared.secondary} onClick={quit}>
                quit
              </button>
            </div>
          </div>
          <Paper mock={mock} name={entry.name} />
        </div>
      )}

      {mock && phase === "marking" && (
        <Marking
          mock={mock}
          timeUp={endedAt !== null && endedAt >= deadline}
          keyPoints={subject.keyPoints}
          scores={scores}
          onScore={setScore}
          onBack={() => {
            go({ endedAt: null });
            void startFocus({ kind: "focus", subject: own ? null : entry.code });
          }}
          onDone={() => go({ scored: true })}
        />
      )}

      {mock && phase === "result" && (
        <Result
          mock={mock}
          scores={scores}
          aura={attempt.aura}
          practiceTo={`${base}/practice`}
          onEdit={() => go({ scored: false })}
          onNew={() => go(freshAttempt(marks))}
        />
      )}
    </section>
  );
}

// ---------------------------------------------------------------- the paper

function Paper({ mock, name }: { mock: Mock; name: string }) {
  return (
    <article className={styles.paper} data-print="paper">
      <header className={styles.head}>
        <p className={styles.brand}>
          déjà <span className={styles.q}>q</span>
        </p>
        <h2 className={styles.name}>{name}</h2>
        <p className={styles.facts}>
          <span>MOCK PAPER</span>
          <span>{mock.marks} MARKS</span>
          <span>{hours(mock.minutes).toUpperCase()}</span>
        </p>
        <p className={styles.built}>
          Built from past patterns for practice. Not a prediction. Laid out like the {mock.patternYear} paper.
        </p>
        <Disclaimer />
      </header>

      {mock.sections.map((section) => (
        <section key={section.name} className={styles.section}>
          <h3 className={styles.sectionName}>
            <span>{section.name}</span>
            <span>{section.marks} marks</span>
          </h3>
          {section.questions.map((q) => (
            <div key={q.number} className={styles.question}>
              <p className={styles.number}>Q{q.number}</p>
              <div>
                {q.slots.map((slot) => (
                  <Slot key={slot.id} slot={slot} />
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}
      <p className={styles.end}>
        END OF PAPER · {APP_NAME} · {APP_HOST}
      </p>
    </article>
  );
}

function Slot({ slot }: { slot: MockSlot }) {
  const pair = slot.attempt === 1 && slot.options.length === 2;
  return (
    <div className={styles.slot}>
      {slot.options.length > 1 && !pair && (
        <p className={styles.anyOf}>
          Answer any {slot.attempt} of these {slot.options.length}.
        </p>
      )}
      {slot.options.map((o, i) => (
        <div key={o.question.id} className={styles.option}>
          {pair && i === 1 && <p className={styles.or}>OR</p>}
          <div className={styles.row}>
            <p className={styles.text}>
              {slot.label && <b>{slot.label} </b>}
              {o.question.text}
            </p>
            <p className={styles.marks}>
              [{slot.marks}]<span className="dq-sr"> marks</span>
            </p>
          </div>
          <Figure question={o.question} />
          <p className={styles.source}>
            <SourceTag years={o.source.kind === "pyq" ? o.source.years : []} sideQuest={o.source.kind === "side-quest"} upload={o.source.kind === "upload" ? o.source.year : undefined} />
          </p>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- the clock

function Timer({ deadline, onEnd }: { deadline: number; onEnd: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const end = useRef(onEnd);
  end.current = onEnd;
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));

  // Wall-clock based: a locked phone or a throttled tab can't slow the exam down.
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  useEffect(() => {
    if (left === 0) end.current();
  }, [left]);

  const h = Math.floor(left / 3600);
  const m = Math.floor(left / 60) % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return (
    <div className={`${styles.timer} ${styles.noPrint}`}>
      <span className={styles.timerLabel}>LOCKED IN</span>
      <FlapDigit
        value={`${h}:${two(m)}:${two(left % 60)}`}
        label={`${h} hours ${m} minutes left`}
        className={styles.clock}
      />
    </div>
  );
}

// ---------------------------------------------------------------- self-marking

type MarkingProps = {
  mock: Mock;
  timeUp: boolean;
  keyPoints: Record<string, string[]>;
  scores: Record<string, number>;
  onScore: (questionId: string, value: number | null) => void;
  onBack: () => void;
  onDone: () => void;
};

function Marking({ mock, timeUp, keyPoints, scores, onScore, onBack, onDone }: MarkingProps) {
  const score = scoreMock(mock, scores);
  return (
    <div className={styles.layout}>
      <div className={styles.desk}>
        <div className={styles.brief}>
          <h2 className={styles.stepTitle}>{timeUp ? "pens down. mark it." : "now mark it."}</h2>
          <p className={styles.stepNote}>
            Check your answers against the key points and be honest. Didn't attempt it? Leave it empty. In a choice, only your
            best answer counts.
          </p>
          {!timeUp && (
            <button type="button" className={shared.more} onClick={onBack}>
              not done yet? back to the paper
            </button>
          )}
        </div>
        <div className={shared.actions}>
          <button type="button" className={shared.primary} onClick={onDone}>
            see my score · {score.obtained}/{score.total}
          </button>
        </div>
      </div>
      <div>
        <ol className={styles.markList}>
          {mockSlots(mock).flatMap((slot) =>
            slot.options.map((o, i) => {
              const choice = slot.options.length > 1 ? `, choice ${i + 1} of ${slot.options.length}` : "";
              const points = keyPoints[o.question.id];
              return (
                <li key={o.question.id} className={styles.markRow}>
                  <p className={styles.markNo}>
                    Q{slot.id}
                    {choice}
                  </p>
                  <p className={styles.markText}>{o.question.text}</p>
                  <Figure question={o.question} />
                  <div className={styles.markFoot}>
                    {points && (
                      <details className={styles.details}>
                        <summary>key points</summary>
                        <KeyPoints points={points} />
                      </details>
                    )}
                    <label className={styles.markInput}>
                      <span className="dq-sr">
                        Marks for Q{slot.id}
                        {choice}, out of
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={slot.marks}
                        step={0.5}
                        defaultValue={scores[o.question.id] ?? ""}
                        onChange={(e) => onScore(o.question.id, halfMarks(e.target.valueAsNumber, slot.marks))}
                        onBlur={(e) => {
                          e.target.value = String(halfMarks(e.target.valueAsNumber, slot.marks) ?? "");
                        }}
                      />
                      <span>/ {slot.marks}</span>
                    </label>
                  </div>
                </li>
              );
            }),
          )}
        </ol>
        <Disclaimer className={shared.disclaimer} />
      </div>
    </div>
  );
}

/** Half marks between 0 and the question's marks; null when the box is empty. */
const halfMarks = (n: number, max: number): number | null =>
  Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n * 2) / 2)) : null;

// ---------------------------------------------------------------- the verdict

function verdict(percent: number): { stamp: string; tone: "green" | "violet" | "red"; line: string } {
  // 75% is also the NOT COOKED passport stamp rule (SPEC §6).
  if (percent >= 75) return { stamp: "NOT COOKED", tone: "green", line: "that's a W. now cover the topics this paper skipped." };
  if (percent >= 45)
    return { stamp: "KINDA COOKED", tone: "violet", line: "so close. practise the ones that slipped and run it back." };
  return { stamp: "COOKED", tone: "red", line: "better here than in the exam hall. lock in and run it back." };
}

type ResultProps = {
  mock: Mock;
  scores: Record<string, number>;
  aura: number | null;
  practiceTo: string;
  onEdit: () => void;
  onNew: () => void;
};

function Result({ mock, scores, aura, practiceTo, onEdit, onNew }: ResultProps) {
  const score = scoreMock(mock, scores);
  const v = verdict(score.percent);
  return (
    <div className={styles.outcome}>
      <div className={styles.result} data-tone={v.tone}>
        <h2 className={styles.stepTitle}>your score</h2>
        <p className={styles.score}>
          <FlapDigit value={`${score.obtained}/${score.total}`} label={`${score.obtained} out of ${score.total} marks`} />
        </p>
        <p className={styles.percent}>{score.percent}% · marked by you</p>
        <p className={styles.verdict}>{v.stamp}</p>
        <p className={styles.line}>{v.line}</p>
        {aura !== null && (
          <p className={styles.percent}>{aura > 0 ? `+${aura} aura` : "done in under 10 minutes, so no aura for this one"}</p>
        )}
        <button type="button" className={shared.more} onClick={onEdit}>
          change my marks
        </button>
      </div>
      <Disclaimer className={shared.disclaimer} />
      <div className={shared.actions}>
        <button type="button" className={shared.primary} onClick={onNew}>
          new paper
        </button>
        <Link to={practiceTo} className={shared.secondary}>
          practice
        </Link>
      </div>
    </div>
  );
}

/** 80 → "1 h 20 min". */
function hours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h > 0 && `${h} h`, m > 0 && `${m} min`].filter(Boolean).join(" ");
}
