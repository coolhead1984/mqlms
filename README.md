# La Casa Quote Studio

A private quotation and lead-management app for Windows and macOS. It recreates the Silver, Gold and Platinum material cards and floor-by-floor item table in the supplied La Casa quote, with a separate sales pipeline for leads. Quotation and lead history is stored in Google Drive; an internet connection and your Google OAuth client ID are required to use the app.

## Open the app

### Install from a desktop package

- **Windows:** run the `La Casa Quote Studio` `.exe` installer and follow the setup prompts. Open it from the Start menu or desktop shortcut.
- **macOS:** open the `.dmg` and drag Quote Studio into Applications. The package supports both Apple silicon and Intel Macs.

The installed app includes its own runtime; a separate browser or app installation is not needed. Quote and lead history is loaded from and saved to the signed-in Google Drive account. After its first authorization, the installed app reconnects automatically at launch using a refresh token encrypted by the operating system. History is not stored locally or available offline. App settings, including the public Google OAuth client ID, are stored in that computer's app profile.

The original browser-based Windows launcher remains available: double-click **Launch Quote Studio.bat** to start the local server and open Quote Studio in Edge or Chrome.

### Download installers from GitHub

GitHub Actions builds Windows and macOS installer packages when code is pushed to `main`. Open the repository's **Actions** tab, choose the latest successful **Build desktop installers** run, and download the Windows or macOS artifact. To publish permanent download links in a GitHub Release, create and push a version tag such as `v1.0.2`.

The packages are currently unsigned. Windows may show a SmartScreen warning, and macOS may require approval in Privacy & Security before opening. Avoid downloading packages from untrusted sources. Platform signing/notarization can be added when organization-owned signing certificates are available; store signing credentials only as GitHub Actions secrets, never in the repository.

## Multiple computers and activity history

Install and configure Quote Studio on each computer with the same Google OAuth Desktop Client ID. Each computer is authorized separately once; its refresh credential is encrypted by that computer's operating system and is reused automatically at later launches. The shared Google Drive file keeps the quotation history, while Settings > Activity log records quotation creation and deletion actions by the signed-in Google account name and email address.

When a quotation is created or copied, Quote Studio stores the creator identity. When it is removed, the deletion is also stored in the shared activity log even though the quotation itself is removed from the workspace. The activity log is synchronized through Google Drive and is available on every installed computer.

## Move to another computer

Install or unzip Quote Studio on the new computer, configure a Google OAuth Desktop app Client ID in the app, and connect to the same Google account once. Quote and lead history loads from Drive; no manual history transfer is needed. Authorize the new computer once to create its own OS-encrypted refresh token.

If this is the first cloud connection and the current browser has existing local history, Quote Studio merges it into Drive and removes the local history only after the Drive save succeeds. The original browser-based Windows profile and the installed desktop app have separate local settings, but use the same Drive history when connected to the same Google account.

## Create and print a quotation

1. Choose **New quotation** and enter the client's name and project details.
2. Add a library line item or a custom item. Each line defaults to **Per SFT**; choose **Per Piece** from its pricing basis when needed. Enter a quantity for either basis. Per SFT also requires square feet per quantity, while that field is disabled for Per Piece. Each finish total is calculated as **quantity × sft × price per sft** or **quantity × price per piece**, as selected. The rate field steppers increase or decrease prices by 100; you can also type a rate directly. Use **Add floor heading** for labels such as Ground Floor and First Floor. Use the up and down arrows to set the order they will appear in the quote.
3. Adjust the quote-specific terms, discount or tax. Choose **Export PDF** to download an A4 PDF directly in a browser, or choose a save location and open the exported PDF in the installed desktop app. **Print** remains available separately to open the system print dialog. The A4 layout shows each item's quantity, sft when applicable, unit rate and line total, finish totals, terms, and acceptance lines.

Silver, Gold and Platinum rates are independent and all are required for every line item before saving or printing; their units follow each line's selected pricing basis. Selecting a library item fills its rates into the quote. Editing a Per SFT rate in the quote updates the library default; Per Piece rates remain specific to that quotation. The sample quotation's Silver rates are included as a starting point; Gold and Platinum rates are deliberately set to zero until you enter the amounts you have agreed to charge. Before printing, confirm every rate, quantity, sft where applicable, tax and project term. The included wording is a customizable starting template, not legal or tax advice.

## Manage leads

Open **Leads** in the workspace navigation to add and manage prospects separately from quotations. Save contact details, project requirements, a Google Maps share link for the project location, lead source, the sales executive who generated the lead, notes and follow-up dates; search or filter leads by pipeline stage. Manage the sales executive list in **Settings**. Saved Google Maps links can be opened from the lead list. Choose **Export to Excel (.xls)** to export the leads matching the current search and stage filter. Move leads through **New**, **Contacted**, **Qualified**, and **Proposal**, then mark them **Converted** or **Lost**. Converting a lead marks it as a customer in the lead pipeline; it does not create or link a quotation. Lead records are saved to Google Drive and are available on each computer after connecting.

## Manage your workspace

- **Line item library:** add or edit item names, descriptions, units, and rates for each package. Newly named quote items and Per SFT prices are saved to the library as you edit; quote descriptions are copied to the library only when you explicitly save or update the item there.
- **Lead management:** track prospects, contact details, project needs and Google Maps locations, the sales executive who generated each lead, follow-up dates, notes and pipeline stages independently from quotations.
- **Settings:** edit your studio's details, manage sales executives, rename packages, adjust their material descriptions, set default tax and quote validity, or edit the default terms for new quotations.
- **Quotations:** reopen, copy, search or delete saved quotes.
- **Google Drive:** the installed desktop app reconnects automatically after the first authorization on that computer. Quotations, leads and the quotation settings they depend on are stored in the **La Casa Quote Studio** folder and saved automatically after changes. Wait for the **Saved in Google Drive** indicator before closing the app. Reconnect if Google access is revoked or expires. Use **Change Google account** in Settings to switch accounts. The browser-based launcher still requires a manual connection after each launch. Exported PDFs download separately; upload them from Settings if you also want a copy in Drive. Share the Drive folder if other people should have access.

### Configure Google Drive

Google Drive is required for quotation and lead history. Configure it on each computer:

1. In Google Cloud Console, create or select a project and enable the **Google Drive API**.
2. Configure the OAuth consent screen. While the app is in Testing, add the Google account you will use as a test user.
3. For the **installed desktop app**, create an OAuth client ID with application type **Desktop app**.
4. Copy that client ID (ending in `.apps.googleusercontent.com`) into the installed app's Google Drive settings. Do not enter a client secret. Click **Connect Google Drive** once and approve access in the system browser. The app encrypts the refresh token with the operating system and reconnects automatically at later launches. Use **Change Google account** to authorize a different account.
5. The legacy **browser-based launcher** uses a separate OAuth client ID with application type **Web application**. Add `http://127.0.0.1:49583` as an authorized JavaScript origin, then enter that Web client ID in the browser app. Browser-only mode cannot safely store the long-lived refresh token and therefore requires a manual connection after each launch.
6. Connect while online. Existing history is merged into the Drive JSON file the first time; later changes are saved automatically. PDFs are uploaded when you choose them.

The client ID is public configuration, not a password. Never enter a Google password or client secret in Quote Studio. Google Drive files are private to the signed-in account until you share the Drive folder with others. Keep the Drive file in the account you use for Quote Studio; deleting it removes the cloud history.

History is not cached on the device. If the internet or Google Drive is unavailable, you cannot open or save quotations and leads until access is restored. The browser launcher uses its own local settings and Web OAuth client ID, but can access the same Drive history.
