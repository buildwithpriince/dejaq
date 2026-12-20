import type { ReactNode } from "react";
import { Link } from "react-router";
import { cx, deg, vars } from "./style";

type Props = {
  children: ReactNode;
  tone?: "lime" | "violet" | "ink" | "red" | "white";
  shape?: "pill" | "tag" | "bubble";
  mono?: boolean;
  rotate?: number;
  to?: string;
  /** Passed along with the link. */
  state?: unknown;
  className?: string;
};

/** Die-cut sticker: white outline and soft shadow. Pass `to` to make it a link. */
export function Sticker({ children, tone = "lime", shape = "pill", mono, rotate, to, state, className }: Props) {
  const cls = cx("dq-sticker", `dq-sticker--${tone}`, `dq-sticker--${shape}`, mono && "dq-sticker--mono", className);
  const style = vars({ rot: deg(rotate) });
  if (to) {
    return (
      <Link to={to} state={state} className={cls} style={style}>
        {children}
      </Link>
    );
  }
  return (
    <span className={cls} style={style}>
      {children}
    </span>
  );
}
