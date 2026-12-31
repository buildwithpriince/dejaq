# déjà q: ship and submit (Phase 9)

Target: submit by **28 Dec**. Hard deadline 31 Dec. Results 9 Jan.

## Checked on 20 Dec, against the live site

- Smoke walk (home → the example's radar → Wrapped → share card → mock paper) passed.
- `npm run check:ip` passed (a) and (b).
- The live build matches `main`, so no deploy was needed.

Give judges https://dejaq.embarko.app/judge: seven stops, no login, nothing to add.

## Only you can do these

- [ ] Read the challenge page: the **second hashtag**, video rules, and what the form asks.
      This repo only records `#DeployWithEmbarko`.
- [ ] Age rule, before posting publicly: Google's Gemini terms ask for users of 18 or older
      and some first-years may be 17. Keep Gemini, change provider, or turn uploads off.
- [ ] 2 phones on the live link: invite flow, share card on an iPhone and an Android,
      a printed mock, Paper Toss flick, alias and aura still there on an old phone.
- [ ] Shoot the video, post it, submit the app link and post link.
- [ ] Claim points under "My points". Ask teammates to submit.
- [ ] Every day until 9 Jan: `npm run backup` (database and page pictures, keeps the last 14,
      see docs/BACKUPS.md). Keep the folder private and don't copy it elsewhere.
- [ ] Open the live link yourself before a demo or judging: after a quiet spell it can take
      about 40 s to wake.

## Video (about 75 s, vertical, screen recording plus voice)

Wake the app first. Record at phone size, with a fresh alias so nothing personal shows.

| Time | On screen | Say |
|---|---|---|
| 0–8 s | A stack of old papers, or your phone's photo of one | "Night before the exam. Five years of papers. Which topic keeps coming back?" |
| 8–18 s | Home: the past papers fan out. Tap "try an example" | "This is déjà q. Add your past papers and see which questions keep coming back." |
| 18–35 s | DS radar, scroll to repeat offenders | "Past Data Structures papers, topic by year, with marks. These are the repeat offenders." |
| 35–50 s | Wrapped taps, then the share card | "Wrapped gives you the story. Share it to your class group." |
| 50–62 s | Mock paper | "Then test yourself with a mock built from the pattern. Patterns from past papers, not a prediction. Study the full syllabus." |
| 62–70 s | Squad board and focus timer | "Lock in with your squad." |
| 70–75 s | Embarko dashboard showing the app live, then the URL | "Live on Embarko: dejaq.embarko.app." |

## Post copy

Add the second hashtag to each once you have it.

**LinkedIn**

> Every exam week we dig through old question papers asking the same thing: what keeps
> coming back? So I built déjà q for MSU Baroda students. It reads previous-year papers and
> shows the pattern: topic by year, marks weight, repeat offenders, a mock paper and a
> focus timer for your squad. No login needed: you start with an alias.
>
> Data Structures is open now. These are patterns from past papers, not a prediction.
> Study the full syllabus.
>
> Try it: https://dejaq.embarko.app
> #DeployWithEmbarko

**X**

> you've seen this question before.
> déjà q turns old MSU Baroda papers into a pattern radar + mock paper. DS is open.
> patterns, not a prediction.
> https://dejaq.embarko.app #DeployWithEmbarko

**Reddit** (check the subreddit's self-promotion rule first)

> Title: I built a free tool that shows which topics repeat in past DS papers (MSU Baroda)
>
> Body: You get a topic-by-year radar, repeat offenders, a mock paper and practice. No
> sign-up needed. It is patterns from past papers, not a prediction, so study the full syllabus.
> Feedback welcome, especially if a topic is matched wrong. https://dejaq.embarko.app
> #DeployWithEmbarko

**Medium** (outline)

1. The problem: old papers in a chat group, no pattern.
2. What it does, with three screenshots.
3. One honest lesson: count required marks, not printed marks (OR and "any 2 of 3").
4. Going live on Embarko: one Node process, SQLite, two proxies in front.
5. What's next: more subjects. Link and `#DeployWithEmbarko`.
