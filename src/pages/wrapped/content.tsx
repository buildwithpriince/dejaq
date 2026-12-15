// The five Wrapped slides' content. Each renders inside a full-screen slide
// (ink = "live") and inside its 360×640 share card (ink = "print").

import type { CatalogEntry } from "@shared/catalog";
import type { Radar } from "@shared/radar";
import type { SubjectFile } from "@shared/subject";
import { FlapDigit, InkStamp, PassportStamp } from "../../components/stamp";
import { deg, vars } from "../../components/stamp/style";
import { marks, pct, plural, yy } from "../../lib/format";
import { PC, useMedia } from "../../lib/useMedia";
import { YearPath } from "../subject/OffenderCard";
import styles from "./Wrapped.module.css";

export type WrappedData = { subject: SubjectFile; radar: Radar; entry: CatalogEntry };
type Ink = "live" | "print";
type Props = { d: WrappedData; ink: Ink };

const STYLE_WORD = { theory: "theory", code: "code", numerical: "numericals", diagram: "diagrams" } as const;
const STYLE_VERB = {
  theory: "explain it in words",
  code: "write the code",
  numerical: "work it out step by step",
  diagram: "draw it out",
} as const;

/** 1. Main character topic. */
export function MainCharacter({ d, ink }: Props) {
  const t = d.radar.clockIt;
  if (!t) return <p className={styles.lead}>not enough papers yet to call a main character.</p>;
  const years = d.radar.basedOn.years.length;
  const words = t.topic.toUpperCase().split(/\s+/);
  const longest = Math.max(...words.map((w) => w.length));
  const others = d.radar.sideQuests.slice(0, 2).map((s) => s.topic.toLowerCase());
  return (
    <>
      <p className={styles.lead}>
        {t.presence === 1 ? (
          <>
            one topic showed up
            <br />
            every. single. year.
          </>
        ) : (
          <>one topic kept showing up.</>
        )}
      </p>
      <div className={styles.bigWordWrap}>
        <p
          className={`${ink === "live" ? "dq-ink--light" : "dq-print"} ${styles.bigWord}`}
          style={vars({ chars: longest, lines: words.length })}
        >
          {words.map((w, i) => (
            <span key={i}>{w}</span>
          ))}
        </p>
        <InkStamp shape="double" tone="lime" rotate={10} ink={ink === "live" ? "live-light" : "print"} className={styles.mainStamp}>
          MAIN <br />
          CHARACTER
        </InkStamp>
      </div>
      <dl className={styles.stats}>
        <div>
          <dt>marks across {plural(d.radar.basedOn.papers, "paper")}</dt>
          <dd>{marks(t.marks)}</dd>
        </div>
        <div>
          <dt>of all marks</dt>
          <dd>{pct(t.marksShare)}</dd>
        </div>
        <div>
          <dt>years present</dt>
          <dd>
            {t.yearsAsked}/{years}
          </dd>
        </div>
      </dl>
      <p className={styles.note}>
        Clock it, then go cover {others.length ? others.join(" and ") : "every other unit"} too. The syllabus doesn't skip units,
        and neither should you.
      </p>
    </>
  );
}

/** 2. Repeat offender alert. */
export function RepeatOffender({ d, ink }: Props) {
  const pc = useMedia(PC) && ink === "live"; // share cards look the same everywhere
  const o = d.radar.repeatOffenders[0];
  if (!o) return <p className={styles.lead}>no repeat offenders. every question was new.</p>;
  const latest = d.subject.questions.find((q) => q.text === o.latestText && o.questionIds.includes(q.id));
  return (
    <>
      <p className={styles.alert}>REPEAT OFFENDER ALERT</p>
      <h2 className={styles.headline}>living rent free since {o.years[0]}.</h2>
      <div className={styles.qcard}>
        <p className={styles.qmeta}>
          Q{latest ? ` · ${latest.marks} MARKS · ${latest.unit.toUpperCase()}` : ""}
        </p>
        <p className={styles.qtext}>{o.latestText}</p>
        {pc ? (
          <YearPath years={d.radar.basedOn.years} asked={o.years} />
        ) : (
          <div className={styles.qstamps}>
            {o.years.map((y, i) => (
              <PassportStamp key={y} year={y} index={i} ink={ink} land={ink === "live"} size={64} />
            ))}
          </div>
        )}
      </div>
      <p className={styles.note}>
        Asked in {o.years.map(yy).join(", ")}. {pc ? "It keeps coming back." : "This question has more stamps than your passport."} Practise it once and it's yours.
      </p>
    </>
  );
}

