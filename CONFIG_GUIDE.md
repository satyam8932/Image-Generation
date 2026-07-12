# ⚙️ Config Guide — Every Setting Explained

**Purpose:** `config/config.json` controls how the app behaves — how many images
per product, quality, speed, retries, and more. This guide explains every setting
in plain English. You never need to change code; everything lives in this one file.

> _[screenshot placeholder: config.json open in Notepad]_

---

## How to edit it safely

1. Open `config/config.json` in **Notepad**.
2. Change **only the values** (the parts after the `:`), not the names.
3. Keep the quotes and commas exactly as they are.
4. **Save** (Ctrl+S).
5. Run `npm run doctor` to confirm it's still valid.

> ❗ JSON is picky about commas. If the app says "config.json is not valid JSON",
> you likely have a missing or extra comma. Run `npm run setup` to regenerate a
> fresh, correct file if needed (it won't touch your other work).

---

## The settings, one by one

### `openai` — the AI model

```json
"openai": {
  "model": "gpt-image-1",
  "size": "1024x1024",
  "quality": "high",
  "inputFidelity": "high",
  "outputFormat": "png",
  "partialImages": 2
}
```

| Setting | What it does | Options |
|---------|--------------|---------|
| `model` | Which OpenAI image model to use | `gpt-image-1` (recommended; the one that keeps your real product) |
| `size` | The shape/resolution of each image | `1024x1024` (square), `1536x1024` (wide), `1024x1536` (tall), `auto` |
| `quality` | How polished each image is | `low`, `medium`, `high`, `auto` — higher looks better but costs more and is slower |
| `inputFidelity` | How closely it copies fine detail (logos, texture) from your photo | `high` (recommended for products), `low` (cheaper, looser) |
| `outputFormat` | The file type of the saved images | `png` (best quality), `jpeg` (smaller), `webp` (smallest) |
| `partialImages` | Live preview updates streamed while each image generates | `0`–`3`. Keep at `2`. These previews cost nothing extra and are what keep the connection alive so long generations don't drop. |

> 💡 **Cost & speed:** `quality` is the biggest lever. Use `medium` for large test
> batches, `high` for final images. `inputFidelity: high` adds a little cost but is
> what keeps logos and textures faithful.

> 🔌 **Why `partialImages` matters:** gpt-image-1 can take a minute per image.
> Streaming these small previews keeps the network connection busy so it doesn't
> get dropped mid-generation. Leave it on unless you have a reason not to.

### `generation.images` — the shots and how they chain

```json
{ "id": "flat",  "label": "Flat", "mode": "variation", "basedOn": null,
  "appliesTo": ["clothing", "footwear"], "promptInstruction": "...", "enabled": true },
{ "id": "front", "label": "Front (on model)", "mode": "wear", "basedOn": "flat",
  "appliesTo": ["clothing"], "promptInstruction": "...", "enabled": true },
{ "id": "left",  "label": "Left angle", "mode": "reangle", "basedOn": "front",
  "appliesTo": ["clothing"], "promptInstruction": "...", "enabled": true }
```

Each entry is one shot. They chain together via `basedOn`.

| Field | What it does |
|-------|--------------|
| `id` | The output file name (`front` → `front.png`). Letters/numbers/`-`/`_` only. |
| `label` | The friendly name shown on screen and in logs. |
| `mode` | How it's made: `variation` (invent a new design from the photo), `wear` (put it on a model), `reangle` (same thing, new camera angle). |
| `basedOn` | The INPUT: `null` = the original photo; or another view's `id`, meaning "build this from that finished image" (chaining). |
| `appliesTo` | `["clothing"]`, `["footwear"]`, or both — which products get this shot. |
| `promptInstruction` | The framing wording (angle, pose). |
| `background` | *(optional)* The scene: one description, or a **list** to pick from (one per product, for variety). Omit for a sensible default. **Ignored for `reangle`** shots — they keep the background of the image they chain from, so a model's 3 angles share one setting. |
| `inputFidelity` | *(optional)* `high`/`low` override. Variation shots default to `low` (free to change); others to `high` (preserve). |
| `enabled` | `true` to create this shot, `false` to skip it. |

**Backgrounds don't have to be plain.** Give a list and each product gets a different
one — e.g. a model shot that's sometimes studio, sometimes a living room, sometimes a
city street:

```json
"background": [
  "a clean plain studio backdrop in soft white or light beige",
  "a bright, tasteful modern living-room interior, softly out of focus",
  "a stylish sunlit city street, softly out of focus"
]
```

For a specific product (say a shoe you want on a dark, dramatic background), set the
**`background` column in the CSV** for that row — it overrides the view's list. Only
set backgrounds on the `flat` and `front` shots; the angle shots follow along.

**To add a shot** (e.g. a `back` model angle): add an entry with `mode: "reangle"`,
`basedOn: "front"`, `appliesTo: ["clothing"]`. **To remove one:** set `enabled:
false`. The number of enabled shots for a class = images per product of that class.

> ⚠️ Rules the app checks for you: every `basedOn` must point to another enabled
> view, a shot can't be based on one that doesn't run for the same class, and the
> chain can't loop. If you break one, it tells you exactly what to fix.

> 💡 **Same id, once per class.** The default config has two views with id `flat` —
> one for `["clothing"]` (plain flat shot) and one for `["footwear"]` (a tilted hero
> shot whose background varies between soft white, warm beige and a dark spotlight).
> That's allowed because a product is only ever one class. Tune each independently.

> 🎯 **The variation keeps your product's TYPE.** It changes only colour and pattern,
> not the kind of item (trousers won't become a skirt). It reads the shape straight
> from your photo, so use a clear photo of the actual garment.

### `models` — your on-model looks (clothing)

```json
"models": {
  "defaultGender": "female",
  "female": "a female fashion model in her mid-20s, ...",
  "male": "a male fashion model in his mid-20s, ..."
}
```

| Field | What it does |
|-------|--------------|
| `defaultGender` | Used when a product's CSV `gender` and category don't imply one. |
| `female` / `male` | The description of each model. Edit these to change how your models look (hair, build, skin tone). |

The CSV `gender` column decides which model wears each garment; `Men` → male,
`Women` → female.

### `footwearCategories` — what counts as footwear

```json
"footwearCategories": ["shoe", "sneaker", "sandal"]
```

Products in these categories are treated as **footwear**: product-only shots, no
human model. Everything else is **clothing** and gets on-model shots. Add a category
here (e.g. `"boot"`) to make it footwear-style.

### Keep the exact product (turn OFF variation)

Prefer the app to keep your real product's colour and design instead of inventing a
new one? Change the **flat** view's `"mode"` from `"variation"` to `"reangle"`:

```json
{ "id": "flat", "label": "Flat", "mode": "reangle", "basedOn": null,
  "appliesTo": ["clothing", "footwear"], "promptInstruction": "A flat, straight-on catalogue photo of the exact product.", "enabled": true }
```

Now the flat shot reproduces your product, and the model/angle shots carry that same
exact product through the chain.

### `concurrency` — how many at a time

```json
"concurrency": 2
```

How many **products** are worked on at the same time. (Within one product, the
shots run in order, because each is built from the previous one.)

- `1` = slowest, gentlest on the API.
- `2`–`3` = a good balance (recommended).
- `5`+ = faster, but more likely to hit rate limits (the app handles those, but it
  can slow things down).

### `retries` — automatic recovery

```json
"retries": {
  "maxAttempts": 3,
  "initialDelayMs": 2000,
  "maxDelayMs": 60000,
  "backoffFactor": 2
}
```

If an image fails in a way that is **safe to retry** — a rate limit, or the request
never reached OpenAI — the app waits and tries again.

| Setting | Meaning | Default |
|---------|---------|---------|
| `maxAttempts` | Total tries per image before giving up | `3` |
| `initialDelayMs` | First wait, in milliseconds (2000 = 2 seconds) | `2000` |
| `maxDelayMs` | Longest wait between tries | `60000` (60s) |
| `backoffFactor` | How much longer each wait gets (2 = doubles) | `2` |

> 🔒 **Important — retries never double-charge you.** The app only retries failures
> it knows were **not** billed (rate limits, or a connection that never reached
> OpenAI). If a request might have already generated an image, it is **never**
> retried automatically — because that would pay for the same image twice. To try a
> failed image again later, you simply run `npm start` again yourself.

### `safety` — protect your credits

```json
"safety": {
  "canary": true,
  "maxConsecutiveFailures": 3
}
```

Two guardrails that stop the run before it can waste money if something is wrong.

| Setting | What it does | Default |
|---------|--------------|---------|
| `canary` | Generates the **first** image alone. If it fails, the whole run stops immediately — so a broken setup costs one image, not hundreds. | `true` |
| `maxConsecutiveFailures` | Stops the run if this many images fail **in a row** (a "circuit breaker"). `0` disables it. | `3` |

> 💡 Leave both on. They are the difference between "one image failed, let me check"
> and "every image failed all night". If you ever see **"STOPPED TO PROTECT YOUR
> CREDITS"**, these did their job — fix the cause (see TROUBLESHOOTING.md) and run
> again.

### `timeoutMs` — how long to wait for one image

```json
"timeoutMs": 300000
```

The maximum time (in milliseconds; 300000 = 5 minutes) to wait for a single image
before giving up. Because generation is streamed, the connection stays active the
whole time, so this is a generous safety ceiling rather than something you'll
normally hit. Increase it only if you use the largest sizes at the highest quality.

### `paths` — where things live

```json
"paths": {
  "products": "products",
  "prompts": "prompts",
  "output": "output",
  "logs": "logs",
  "csv": "products.csv"
}
```

The folder and file locations. **Most people never change these.** You could point
`output` to another drive if you want images saved elsewhere.

---

## Example: a fast, cheaper test batch

```json
"openai": { "model": "gpt-image-1", "size": "1024x1024", "quality": "medium" },
"generation": { "images": [
  { "id": "flatlay", "label": "Flat Lay", "promptInstruction": "Top-down flat lay on a clean grey surface.", "enabled": true }
]},
"concurrency": 3
```

This makes **one** medium-quality flat lay per product, three at a time — great for
quickly checking a big batch before committing to the full high-quality run.

---

## Common mistakes & solutions

| Mistake | Message | Fix |
|---------|---------|-----|
| Missing/extra comma | "config.json is not valid JSON" | Fix the comma, or run `npm run setup` to regenerate. |
| Two shots with the same `id` | "Two image views share the id" | Give each shot a unique `id`. |
| All shots `enabled: false` | "No image views are enabled" | Turn at least one shot on. |
| Misspelled setting name | "unknown top-level setting" | Check spelling (e.g. `concurrency`, not `concurency`). |
| `size` set to something odd | "invalid settings" | Use one of: `1024x1024`, `1536x1024`, `1024x1536`, `auto`. |

---

## FAQ

**How do I make more images per product?**
Enable more shots under `generation.images`, or add your own entries.

**How do I make it cheaper?**
Lower `quality` (e.g. to `medium`) and/or enable fewer shots.

**How do I make it faster?**
Raise `concurrency` (try 3–5). The app manages rate limits automatically.

**I changed a setting and nothing happened.**
Settings apply on the next `npm start`. Also, already-finished images aren't
redone — delete their `output` folders to regenerate with new settings.

**Can I break something permanently?**
No. If `config.json` ever gets messed up, `npm run setup` gives you a fresh one.
