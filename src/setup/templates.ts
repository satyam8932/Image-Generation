/**
 * The canonical starter content the setup command writes.
 *
 * Keeping every template in ONE file means the sample config, CSV and prompts
 * can never drift apart, and there is a single place to improve the defaults.
 * The physical sample files shipped in the project are generated from exactly
 * these strings.
 */

/** config/config.json — every tunable, with safe, sensible defaults. */
export const CONFIG_JSON = `{
  "openai": {
    "model": "gpt-image-1",
    "size": "1024x1024",
    "quality": "high",
    "inputFidelity": "high",
    "outputFormat": "png",
    "partialImages": 2
  },
  "generation": {
    "images": [
      {
        "id": "flat",
        "label": "Flat (clothing)",
        "mode": "variation",
        "basedOn": null,
        "appliesTo": ["clothing"],
        "promptInstruction": "The garment laid completely flat and photographed straight-on from the front, fully visible and centered with clear margin on all sides (nothing cropped). It must look naturally flat, not puffed or filled out.",
        "background": [
          "a smooth studio backdrop in warm greige with a soft gradient, giving gentle contrast against the garment",
          "a clean studio in soft cool grey with a subtle vignette for contrast",
          "a muted dusty-blue studio backdrop with soft gradient and gentle contrast"
        ],
        "enabled": true
      },
      {
        "id": "flat",
        "label": "Flat (footwear)",
        "mode": "variation",
        "basedOn": null,
        "appliesTo": ["footwear"],
        "promptInstruction": "A premium hero shot of the footwear tilted at a dynamic three-quarter angle, filling most of the frame, product centered with no cropping. If the photo shows a PAIR of shoes, show BOTH shoes.",
        "background": [
          "a clean seamless studio background in soft white",
          "a seamless studio background in light warm beige",
          "a dramatic dark studio with a single soft spotlight on the product, deep shadows and a grey-to-black gradient, with a subtle floor reflection"
        ],
        "enabled": true
      },
      {
        "id": "front",
        "label": "Front (on model)",
        "mode": "wear",
        "basedOn": "flat",
        "appliesTo": ["clothing"],
        "promptInstruction": "Front view: the model stands upright facing the camera, arms relaxed at the sides, shown full-length from head to feet, close to the camera and filling the frame, head and feet fully visible with only a small margin (never cropped).",
        "enabled": true
      },
      {
        "id": "left",
        "label": "Left angle (on model)",
        "mode": "reangle",
        "basedOn": "front",
        "appliesTo": ["clothing"],
        "promptInstruction": "Rotate the model about 45 degrees to THEIR right so the camera sees their LEFT side (a left three-quarter view): the model's left shoulder is nearer the camera, the left side of the body and face are shown. Clearly rotated, not front-on.",
        "enabled": true
      },
      {
        "id": "right",
        "label": "Right angle (on model)",
        "mode": "reangle",
        "basedOn": "front",
        "appliesTo": ["clothing"],
        "promptInstruction": "Rotate the model about 45 degrees to THEIR left — the OPPOSITE direction from the left-angle shot — so the camera sees their RIGHT side (a right three-quarter view): the model's right shoulder is nearer the camera, the right side of the body and face are shown. This must be the mirror opposite of the left angle, clearly rotated.",
        "enabled": true
      },
      {
        "id": "back",
        "label": "Back (on model)",
        "mode": "reangle",
        "basedOn": "front",
        "appliesTo": ["clothing"],
        "promptInstruction": "The same model turned fully around with their back to the camera, standing upright, showing the back of the garment. Same model, same outfit, filling the frame with only a small margin.",
        "enabled": true
      },
      {
        "id": "side",
        "label": "Side (footwear)",
        "mode": "reangle",
        "basedOn": "flat",
        "appliesTo": ["footwear"],
        "promptInstruction": "A clean side-profile view of the footwear at a slight dynamic tilt.",
        "enabled": true
      },
      {
        "id": "threequarter",
        "label": "Three-quarter (footwear)",
        "mode": "reangle",
        "basedOn": "flat",
        "appliesTo": ["footwear"],
        "promptInstruction": "A three-quarter angled view of the footwear tilted to show its depth and the toe.",
        "enabled": true
      }
    ]
  },
  "concurrency": 2,
  "retries": {
    "maxAttempts": 3,
    "initialDelayMs": 2000,
    "maxDelayMs": 60000,
    "backoffFactor": 2
  },
  "safety": {
    "canary": true,
    "maxConsecutiveFailures": 3
  },
  "models": {
    "defaultGender": "female",
    "female": "a confident 30-year-old white female fashion model, slim build, shoulder-length hair, natural relaxed expression",
    "male": "a confident 30-year-old white male fashion model, athletic build, short hair, natural relaxed expression"
  },
  "footwearCategories": ["shoe", "sneaker", "sandal"],
  "timeoutMs": 300000,
  "paths": {
    "products": "products",
    "prompts": "prompts",
    "output": "output",
    "logs": "logs",
    "csv": "products.csv"
  }
}
`;

