import { THEME_CHOICES, useTheme } from "../lib/theme";
import { cx } from "./stamp/style";
import styles from "./ThemeSwitch.module.css";

/** Day paper, night paper, or whatever the phone or PC is set to. Three radios, so keys and readers get it free. */
export function ThemeSwitch({ className }: { className?: string }) {
  const [choice, setChoice] = useTheme();
  return (
    <fieldset className={cx(styles.box, className)}>
      <legend className={styles.legend}>paper</legend>
      <div className={styles.row}>
        {THEME_CHOICES.map(({ value, label }) => (
          <label key={value} className={styles.option}>
            <input
              type="radio"
              name="dq-theme"
              value={value}
              checked={choice === value}
              onChange={() => setChoice(value)}
              className={styles.input}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <p className={styles.hint}>auto follows your phone or PC. night paper for the late lock in.</p>
    </fieldset>
  );
}
