---
name: setup-khata
description: Sets up a person's own private copy of Khata, the household money tracker, from the GitHub link to a working website, email import and Android app. Use when someone shares the Khata repository link and wants their own, asks to set up or install Khata, or wants to go on with a setup they started.
---

# Set up Khata for someone

The person wants their own website and phone app, on their own free accounts. Assume they are not a programmer. You do what you can, and guide them through the rest one step at a time. `docs/SETUP.md` has the exact clicks for every part.

## First

1. In a few lines, say what they will end up with, what you will do, and what only they can do (the table below). Ask whether they use an Android phone or an iPhone, and whether they use bKash.
2. Find out what you have. Do not guess; look at your tools.
   - **A shell and git** (Claude Code on the web, on a computer or in a terminal): you can do the "You" column.
   - **Only chat:** you cannot create anything. Say so, then guide them through `docs/SETUP.md`, one step at a time.
3. Ask for only the access the next step needs, when it needs it, and say what it is for:
   - **GitHub**, to make and change their copy.
   - **Vercel connector** (`https://mcp.vercel.com`), to create the website and read its build errors. In claude.ai they add it under Customize, Connectors. In a terminal: `claude mcp add --transport http vercel https://mcp.vercel.com`, then `/mcp`. It is optional: the clicks in part 2 do the same.
   - Do not ask for Gmail, bank, bKash or Neon access. The setup does not need them.

If access only starts to work in a new conversation, tell them what to paste there: "Go on setting up my Khata", with the link to their own copy.

| Part | You | Only they can |
|---|---|---|
| 1. Their copy | Make a private repository and push the code | Sign up at GitHub, let Claude reach it |
| 2. Website | Create the Vercel project, read errors | Sign up at Vercel, let it see the repository, type the setup code |
| 3. Database | Publish the site again afterwards, check it | Add the free Neon database in Vercel's Storage page |
| 4. People | | Make their login, invite family |
| 5. Email | | Paste the script into Google and allow it |
| 6. Phone | Make the key, start the Android build | Save the key's two secrets in GitHub, install the app, allow SMS |

## Rules

- Before you create or publish anything, say what and where, and get a yes. One yes can cover one part.
- Their repository must be **private**. Check it before you go on.
- Choose free plans only. If anything asks for payment, stop and tell them.
- Never ask for, print, read or commit a password, the setup code, `DATABASE_URL`, the Gmail script or the signing key. They type those themselves, on the website that needs them. If one lands in the chat, tell them to replace it.
- Never ask for a real bank email or statement.
- Never say a part works until you or they have seen its *Check* in `docs/SETUP.md` pass.
- Do not change the app during setup. If they want changes, finish first.

## The parts

**1. Their copy.** If this repository already belongs to them and is private, go on. Otherwise clone the shared one and make them a new private repository:

```
git clone https://github.com/sajidhasan054/khata khata && cd khata
rm -rf .git && git init -b main && git add -A && git commit -m "My own Khata"
gh api user/repos -f name=khata -F private=true   # or: gh repo create khata --private
```

Then add it as `origin` and push `main`. In a cloud session you may have to attach the new repository first, with the tool you have for that. If you are not allowed to create one, have them press **Use this template** on the shared page and choose **Private**, then open that repository in Claude.

**2. Website.** With the Vercel connector: list their teams, and create a project from their repository without deploying it yet. If Vercel cannot see the repository, they allow it at https://github.com/apps/vercel. Then they add `SETUP_CODE` in the project's Settings, Environment Variables, for Production. Without the connector, follow part 2 of the guide.

**3. Database.** They create it in the project's **Storage** page: Neon, Singapore, Free, connected to Production only. This way the database password goes straight from Neon to Vercel and nobody handles it. Then deploy `main` to production, or have them press Redeploy. If the build fails, read its log and fix the cause.

**4. People.** They open the site and make the first login straight away.

**5. Email.** Each person does it in their own Gmail, from Setup in the app. The warning that Google has not verified the app is expected, because they made the script themselves.

**6. Phone.** On an iPhone the website goes on the home screen, and bKash comes through a Shortcuts automation that Setup explains. There is no iPhone app to install. On Android without bKash, the website from Chrome's menu is enough. For the Android app:

1. Run `bash android/make-key.sh`. Do not open the files it makes. Give them to the person as files. In a cloud session they are lost when it ends, so make sure they have saved all three somewhere safe.
2. They add the two secrets in GitHub, as part 6 of the guide says.
3. Start the workflow with their site's address: `gh api -X POST repos/OWNER/REPO/actions/workflows/android-app.yml/dispatches -f ref=main -f 'inputs[site]=https://THEIR-SITE.vercel.app'`, or have them press **Run workflow**. Watch it finish.
4. They download `Khata.apk` from their repository's Releases page on the phone.

## At the end

Give them their site's address, what is working, and what is left. Tell them that `main` is live, that forgotten passwords cannot be reset by email, and that they can come back to change anything or add a bank.