/** 3. Marks split by question style. */
export function MarksSplit({ d }: Props) {
  const split = [...d.radar.styleSplit].sort((a, b) => b.marks - a.marks).filter((s) => s.marks > 0);
  const top = split[0];
  const second = split[1];
  if (!top) return null;
  return (
    <>
      <p className={styles.alert}>MARKS SPLIT</p>
      <h2 className={styles.headline}>
        it's giving {STYLE_WORD[top.style]}: {top.percent}%
      </h2>
      <ul className={styles.bars}>
        {split.map((s) => (
          <li key={s.style} style={vars({ share: s.percent })}>
            <span className={styles.barLabel}>
              {STYLE_WORD[s.style]} <b>{s.percent}%</b>
            </span>
            <span className={styles.barTrack} aria-hidden="true">
              <span className={styles.barFill} style={{ width: `${Math.max(4, s.percent)}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <p className={styles.note}>
        Most marks want you to {STYLE_VERB[top.style]}.
        {second ? ` Don't sleep on ${STYLE_WORD[second.style]}: ${second.percent}% of marks need you to ${STYLE_VERB[second.style]}.` : ""}
      </p>
    </>
  );
}

/** 4. Side quests: syllabus topics never asked. */
export function SideQuests({ d }: Props) {
  const list = d.radar.sideQuests;
  return (
    <>
      <p className={styles.alert}>SIDE QUESTS · {plural(list.length, "TOPIC").toUpperCase()}</p>
      <h2 className={styles.headline}>never asked. still in the syllabus.</h2>
      <ul className={styles.quests}>
        {list.slice(0, 9).map((t, i) => (
          <li key={t.topic} className={styles.quest} style={vars({ rot: deg([-2, 1.5, -1, 2, -1.5][i % 5]) })}>
            {t.topic.toLowerCase()}
          </li>
        ))}
      </ul>
      <p className={styles.note}>
        Not in {plural(d.radar.basedOn.papers, "paper")} so far, but the syllabus lists them. Don't skip: side quests still count.
      </p>
    </>
  );
}

/** 5. Receipt summary. */
export function ReceiptSummary({ d, ink }: Props) {
  const r = d.radar;
  return (
    <>
      <h2 className={styles.headline}>that's the lore.</h2>
      <div className={`dq-zigzag ${styles.miniReceipt}`} style={vars({ rot: deg(-2) })}>
        <p className={styles.miniBrand}>déjà q</p>
        <hr className={styles.dash} />
        <Row k="SUBJECT" v={d.entry.shortName.toUpperCase()} />
        <Row k="TOP TOPIC" v={(r.clockIt?.topic ?? "-").toUpperCase()} />
        <Row k="MARKS SHARE" v={r.clockIt ? pct(r.clockIt.marksShare) : "-"} />
        <Row k="REPEATS FOUND" v={String(r.repeatOffenders.length)} />
        <Row k="SIDE QUESTS" v={String(r.sideQuests.length)} />
        <hr className={styles.dash} />
        <div className={styles.rowBig}>
          <span>PAPERS READ</span>
          <FlapDigit value={String(r.basedOn.papers).padStart(2, "0")} label={`${r.basedOn.papers} papers`} />
        </div>
        <InkStamp shape="box" tone="red" rotate={-12} ink={ink} className={styles.clocked}>
          CLOCKED
        </InkStamp>
      </div>
    </>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className={styles.row}>
      <span>{k}</span>
      <span>{v}</span>
    </div>
  );
}

export const SLIDES = [
  { key: "main", label: "main character", theme: "night", Content: MainCharacter },
  { key: "repeat", label: "repeat offender", theme: "lime", Content: RepeatOffender },
  { key: "split", label: "marks split", theme: "violet", Content: MarksSplit },
  { key: "quests", label: "side quests", theme: "paper", Content: SideQuests },
  { key: "receipt", label: "receipt", theme: "night", Content: ReceiptSummary },
] as const;
