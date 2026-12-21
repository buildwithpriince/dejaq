// Type a few letters, tap your college. Used for the college, and for the university that
// sets its papers. A college that isn't there can be added (it goes to review).

import { useEffect, useId, useRef, useState } from "react";
import { COLLEGE_NAME_MAX, COLLEGE_SEARCH_MAX, COLLEGE_SEARCH_MIN, keyOf, PLACE_MAX, type College } from "@shared/account";
import { addCollege, findColleges } from "../../lib/account";
import { HttpError } from "../../lib/subjects";
import you from "./You.module.css";
import styles from "./Account.module.css";

const WAIT_MS = 250;
const placeOf = (c: College) => [c.university?.name, c.city, c.state].filter(Boolean).join(" · ");

type Props = {
  label: string;
  hint?: string;
  value: College | null;
  onPick: (college: College | null) => void;
  /** Only universities, and nothing can be added. */
  universities?: boolean;
};

export function CollegePicker({ label, hint, value, onPick, universities = false }: Props) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<College[] | null>(null);
  const [more, setMore] = useState(false);
  const [problem, setProblem] = useState("");
  const [adding, setAdding] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const ready = keyOf(typed).length >= COLLEGE_SEARCH_MIN;

  useEffect(() => {
    setFound(null);
    setProblem("");
    if (!ready || value) return;
    let live = true;
    const timer = window.setTimeout(() => {
      findColleges(typed).then(
        (list) => {
          if (!live) return;
          const shown = universities ? list.filter((c) => c.kind === "university") : list;
          setFound(shown);
          setMore(shown.length === COLLEGE_SEARCH_MAX);
        },
        (err: unknown) =>
          live && setProblem(err instanceof HttpError && err.status === 429 ? "that's a lot of searching. wait a few minutes." : "the search didn't load. check your connection."),
      );
    }, WAIT_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [typed, ready, value, universities]);

  const pick = (college: College) => {
    setAdding(false);
    setTyped("");
    onPick(college);
  };

  if (value) {
    return (
      <div className={styles.field}>
        <p className={styles.label}>{label}</p>
        <div className={styles.picked}>
          <p>
            {value.name}
            {placeOf(value) && <small>{placeOf(value)}</small>}
          </p>
          <button
            type="button"
            className={you.quiet}
            aria-label={`change: ${label}`}
            onClick={() => {
              onPick(null);
              window.setTimeout(() => input.current?.focus());
            }}
          >
            change
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <input
        ref={input}
        id={id}
        type="search"
        value={typed}
        maxLength={100}
        autoComplete="off"
        placeholder="type its name or initials"
        aria-describedby={`${id}-hint`}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
      />
      <p id={`${id}-hint`} role="status" className={problem ? you.problem : styles.hint}>
        {problem || (found ? (found.length ? (more ? "lots of these. keep typing to find yours." : `${found.length} found. tap yours.`) : "nothing with that name.") : ready ? "looking…" : (hint ?? ""))}
      </p>
      {found && found.length > 0 && (
        <ul className={styles.found}>
          {found.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => pick(c)}>
                {c.name}
                {placeOf(c) && <small>{placeOf(c)}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!universities && found && !adding && (
        <button type="button" className={you.quiet} onClick={() => setAdding(true)}>
          not listed? add yours
        </button>
      )}
      {!universities && adding && <AddCollege name={typed} onAdded={pick} />}
    </div>
  );
}

function AddCollege({ name: first, onAdded }: { name: string; onAdded: (college: College) => void }) {
  const id = useId();
  const [name, setName] = useState(first);
  const [city, setCity] = useState("");
  const [university, setUniversity] = useState<College | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (busy) return;
    if (keyOf(name).length < 3 || keyOf(city).length < 2) {
      setProblem("give its full name and the city.");
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      onAdded(await addCollege({ name, city, universityId: university?.id ?? null }));
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 0;
      setProblem(
        status === 409
          ? "you've added a few already. pick one from the list."
          : status === 429
            ? "that's a lot of colleges. try again in an hour."
            : "that didn't save. check the name and your connection.",
      );
      setBusy(false);
    }
  };

  return (
    <div className={styles.add} role="group" aria-label="Add your college">
      <div className={styles.field}>
        <label htmlFor={`${id}-name`} className={styles.label}>
          college, full name
        </label>
        <input id={`${id}-name`} value={name} maxLength={COLLEGE_NAME_MAX} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}-city`} className={styles.label}>
          city
        </label>
        <input id={`${id}-city`} value={city} maxLength={PLACE_MAX} autoComplete="off" onChange={(e) => setCity(e.target.value)} />
      </div>
      <CollegePicker universities label="its university, if it has one" value={university} onPick={setUniversity} />
      <p className={styles.hint}>you can use it right away. we check it before others see it in the search.</p>
      <p role="status" className={you.problem}>
        {problem}
      </p>
      <button type="button" className={styles.second} aria-disabled={busy} onClick={() => void add()}>
        add it
      </button>
    </div>
  );
}
