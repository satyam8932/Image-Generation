# 🛠️ Setup Guide (Windows 11)

**Purpose:** Get the app installed and ready, starting from a brand-new computer.
You only do this once. Take it slowly — every step is spelled out.

> _[screenshot placeholder: Windows desktop with the project folder open]_

---

## Before you start

You need three things:

1. This project folder (the one containing this file).
2. An internet connection.
3. An OpenAI account with an API key (we'll get one below).

---

## Step 1 — Install Node.js

Node.js is the engine that runs the app. It's free and safe.

1. Go to **https://nodejs.org**.
2. Click the big button that says **"LTS"** (it will say a version like `20` or `22`).
3. Open the downloaded file and click **Next → Next → Install**. Accept all defaults.
4. When it finishes, click **Finish**.

**How to check it worked:**

1. Press the **Windows key**, type `powershell`, and press **Enter**. A blue window opens.
2. Type this and press Enter:
   ```powershell
   node --version
   ```
3. If you see something like `v20.11.0` (any number 20 or higher), you're good. ✅

> ❗ If it says *"node is not recognized"*, restart your computer and try again.

---

## Step 2 — Open the project folder in PowerShell

1. Open **File Explorer** and find the project folder.
2. Click once in the **address bar** at the top (it turns blue).
3. Type `powershell` and press **Enter**.
4. A blue window opens, already pointing at the project folder. Keep it open — you'll type all commands here.

> 💡 Tip: You can also right-click inside the folder and choose **"Open in Terminal"**.

---

## Step 3 — Install the app

In the PowerShell window, type this and press **Enter**:

```powershell
npm install
```

This downloads everything the app needs. It may take a minute or two. When it's
done you'll see your cursor blinking on a new line. ✅

> ❗ If you see a wall of red text, see [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

---

## Step 4 — Run the guided setup

Type this and press **Enter**:

```powershell
npm run setup
```

This creates all the folders (`products`, `prompts`, `output`, `logs`) and the
starter files (`config.json`, `products.csv`, the prompt files). It will also
offer to save your OpenAI key — you can paste it now or later.

You'll see green checkmarks for everything it creates. ✅

---

## Step 5 — Get your OpenAI API key

1. Go to **https://platform.openai.com/api-keys** and sign in.
2. Click **"Create new secret key"**.
3. Give it any name (e.g. "Image Studio") and click **Create**.
4. **Copy** the key. It starts with `sk-`. _(You can only see it once!)_

> 🔐 A one-time requirement: to use the image model, OpenAI may ask you to
> **verify your organization** at
> **https://platform.openai.com/settings/organization/general**. If image
> generation later says "verification required", do this and wait a few minutes.

---

## Step 6 — Put your key in the `.env` file

If you didn't paste the key during setup:

1. In the project folder, find the file named **`.env`** (setup created it).
2. Open it with **Notepad**.
3. Change the line so it looks like this (paste your real key after the `=`):
   ```
   OPENAI_API_KEY=sk-your-real-key-goes-here
   ```
4. **Save** and close (Ctrl+S).

> _[screenshot placeholder: the .env file open in Notepad with the key line highlighted]_

> ❗ No spaces, no quotes. Just `OPENAI_API_KEY=sk-...`.

---

## Step 7 — Check everything is ready

Type this and press **Enter**:

```powershell
npm run doctor
```

You should see a list of green checkmarks and, at the bottom, **"ALL GOOD"**. ✅

If anything shows a red ✗, the doctor tells you exactly what to fix. Fix it, then
run `npm run doctor` again.

---

## You're done!

Setup is complete. From now on your routine is just:

1. Add photos to the `products` folder.
2. Fill in `products.csv`.
3. Run `npm start`.

See **[CLIENT_GUIDE.md](CLIENT_GUIDE.md)** for that simple everyday routine.

---

## Common mistakes & solutions

| Problem | Solution |
|---------|----------|
| `node is not recognized` | Restart the computer after installing Node.js. |
| `npm install` shows errors | Check your internet, then run it again. See [TROUBLESHOOTING.md](TROUBLESHOOTING.md). |
| Doctor says "API key problem" | Open `.env` and make sure the key starts with `sk-` and has no quotes. |
| Doctor says "verification" | Verify your org at platform.openai.com, wait a few minutes, try again. |

---

## FAQ

**Do I have to do this every time?**
No. Steps 1–6 are one-time. Your daily use is just `npm start`.

**Where do I type these commands?**
In the blue PowerShell window, opened from inside the project folder (Step 2).

**I closed PowerShell. How do I get it back?**
Repeat Step 2: address bar → type `powershell` → Enter.
