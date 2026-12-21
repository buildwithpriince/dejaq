// The landing page on a PC (Phase 3.5). Phones and tablets get Home.tsx instead.
//
//   0 opening   "seen this q before?": the q bounces through the past papers (Opening.tsx)
//   1 wall      you zoom through the hole of that q into a wall of real questions
//   2 repeat    the wall clears and the repeated question stays: its askings slide
//               until the words they share line up
//   3 pattern   those highlighted words shrink into the first squares of the radar
//   then        the subject list slides over the stage
//
// One loop (useStage) turns the scroll position into a few CSS variables, the zoom
// of the headline and the place of the highlights. Colours, layout and everything
// that plays by itself are in DesktopHome.module.css.
//
// The copy never names a university: the subjects come from the data.

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from "react";
import { Link, useLocation } from "react-router";
import { APP_NAME } from "@shared/brand";
import type { Question } from "@shared/subject";
import type { SubjectSummary } from "@shared/types";
import { Disclaimer } from "../../components/Disclaimer";
import { ArrowRight } from "../../components/Icons";
import { TopLinks } from "../../components/nav/Nav";
import { Sticker } from "../../components/stamp";
import { cx, vars } from "../../components/stamp/style";
import { marks, plural, yy } from "../../lib/format";
import { useSubject, type Loadable, type SubjectView } from "../../lib/subjects";
import type { OwnSubjectRow } from "@shared/own";
import { useMedia } from "../../lib/useMedia";
import { HOLE, headlineAt, LETTERS, Q } from "./headline";
import { Opening } from "./Opening";
import { sharedWords, splitAt } from "./sharedWords";
import styles from "./DesktopHome.module.css";

const SCENES = 3; // scroll distance after the hero, in scenes
const ROWS = 7; // topics in the pattern
const WALL_ROWS = 6;
const NUMBER = ["no", "one", "two", "three", "four", "five", "six"];
const REDUCED = "(prefers-reduced-motion: reduce)";

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const part = (t: number, from: number, length: number) => clamp01((t - from) / length);
const ease = (n: number) => n * n * (3 - 2 * n);
const mix = (a: number, b: number, n: number) => a + (b - a) * n;

type OwnProps = { mine: OwnSubjectRow[]; /** Students can log in here. */ ownOn: boolean };
type Props = OwnProps & { subjects: Loadable<SubjectSummary[]>; alias: string | null | undefined; aura: number };

export default function DesktopHome({ subjects, alias, aura, mine, ownOn }: Props) {
  const list = subjects.state === "ready" ? subjects.data : [];
  const first = list.find((s) => s.status === "open");
  const view = useSubject(first?.code ?? "ds");
  const story = first && view.state === "ready" && view.data.radar.repeatOffenders.length > 0 ? view.data : null;

  const track = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const still = useMedia(REDUCED);
  const scene = useStage(track, stage, story !== null, still);
  const behavior = still ? "auto" : "smooth";

  const toStory = () => {
    const el = track.current;
    if (el) window.scrollTo({ top: storyLength(el) / SCENES, behavior });
  };

  // The "subjects" link. Once the story is in, the list sits much lower, so this goes there again.
  const { hash, key } = useLocation();
  const told = story !== null;
  useLayoutEffect(() => {
    if (hash === "#subjects") document.getElementById("subjects")?.scrollIntoView({ behavior: "instant" });
  }, [hash, key, told]);

  return (
    <main className={styles.page}>
      <section ref={track} className={story ? styles.track : undefined} aria-label="What déjà q does">
        <div ref={stage} className={styles.stage} data-scene={scene}>
          {story && first && <Story view={story} s={first} scene={scene} />}
          <Cover />
          <Opening
            years={story?.radar.basedOn.years ?? []}
            to={first ? `/s/${first.code}` : null}
            active={scene === 0}
            still={still}
            onHow={story ? toStory : null}
          />

          <h1 className={styles.logo} aria-label={APP_NAME}>
            <span aria-hidden="true">
              déjà<span> q</span>
            </span>
          </h1>
          <div className={styles.corner}>
            <TopLinks className={styles.places} />
            {alias !== undefined && (
              <Link to={alias ? "/passport" : "/start"} className={styles.jump} viewTransition>
                {alias ? `${alias} · ${aura.toLocaleString("en-IN")}` : "pick your alias"}
                {alias && <span className="dq-sr"> aura, open your passport</span>}
              </Link>
            )}
          </div>
        </div>
      </section>

      <Subjects subjects={subjects} mine={mine} ownOn={ownOn} />
    </main>
  );
}

