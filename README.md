# 🖼️ AI Product Image Studio

Turn your product photos into professional, ready-to-post images while you sleep.

Drop your photos in a folder, fill in a simple spreadsheet, run **one command**, and
wake up to a neatly organized set of AI-generated product images — flat lays,
lifestyle shots, angles and close-ups — for every product.

No coding. No copy-pasting into ChatGPT. No babysitting.

> _[screenshot placeholder: the live progress dashboard running in the terminal]_

---

## What it does

For every product photo you provide, it creates a **new design variation** of that
product (a fresh colour and style, different from your photo) and photographs it as a
clean catalogue set. Backgrounds are configurable and can vary — a plain studio
(white / beige / grey), a dramatic dark studio for footwear, or a tasteful home / city
scene for model shots:

- **Clothing** → a **flat** shot, plus the same design worn by a **model** from
  **3 angles** (front, left, right). The model stays the same across all three.
- **Footwear** → a **flat** shot plus two product angles (side and three-quarter).

Every image in a product's set shows the **same** new design, so it looks like one
real catalogue product, and a model's 3 angles stay in the same setting. The flat shot
is genuinely flat (not puffed up or inflated).

> ⚠️ **These are new design variations, not copies of your photo.** The app is set
> up to change the colour/design on purpose. If you'd rather it keep your exact
> product, that's a one-line change — see [CONFIG_GUIDE.md](CONFIG_GUIDE.md).

If your computer crashes or you stop it halfway, **it never loses work**. Run it
again and it continues from exactly where it left off. Finished images are never
regenerated.

---

## The 10-minute quick start

You only do steps 1–4 once. After that, your daily routine is just steps 6–8.

| Step | What you do | Command |
|------|-------------|---------|
| 1 | Install Node.js 20+ (see [SETUP_GUIDE.md](SETUP_GUIDE.md)) | — |
| 2 | Install the app | `npm install` |
| 3 | Create folders + starter files | `npm run setup` |
| 4 | Paste your OpenAI key into the `.env` file | — |
| 5 | Check everything is ready | `npm run doctor` |
| 6 | Put photos in the `products` folder | — |
| 7 | Fill in `products.csv` (one row per photo) | — |
| 8 | Make ONE test image first (recommended) | `npm run try` |
| 9 | **Generate everything** | `npm start` |

Then go to sleep. 😴 Your images appear in the `output` folder, one folder per product.

> 💡 **Always run `npm run try` first on a new setup.** It makes a single test image
> so you know your key and connection work — before starting a big batch.

---

## The commands

| Command | What it does |
|---------|--------------|
| `npm start` | Generates all images. Safe to run again any time — it resumes. |
| `npm run try` | Generates ONE test image and stops. Use it to check your setup cheaply. |
| `npm run setup` | One-time guided setup. Creates folders and starter files. |
| `npm run doctor` | Checks that everything is ready. Changes nothing. Run it any time. |
| `npm run typecheck` | For developers: verifies the code (you never need this). |

### Built to protect your credits

Images cost money to generate, so the app is careful with them: it **never retries a
request that may already have made an image**, it generates the **first image alone**
as a test and stops if it fails, and a **circuit breaker** halts the run if images
keep failing. A problem costs you one image — never a whole night's worth.

---

## What the folders mean

```
products/     ← put your product photos here (shoe001.jpg, dress001.jpg, …)
prompts/      ← the "recipe" for each category (edit to improve results)
config/       ← config.json: all your settings
output/       ← your finished images appear here (one folder per product)
logs/         ← a detailed log of every run (a text file per day)
products.csv  ← the list of your products and their details
.env          ← your secret OpenAI key (never share this file)
```

Example of what you get:

```
output/
  dress001/          ← clothing: flat + model from 3 angles
    flat.png
    front.png        (worn by a model, front)
    left.png         (same model, left angle)
    right.png        (same model, right angle)
  shoe001/           ← footwear: flat + 2 product angles
    flat.png
    side.png
    threequarter.png
```

The shots are generated in a chain — the flat shot defines the new design, the
front model shot is built from it, and the left/right angles are built from the
front shot — so the design and the model stay identical across the set.

---

## Full guides

Everything is explained step by step, in plain English:

- **[SETUP_GUIDE.md](SETUP_GUIDE.md)** — install and set up from zero.
- **[CLIENT_GUIDE.md](CLIENT_GUIDE.md)** — your simple everyday routine.
- **[CSV_GUIDE.md](CSV_GUIDE.md)** — how to fill the spreadsheet.
- **[PROMPT_GUIDE.md](PROMPT_GUIDE.md)** — how to improve the results.
- **[CONFIG_GUIDE.md](CONFIG_GUIDE.md)** — every setting explained.
- **[TROUBLESHOOTING.md](TROUBLESHOOTING.md)** — fixes for common problems.

---

## Frequently asked questions

**Do I need to know how to code?**
No. You edit a spreadsheet and run one command. That's it.

**What if my computer crashes overnight?**
Nothing is lost. Run `npm start` again and it continues where it stopped.

**Will it change my product's colors or design?**
Yes — on purpose. It creates a **new variation** (different colour/design) of each
product, kept consistent across that product's images. Prefer exact copies instead?
Change one setting — see [CONFIG_GUIDE.md](CONFIG_GUIDE.md) ("Keep the exact product").

**How much does it cost?**
Each image is generated through OpenAI, which charges per image. See
[CONFIG_GUIDE.md](CONFIG_GUIDE.md) for how to control quality and cost.

**Is my API key safe?**
Yes. It lives only in your `.env` file on your computer, which is never shared or
uploaded anywhere except directly to OpenAI when generating images.

---

Built to be used happily, every day, for years. If anything ever goes wrong, the
app tells you exactly what to fix — and [TROUBLESHOOTING.md](TROUBLESHOOTING.md)
covers the rest.
