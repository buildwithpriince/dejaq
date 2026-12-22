import { usePaper, useTheme } from "../lib/theme";
import { MoonIcon, SunIcon } from "./Icons";
import { cx } from "./stamp/style";
import styles from "./ThemeToggle.module.css";

/**
 * One tap between day and night paper, at the top of the pages. The icon is the paper on screen
 * (in auto too, where the phone decides); a tap picks the other one and keeps it. "auto" lives on
 * the three-way switch on /passport, which shows the same choice.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const paper = usePaper();
  const [, setTheme] = useTheme();
  const night = paper === "dark";
  return (
    <button
      type="button"
      className={cx(styles.toggle, className)}
      aria-label={night ? "switch to day paper" : "switch to night paper"}
      onClick={() => setTheme(night ? "light" : "dark")}
    >
      {night ? <MoonIcon /> : <SunIcon />}
    </button>
  );
}
