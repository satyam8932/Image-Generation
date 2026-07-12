# ✍️ Prompt Guide — Improving Your Results

**Purpose:** The `prompts` folder holds one file per category. These files add
category-specific design cues to the images. If a category's results aren't quite
right, you improve them by editing **one file** — no coding.

> _[screenshot placeholder: prompts/dress.md open in Notepad]_

---

## How the images are made (the big picture)

For each product, the app builds a **set** of images in a chain, so the new design
and the model stay consistent:

```
your photo ─▶ FLAT  (a NEW colour/design variation, laid flat, plain background)
                │
    clothing ─▶ FRONT (that same design, worn by a model)  ─▶ LEFT / RIGHT angles
                │
    footwear ─▶ SIDE / THREE-QUARTER angles of the same flat product
```

- The **flat** shot is the "anchor": it re-colours and re-patterns your product into a
  new design **while keeping the same garment type, shape and cut** as your photo
  (trousers stay trousers). Clothing gets a plain flat shot; footwear gets a dramatic,
  spotlit, tilted hero shot by default.
- Every later shot is built **from a previous image**, so the design (and, for
  clothing, the model) is the same across the whole set.
- **Backgrounds are configurable** (`config.json` → each shot's `background`, or a
  per-product `background` column in the CSV). They can vary — plain studio, a dark
  studio for footwear, or a home/city scene for model shots. The angle shots keep the
  setting of the shot they're built from.

Each image's prompt is assembled automatically from four parts:

1. **Built-in mode rules** (make a variation / put on a model / re-angle). You don't
   edit these; they keep the chain consistent.
2. **Shot framing** from `config.json` (front, left angle, etc.).
3. **Your category file** `prompts/<category>.md` ← **this is what you edit.**
4. **Your CSV row** (product details, and your notes to steer the design).

---

## Editing a prompt

1. Open the `prompts` folder.
2. Double-click the category file (e.g. `dress.md`). It opens in Notepad.
3. Edit the text under **"Category-specific ... guidance"** — add design cues you
   want for that category (fits, details to include, style direction).
4. **Save** (Ctrl+S) and close.
5. Run `npm start`. New images use your updated guidance.

Changes take effect on the next run.

### The `{{double braces}}`

Anything in `{{double braces}}` is filled in automatically from your CSV row, e.g.
`{{primary_color}}`, `{{product_name}}`, `{{brand}}`. You can use any CSV column,
including your own extra columns. Empty values simply disappear.

> 💡 Because the app makes a **new** design, the original `{{primary_color}}` is used
> as a *reference to differ from* — the result is deliberately a different colour.

---

## Steering the new design

You control the variation in two easy ways, without touching prompts:

- **`generation_notes` in the CSV** — the strongest lever. Write what you want:
  _"make it navy blue with a minimalist chest logo"_, _"pastel green, no print"_,
  _"keep it plain, no graphics"_. This is applied per product.
- **The category file** — for cues that apply to the whole category: _"modern
  streetwear styling"_, _"keep hems clean"_, etc.

---

## Choosing the model (clothing)

On-model shots pick a **male or female** model automatically:

1. The CSV **`gender`** column wins (`Men` → male, `Women` → female).
2. Otherwise a per-category default is used (e.g. dress → female).
3. Otherwise the `models.defaultGender` in `config.json`.

The exact look of each model (hair, build, skin tone) is described in
`config.json` under `models` — edit those descriptions to change your models. The
left/right angles reuse the **front** image, so the same person appears in all three.

> ⚠️ **On "exactly the same model".** Because each image is generated separately,
> the model will be **very** consistent but not always pixel-perfect across angles.
> The app maximises sameness by building each angle from the front photo.

---

## Keeping the exact product instead (no variation)

Prefer the images to match your real product (same colour/logo)? You don't edit
prompts for this — change the flat view's **mode** in `config.json` from
`"variation"` to `"reangle"`. See [CONFIG_GUIDE.md](CONFIG_GUIDE.md) →
"Keep the exact product".

---

## Creating a new category

Want a category that doesn't exist yet, like **bags**?

1. Copy an existing file (e.g. `dress.md`) and rename the copy to `bag.md`.
2. Edit the guidance to describe bags.
3. Use `bag` in the `category` column of your CSV.
4. If it should be treated as footwear-style (product-only, no model), add it to
   `footwearCategories` in `config.json`.

---

## Common mistakes & solutions

| Mistake | Result | Fix |
|---------|--------|-----|
| Category in CSV with no matching file | "Missing prompt files" | Create `prompts/<category>.md`. |
| Filename with spaces | May not match | Use dashes: `men-tshirt.md`. |
| Expecting an exact copy of your photo | Design comes out different | That's intended — see "Keep the exact product" above. |
| Placeholder typo like `{{colour}}` | Comes out blank | Match the CSV column name exactly (`{{primary_color}}`). |

---

## FAQ

**If I edit a prompt, does it re-do images I already made?**
No. To apply changes to a product, delete that product's folder in `output` and run
`npm start`.

**How do I control backgrounds?**
Edit each shot's `background` in `config.json` (a single scene, or a list to vary per
product), or set a `background` value in the CSV for one product. Want them all plain
white? Set every `background` to `"a plain seamless white studio background"`.

**Can I change the model's look?**
Yes — edit the `models` descriptions in `config.json`.

**I broke a prompt file. How do I get the original back?**
Delete the file and run `npm run setup` — it recreates any missing starter files.
