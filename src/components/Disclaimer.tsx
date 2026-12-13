import { DISCLAIMER } from "@shared/brand";
import styles from "./Disclaimer.module.css";

/** The professor-friendly line. Must appear on every radar, mock paper and share card. */
export function Disclaimer({ tone = "paper", className }: { tone?: "paper" | "night"; className?: string }) {
  return <p className={[styles.line, tone === "night" ? styles.night : "", className].filter(Boolean).join(" ")}>{DISCLAIMER}</p>;
}
