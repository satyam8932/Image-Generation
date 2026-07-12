# 🚑 Troubleshooting

**Purpose:** Fixes for the problems you're most likely to hit — in plain English.

**The golden rule:** whenever something looks wrong, run:

```powershell
npm run doctor
```

It checks everything and tells you exactly what to fix. It changes nothing, so
it's always safe to run.

> _[screenshot placeholder: the doctor command showing green checkmarks]_

---

## Quick fixes (try these first)

1. **Run `npm run doctor`** — it usually names the exact problem.
2. **Run `npm run try`** — generates ONE test image (one API call) so you can
   confirm your key, connection and account work before a big run.
3. **Close Excel** if the CSV might be open.
4. **Check your internet** connection.
5. **Run `npm start` again** — it safely resumes and retries failures.
6. **Look in the `logs` folder** — the newest file has the full story.

---

## About your OpenAI credits (please read once)

Generating an image costs money each time. This app is built so that a problem can
**never** quietly drain your balance:

- **It never retries a request that might already have made an image.** Only clearly
  safe failures (rate limits, "couldn't connect") are retried. Anything uncertain is
  marked failed instead of paying twice.
- **The first image of every run is a "canary".** If it fails, the whole run stops
  right away — so a broken setup costs one image, not hundreds.
- **A circuit breaker** stops the run if several images fail in a row.
- **`npm run try`** makes exactly one image so you can test cheaply first.

If you ever see **"STOPPED TO PROTECT YOUR CREDITS"**, that is these safeguards
working as intended — see below.

---

## Problems and solutions

### "node is not recognized" / "npm is not recognized"

Node.js isn't installed, or the computer needs a restart after installing it.

- Install Node.js from **https://nodejs.org** (the **LTS** button).
- **Restart the computer**, then try again.

### `npm install` fails with red errors

- Check your internet connection.
- Run `npm install` again (temporary glitches are common).
- Make sure you're in the project folder (the one with `package.json`).

### "OpenAI API key problem" / "OpenAI rejected the API key (401)"

Your key is missing, wrong, or still the placeholder.

- Open the **`.env`** file in Notepad.
- Make sure it reads exactly: `OPENAI_API_KEY=sk-...` (your real key, no quotes, no
  spaces).
- Get a fresh key at **https://platform.openai.com/api-keys** if unsure.
- Save the file and run `npm run doctor`.

### "OpenAI denied access (403)" mentioning verification

To use the image model, OpenAI may require your organization to be **verified**.

- Go to **https://platform.openai.com/settings/organization/general**.
- Complete verification, then **wait a few minutes**.
- Run `npm start` again.

### "Missing product photos"

A row in your CSV points to a photo that isn't in the `products` folder.

- Check the `filename` in the CSV matches the real file **exactly** (including
  `.jpg`).
- Make sure the photo is actually inside the `products` folder.
- The message lists every missing photo — fix them and run again.

### "Missing prompt files"

Your CSV uses a `category` that has no matching file in `prompts`.

- Create `prompts/<category>.md` (copy an existing one as a starting point).
- Or change the `category` in the CSV to one that exists.
- See [PROMPT_GUIDE.md](PROMPT_GUIDE.md).

### "CSV could not be read" / "products CSV has no product rows"

- **Close Excel** — it locks the file while open.
- Make sure the file has a header row plus at least one product row.
- If a value contains a comma, wrap it in quotes: `"Black, white trim"`.

### "config.json is not valid JSON"

A comma or bracket is off.

- Open `config/config.json` and look for a missing or extra comma.
- Easiest fix: run `npm run setup` to regenerate a correct file (it keeps your
  other files).
- See [CONFIG_GUIDE.md](CONFIG_GUIDE.md).

### "STOPPED TO PROTECT YOUR CREDITS"

The run stopped itself on purpose because images were failing. This protects your
balance. It is safe: anything already generated is saved, and nothing was charged
twice.

1. Read the reason shown on screen and the newest file in the `logs` folder.
2. Common causes: wrong/expired API key, no account balance, org not verified, or
   the internet dropped.
3. Run **`npm run try`** to test a single image once you think it's fixed.
4. When the test image works, run **`npm start`** — it resumes and skips everything
   already done.

### Some images "failed" at the end

Usually a brief internet or OpenAI hiccup on that specific image. Not a real problem.

- Just run `npm start` again — it retries **only** the failed ones. (Re-running a
  failed image does make a new attempt, which is billed only if it succeeds.)
- If many fail repeatedly, check the newest file in `logs` for the reason (often
  rate limits or a content-policy rejection on a specific image).

### It's very slow

- Raise `concurrency` in `config.json` (try `3`).
- Lower `quality` to `medium` for large batches.
- Very high `size` + `high` quality is the slowest combination.
- See [CONFIG_GUIDE.md](CONFIG_GUIDE.md).

### It seems stuck / frozen

- The live screen updates every second; if numbers aren't moving for several
  minutes, your internet may be down.
- Press **Ctrl+C** to stop safely (progress is saved), check your connection, then
  run `npm start` again.

### I stopped it / the power went out

Nothing is lost. Run `npm start` again — it continues from where it stopped and
never redoes finished images.

### I want to re-generate a product

Delete that product's folder inside `output` (e.g. `output/shoe001`), then run
`npm start`.

---

## How to read a log file

Logs live in the `logs` folder — one file per day, e.g. `2026-07-12.log`. Open it
in Notepad. Each line has a time and what happened:

```
[2026-07-12 22:14:03] INFO    Start  shoe186.jpg — Lifestyle
[2026-07-12 22:14:11] SUCCESS Done   shoe186.jpg — Lifestyle in 8s -> output/shoe186/lifestyle.png
[2026-07-12 22:14:20] WARN    Retry  dress014.jpg — Flat Lay: Rate limited (attempt 1/5, waiting 4s)
```

The **RUN SUMMARY** at the bottom shows the totals for that run.

---

## Still stuck?

1. Run `npm run doctor` and read every line.
2. Open the newest file in `logs` and look for `ERROR` or `FAILED` lines.
3. Send that log file to your developer — it contains the technical details needed
   to help, without any scary text appearing on your screen.

---

## FAQ

**Is it ever unsafe to just run `npm start` again?**
No. Re-running is always safe. It resumes and only fills in what's missing.

**Could I lose my finished images by re-running?**
No. Finished images are never touched or regenerated.

**Where's my secret key stored?**
Only in the `.env` file on your computer. It's ignored by git and never uploaded
anywhere except to OpenAI when generating images.
