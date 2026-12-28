# Android app

A window around your website, so most changes need no new build. It also reads bKash's SMS (`Sms.java`), once someone turns that on in Setup. If you do not use bKash, you do not need this app: install the website from Chrome's menu instead.

- Only messages whose sender is bKash and that carry a TrxID leave the phone, and codes never do. They go to `/api/ingest` on your own site, with a key of the phone's own.
- The phone's inbox is the queue. What could not be sent is found again on the next run: at the next message, every six hours, or when the app is opened.
- Google Play Protect can stop a phone from installing an app like this from a file, because it asks for SMS. Android also holds the permission back until someone taps "Allow restricted settings" on the app's page in the phone's settings.

The home screen widget (`Widget.java`) shows what `/api/widget` says, using the app's own sign-in. It asks again every half hour, when the app is closed and after a bKash message is sent.

## Building it

`make-key.sh` makes your signing key, and the **build my android app** workflow builds the app for your site and signs it. Part 6 of [the setup guide](../docs/SETUP.md) has the steps. Sign every version with the same key, or phones will refuse the update.

The **android test** workflow opens the app on an emulator and runs `test.mjs`, which sends made-up messages and looks for them in the books.
