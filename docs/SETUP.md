# Setting up your own Khata

Do the parts in order. Parts 1 to 4 give you a working site. The rest are optional, and you can come back to them.

Websites change their buttons. If something is not where this page says, look for the nearest match, or tell Claude what you see.

**Keep these to yourself.** Your setup code, password, database address, Gmail script and Android key are secrets. Type them only where this page says. Do not paste them into a chat, and do not save them in the repository.

## 1. Your own copy

1. On the template's GitHub page press **Use this template**, then **Create a new repository**.
2. Give it a name, such as `khata`. Choose **Private**, then create it.

*Check:* the word **Private** is next to the name of your new repository.

## 2. The website

1. Sign up at [vercel.com](https://vercel.com/signup) with your GitHub account. Choose the free **Hobby** plan, which is for personal use.
2. Press **Add New**, then **Project**. Find your repository and press **Import**. If it is not listed, let Vercel see it when it offers to adjust GitHub permissions.
3. Open **Environment Variables** and add one:
   - Name: `SETUP_CODE`
   - Value: a long code you make up, at least 16 letters and numbers. You need it once, in part 4.
4. Press **Deploy** and wait for it to finish.

*Check:* Vercel says the deployment is ready. The site cannot open your books yet, because it has no database.

## 3. The database

1. In your Vercel project open **Storage**, and create a **Neon** Postgres database. Vercel may ask you to make a Neon account on the way.
2. Choose the region **Singapore**, which is where the site runs, and the **Free** plan. Khata does not need the Auth or Realtime extras.
3. Connect it to your project, for **Production** only. Vercel then adds `DATABASE_URL` by itself. If Preview stays on, test versions of the site would share your real books.
4. Open **Deployments**, press the three dots on the newest one, and choose **Redeploy**. The site picks up the database only when it is deployed again.

If you would rather make the database at [neon.com](https://neon.com): create a project in Singapore, copy its connection string, and add it in Vercel under **Settings**, **Environment Variables** as `DATABASE_URL`, for Production only. Then redeploy.

You do not need to create any tables. Khata makes them the first time it opens.

*Check:* open your site's address, the one ending in `.vercel.app`. It says **Set up your books**. If it says it cannot reach its database, `DATABASE_URL` is missing or the site was not redeployed.

## 4. The people

1. On your site enter your setup code, your first name, your email and a password of at least 10 characters. Do this soon after part 3. The first person to enter the setup code owns the books.
2. To add someone, open **Setup**, then **People**, and press **Invite someone**. Send them the link privately. It works once, for 3 days.
3. On an iPhone open the site in Safari, tap **Share**, then **Add to Home Screen**. On Android use Chrome's menu, then **Install app**.

*Check:* you can add an expense under **Add** and see it in **Entries**.

Nobody can get back in for you if you forget your password. There is no reset by email, so keep it in a password manager.

## 5. Bank emails

Each person does this for their own Gmail.

1. First make sure your bank sends **email** alerts for your accounts and cards. Many send only SMS until you ask.
2. In Khata open **Setup**, then **Read my bank emails**, and press **Make my script**. Copy it.
3. Open [a new Google script](https://script.google.com/create), signed in to the Gmail that gets the alerts. Delete what is there, paste, and save.
4. Choose **setup** next to **Run**, and press **Run**. Google asks for permission. It warns that the app is not verified, because you made it yourself: choose **Advanced**, then continue.

*Check:* within a few minutes, **Setup** in Khata says how many emails were read. It looks back 90 days the first time, then every 15 minutes.

After that, open **To check**. Transfers and look-alikes wait there for you, and Khata remembers your answers about transfers. In **Setup**, under **Accounts**, give each account a name you know and say who uses it.

If your card sends no alerts, add its monthly statement (PDF) under **Add**.

## 6. bKash messages

**iPhone:** open Khata's **Setup** on the phone, find **Read my bKash messages**, open **On an iPhone**, and follow the steps there.

**Android** needs a small app, built for your own site. If you do not use bKash, skip it.

1. **Make a signing key**, once. In this repository's folder run `bash android/make-key.sh`. It needs Java and writes three files to `android-signing/`, which is never committed. If Claude runs it in the cloud, ask Claude to give you the files without showing what is in them. Keep a copy somewhere safe: every later version needs the same key.
2. In your GitHub repository open **Settings**, **Secrets and variables**, **Actions**, and press **New repository secret** twice:
   - `ANDROID_KEYSTORE_BASE64`: everything in `ANDROID_KEYSTORE_BASE64.txt`
   - `ANDROID_KEYSTORE_PASSWORD`: everything in `ANDROID_KEYSTORE_PASSWORD.txt`
3. Open **Actions**, **build my android app**, **Run workflow**. Enter your site's address, such as `https://my-khata.vercel.app`, and run it. It takes a few minutes.
4. On the phone sign in to GitHub in the browser, open your repository's **Releases**, and download `Khata.apk`. Open it and allow the browser to install it.
5. In the app sign in, open **Setup**, then **Read my bKash messages**, and press **Turn on**.

Google Play Protect may stop the install, because the app asks to read SMS and is not from the Play Store. The code that reads them is in `android/app/src/main/java/app/khata/Sms.java`. Android may also hold the permission back; Setup then shows how to allow it.

*Check:* Setup says **On**, and your next bKash payment appears in **Entries**.

## Later

- **Updates.** Copies made from a template do not update themselves. Ask Claude to compare your copy with the template and bring over what is new.
- **A new bank.** Ask Claude to follow the part about new banks in `CLAUDE.md`.
- **Cost.** The free plans have limits, which one household should stay well under. Check [Vercel's](https://vercel.com/pricing) and [Neon's](https://neon.com/pricing) current ones. Neither should charge you while you stay on the free plan.
- **Stopping.** To delete everything: delete the project in Neon and in Vercel, delete the script and its trigger at [script.google.com](https://script.google.com/home), and remove the app from your phones.
