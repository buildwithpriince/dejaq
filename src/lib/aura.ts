// Aura on the client: the last total this device saw, the "+N aura" pops and the
// moment you reach a new tier. The server does all the counting.

import { useSyncExternalStore } from "react";
import { stampName, tierOf, TIERS, type TierName } from "@shared/aura";
import type { AuraGain } from "@shared/types";

export type Pop = { id: number; text: string };
type AuraState = { total: number | null; pops: Pop[]; tier: TierName | null };

const KEY = "dq-aura";
const POP_MS = 2600;

const stored = (): number | null => {
  try {
    const n = Number(localStorage.getItem(KEY) ?? "x");
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  } catch {
    return null; // storage blocked: no pops for what was earned while you were away
  }
};

let state: AuraState = { total: stored(), pops: [], tier: null };
let nextId = 1;
const listeners = new Set<() => void>();

function set(patch: Partial<AuraState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

function setTotal(total: number): void {
  const before = state.total;
  set({ total });
  try {
    localStorage.setItem(KEY, String(total));
  } catch {
    // storage blocked: this page still knows the total
  }
  const rank = (aura: number) => TIERS.findIndex((t) => t.name === tierOf(aura));
  if (before !== null && rank(total) > rank(before)) set({ tier: tierOf(total) });
}

function pop(text: string): void {
  const id = nextId++;
  set({ pops: [...state.pops, { id, text }] });
  window.setTimeout(() => set({ pops: state.pops.filter((p) => p.id !== id) }), POP_MS);
}

const fmt = (n: number) => n.toLocaleString("en-IN");

/** After something that can earn aura: shows what it brought. */
export function showAura(gain: AuraGain): void {
  // The total before this action is known now, so a first-ever gain can reach a tier too.
  if (state.total === null) state = { ...state, total: gain.total - gain.gained };
  setTotal(gain.total);
  if (gain.gained > 0) pop(`+${fmt(gain.gained)} aura`);
  for (const s of gain.stamps) pop(`new stamp: ${stampName(s)}`);
}

/**
 * A total the server told us in passing. More than we knew means something was earned
 * elsewhere (a friend's invite counted, a week as main character), so it pops too.
 * Only `exact` answers may lower it: the subject list can be an older, kept copy.
 */
export function noteTotal(total: number, exact: boolean): void {
  const before = state.total;
  if (before === total || (before !== null && total < before && !exact)) return;
  setTotal(total);
  if (before !== null && total > before) pop(`+${fmt(total - before)} aura`);
}

export const closeTier = () => set({ tier: null });
export const forgetAura = () => set({ total: null, pops: [], tier: null });

const subscribe = (changed: () => void) => {
  listeners.add(changed);
  return () => void listeners.delete(changed);
};
export const useAura = () => useSyncExternalStore(subscribe, () => state);
