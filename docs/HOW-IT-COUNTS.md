# How Khata counts

## Money is counted once

- **The same email twice** is ignored, by its message id.
- **Two alerts for one payment** are joined when the bank reference matches, or the same account reports the same amount in the same minute. A supplementary card's alert that reaches both mailboxes counts once, for the person who uses the card.
- **A shop receipt and its card alert** are joined when the shop and amount match, or when the bank only names a payment gateway. A receipt paid in cash counts, and comes off Cash in hand. Shops are listed in `lib/brands.ts`. Several orders paid with one card charge are joined when they add up to it.
- **Money leaving a bank account for another account** waits until someone says whether it was spending or our own money. The answer is remembered for that account.
- **Anything that only looks alike**, such as a shop receipt and a card alert, is held out of every total until a person decides in *To check*.
- **Card bill payments and moves between own accounts** are not spending.
- **A card that sends no alerts** is counted from its bill. Known purchases, and receipts no alert has claimed, explain part of the first bill after them. What is left is "card spending not explained yet". Adding the monthly statement (PDF, *Add*) moves it to the real shops and days. Each statement row takes at most one entry we already have.
- **Cash** taken out is not spending. It goes into *Cash in hand*, one balance for the household. Income, refunds and loans paid back in cash raise it too; anything paid in cash lowers it. A cash expense counts in full in its own category and month. The balance never goes below zero: paying more than was taken out means there was cash the app did not know of. If it shows more than you really have, write down the difference as a cash expense.

The rules are in `lib/match.ts`, `lib/ledger.ts`, `lib/statement.ts` and `lib/service.ts`. The email and SMS reader is `lib/parse.ts`. They have no server code in them and are covered by `npm test`.

## Investments

`lib/invest.ts` reads DPS advices, weekly fund emails, fund and broker statements (PDF) and iFarmer orders, and works out what each holding is worth, when it ends and whether it renews. Anything else is typed in. A detail a person typed is never overwritten by an email. A fund that a broker also lists counts once. Investments stay out of income and spending.

## Email

Each person makes their own importer in *Setup*. It is a Google Apps Script that runs in their Gmail and sends only mail from the senders in `lib/senders.ts`, never from spam. The server checks the sender's address again. The app never holds a mailbox password.