const Arrow = () => (
  <span className={styles.arrow}>
    <ArrowRight size={22} />
  </span>
);

// ---------------------------------------------------------------- scroll → motion

/** Scroll distance of the story. The last screen of the track is the subject list sliding over it. */
const storyLength = (track: HTMLElement) => track.offsetHeight - window.innerHeight * 2;

/** The scene at a position. x.5 = things are travelling, so no copy is on screen. */
function sceneAt(at: number, still: boolean): number {
  if (still) return Math.round(at);
  if (at < 0.05) return 0;
  if (at < 0.72) return 0.5;
  if (at < 1.34) return 1;
  if (at < 1.62) return 1.5;
  if (at < 2.22) return 2;
  return at < 2.6 ? 2.5 : 3;
}

function useStage(
  track: RefObject<HTMLElement | null>,
  stage: RefObject<HTMLDivElement | null>,
  on: boolean,
  still: boolean,
): number {
  const [scene, setScene] = useState(0);

  useEffect(() => {
    const area = track.current;
    const el = stage.current;
    if (!area || !el) return;
    const zoom = new Zoom(el);
    const chips = new Chips(el);
    let at = -1;
    let frame = 0;
    let last = 0;

    const target = () => {
      const length = storyLength(area);
      const raw = on && length > 0 ? clamp01(-area.getBoundingClientRect().top / length) * SCENES : 0;
      return still ? Math.round(raw) : raw;
    };
    const draw = (t: number) => {
      setScene(sceneAt(t, still));
      zoom.draw(ease(part(t, 0.02, 0.74)));
      el.style.setProperty("--w", t.toFixed(4)); // the rows of the wall slide
      el.style.setProperty("--t", ease(part(t, 1.3, 0.42)).toFixed(4)); // the repeats line up
      chips.draw(part(t, 1.66, 0.24), ease(part(t, 2.18, 0.42)));
    };
    const tick = (now: number) => {
      frame = 0;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const to = target();
      const gap = to - at;
      // follow the scroll softly; never so fast that a scene is skipped over
      at = still || Math.abs(gap) < 0.0008 ? to : at + Math.max(-2 * dt, Math.min(2 * dt, gap * (1 - Math.exp(-dt * 9))));
      draw(at);
      if (at !== to) frame = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const measure = () => {
      zoom.measure();
      chips.measure();
      if (at >= 0) draw(at);
    };

    measure();
    at = target();
    draw(at);
    const resized = new ResizeObserver(measure);
    resized.observe(el);
    void document.fonts.ready.then(measure);
    window.addEventListener("scroll", wake, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      window.removeEventListener("scroll", wake);
    };
  }, [track, stage, on, still]);

  return scene;
}

// ---------------------------------------------------------------- the cover: a sheet of paper with the headline

/** Paper over the whole stage, with the hole of the q cut out of it. Zoom scales all of it. */
function Cover() {
  const far = 60_000;
  return (
    <svg className={styles.cover} aria-hidden="true">
      <g data-zoom>
        <g transform={`translate(${Q.start} 0)`}>
          <path className={styles.sheet} fillRule="evenodd" d={`M${-far} ${-far}L${far} ${-far}L${far} ${far}L${-far} ${far}Z${HOLE.d}`} />
          <path className={styles.lid} d={HOLE.d} />
        </g>
        {LETTERS.map((l, i) => (
          <g key={i} transform={`translate(${l.x} 0)`}>
            <path className={cx(styles.letter, l.ch === "q" && styles.q)} style={vars({ i })} d={l.path} data-q={l.ch === "q" ? "" : undefined} />
          </g>
        ))}
      </g>
    </svg>
  );
}

/** Scales the cover around the hole of the q, until the hole is bigger than the screen. */
class Zoom {
  private readonly svg: SVGSVGElement | null;
  private readonly group: SVGGElement | null;
  private readonly stage: HTMLElement;
  private size = { w: 1, h: 1, em: 1, x: 0, y: 0, scale: 1 };

  constructor(stage: HTMLElement) {
    this.stage = stage;
    this.group = stage.querySelector<SVGGElement>("[data-zoom]");
    this.svg = this.group?.ownerSVGElement ?? null;
  }

  measure() {
    const w = this.svg?.clientWidth ?? 1;
    const h = this.svg?.clientHeight ?? 1;
    const { em, x, y } = headlineAt(w, h);
    const scale = 1.75 * Math.max(w / (HOLE.w * em), h / (HOLE.h * em));
    this.size = { w, h, em, x, y, scale };
    this.stage.style.setProperty("--head", `${y + 215 * em}px`); // below the tail of the q
  }

  /** n: 0 = the opening, 1 = through the hole. */
  draw(n: number) {
    if (!this.group || !this.svg) return;
    const { w, h, em, x, y, scale } = this.size;
    const s = em * scale ** n; // the same factor for every bit of scroll, so the zoom feels even
    const move = ease(part(n, 0, 0.6));
    const hole = Q.start + HOLE.x;
    const cx = mix(x + hole * em, w / 2, move);
    const cy = mix(y - HOLE.y * em, h / 2, move);
    this.group.setAttribute("transform", `translate(${cx - hole * s} ${cy + HOLE.y * s}) scale(${s} ${-s})`);
    this.stage.style.setProperty("--lid", (1.04 * (1 - ease(part(n, 0, 0.12)))).toFixed(3)); // the hole opens
    this.stage.style.setProperty("--wall", part(n, 0.09, 0.14).toFixed(3));
    this.svg.style.visibility = n >= 1 ? "hidden" : "visible";
  }
}

/** The lime highlights: first behind the words the askings share, then squares of the pattern. */
class Chips {
  private chips: HTMLElement[] = [];
  private from: DOMRect[] = [];
  private to: DOMRect[] = [];

  constructor(private readonly stage: HTMLElement) {}

  measure() {
    const all = (name: string) => [...this.stage.querySelectorAll<HTMLElement>(`[data-${name}]`)];
    const box = (el: HTMLElement) => {
      let [x, y] = [0, 0];
      for (let o: HTMLElement | null = el; o && o !== this.stage; o = o.offsetParent as HTMLElement | null) {
        x += o.offsetLeft;
        y += o.offsetTop;
      }
      return new DOMRect(x, y, el.offsetWidth, el.offsetHeight);
    };
    this.chips = all("chip");
    const words = all("words");
    const cells = new Map(all("cell").map((c) => [c.dataset.cell, c]));
    this.from = words.map(box);
    this.to = words.map((w) => cells.get(w.dataset.words)).map((c) => (c ? box(c) : new DOMRect()));
  }

  /** mark: the highlighter is drawn. morph: the mark travels to its square. */
  draw(mark: number, morph: number) {
    const n = this.chips.length;
    this.chips.forEach((chip, i) => {
      const [a, b] = [this.from[i], this.to[i]];
      if (!a || !b) return;
      const drawn = ease(part(mark, (i / n) * 0.6, 0.4));
      const m = ease(part(morph, i * 0.08, 1 - (n - 1) * 0.08));
      chip.style.transform = `translate(${mix(a.x, b.x, m)}px, ${mix(a.y, b.y, m) - Math.sin(m * Math.PI) * 40}px)`;
      chip.style.width = `${mix(a.width * drawn, b.width, m)}px`;
      chip.style.height = `${mix(a.height, b.height, m)}px`;
    });
  }
}

// ---------------------------------------------------------------- scenes 1 to 3

function Story({ view, s, scene }: { view: SubjectView; s: SubjectSummary; scene: number }) {
  const { subject, radar } = view;
  const years = radar.basedOn.years.slice(-4);
  const top = radar.repeatOffenders[0]!;
  const yearOf = new Map(subject.papers.map((p) => [p.paperId, p.year]));
  const twins = top.years
    .slice(-4)
    .map((year) => ({ year, q: subject.questions.find((q) => top.questionIds.includes(q.id) && yearOf.get(q.paperId) === year) }))
    .filter((t): t is { year: number; q: Question } => t.q !== undefined);
  const words = sharedWords(twins.map((t) => t.q.text));
  const sorted = [...radar.topics].sort((a, b) => b.marks - a.marks || b.yearsAsked - a.yearsAsked);
  const rows = sorted.slice(0, ROWS);
  // the repeated question's topic is always in the picture: its highlights land there
  if (!rows.some((t) => t.topic === top.topic)) rows.splice(-1, 1, sorted.find((t) => t.topic === top.topic)!);
  const most = Math.max(1, ...radar.topics.flatMap((t) => years.map((y) => t.heat[y] ?? 0)));
  const copy = (n: number, extra?: string) => cx(styles.copy, extra, scene === n && styles.on);

  return (
    <div className={styles.inside}>
      <Wall questions={subject.questions.map((q) => ({ id: q.id, text: q.text, year: yearOf.get(q.paperId) ?? 0 }))} />
      <div className={copy(1, styles.copyWall)}>
        <h2 className={styles.title}>
          <Words>every question, read.</Words>
        </h2>
        <p className={styles.sub}>
          {subject.questions.length} real questions from {years.length} years of {s.name} papers, sorted by topic and weighed by
          marks.
        </p>
      </div>

      <div className={copy(2)}>
        <h2 className={styles.title}>
          <Words>{`same question. ${NUMBER[top.count] ?? top.count} different years.`}</Words>
        </h2>
        <p className={styles.sub}>
          {new Set(twins.map((t) => t.q.text)).size > 1 && "The wording and numbers change, the question doesn't. "}
          We call these repeat offenders, and {s.name} has {radar.repeatOffenders.length}.
        </p>
      </div>
      {twins.map((t) => (
        <span key={t.year} className={styles.chip} data-chip aria-hidden="true" />
      ))}
      <ol className={styles.twins} aria-hidden={scene !== 2}>
        {twins.map((t, i) => {
          const [before, shared, after] = splitAt(t.q.text, words);
          return (
            <li key={t.year} style={vars({ i, side: i % 2 ? 1 : -1 })}>
              <b>{t.year}</b>
              <p>
                <span>{before}</span>
                <span data-words={`${top.topic}|${t.year}`}>{shared}</span>
                <span>{after}</span>
              </p>
            </li>
          );
        })}
      </ol>

      <div className={copy(3, styles.copyPattern)}>
        <h2 className={styles.title}>
          <Words>now zoom out. that's the pattern.</Words>
        </h2>
        <p className={styles.sub}>Every topic, every year, with its marks. The greener the square, the more marks it got.</p>
        <Link to={`/s/${s.code}`} className={cx(styles.lockIn, styles.light)} viewTransition>
          open the {s.shortName} radar
          <Arrow />
        </Link>
        <Disclaimer className={styles.disclaimer} />
      </div>
      <div className={styles.pattern} aria-hidden="true">
        <span />
        {years.map((y) => (
          <b key={y}>{yy(y)}</b>
        ))}
        {rows.map((t, r) => (
          <div key={t.topic} className={styles.row} style={vars({ r })}>
            <span>{t.topic}</span>
            {years.map((y, i) => {
              const m = t.heat[y] ?? 0;
              const light = `${Math.round((m / most) * 100)}%`;
              return (
                <i key={y} data-cell={`${t.topic}|${y}`} className={m > 0 ? undefined : styles.empty} style={vars({ i, light })}>
                  {m > 0 && marks(m)}
                </i>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** A headline whose words rise into place one after the other. */
function Words({ children }: { children: string }) {
  return children.split(" ").map((word, i) => (
    <span key={i}>
      {i > 0 && " "}
      <span className={styles.word}>
        <span style={vars({ i })}>{word}</span>
      </span>
    </span>
  ));
}

/** Rows of real questions that slide past each other while you scroll. */
function Wall({ questions }: { questions: { id: string; text: string; year: number }[] }) {
  const usable = questions.filter((q) => !q.text.includes("$") && q.text.length < 110);
  const rows = Array.from({ length: WALL_ROWS }, (_, r) => usable.filter((_, i) => i % WALL_ROWS === r).slice(0, 7));
  return (
    <div className={styles.wall} aria-hidden="true">
      {rows.map((row, r) => (
        <p key={r} style={vars({ r, way: r % 2 ? 1 : -1 })}>
          {row.map((q) => (
            <span key={q.id}>
              <b>{yy(q.year)}</b>
              {q.text}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- pick your subject

function Subjects({ subjects, mine, ownOn }: OwnProps & { subjects: Loadable<SubjectSummary[]> }) {
  const list = subjects.state === "ready" ? subjects.data : [];
  const open = list.filter((s) => s.status === "open");
  const soon = list.filter((s) => s.status === "soon");
  const locked = list.filter((s) => s.status === "locked");
  return (
    <section id="subjects" className={styles.subjects}>
      <h2 className={styles.title}>pick your subject.</h2>
      {subjects.state === "loading" && <p className={styles.sub}>loading the lore…</p>}
      {subjects.state === "error" && <p className={styles.sub}>the lore didn't load. check your connection and refresh.</p>}

      {list.length > 0 && (
        <InView className={styles.index}>
          {open.map((s) => (
            <li key={s.code}>
              <Link to={`/s/${s.code}`} className={styles.subject} viewTransition>
                <Name>{s.name}</Name>
                <span className={styles.facts}>
                  {plural(s.papers ?? 0, "paper")}, {plural(s.questions ?? 0, "question")}
                </span>
                <Arrow />
              </Link>
            </li>
          ))}
          {mine.map((s) => (
            <li key={s.code}>
              <Link to={`/s/${s.code}`} className={styles.subject} viewTransition>
                <Name>{s.name}</Name>
                <span className={styles.facts}>{s.papers === 0 ? "no papers yet" : plural(s.papers, "paper")}</span>
                <Arrow />
              </Link>
            </li>
          ))}
          {soon.map((s) => (
            <li key={s.code} className={cx(styles.subject, styles.soon)}>
              <Name>{s.shortName}</Name>
              <Sticker tone="lime" rotate={-3} className={styles.soonTag}>
                papers landing soon
              </Sticker>
            </li>
          ))}
          {locked.length > 0 && (
            <li className={cx(styles.subject, styles.locked)}>
              <div className={styles.bars} aria-hidden="true">
                {locked.map((s, i) => (
                  <span key={s.code} style={vars({ i })} />
                ))}
              </div>
              <p className={styles.facts}>
                {locked.length} more subjects are classified.
                <br />
                Bring 2 friends or drop a pre-2023 paper.
              </p>
              <Link to="/unlock" className={styles.declassify} viewTransition>
                declassify
              </Link>
            </li>
          )}
        </InView>
      )}
      <div className={styles.foot}>
        <Disclaimer className={styles.disclaimer} />
        {ownOn && <Link to="/subjects">add your own subject</Link>}
        <Link to="/upload">add a paper</Link>
        <Link to="/privacy">privacy</Link>
      </div>
    </section>
  );
}

/** A subject name whose letters get lighter close to the mouse, like pressing into them. */
function Name({ children }: { children: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const letters = () => [...(el.current?.querySelectorAll<HTMLElement>("[data-l]") ?? [])];

  const move = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || window.matchMedia(REDUCED).matches) return;
    const boxes = letters().map((l) => ({ l, r: l.getBoundingClientRect() }));
    for (const { l, r } of boxes) {
      const near = 1 - clamp01(Math.abs(e.clientX - (r.left + r.width / 2)) / (r.height * 1.5));
      l.style.fontWeight = String(Math.round(800 - 560 * ease(near)));
    }
  };
  const leave = () => letters().forEach((l) => (l.style.fontWeight = ""));

  return (
    <span ref={el} className={styles.name} onPointerMove={move} onPointerLeave={leave}>
      <span className={styles.srOnly}>{children}</span>
      <span aria-hidden="true">
        {[...children].map((ch, i) => (
          <span key={i} data-l="">
            {ch}
          </span>
        ))}
      </span>
    </span>
  );
}

/** The subject list. Gets its class when it scrolls into view, so the names can rise. */
function InView({ className, children }: { className: string | undefined; children: ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => e?.isIntersecting && setSeen(true), { threshold: 0.15 });
    if (list.current) watch.observe(list.current);
    return () => watch.disconnect();
  }, []);
  return (
    <ul ref={list} className={cx(className, seen && styles.seen)}>
      {children}
    </ul>
  );
}
