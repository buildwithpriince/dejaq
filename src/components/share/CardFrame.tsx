import type { ReactNode } from "react";
import { APP_HOST, DISCLAIMER } from "@shared/brand";
import styles from "./CardFrame.module.css";

export type CardTheme = "night" | "lime" | "violet" | "paper" | "red";

type Props = {
  theme: CardTheme;
  kicker: string;
  children: ReactNode;
  cta?: string;
};

/**
 * A 360×640 share card (rendered at 3× = 1080×1920). Always carries the big
 * wordmark, the site address and the disclaimer (CLAUDE.md non-negotiables).
 */
export function CardFrame({ theme, kicker, children, cta = "get yours" }: Props) {
  return (
    <div className={`dq-day ${styles.card} ${styles[theme]}`} data-theme={theme}>
      <div className={styles.dots} aria-hidden="true" />
      <p className={styles.kicker}>{kicker}</p>
      <div className={styles.body}>{children}</div>
      <div className={styles.foot}>
        <p className={styles.wordmark}>
          déjà <span className={styles.q}>q</span>
        </p>
        <p className={styles.url}>
          {cta} → {APP_HOST}
        </p>
        <p className={styles.disclaimer}>{DISCLAIMER}</p>
      </div>
    </div>
  );
}
