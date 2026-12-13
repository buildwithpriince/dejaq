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
  className?: string;
};

/** Die-cut sticker: white outline and soft shadow. Pass `to` to make it a link. */
export function Sticker({ children, tone = "lime", shape = "pill", mono, rotate, to, className }: Props) {
  const cls = cx("dq-sticker", `dq-sticker--${tone}`, `dq-sticker--${shape}`, mono && "dq-sticker--mono", className);
  const style = vars({ rot: deg(rotate) });
  if (to) {
    return (
      <Link to={to} className={cls} style={style}>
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
