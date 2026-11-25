# La Casa Quote Studio

A private quotation, invoice, lead and project management app for Windows and macOS. It recreates the Silver, Gold and Platinum material cards and floor-by-floor item table in the supplied La Casa quote, with separate sales and project workflows. Business history is stored in Google Drive; an internet connection and your Google OAuth client ID are required to use the app.

## Open the app

### Install from a desktop package

- **Windows:** run the `La Casa Quote Studio` `.exe` installer and follow the setup prompts. Open it from the Start menu or desktop shortcut.
- **macOS:** open the `.dmg` and drag Quote Studio into Applications. The package supports both Apple silicon and Intel Macs.

The installed app includes its own runtime; a separate browser or app installation is not needed. Quote, invoice, lead and project history is loaded from and saved to the signed-in Google Drive account. After its first authorization, the installed app reconnects automatically at launch using a refresh token encrypted by the operating system. History is not stored locally or available offline. App settings, including the public Google OAuth client ID, are stored in that computer's app profile.

For a source checkout, run `npm install` once, then double-click **Launch Quote Studio.bat**. It starts the Electron desktop app so Google Drive credentials can be securely saved and reused at launch.

### Download installers from GitHub

GitHub Actions builds Windows and macOS installer packages when code is pushed to `main`. Open the repository's **Actions** tab, choose the latest successful **Build desktop installers** run, and download the Windows or macOS artifact. To publish permanent download links in a GitHub Release, create and push a version tag such as `v2.0.0`.

The packages are currently unsigned. Windows may show a SmartScreen warning, and macOS may require approval in Privacy & Security before opening. Avoid downloading packages from untrusted sources. Platform signing/notarization can be added when organization-owned signing certificates are available; store signing credentials only as GitHub Actions secrets, never in the repository.

## Multiple computers and activity history

Install and configure Quote Studio on each computer with the same Google OAuth Desktop Client ID. Each computer is authorized separately once; its refresh credential is encrypted by that computer's operating system and is reused automatically at later launches. The shared Google Drive file keeps the quotation history, while Settings > Activity log records quotation creation and deletion actions by the signed-in Google account name and email address.

When a quotation is created or copied, Quote Studio stores the creator identity. When it is removed, the deletion is also stored in the shared activity log even though the quotation itself is removed from the workspace. The activity log is synchronized through Google Drive and is available on every installed computer.

## Move to another computer

Install or unzip Quote Studio on the new computer, configure a Google OAuth Desktop app Client ID in the app, and connect to the same Google account once. Quote, lead and project history loads from Drive; no manual history transfer is needed. Authorize the new computer once to create its own OS-encrypted refresh token.

If this is the first cloud connection and the previous browser-based Windows profile has existing local history, Quote Studio merges it into Drive and removes the local history only after the Drive save succeeds. The browser profile and desktop app have separate local settings, but use the same Drive history when connected to the same Google account.

## Create and print a quotation

1. Choose **New quotation** and enter the client's name, required phone number, and project details.
2. Choose a configured Materials & finish combination for each package, then add a library line item or a custom item. Each combination can have a name and a detailed materials description; the selected name and description appear in the client quotation. Each line defaults to **Per SFT**; choose **Per Piece** from its pricing basis when needed. Enter a quantity for either basis. Per SFT also requires square feet per quantity, while that field is disabled for Per Piece. Each finish total is calculated as **quantity × sft × price per sft** or **quantity × price per piece**, as selected. The rate field steppers increase or decrease prices by 100; you can also type a rate directly. Use **Add floor heading** for labels such as Ground Floor and First Floor. Use the up and down arrows to set the order they will appear in the quote.
3. Adjust the quote-specific terms, discount or tax. To send a single option, use **Create a package quotation**, choose Silver, Gold, or another configured package, and choose whether to include tax. This creates a separate quote and its preview/export contains only that package. Choose **Export PDF** to download an A4 PDF directly in a browser, or choose a save location and open the exported PDF in the installed desktop app. **Print** remains available separately to open the system print dialog. The A4 layout shows each item's quantity, sft when applicable, unit rate and line total, finish totals, terms, and acceptance lines.
4. To bill a quotation, choose **Create invoice** from its editor or the quotation list. Select the package to invoice and whether to include tax. Each source quotation can produce one invoice; the invoice stores a snapshot so later quotation edits do not change it. Open **Invoices** to edit the invoice snapshot without changing its source quotation, record payments with their dates and modes, review the amount received and balance due, print or export invoices to PDF. Sales invoices are distinct from project payment statements.

Silver, Gold and Platinum rates are independent and all are required for every line item before saving or printing; their units follow each line's selected pricing basis. Selecting a library item fills its rates into the quote. Editing a Per SFT rate in the quote updates the library default; Per Piece rates remain specific to that quotation. The sample quotation's Silver rates are included as a starting point; Gold and Platinum rates are deliberately set to zero until you enter the amounts you have agreed to charge. Before printing, confirm every rate, quantity, sft where applicable, tax and project term. The included wording is a customizable starting template, not legal or tax advice.

## Manage leads

