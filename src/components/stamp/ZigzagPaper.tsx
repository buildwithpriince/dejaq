import type { ReactNode } from "react";
import { cx, deg, vars } from "./style";

type Props = { children: ReactNode; rotate?: number; className?: string };

/** Thermal-receipt paper with zigzag top and bottom edges. */
export function ZigzagPaper({ children, rotate, className }: Props) {
  return (
    <div className={cx("dq-zigzag", className)} style={vars({ rot: deg(rotate) })}>
      {children}
    </div>
  );
}
