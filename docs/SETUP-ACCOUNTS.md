# Turning accounts on

Steps only Prince can do, once. Until they are done the app runs as before: no login button
shows anywhere. Never paste a key in chat, in a file that git sees, or in the browser.

## 1. Supabase project

1. Create a project at supabase.com. Pick the region **Mumbai (ap-south-1)**.
2. **SQL Editor** > new query > paste all of `supabase/migrations/001_accounts.sql` > Run. It should say
   "Success". Then the same with `002_subjects.sql`. Each one once only, in this order.
3. **Authentication > URL Configuration**
   - Site URL: `https://dejaq.embarko.app`
   - Redirect URLs, add both: `https://dejaq.embarko.app/api/auth/callback**` and `http://localhost:3000/**`
4. **Authentication > Sign In / Providers**: turn **Email** off. Google comes next.

## 2. Google login

1. In console.cloud.google.com make a project, then open **Google Auth Platform**.
2. Branding: app name `déjà q`, your support email. Audience: **External**, then **Publish app**. While it
   says "Testing", only the test users you list can log in.
3. Clients > create > **Web application**. Authorised redirect URI:
   `https://<your project ref>.supabase.co/auth/v1/callback` (Supabase shows it on its Google page).
4. Copy the client ID and the client secret into Supabase, **Sign In / Providers > Google**, and turn it on.

Google's page will say "continue to <project ref>.supabase.co". Showing `déjà q` there needs a paid
Supabase domain, so we leave it.

## 3. Keys

From Supabase, **Project Settings**: the project URL, and under **API Keys** a **secret key** (`sb_secret_...`).
Not the publishable one.

| Variable | Where | Value |
|---|---|---|
| `SUPABASE_URL` | Embarko's App setup tab, and the local `.env` | `https://<project ref>.supabase.co` |
| `SUPABASE_SECRET_KEY` | the same two places | the secret key |
| `APP_URL` | only the local `.env`, only with `npm run dev` | `http://localhost:5173` (add `http://localhost:5173/**` to the Redirect URLs too) |

Anyone with the secret key can read every profile. If it ever leaks, delete it in Supabase and make a new one.

## 4. The college list

The list is the AISHE directory of the Ministry of Education, under the Open Government License - India. That
licence asks us to name the source: `/privacy` does that as soon as accounts are on, so load the list soon after.

1. On AIKosh, download [all universities](https://aikosh.indiaai.gov.in/home/datasets/details/all_universities_as_per_aishe_dashboard.html)
   (93 KB) and [all colleges](https://aikosh.indiaai.gov.in/home/datasets/details/all_colleges_as_per_aishe_dashboard_3.html) (4.35 MB).
2. Open each in Excel and save it as **CSV UTF-8** in `raw-papers/` (git ignores that folder).
3. Check, then load. The first command sends nothing:

```powershell
npm run colleges:load -- raw-papers/universities.csv raw-papers/colleges.csv --dry-run
```

```powershell
npm run colleges:load -- raw-papers/universities.csv raw-papers/colleges.csv
```

Running it again updates the list and keeps what students picked. Without the list everything works, but every
student has to add their college by hand.

## 5. Try it

1. Log in on your phone and on a PC with the same Google account: both show the same alias and aura.
2. Delete a test account on `/privacy`, then look in Supabase: no user in **Authentication**, no row in `profiles`.

3. Add a subject, share a paper in it, and log in with a second Google account that has the same college, course and
   semester: it finds the subject under "from your course" and sees the paper. With another course it doesn't.

## Good to know

- Reported papers wait on `/admin` too, with how much room the page pictures take (350 of the free 500 MB at most).

- The free Supabase plan pauses a project after about a week without use. The login then says it is on a break
  and the rest of the app keeps working. Wake it up in the Supabase dashboard.
- Colleges students add by hand wait on `/admin`: put one on the list, or move its students to the right one.
