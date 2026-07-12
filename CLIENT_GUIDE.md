# 👋 Client Guide — Your Everyday Routine

**Purpose:** This is the only guide you need for day-to-day use. It assumes setup
is already done (if not, see [SETUP_GUIDE.md](SETUP_GUIDE.md)).

Your whole routine is **three steps**: add photos, fill the spreadsheet, run one
command.

> _[screenshot placeholder: before-and-after — a phone photo of a shoe next to the generated flat lay]_

---

## The routine

### Step 1 — Add your product photos

Put your photos into the **`products`** folder.

- Good formats: `.jpg`, `.jpeg`, `.png`, `.webp`.
- Give each photo a simple name, e.g. `shoe001.jpg`, `dress014.jpg`.
- One clear photo per product is enough. Good lighting helps a lot.

> 💡 Tip: The clearer your original photo, the better the result. A sharp,
> well-lit photo on a plain background gives the best images.

### Step 2 — Fill in the spreadsheet

Open **`products.csv`** (double-click opens it in Excel). Add **one row per photo**.

The most important columns are **filename** and **category**. The rest help the AI
keep your product accurate.

| filename | category | product_name | primary_color | material | generation_notes |
|----------|----------|--------------|---------------|----------|------------------|
| shoe001.jpg | shoe | Air Runner 2000 | Black | Leather | Keep the logo unchanged |
| dress014.jpg | dress | Floral Midi | Blue | Cotton | Preserve the floral print |

Full details are in **[CSV_GUIDE.md](CSV_GUIDE.md)**.

> ❗ **Save the file** when you're done. If you use Excel, choose
> **"Keep using CSV"** if it asks about the format. Then **close Excel** (the app
> can't read the file while Excel has it locked).

### Step 3 — Make one test image first (recommended)

Before a big batch, prove everything works with a single image:

```powershell
npm run try
```

This generates **one** image and stops. If you see "It works!" and a saved image,
you're ready. If it fails, it tells you why (and nothing else was charged). Fix it,
then try again. This is the cheapest way to catch a wrong key or connection problem.

### Step 4 — Generate everything

In PowerShell (opened from the project folder), type:

```powershell
npm start
```

You'll see a live progress screen:

```
  AI Product Image Studio

  ██████████████░░░░░░░░░░░░░░░░░░░░  41%
  186 / 420 images  (150 done, 30 already had, 6 failed)
  ETA 1h 17m   Speed 92/hr   Retries 4

  Generating now:
   ⠹ shoe186.jpg — Lifestyle
   ⠹ dress014.jpg — Flat Lay
```

Now you can **walk away**. Go to sleep. It keeps working.

---

## When it finishes

You'll see a summary like **"ALL DONE"**. Your images are in the **`output`**
folder, organized into one folder per product:

```
output/
  dress001/          ← clothing
    flat.png         (the new design, laid flat)
    front.png        (worn by a model, front)
    left.png         (same model, left angle)
    right.png        (same model, right angle)
  shoe001/           ← footwear
    flat.png
    side.png
    threequarter.png
```

Each product's images all show the **same new design variation** on clean catalogue
backgrounds — plain studio, a dark studio for footwear, or a home/city scene for
model shots (all configurable). That's it! 🎉

> ℹ️ **The images are new design variations, not exact copies of your photo.** That
> is intentional. To keep your exact product instead, see the note in
> [CONFIG_GUIDE.md](CONFIG_GUIDE.md).

---

## Special situations (all safe)

**I need to stop it.**
Press **Ctrl+C** once. It finishes the images it's currently on, saves progress,
and stops. Run `npm start` again later to continue.

**My computer crashed / the power went out.**
No problem. Just run `npm start` again. It skips everything already done and
continues. Finished images are never redone.

**Some images say "failed".**
Also no problem. Just run `npm start` again — it only retries the failed ones.
Failures are usually a brief internet or OpenAI hiccup.

**I added more products.**
Add the new photos, add their rows to `products.csv`, and run `npm start`. Only
the new ones are generated; existing images are left untouched.

**I want to re-do one product.**
Delete that product's folder inside `output` (e.g. delete `output/shoe001`), then
run `npm start`. Only that product is regenerated.

---

## Common mistakes & solutions

| Mistake | What happens | Fix |
|---------|--------------|-----|
| Photo not in `products` folder | Doctor/start reports it as "missing photo" | Add the photo, matching the filename in the CSV. |
| Filename in CSV doesn't match the real file | "Missing photo" | Make them match exactly (e.g. `shoe001.jpg`). |
| Excel still has the CSV open | "CSV could not be read" | Close Excel, then run again. |
| Forgot to save the CSV | Old rows are used | Save the CSV before running. |

---

## Tips for great results

- 📸 Use sharp, well-lit original photos.
- ✍️ Fill in `primary_color`, `material` and `generation_notes` — they really help.
- 🧪 Run `npm run try` for a single test image, then a few products, before the whole batch.
- 🌙 For big batches (100s of products), start it at night and check in the morning.

---

## FAQ

**How long does it take?**
Roughly a few seconds to a minute per image, times the number of images. The live
screen shows an ETA. Running more "at a time" (concurrency) is faster — see
[CONFIG_GUIDE.md](CONFIG_GUIDE.md).

**Can I close the PowerShell window while it runs?**
No — keep it open while generating. Closing it stops the run (but your progress is
still saved, so you can resume).

**Where's the detailed history?**
In the `logs` folder — one text file per day. Handy if you ever need to see
exactly what happened.
