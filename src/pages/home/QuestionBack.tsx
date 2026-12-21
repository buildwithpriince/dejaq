// The red q on the card that is out: it falls in from above, bounces off "see what repeats"
// and lands on the number of questions that keep coming back.

import { useEffect, useRef } from "react";
import { STILL } from "../../lib/useMedia";
import { flight, middle } from "./hops";
import styles from "./PhoneHome.module.css";

const CARD_OUT = 520; // ms: the card has stopped moving

export function QuestionBack() {
  const chip = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = chip.current!;
    if (window.matchMedia(STILL).matches) return;
    el.style.opacity = "0";
    let fall: Animation | undefined;
    const timer = window.setTimeout(() => {
      el.style.opacity = "";
      const link = el.closest("article")?.querySelector("a");
      if (!link) return;
      const home = middle(el, el);
      const button = middle(link, el);
      const { width, height } = link.getBoundingClientRect();
      const on = { x: button.x + width * 0.28, y: button.y - height / 2 - home.y };
      const from = { x: on.x + 34, y: -130 };
      const { frames, ms, lands } = flight(from, [
        { ...on, top: from.y, ms: 460 },
        { ...home, top: -34, ms: 520 },
      ]);
      // The chip itself flies, so its own middle is where it starts from.
      fall = el.animate(
        frames.map((f) => ({ ...f, transform: `translate(${-home.x}px, ${-home.y}px) ${String(f.transform).replace("translate(-50%, -50%)", "")}` })),
        { duration: ms, easing: "linear" },
      );
      link.animate([{ transform: "none" }, { transform: "translateY(5px) scale(1.01, 0.94)", offset: 0.3 }, { transform: "none" }], { duration: 340, delay: lands[0]!, easing: "ease-out" });
    }, CARD_OUT);
    return () => {
      clearTimeout(timer);
      fall?.cancel();
    };
  }, []);
  return <em ref={chip} className={styles.back} aria-hidden="true" />; // its q is in the CSS: the text stays "10 questions"
}
