# 📄 CSV Guide — The Product Spreadsheet

**Purpose:** `products.csv` is your control panel. It's a simple spreadsheet with
**one row per product photo**. This guide explains every column, with examples and
the mistakes to avoid.

> _[screenshot placeholder: products.csv open in Excel with a few rows filled in]_

---

## The golden rules

1. **One row per photo.**
2. **`filename` must match a real file** in the `products` folder, exactly.
3. **`category` must match a prompt file** in the `prompts` folder (e.g. `shoe` →
   `prompts/shoe.md`).
4. **Save the file, then close Excel** before running the app.

Everything else is optional but helps the AI keep your product accurate.

---

## The columns

| Column | Required? | What it's for | Example |
|--------|-----------|---------------|---------|
| `filename` | ✅ Yes | The photo file this row describes | `shoe001.jpg` |
| `category` | ✅ Yes | Picks the prompt recipe | `shoe` |
| `product_name` | Recommended | The product's name | `Air Runner 2000` |
| `gender` | Recommended | **Picks the model** for clothing shots | `Men` → male model, `Women` → female |
| `primary_color` | Recommended | The **original** main colour (the new design will differ from it) | `Black` |
| `secondary_color` | Optional | The original accent colour | `White` |
| `material` | Recommended | What it's made of | `Leather` |
| `brand` | Optional | Brand name | `ExampleBrand` |
| `special_features` | Optional | Notable details | `White sole; flat laces` |
| `generation_notes` | Optional | **Steers the new design** (strongest lever) | `Make it navy blue, minimalist` |
| `background` | Optional | **Sets the scene** for this product (overrides the config default) | `dramatic dark grey-to-black studio` |

> 💡 You can add **your own extra columns** too (e.g. `season`, `collection`). The
> app automatically includes them in the instructions to the AI.

---

## The categories

The `category` column must match one of your prompt files. Out of the box these
exist in the `prompts` folder:

`shoe`, `sneaker`, `sandal`, `dress`, `hoodie`, `jacket`, `coat`, `lower`,
`men-tshirt`, `women-tshirt`

- Use `lower` for trousers, jeans, joggers or shorts.
- Need a new category? Create a matching file in `prompts` (e.g. `prompts/bag.md`),
  then use `bag` in the CSV. See [PROMPT_GUIDE.md](PROMPT_GUIDE.md).

> ✅ Categories are flexible about spaces and dashes. `Men T-Shirt`, `men-tshirt`
> and `men t shirt` all find `prompts/men-tshirt.md`.

---

## A full example

```csv
filename,category,product_name,gender,primary_color,secondary_color,material,brand,special_features,generation_notes
shoe001.jpg,shoe,Air Runner 2000,Men,Black,White,Leather,ExampleBrand,Rubber sole; flat laces,Make it an all-white minimalist version.
dress001.jpg,dress,Summer Floral Midi,Women,Blue,White,Cotton,ExampleBrand,Thin straps,Try a soft sage-green solid colour, no print.
hoodie007.jpg,hoodie,City Pullover,Men,Grey,,Fleece,ExampleBrand,Front kangaroo pocket,Muted earth tone, clean and modern.
```

_(The `generation_notes` here steer the **new** design. Leave them blank to let the
app choose a fresh colour/style on its own.)_

---

## Common mistakes & solutions

| Mistake | Message you'll see | Fix |
|---------|--------------------|-----|
| Filename typo | "Missing product photos" | Make the `filename` match the real file exactly, including `.jpg`. |
| Empty `filename` | "Row X: missing filename" | Every row needs a filename, or delete the empty row. |
| Empty `category` | "Row X: missing category" | Add a category that has a matching prompt file. |
| Same filename twice | "duplicate filename" | Each photo should appear on only one row. |
| Category has no prompt | "Missing prompt files" | Create `prompts/<category>.md` (copy an existing one). |
| Comma inside a value | Columns shift | Wrap the value in quotes: `"Black, with white trim"`. |
| Excel still open | "CSV could not be read" | Save and close Excel, then run again. |

---

## Tips

- ✍️ Set `gender` for clothing so the right model is used (`Men`/`Women`).
- 🎨 Use `generation_notes` to steer the new design: _"navy blue, minimalist"_,
  _"pastel pink, no graphics"_, _"bold red with a small chest logo"_. Leave it blank
  to let the app pick.
- 🔤 Semicolons are great for listing several features in one cell:
  `White sole; black laces; mesh sides`.
- 📁 Keep a backup copy of your filled-in CSV somewhere safe.

---

## FAQ

**Do I have to fill in every column?**
No. Only `filename` and `category` are required. But filling more improves results.

**Can I use my own column names?**
Yes — extra columns are automatically passed to the AI. Keep the required ones as
they are.

**What if a value has a comma in it?**
Put quotes around that value: `"Red, blue and green"`.

**Does the order of columns matter?**
No. The app finds columns by their names, in any order.

**Can I have hundreds or thousands of rows?**
Yes. The app handles large batches and resumes if interrupted.
