# Khata

A household's income and spending tracker. The person you are helping owns this copy and is often not a programmer.

## If they want to set it up

Follow `docs/SETUP.md` in order, one part at a time.

- Say exactly what to press, in plain words. Wait for them to say it is done, then check it yourself where you can.
- If you have Vercel or Neon tools in this session, offer to do those parts, and say what you will create before you create it. Choose free plans only. If something would cost money, stop and ask.
- Without those tools, or when a website is blocked for you, guide them through the clicks. Do not tell them something works unless you or they have seen it.
- They type secrets themselves, straight into Vercel, Google or GitHub: the setup code, their password, `DATABASE_URL`, the Gmail script (it holds a key) and the Android signing key. Never ask for one in the chat, print one, or commit one.
- Check early that their repository is private. If it is public, tell them how to change it before going on.
- Screens on other websites change. If a button is not where the guide says, ask what they see.

## Rules for this repository

- Never commit real names, emails, statements, account numbers or amounts, not even in tests. Tests use made-up values in the layout a bank really sends.
- No AI inside the app, and no service that costs money, unless the owner asks for it.
- Investments, loans, transfers and card bill payments are never spending. One payment is counted once. `docs/HOW-IT-COUNTS.md` has the rules; keep it true when you change them.
- What a person typed or removed is never undone by a later email, SMS or statement.
- Only senders in `lib/senders.ts` are accepted, by real address. The server checks this as well as the Gmail script.
- `main` is live: Vercel publishes every push to it. Run `npm test` and `npm run build` first.

## Where things are

- `lib/parse.ts` reads emails and SMS. `lib/senders.ts` lists who may send them. `lib/brands.ts` knows shops, `lib/categories.ts` guesses categories.
- `lib/match.ts` decides whether two records are one payment. `lib/service.ts` holds every change to the books, `lib/ledger.ts` the monthly sums.
- `lib/statement.ts` reads card and bKash statements, `lib/invest.ts` investments.
- `lib/server/` is the database and sign-in, `app/api/[...path]/route.ts` the only API, `components/` the screens.
- `lib/gmail-script.ts` makes the script each person pastes into Google. `android/` is the phone app.

## Adding a bank, wallet or shop

1. Ask which address its emails come from, and for the wording of one alert **with every name, number and amount changed**. Tell them to change those before they paste it.
2. Add the domain to `BANKS` or `SHOPS` in `lib/senders.ts`. Use the exact domain the bank sends from: this list is what keeps spam out. For a shop, add it to `lib/brands.ts` too, so its receipt is matched to the card alert.
3. Write a test in `tests/mail.test.ts` with the made-up alert, then change `lib/parse.ts` only if the test fails.
4. If the reader now understands mail it used to skip, raise `READER` in `lib/service.ts`, so skipped mail is read again when it is next sent.
5. After it is live, each person opens Setup, makes a new script, replaces the old one in Google with it, and runs `setup` again. The old script does not know the new sender. Mail from the new sender arrives from then on; older mail does not.

## Another country

Taka, Dhaka time and Bangladeshi wording run through `lib/format.ts`, `lib/dates.ts`, `lib/parse.ts`, `lib/statement.ts` and the screens. Changing them is a real piece of work, not a setting. Say so before starting.