Open **Leads** in the workspace navigation to add and manage prospects separately from quotations. A client name and phone number are required, and a matching name or phone already on another lead is flagged as a duplicate. Save contact details, project requirements, a Google Maps share link for the project location, lead source, the sales executive who generated the lead, notes and follow-up dates; search or filter leads by pipeline stage. The landing page includes a status pie chart. Manage the sales executive list in **Settings**. Saved Google Maps links can be opened from the lead list. Export the filtered results or all contacts to Excel; each `.xls` filename includes the current year and month. Move leads through **New**, **Contacted**, **Qualified**, and **Proposal**, then mark them **Converted** or **Lost**. Converting a lead marks it as a customer in the lead pipeline; it does not create or link a quotation. Lead records are saved to Google Drive and are available on each computer after connecting.

## Manage projects

Open **Projects** to create a project from scratch or start one from a lead using **Create project** in the lead list. Track the client and site, Google Maps link, project stage, start and target dates, assigned sales executive, tasks with a done checkbox, due dates and remarks, total project cost, and notes. Record each received payment with its date and a free-form mode such as UPI, cash, or bank transfer; the app calculates the received total and current due. Choose **Payment PDF** on a project to export a project payment statement with the cost, current due, and complete payment history. Previously saved project payment totals are retained as a legacy entry because their original dates and payment modes were not recorded. Project records sync to Google Drive alongside leads, quotations and invoices. The payment statement is a tracking document, not a tax invoice.

## Manage your workspace

- **Line item library:** add or edit item names, descriptions, units, and rates for each package. Newly named quote items and Per SFT prices are saved to the library as you edit; quote descriptions are copied to the library only when you explicitly save or update the item there.
- **Lead management:** track prospects, contact details, project needs and Google Maps locations, the sales executive who generated each lead, follow-up dates, notes and pipeline stages independently from quotations.
- **Project management:** create projects independently or from leads; track project stages, schedules, site links, task checklists, total cost, payment transactions and current due; export a payment-history PDF.
- **Sales:** open quotations and invoices from the navigation. Convert a quotation to one invoice by selecting its package; invoice details are stored as a snapshot, can be edited without changing the source quotation, and support payment history and balance tracking. Invoices can be printed or exported as PDF.
- **Settings:** edit your studio's details, manage sales executives, configure named Materials & finish combinations with detailed materials and hardware descriptions for each package, set default tax and quote validity, or edit the default terms for new quotations.
- **Roles & permissions:** assign Admin, Sales, Designer, or Viewer access to Google account email addresses in Settings. Access restrictions are enforced in the app interface only; manage Google Drive folder sharing separately because Drive access is not limited by these roles.
- **Google Drive:** the desktop app reconnects automatically after the first authorization on that computer. Quotations, invoices, leads, projects and the quotation settings they depend on are stored in the **La Casa Quote Studio** folder and saved automatically after changes. Wait for the **Saved in Google Drive** indicator before closing the app. Reconnect if Google access is revoked or expires. Use **Change Google account** in Settings to switch accounts and **Open Drive folder** to open the folder in your default browser. Exported PDFs download separately; upload them from Settings if you also want a copy in Drive. Share the Drive folder if other people should have access.

### Configure Google Drive

Google Drive is required for quotation, invoice, lead and project history. Configure it on each computer:

1. In Google Cloud Console, create or select a project and enable the **Google Drive API**.
2. Configure the OAuth consent screen. While the app is in Testing, add the Google account you will use as a test user.
3. For the **installed desktop app**, create an OAuth client ID with application type **Desktop app**.
4. Copy that client ID (ending in `.apps.googleusercontent.com`) into the installed app's Google Drive settings. Click **Connect Google Drive** once and approve access in the system browser. If Google requires the OAuth client secret, enter it when prompted; Quote Studio encrypts it with the refresh token using the operating system and reconnects automatically at later launches. Never enter your Google account password. Use **Change Google account** to authorize a different account.
5. If you run Quote Studio in a regular browser instead of the desktop app, use a separate OAuth client ID with application type **Web application** and add `http://127.0.0.1:49583` as an authorized JavaScript origin. Browser-only mode cannot safely store the long-lived refresh token and therefore requires a manual connection after each launch.
6. Connect while online. Existing history is merged into the Drive JSON file the first time; later changes are saved automatically. PDFs are uploaded when you choose them.

The client ID is public configuration, not a password. Never enter a Google password or client secret in Quote Studio. Google Drive files are private to the signed-in account until you share the Drive folder with others. Keep the Drive file in the account you use for Quote Studio; deleting it removes the cloud history.

History is not cached on the device. If the internet or Google Drive is unavailable, you cannot open or save quotations, invoices, leads and projects until access is restored. Google Drive is convenient for using the same workspace across multiple computers, but it is not a real-time collaboration database; avoid editing the same records at the same time from different accounts. For reliable simultaneous multi-user work and server-enforced roles, move the workspace to a backend database with authenticated APIs. A separately configured browser-only deployment uses its own local settings and Web OAuth client ID, but can access the same Drive history.
