import type { ReactNode } from "react";
import { cx, deg, vars } from "./style";

type Props = { children: ReactNode; rotate?: number; className?: string; as?: "div" | "section" | "li" | "article" };

/** White paper slip with a torn bottom edge. */
export function TornSlip({ children, rotate, className, as: Tag = "div" }: Props) {
  return (
    <Tag className={cx("dq-torn", className)} style={vars({ rot: deg(rotate) })}>
      {children}
    </Tag>
  );
}
