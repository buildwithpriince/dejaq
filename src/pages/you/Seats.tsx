import { INVITES_PER_UNLOCK } from "@shared/invites";
import { CheckIcon } from "../../components/Icons";
import { cx, vars } from "../../components/stamp/style";
import styles from "./Seats.module.css";

/** One round seat per friend an unlock needs. `joining` rolls you into the empty one. */
export function Seats({ filled, joining }: { filled: number; joining?: boolean }) {
  const label = joining ? undefined : `${filled} of ${INVITES_PER_UNLOCK} friends in`;
  return (
    <div data-seats="" className={styles.seats} role={joining ? undefined : "img"} aria-label={label} aria-hidden={joining}>
      {Array.from({ length: INVITES_PER_UNLOCK }, (_, i) => {
        const full = i < filled;
        const you = joining && i === filled;
        return (
          <div key={i} className={cx(styles.seat, full && styles.full, you && styles.you)} style={vars({ i })}>
            {joining ? <span>{full ? "them" : "you"}</span> : full ? <CheckIcon size={40} /> : <span>{i + 1}</span>}
          </div>
        );
      })}
    </div>
  );
}
