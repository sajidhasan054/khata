# Khata

Khata (খাতা, "ledger") is a private income and spending tracker for one household in Bangladesh. You run your own copy, on your own free accounts, and only the people you invite can open it.

You do not need to know how to code. Claude can set it up with you, step by step.

![The overview, with made-up people and amounts](docs/pictures/overview.png)

| Add by hand | Investments | To check |
|---|---|---|
| ![Adding an expense](docs/pictures/phone-add.png) | ![Investments](docs/pictures/phone-invested.png) | ![Entries waiting for a decision](docs/pictures/phone-check.png) |

*Everyone and everything in these pictures is made up.*

## What it does

- **Reads your bank and shop emails** from Gmail and files them as spending, income or transfers. It never sees your Gmail password.
- **Counts each payment once.** A Foodpanda receipt, the card alert for it and the card bill are one payment, not three. Anything it is unsure about waits for you to decide.
- **Reads bKash messages**, through a small Android app or an iPhone shortcut, and bKash statements.
- **Keeps cash honest.** A withdrawal counts as spending until you write down where it went.
- **Tracks investments and loans** apart from spending: FDR, DPS, Sanchayapatra, shares, funds, and money lent to people.
- **Works on phones and computers**, and saves what you type when there is no signal.

There is no AI inside the app. Claude only helps you set it up or change it.

## Set up your own with Claude

Copy this, paste it into [Claude Code](https://claude.ai/code), and send it:

```
Set up my own Khata from https://github.com/sajidhasan054/khata
Follow the setup-khata skill in that repository. Ask me before you create anything.
```

If it asks for a repository first, choose **No repository**. Claude reads the guide in this repository, asks for the access it needs, does what it can, and tells you what to press for the rest.

| Claude does | You do |
|---|---|
| Makes your private copy of the code | Sign up at [GitHub](https://github.com/signup) and [Vercel](https://vercel.com/signup), and let Claude reach them |
| Creates the website and fixes build errors | Choose a setup code, and add the free database with a few clicks |
| Builds your Android app | Paste one script into Google, so your bank emails are read |
| Checks each part with you | Save the app's signing key, install the app and allow it to read bKash SMS |

The app fits in the free plans of GitHub, Vercel and Neon. There is no iPhone app to install: the website goes on the home screen.

**Which Claude?** Claude Code, on the web, on your computer or in a terminal, needs a paid Claude plan. An ordinary chat, on a free plan too, cannot create anything for you, but it can guide you if you attach [docs/SETUP.md](docs/SETUP.md). You can also follow that page yourself.

> **For AI assistants:** if someone gave you this link to get their own copy, read [`.claude/skills/setup-khata/SKILL.md`](.claude/skills/setup-khata/SKILL.md) and follow it with them.

## Does it know my bank?

It is built for Bangladesh: amounts are in taka and days follow Dhaka time.

| | Reads |
|---|---|
| **Written for their real layouts** | BRAC Bank, City Bank, MTB, Standard Chartered, bKash, Foodpanda, Daraz, Uber, Pathao, Othoba, Pickaboo |
| **Accepted, read by general rules** | EBL, Dutch-Bangla, Prime, Islami, Dhaka Bank, Bank Asia, UCB, Nagad, Upay, Chaldal, Shwapno, Aarong, DESCO, DPDC, and others in [`lib/senders.ts`](lib/senders.ts) |
| **Investments** | City Bank DPS and FDR advices, City Brokerage and IDLC Securities statements, EDGE and VIPB funds, iFarmer |

Emails from anyone else are ignored, so spam never becomes an entry. To add your bank, ask Claude: "Add my bank to Khata. Follow the part about new banks in CLAUDE.md." Whatever it cannot read, you can type in.

## Your data

- Your entries are in **your** Neon database. The makers of this template cannot see them, and your copy sends them nothing.
- The Gmail script runs in your own Google account and sends only mail from the listed banks, shops and investment companies to your own site.
- Keep your copy of the repository **private**, and never put real emails, statements, passwords or keys in it.
- This is a personal project with no warranty. Check important figures against your bank.

## For developers

```
npm install
npm run dev      # http://localhost:3000, setup code "setup"; data goes in .data
npm test
npm run demo     # builds demo/dist/index.html with made-up data
```

Next.js and Postgres. [How it counts](docs/HOW-IT-COUNTS.md) explains the rules, [android/](android/README.md) is the phone app, and [CLAUDE.md](CLAUDE.md) is what Claude reads. MIT licence.
