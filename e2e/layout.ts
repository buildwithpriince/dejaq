import { expect, type Page } from "@playwright/test";

// What axe and the sideways-scroll check don't see: controls under 44px, text that is cut
// off or runs off the screen, and controls covered by something else. The Embarko badge
// has its own test in routes.spec.ts.

async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const ending = document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.race([Promise.allSettled(ending.map((a) => a.finished)), new Promise((r) => setTimeout(r, 3000))]);
  });
}

export async function expectLayout(page: Page, where: string) {
  await settle(page);
  const found = await page.evaluate(() => {
    const back = { x: scrollX, y: scrollY };
    // With a dialog open, the page behind it is meant to be covered.
    const root: ParentNode = document.querySelector("[role=dialog], dialog[open]") ?? document.body;
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.textContent || (el as HTMLInputElement).type || "").trim().replace(/\s+/g, " ").slice(0, 40)}"`;
    const style = (el: Element) => getComputedStyle(el);
    /** Drawn on screen: not hidden, not faded out, not the 1px text for screen readers. */
    const shown = (el: Element) => {
      if (!el.checkVisibility()) return false; // inside a closed <details>, which still has a size
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return false;
      for (let at: Element | null = el; at; at = at.parentElement) {
        const s = style(at);
        if (s.visibility === "hidden" || s.opacity === "0" || s.clipPath === "inset(50%)" || /^rect\(0(px)?,? 0(px)?/.test(s.clip)) return false;
        if (at.getAttribute("aria-hidden") === "true" || at.hasAttribute("inert")) return false;
        if (at !== el && at.getBoundingClientRect().width <= 1) return false;
      }
      return true;
    };
    const scrolls = (el: Element) => {
      for (let at: Element | null = el.parentElement; at && at !== document.body; at = at.parentElement)
        if (/(auto|scroll)/.test(style(at).overflowX)) return true;
      return false;
    };

    const small: string[] = [];
    const covered: string[] = [];
    const controls = [...root.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, summary, [role=button]")];
    for (const el of controls) {
      // A checkbox, radio or file input is tapped through its label.
      const target = el instanceof HTMLInputElement && /checkbox|radio|file/.test(el.type) ? (el.labels?.[0] ?? el) : el;
      if (!shown(target) || (el as HTMLButtonElement).disabled) continue;
      let r = target.getBoundingClientRect();
      // A link inside a sentence is as tall as its line (WCAG's inline exception).
      const inline = el.tagName === "A" && style(el).display === "inline" && [...el.parentElement!.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim().length > 1);

      target.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      r = target.getBoundingClientRect();
      // Smaller than 44px to look at is fine if a tap just outside it still lands on it.
      const reaches = (dx: number, dy: number) => [-1, 1].every((way) => target.contains(document.elementFromPoint(r.left + r.width / 2 + way * dx, r.top + r.height / 2 + way * dy)));
      if (!inline && ((r.height < 43.5 && !reaches(0, 21.5)) || (r.width < 43.5 && !reaches(21.5, 0)))) small.push(`${name(target)} ${Math.round(r.width)}×${Math.round(r.height)}`);
      const at = target.getClientRects()[0]!;
      const hit = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2);
      if (hit && !(target.contains(hit) || hit.contains(target) || [...((el as HTMLInputElement).labels ?? [])].some((l) => l.contains(hit))))
        covered.push(`${name(target)} under ${name(hit)}`);
    }

    scrollTo(0, 0);
    const cut: string[] = [];
    for (const el of root.querySelectorAll<HTMLElement>("*")) {
      const text = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent!.trim());
      if (!text.length || el.closest("svg, option, select") || !shown(el)) continue;
      const s = style(el);
      if (/(hidden|clip)/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 2) cut.push(`${name(el)} is clipped`);
      if (/(hidden|clip)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 4) cut.push(`${name(el)} is clipped below`);
      if (scrolls(el)) continue;
      const range = document.createRange();
      for (const node of text) {
        range.selectNodeContents(node);
        for (const r of range.getClientRects())
          if (r.width > 1 && (r.left < -1 || r.right > innerWidth + 1)) cut.push(`${name(el)} runs off the screen`);
      }
    }
    scrollTo(back.x, back.y);
    return { small, covered, cut: [...new Set(cut)], sideways: Math.max(0, document.documentElement.scrollWidth - innerWidth) };
  });
  expect(found, where).toEqual({ small: [], covered: [], cut: [], sideways: 0 });
}
