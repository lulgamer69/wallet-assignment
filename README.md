# Wallet Management System

A two-page wallet app for the Full Stack Dev Hiring Challenge. It creates a wallet, records credits and debits, and keeps a ledger of each balance change. React and Vite power the interface, Express exposes the API, and MySQL stores the balances and transaction history.

[Run locally](#run-locally) · [API reference](#api-reference) · [Implementation decisions](#implementation-decisions) · [Reviewer walkthrough](#reviewer-walkthrough) · [Deployment](#deployment)

## What I built

| Page | What reviewers can try |
| --- | --- |
| **Home** (`/`) | Create a wallet with a name and optional opening balance. Add or spend money, inspect the balance and totals, hide or reveal the balance, copy the wallet ID, and open the latest three transactions. Use **New wallet** to start a separate wallet. |
| **Transactions** (`/transactions`) | Search history, filter by Credit or Debit, sort by date or amount, step through pages of five, open transaction details, and export the matching records to CSV. |

The browser saves the active wallet ID in `localStorage` and fetches the current wallet from the API on reload. Creating a new wallet selects its new ID. Previously created wallets and their histories remain in MySQL. The interface supports light and dark themes and uses a drawer for navigation on smaller screens.

## Run locally

### Prerequisites

- **Node.js 22.12 or newer** with npm. The project uses `JSON.rawJSON` and the original numeric source text provided by `JSON.parse`.
- **MySQL 8** running locally or reachable from the API machine, plus access to a MySQL client.
- A recent browser that supports those JSON features, such as current Chrome or Edge.

### 1. Initialize MySQL

From the repository root, run the schema using a MySQL administrator or another account with permission to create the database and tables. The command prompts for the password.

```sh
mysql --host=127.0.0.1 --port=3306 --user=root --password --execute="SOURCE backend/database/schema.sql"
```

The script creates `wallet_management`, `wallets`, and `transactions`. It can be applied again to the same local database without deleting existing rows. Open the schema here. [MySQL schema](backend/database/schema.sql)

Create or reuse a MySQL account for the API. It needs `SELECT` and `INSERT` on both tables and `UPDATE` on the `wallets.balance` column. Use the account's actual host and credentials in the next step.

### 2. Configure and start the API

Open a terminal from the repository root. Copy the example only if `backend/.env` does not already exist.

```powershell
cd backend
Copy-Item .env.example .env
npm ci
```

On macOS or Linux, use `cp .env.example .env` for the copy. Open `backend/.env` and fill in the database username and password.

```dotenv
PORT=3000
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=your_mysql_user
DB_PASSWORD=your_mysql_password
DB_NAME=wallet_management
```

Then start Express from `backend`.

```sh
npm run dev
```

`npm start` also runs the server and skips automatic restarts. Look for the HTTP listener message followed by **Startup query passed**. [API health](http://127.0.0.1:3000/health) returns `{"status":"ok"}` when Express is responding. The startup query or a wallet API call verifies MySQL connectivity separately. [Backend environment template](backend/.env.example)

### 3. Start the frontend

Open a second terminal from the repository root.

```sh
cd frontend
npm ci
npm run dev
```

Open the [local Wallet app](http://127.0.0.1:5173). Vite defaults to port `5173` and the frontend defaults to the API at `http://127.0.0.1:3000`. If the API uses a different port, copy `frontend/.env.example` to `frontend/.env`, set `VITE_API_URL` to the API origin, and restart Vite. To build static assets, run `npm run build` from `frontend`. The output goes to `frontend/dist`. [Frontend environment template](frontend/.env.example)

### Setup troubleshooting

| Symptom | What to check |
| --- | --- |
| Express starts, and wallet requests fail | Check the separate MySQL startup result. Verify that MySQL is running and that `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME` match your local setup. |
| MySQL rejects credentials or permissions | Confirm the account's host entry and table grants. Apply the schema with a schema administrator before starting the runtime account. |
| Startup logs `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` | For local MySQL password authentication that requires it, set `DB_SERVER_PUBLIC_KEY` to the server's trusted public PEM key. A MySQL administrator can check `SHOW STATUS LIKE 'Caching_sha2_password_rsa_public_key';` in an authenticated session. Keep the BEGIN and END lines in a quoted multiline environment value. |
| A port is occupied | Change the backend `PORT` and update `VITE_API_URL`, or start Vite on another port with `npm run dev -- --port 5174`. |
| A saved wallet returns `404` | This typically happens when the browser still holds an ID from a different database. Home clears the stale wallet ID and shows setup so you can create a demo wallet. |

## API reference

The local API origin is `http://127.0.0.1:3000`. Send `Content-Type: application/json` for writes. Core API money fields use JSON numbers in ordinary decimal notation. IDs are system-generated and returned as strings. Timestamps are serialized as ISO 8601 UTC strings. The summary endpoint returns its decimal fields as strings.

| Endpoint | Input | Successful response |
| --- | --- | --- |
| `POST /setup` | `name` and optional `balance`. A missing balance starts at zero. | `200` with `id`, `name`, `balance`, `transactionId`, and `date`. Creates the wallet and its opening `Setup` credit together. |
| `POST /transact/:walletId` | A signed, nonzero `amount` and a nonempty `description`. Positive credits the wallet, negative debits it. | `200` with `balance` and `transactionId` after the balance update and ledger insert commit. |
| `GET /wallet/:id` | Wallet ID in the path. | `200` with `id`, `name`, `balance`, and the creation `date`. |
| `GET /transactions?walletId=…&skip=0&limit=25` | Required `walletId`, optional `skip` with default `0`, and optional `limit` from `1` to `100` with default `25`. | `200` with an array of `id`, `walletId`, `amount`, `balance`, `description`, `date`, and `type`. Each `balance` is the balance immediately after that entry. |
| `GET /wallet/:id/summary` | Wallet ID in the path. | `200` with `credit`, `debit`, and `openingBalance`. Credit includes the opening entry, debit is the positive total spent, and opening balance is the last recorded balance before the current UTC month or `null`. |
| `GET /health` | None. | `200` with `{"status":"ok"}` for the Express process. |

History is ordered by date descending, then by transaction ID descending for matching timestamps. A valid ID with no matching history or an offset beyond the last page returns `[]`.

### API smoke test

Run this PowerShell example with the API and MySQL running. It creates a fresh test wallet and uses its returned ID.

```powershell
$api = 'http://127.0.0.1:3000'
$wallet = Invoke-RestMethod -Method Post -Uri "$api/setup" -ContentType 'application/json' -Body '{"name":"Reviewer demo","balance":200.0000}'
$walletId = $wallet.id

Invoke-RestMethod -Method Post -Uri "$api/transact/$walletId" -ContentType 'application/json' -Body '{"amount":0.2500,"description":"Demo credit"}'
Invoke-RestMethod -Method Post -Uri "$api/transact/$walletId" -ContentType 'application/json' -Body '{"amount":-20.5612,"description":"Demo debit"}'

Invoke-RestMethod -Uri "$api/wallet/$walletId"
Invoke-RestMethod -Uri "$api/wallet/$walletId/summary"
Invoke-RestMethod -Uri "$api/transactions?walletId=$walletId&skip=0&limit=10"
```

The final balance is **₹179.6888**. History has three entries in newest-first order. The debit appears first, followed by the credit and the setup entry. The summary is:

```json
{
  "credit": "200.2500",
  "debit": "20.5612",
  "openingBalance": null
}
```

A further debit of `-500` should return `409`. Fetch the balance and history again to verify that the balance is still `179.6888` and history still contains three entries.

### Error responses

| Status | Example |
| --- | --- |
| `400 Bad Request` | Malformed JSON, invalid ID format, missing name or description, zero transaction amount, more than four fractional digits, or a result outside the stored balance range. |
| `404 Not Found` | A well-formed wallet ID is missing on a detail, summary, or transaction write request. |
| `409 Conflict` | The requested debit would overdraw the wallet. The balance and history are preserved. |
| `413 Payload Too Large` | The request exceeds the JSON body limit. |
| `503 Service Unavailable` | The database connection pool's queue is full. |

Error responses use an `error` message. Unexpected backend errors return a generic `500` response.

## Implementation decisions

I built the schema and the core wallet endpoints first, then connected the setup form and Home dashboard. Once a wallet could be restored and updated from the API, I added transaction history, export, and the responsive layouts. This order let me verify the money and history behavior before working on presentation.

| Challenge | What I changed |
| --- | --- |
| **Preserving four decimal places** | MySQL uses `DECIMAL(19, 4)` for amounts and balances. The request parser keeps the original decimal digits, and `JSON.rawJSON` writes them as numeric JSON tokens. The frontend uses `BigInt` in ten-thousandths for comparisons and sorting. The form verifies Indian grouping before stripping commas, so `40,02,020.9090` is accepted and sent exactly as `4002020.9090`. |
| **Preventing concurrent overdrafts** | A debit takes a row lock with `SELECT … FOR UPDATE`, computes the next exact balance, and rejects an overdraft while holding the lock. The next request waits and sees the committed balance. The frontend also checks its latest loaded balance for quick feedback. |
| **Keeping the balance and ledger in sync** | The balance update and history insert share one InnoDB transaction and one pooled connection. A failed insert rolls back the balance update. Setup uses the same transaction pattern for the wallet and opening ledger entry. |
| **Keeping Home light as history grows** | Home requests three recent entries and a separate summary with totals. The wallet/date/ID index supports the recent-history lookup. The summary also provides the earlier balance used for the optional month-to-date comparison on Home. |
| **Matching the CSV to what the reviewer sees** | The Transactions page loads history in batches of up to 100. The table and export reuse the same searched, filtered, and sorted list. The table shows five entries at a time. The CSV exports all matches across pages in the selected order. Clear the search and choose **All** to export the complete history. |
| **Keeping feedback from moving the dashboard** | The first transaction confirmation appeared inside the form and could push recent history below the visible area. Confirmation now appears in a temporary notification outside the grid. Desktop spacing compacts in shorter windows, and the narrow layout keeps navigation in view while the content area remains accessible. |

Wallet balances are authoritative on the server. The browser updates from the committed response and refreshes the summary and history. When a write times out or the connection drops, the page asks the user to check their wallet before retrying because the outcome may be uncertain.

### Where to review the code

| Area | Responsibilities |
| --- | --- |
| Database schema and service | The `wallets` and `transactions` tables, foreign key, history index, exact decimal arithmetic, row locking, and transaction boundaries. [Schema](backend/database/schema.sql) · [Wallet service](backend/src/services/wallet.service.js) |
| Express API | Starts the listener, loads the environment, configures CORS, validates requests, and maps failures to HTTP responses. [Server](backend/src/server.js) · [App](backend/src/app.js) · [Wallet routes](backend/src/routes/wallet.routes.js) |
| Home and API client | Wallet creation, ID persistence, Add Money and Spend Money, notifications, summary, and recent history. [Home flow](frontend/src/App.jsx) · [Wallet cards](frontend/src/HomeWalletCards.jsx) · [API client](frontend/src/walletApi.js) |
| Transaction history and formatting | History search, filter, exact sort, pagination, transaction details, CSV generation, and Indian currency display. [Transactions](frontend/src/Transactions.jsx) · [Money helpers](frontend/src/walletMoney.js) |

## Reviewer walkthrough

1. Open Home, create a wallet with **₹200**, and reload. Confirm that the browser restores the same wallet and balance.
2. Try to spend **₹500**. Check for **Insufficient balance**, a balance of ₹200, and only the original setup entry in history.
3. Add **₹500.25**, then spend **₹20.5612**. The balance should become **₹679.6888**. Check the amount and balance after each transaction in the history.
4. Add enough demo entries to exceed five. On Transactions, select **Credit** and **Amount: high to low**, visit page two, then export. The CSV should contain every matching credit in descending amount order. Clear the search and filter to export the whole ledger.
5. Return to Home and test the copy button, balance visibility, appearance toggle, and narrow-screen navigation.

I checked the decimal input cases in Chrome and against an isolated Express/MySQL database, including grouped input, zero, five decimal places, and a stale browser balance. I also checked that concurrent debits cannot spend the same funds, that history and pagination still work after writes, and that the CSV follows the active search, filter, and sort. The production frontend build was verified with Vite.

## Deployment

The default configuration runs locally. The hosted demo uses the same four core API routes and the two frontend routes.

1. **Database.** Provision MySQL 8 for demo data. Apply the schema with an administrator. If the provider assigns a database or forbids `CREATE DATABASE`, apply the table definitions in the assigned database and set `DB_NAME` to match it. Configure verified TLS in the pool if the provider requires TLS.
2. **Backend.** Run from `backend` with `npm ci --omit=dev` and `npm start`. Set the supplied `PORT` and the database environment variables. The current listener binds to `127.0.0.1` and CORS allows local frontend origins. For a hosted deployment, configure the host's required bind address and add the hosted frontend's exact HTTPS origin to the CORS configuration. Verify `/health` and a wallet request afterward.
3. **Frontend.** Set `VITE_API_URL` to the public HTTPS API origin before running `npm ci` and `npm run build` from `frontend`. Publish `frontend/dist`. Configure the host to serve `index.html` for application routes so refreshing `/transactions` works.
4. **Submission handoff.** The challenge asks for a private GitHub repository with reviewer access, the live frontend and API URLs, and a short recording explaining the app and the code. Use demo wallets for the hosted walkthrough. The API has no authentication as specified by the challenge. Keep database credentials and local environment files out of Git.

The history API uses offset pagination and the Transactions page gathers those pages client-side to support full-list export. A write from another client while history is loading can shift offsets. Reloading retrieves a fresh list.
