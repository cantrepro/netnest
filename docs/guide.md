# Using NetNest

[Back to the project](../README.md)

## Set up a portfolio

1. Choose the currency you use for reports on **Overview**. A new portfolio starts in USD. If you already have a NetNest backup, open **Settings → Restore backup** instead.
2. Choose **Add your first holding** and enter an account name and current balance. For a liability, enter the amount owed as a positive number. NetNest subtracts it from your assets.
3. Add other currencies and investments in **Rates**. Enter the value of one unit in your base currency. If your base is USD and one euro is worth 1.10 USD, use 1.10 for EUR. A holding of 200 EUR is then worth 220 USD.
4. Use **Holdings** to add more accounts, search by name or symbol, and filter by category. The subtotal reflects the current filters. Open a holding to edit it or see its transactions.

When you have a portfolio, the currency selector offers currencies already in **Rates**. Add a currency there before switching to it. NetNest converts rates, snapshot amounts, and transaction values while keeping the original number of units in each holding.

## Record activity

Use the **+** button on Overview, Holdings, or Transactions. Select an income or expense category, or create one. Pick a status based on whether your current balance already includes the entry.

| Status | Effect on holdings | Effect on cash flow |
| --- | --- | --- |
| Posted | Applies the entry now | Included |
| Record only | Leaves the current balance alone | Included |
| Pending | Waits for you to post it | Shown in the pending projection |

Future entries start as pending. **Repeat** supports weekly, every two weeks, monthly, and yearly schedules. Posting a repeating entry creates the next pending entry. Review and post it when it happens. Delete that pending entry to stop the schedule.

Select **Transfer** to move money between holdings. A transfer of 100 USD with a 1 USD fee debits 101 USD from the source, credits 100 USD to the destination, and counts 1 USD as spending. **Max** reserves the fee. For different symbols, check the estimated proceeds and enter the amount or number of shares actually received. A transfer to a liability reduces the amount owed. A transfer from a liability increases it.

Select an entry to edit, duplicate, or delete it. NetNest reverses its original effects before applying a correction. If the money has already been spent, correct dependent entries first. Move or delete linked entries before deleting a holding or changing its symbol or liability status.

On **Transactions**, filter by date or search names, symbols, descriptions, categories, and notes. Select a total to inspect categories. CSV export includes the matching entries. Completed entries keep their rate at entry, so later price changes do not rewrite past cash flow.

## Snapshots and trends

Save a snapshot to record a checkpoint. Open it in **Snapshots** to edit the date, label, or amounts. Liquid and illiquid amounts are stored separately. Illiquid assets are excluded from the default net worth total. You can include them in **Settings** without losing either figure.

Transactions change live balances and leave saved snapshots alone. Use **Overview → View trend** to compare dates. Touch or hover over the chart to inspect a point. With the chart focused, use the arrow keys, Home, or End. Choose **By entry** with three or more points to space them evenly.

## Prices and network requests

You can maintain every rate manually. **Update rates** requests prices for all non-base symbols in Rates, including ones you no longer hold. A failed lookup keeps the previous price. If any prices change, the batch saves one snapshot. Verify the price, listing, and currency before relying on a quote. Providers can return delayed prices or a different listing, and some lookups assume USD.

The [rate lookup code](../src/services/rateProviders.ts) tries public sources in sequence. Currency requests can reach Frankfurter, the Currency API via jsDelivr or Cloudflare Pages, and Yahoo Finance. Investment requests can reach Stooq, Yahoo Finance, Nasdaq, and StockPrices.dev. Providers receive the requested ticker or currency codes and normal request information such as your IP address. NetNest does not include account names, balances, notes, or transaction history in these requests. Browser cross-origin rules and provider limits may prevent a lookup.

On Android, a one-time WorkManager job can finish while you use another app. On Android 11 and earlier, a notification appears during the update. The worker runs the provider code in QuickJS. It temporarily stores symbols, asset types, base currency, and results in app-private storage. Return to NetNest to apply the results.

## Privacy and backups

- The eye button masks totals and disables CSV export. Account names can still be visible. This feature does not encrypt stored data or exported files.
- **Settings → Export backup** saves holdings, rates, transactions, snapshots, and settings in a JSON file. Save it somewhere private and verify that you can open it. On Android, choose a destination in the share sheet. A copy may remain in the app cache.
- **Settings → Restore backup** shows record counts before asking you to replace the current portfolio. Save the current portfolio first. Restoring loads balances directly and does not reapply transactions. Older backups without transactions load with an empty history. CSV reports cannot restore a portfolio.
- **Clear local data** resets the portfolio and preferences on this device after confirmation. Copies you saved or shared separately remain. There is no account recovery service.

The web app stores data per browser profile and origin. A different port or a switch from HTTP to HTTPS can look like an empty portfolio. Reopen the original address in the original profile to export your data. Sites under different paths of the same origin share access to browser storage. Use a trusted, dedicated origin for a real portfolio. Avoid private browsing for long-term storage.

If NetNest warns that it cannot read or save local data, keep the original profile, avoid clearing storage, and back up any visible data before troubleshooting. Only restore a file when you are ready to replace local data.
