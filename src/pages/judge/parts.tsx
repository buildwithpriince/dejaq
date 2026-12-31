// The judge's tour: its front page and the sample pages, one download for all of them.

import { useState } from "react";
import { PassportView } from "../passport/Passport";
import { StampsView } from "../passport/Stamps";
import { Live } from "../squad/Live";
import { sampleBoard, sampleMe } from "./sample";

export { default as Judge } from "./Judge";
export { default as JudgeUpload } from "./JudgeUpload";

const nothing = () => undefined;

export function JudgeSquad() {
  const [board] = useState(() => sampleBoard(Date.now()));
  return <Live board={board} reload={nothing} onGone={nothing} sample />;
}

export function JudgePassport() {
  const [data] = useState(() => sampleMe(Date.now()));
  return <PassportView me={{ state: "ready", data }} reload={nothing} sample />;
}

export function JudgeStamps() {
  const [data] = useState(() => sampleMe(Date.now()));
  return <StampsView me={{ state: "ready", data }} reload={nothing} sample />;
}