/** products.csv — the header plus two clearly-fake example rows to copy. */
export const PRODUCTS_CSV = `filename,category,product_name,gender,primary_color,secondary_color,material,brand,special_features,generation_notes,background
shoe001.jpg,shoe,Air Runner 2000,Men,Black,White,Leather,ExampleBrand,Rubber sole; flat laces,Make it an all-white minimalist version,dramatic dark studio with a grey-to-black gradient and soft floor reflection
dress001.jpg,dress,Summer Floral Midi,Women,Blue,White,Cotton,ExampleBrand,Thin straps,Try a soft sage-green solid colour,
`;

/** .env.example — friendly instructions for pasting the API key. */
export const ENV_EXAMPLE = `# ============================================================
#  YOUR OPENAI API KEY GOES HERE
# ============================================================
#
# 1. Copy this file and rename the copy to:   .env
# 2. Paste your key after the = sign below (no quotes, no spaces).
# 3. Save the file.
#
# Get a key at: https://platform.openai.com/api-keys
# It starts with "sk-".
#
# WARNING: Never share this file or post your key anywhere.
# ============================================================

OPENAI_API_KEY=sk-paste-your-key-here
`;

/**
 * The per-category prompt files. The key is the file name inside prompts/.
 * Each file steers the NEW design the app invents for that category (colour and
 * styling), and lists the parts to keep realistic and well-made. The parts are
 * design cues, NOT "copy the original" rules — the app deliberately changes the
 * colour and design.
 */
export const PROMPTS: Record<string, string> = {
  'shoe.md': prompt('Shoe', [
    'Sole, midsole and tread',
    'Lacing, eyelets, tongue and heel',
    'Upper panels and stitching',
    'A realistic upper material (leather, mesh, suede or canvas)',
  ]),
  'sneaker.md': prompt('Sneaker', [
    'Silhouette, sole unit and tread',
    'Panels, overlays and mesh areas',
    'Laces, eyelets and tidy branding',
    'A realistic knit, mesh or leather upper',
  ]),
  'sandal.md': prompt('Sandal', [
    'Strap layout, widths and buckles',
    'Footbed and sole thickness',
    'Any platform or heel',
    'A realistic strap material and finish',
  ]),
  'dress.md': prompt('Dress', [
    'Silhouette, length and neckline',
    'Sleeves and waistline',
    'Seams, pleats and gathers',
    'A realistic fabric drape and texture',
  ]),
  'hoodie.md': prompt('Hoodie', [
    'Hood, drawstrings and front pocket',
    'Cuffs and hem ribbing',
    'A regular, cropped or oversized fit',
    'A realistic fleece or French-terry texture',
  ]),
  'jacket.md': prompt('Jacket', [
    'Collar, lapels and cuffs',
    'Zippers, buttons and pockets',
    'Panel seams or quilting lines',
    'A realistic outer material (denim, leather, nylon or wool)',
  ]),
  'coat.md': prompt('Coat', [
    'Length, collar and lapels',
    'Closure and belt',
    'Buttons, pockets and vents',
    'A realistic heavy fabric drape (wool, trench or puffer)',
  ]),
  'lower.md': prompt('Lower (trousers, jeans, joggers, shorts)', [
    'Cut, rise and leg shape',
    'Waistband, belt loops and pockets',
    'Fly, buttons and rivets',
    'A realistic denim, cotton or fleece texture',
  ]),
  'men-tshirt.md': prompt("Men's T-Shirt", [
    'Neckline (crew or V-neck) and sleeves',
    'Overall fit',
    'Collar ribbing, hems and side seams',
    'A realistic cotton texture',
  ]),
  'women-tshirt.md': prompt("Women's T-Shirt", [
    'Neckline and sleeve style',
    'Fit and length',
    'Collar, hem and seam details',
    'A realistic fabric texture and drape',
  ]),
};

/** Builds one category prompt file body from a title and its construction cues. */
function prompt(title: string, parts: string[]): string {
  const lower = title.toLowerCase();
  const bullets = parts.map((p) => `- ${p}`).join('\n');
  return `# ${title} design prompt

This file steers the NEW design the app creates for ${lower} products. Edit it any
time to guide the look — you do not need to touch any code. Text in {{double braces}}
is filled in automatically from your CSV row.

## Design direction
Give this ${lower} a NEW colour and surface pattern, clearly different from the uploaded
photo — but keep the SAME type, shape and cut of ${lower}. Do not change it into a
different kind of item. The original is a {{primary_color}} {{product_name}}.
Follow any specific direction in the seller's notes: {{generation_notes}}

## Keep true to the photo
Take these straight from the uploaded photo and keep them the same — only the colour and
pattern change:
${bullets}

## Style
Clean, modern product-catalogue styling, true-to-life materials, sharp focus.
`;
}
