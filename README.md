# Wallet Management System

Use `GET /health` to check whether the API is running, `POST /setup` to create a wallet, and `POST /transact/:walletId` to credit or debit it. Use `GET /transactions` to read its history and `GET /wallet/:id` to see its current balance and details.

## Run the React wallet page

Use Node.js 22.12 or newer for both projects. The frontend build and the API’s exact-decimal JSON handling need a current Node.js runtime.

The Wallet page expects the backend at `http://127.0.0.1:3000` by default. If your backend is already listening on another port, copy `frontend/.env.example` to `frontend/.env` and set `VITE_API_URL` to that backend URL. Restart Vite after changing the file.

From the assignment folder, run:

```powershell
cd frontend
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Run `npm run build` to check the production bundle. Use a current Chromium or Firefox browser with JSON source-text support.

### Explain the Wallet page in an interview

- The first visit shows a setup form. React reads the name and optional opening balance, then calls `POST /setup`.
- React saves just the returned wallet ID in `localStorage`. When the browser reloads, it uses that ID with `GET /wallet/:id` to get the latest balance from the server.
- Credit sends a positive amount and Debit sends a negative amount to `POST /transact/:walletId`. The page updates from the balance in the response. It keeps the original decimal digits and leaves the money arithmetic to MySQL.
- The form disables submission while a request is pending. If a request fails, it shows the error and keeps the previously confirmed balance on screen.

## Run the backend locally

From this folder, run:

```powershell
cd backend
npm ci
npm run dev
```

`npm ci` installs the versions recorded in the lockfile. Nodemon restarts the API when you edit the source code. Use `npm start` to run the API without automatic restarts.

Open [http://127.0.0.1:3000/health](http://127.0.0.1:3000/health). The API responds with HTTP 200 and `{"status":"ok"}`.

The server reads `PORT` from the environment and defaults to `3000`. It listens on `127.0.0.1` for local development. Copy `backend/.env.example` to `backend/.env` and enter the settings for a MySQL account that can read `wallet_management`, insert into its two tables, and update `wallets.balance`. Do not commit `.env`; it contains machine-specific credentials.

## Create a wallet

With the backend running, send a JSON request to `POST /setup`. The endpoint uses Node.js 22 or newer to preserve the original digits of JSON numbers.

```powershell
$body = @{ name = 'Wallet A'; balance = 20.5612 } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:3000/setup' -ContentType 'application/json' -Body $body
```

The response is HTTP 200 with `id`, `balance`, `transactionId`, `name`, and a UTC `date`. Both IDs are strings. Leave out `balance` to start at zero. The route returns HTTP 400 if the name is empty after trimming, is longer than 255 characters, or if the balance is negative, quoted, too large for the database, or has more than four decimal places. Send the balance in ordinary decimal notation.

| Step | How to explain it |
| --- | --- |
| Read and validate | `wallet.routes.js` checks the name and reads the original digits of the amount. It catches bad inputs before it asks MySQL to write anything. |
| Borrow one connection | `wallet.service.js` takes one connection from the pool. Both inserts must use that connection because MySQL tracks a transaction on a single connection. |
| Write both rows | The first insert creates the wallet. The second uses its new ID to record a CREDIT with the description `Setup`. The opening entry copies the wallet's balance and date. |
| Commit or roll back | Commit saves both rows before the API returns success. If the second insert fails, rollback cancels the first insert too. The service releases the connection when it finishes. |
| Keep money exact | The route passes the original digits to MySQL as text. MySQL stores the amount in an exact decimal column. The route sends the stored amount back as a JSON number without doing floating-point math. |

On another machine, grant the backend account the listed read, insert, and balance-update permissions after creating the schema.

## Credit or debit a wallet

Use the ID returned by `POST /setup` in the URL. A positive `amount` is a credit and a negative amount is a debit.

```powershell
$walletId = '1' # Replace with the ID returned by POST /setup.
$body = @{ amount = -2.4001; description = 'Purchase' } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:3000/transact/$walletId" -ContentType 'application/json' -Body $body
```

A successful request returns HTTP 200 with the new `balance` and the `transactionId` as a string. Send a non-zero JSON number with up to four decimal places and a nonempty description. A valid ID for a missing wallet returns 404. Invalid input or a result outside the supported balance range returns 400.

**No overdrafts.** If a wallet has ₹200, a ₹500 debit returns HTTP 409 with an insufficient-balance message. The wallet stays at ₹200 and no transaction is saved. The API checks the exact decimal balance while holding the MySQL row lock, so simultaneous debits cannot spend the same funds. Spending the full available balance is allowed and leaves zero. Existing negative balances can still receive credits.

| Step | How to explain it |
| --- | --- |
| Lock the wallet | `SELECT ... FOR UPDATE` makes another request for that wallet wait. It then sees the updated balance after the first request finishes. |
| Do the math in MySQL | The route preserves the original digits of the amount. MySQL adds the amount using exact decimal arithmetic and the service checks that the result fits the balance column. |
| Record the change | The same connection updates the wallet and inserts the history row with the amount, description, type, and balance after the change. |
| Commit or roll back | The database saves both writes together. If the history insert fails, the wallet balance update is undone and the console reports the MySQL error code. |

The local backend account has permission to update the `balance` column on `wallets` as well as its existing read and insert permissions.

## List wallet transactions

Send this GET request in Postman with the ID returned by `POST /setup`. The request has no body.

```text
GET http://127.0.0.1:3000/transactions?walletId=1&skip=0&limit=10
```

- `walletId` is required. It tells MySQL which wallet to look up.
- `skip` is how many matching rows to pass over. It defaults to 0.
- `limit` accepts 1 to 100 rows and defaults to 25. With `limit=10`, use `skip=10` for the second page. Requests above 100 return HTTP 400.

The endpoint returns HTTP 200 and an array. Each entry has `id`, `walletId`, `amount`, `balance`, `description`, `date`, and `type`. The IDs are strings, the amounts are JSON numbers, and the date is in UTC. An empty page or a valid ID with no history returns `[]`. Invalid parameters return HTTP 400.

In an interview, explain the query in three steps. First, `WHERE` keeps only rows for that wallet. Second, `ORDER BY` puts the newest date first and uses the higher transaction ID first when dates match. Third, `LIMIT` and `OFFSET` tell MySQL which page to return, so Express only receives that page. The existing history index follows the same wallet, date, and ID order.

## Get wallet details

In Postman, send a GET request with no body. Replace `1` with the ID returned by `POST /setup`. Use the port shown in your backend startup message.

```text
GET http://127.0.0.1:3000/wallet/1
```

A successful request returns HTTP 200 with the wallet's `id`, `name`, current `balance`, and creation `date`. The ID is a string, the balance is a JSON number, and the date is in UTC. An invalid ID returns HTTP 400. A well-formed ID with no matching wallet returns HTTP 404.

In an interview, explain that Express reads the ID from the URL and validates it before asking MySQL. The service uses the wallet's primary key to look up one row and reads the current balance straight from that row. It uses the existing connection pool for this single read. The route then sends the four fields or returns 404 if MySQL finds no match.

## Get the Home wallet summary

`GET /wallet/:id/summary` returns lifetime totals for the Current Balance and Quick Insights panels in a single request. It accepts the same wallet ID as `GET /wallet/:id`. For example, `GET /wallet/1/summary` returns HTTP 200 with a body like this:

```json
{
  "credit": "250.0000",
  "debit": "50.0000",
  "openingBalance": "180.0000"
}
```

`credit` includes the initial funding entry. `debit` is the positive total spent. `openingBalance` is the last balance recorded before the current UTC month, or `null` if there is no earlier entry. Monetary fields use decimal strings to preserve four-place precision. An invalid ID returns HTTP 400 and an unknown wallet returns HTTP 404.

## Explain the code in an interview

| File | What it does in plain English |
| --- | --- |
| `src/server.js` | Loads settings with dotenv, checks that the port is valid, and starts the API. It logs whether the HTTP listener opens, then checks MySQL separately. If it cannot open the port, it logs the reason and exits with an error code. |
| `src/app.js` | Builds the Express app and puts its steps in order. The CORS middleware sets headers that let a browser on a local frontend origin read the response. The JSON middleware reads JSON request bodies. The health route returns a small success response. |
| `src/middleware/errorHandler.js` | Receives errors that Express passes along. For example, malformed JSON becomes a 400 response. An unexpected error becomes a generic 500 response so the caller does not see internal details. |
| `src/config/database.js` | Defines a shared connection pool using `mysql2/promise`. Future database code can await queries using this pool. It opens connections when needed, reuses idle connections, and queues new work when all ten connections are busy. |

When you request `/health`, Express runs the cache-control middleware, then CORS, then the health route. The wallet routes parse their own JSON bodies so money amounts keep their original digits. If middleware detects an error, Express skips the normal route and goes to the error handler. The app and server live in separate files so other code can import the app without opening a network port.

`/health` checks the API process and works without a MySQL connection. Confirming MySQL access requires a running server and valid credentials.


## MySQL connection

When the backend starts, dotenv loads the host, port, username, password, and database name from `backend/.env`. Shell values take priority, which is useful when you temporarily test a different setting. Use a dedicated least-privilege MySQL account with access to this project's database and the required table operations. If the server requires it, configure the trusted public login key through `DB_SERVER_PUBLIC_KEY`; never commit credentials or private keys.

The backend gives those settings to `mysql2/promise`. A pool keeps connections available for later queries. It opens its first connection when the startup check runs `SELECT 1`. If MySQL answers, we know the backend reached the server, logged in, and opened the configured database.

For a fresh local MySQL setup using `caching_sha2_password`, an administrator can retrieve the public login key by running `SHOW STATUS LIKE 'Caching_sha2_password_rsa_public_key';` in an authenticated local session. Put the full PEM text, including the BEGIN and END lines, in a quoted multiline `DB_SERVER_PUBLIC_KEY` value in `.env`.

Read the two startup messages separately:

| Console message | What it means |
| --- | --- |
| `[Backend] Listening on http://127.0.0.1:3000` | Express opened the port and can accept HTTP requests. |
| `[Backend] Failed (EADDRINUSE)` | Another process already has the port. Stop that process or change `PORT`. |
| `[Database] Connected to MySQL. Startup query passed.` | MySQL accepted the login and answered the startup query. |
| `[Database] Failed (ECONNREFUSED)` | MySQL refused the connection. Check that the service is running and that the host and port are right. |
| `[Database] Failed (ER_ACCESS_DENIED_ERROR)` | MySQL rejected the login. Check the username and password. |

If MySQL fails the startup check, `/health` can still confirm that the HTTP process is running. The database message tells you the result of the startup check. The logs leave passwords and raw driver errors out.

## MySQL schema

Run the schema once from the assignment folder with a MySQL account allowed to create the database and its tables. The client prompts for your password.

```powershell
mysql --host=127.0.0.1 --port=3306 --user=root --password --execute "SOURCE backend/database/schema.sql"
```

The script creates the `wallet_management` database and its two tables if they are missing. It can be run again without deleting data. In your local `backend/.env`, set `DB_NAME=wallet_management` and use the connection details for your own MySQL account.

| Part | How to explain it |
| --- | --- |
| `wallets` | One row per wallet. It stores the owner’s display name, current balance, and creation time. |
| `transactions` | One row per balance change. It stores the wallet ID, signed amount, description, type, and the balance after the change. Older rows keep their original balances as later transactions happen. |
| `DECIMAL(19, 4)` | Stores up to 19 digits total, with four after the decimal point. MySQL uses exact decimal arithmetic for values such as `20.5612`. |
| Primary and foreign keys | MySQL generates the IDs. The primary key identifies one row. The foreign key prevents an entry from pointing to a missing wallet and prevents deleting a wallet while it has history. |
| Amount check | Credits must be zero or positive. Debits must be negative. Zero lets the opening entry represent a wallet created without a deposit. |
| History index | MySQL can look up one wallet’s recent entries in date order. The ID breaks ties when two entries share a timestamp. |
| InnoDB | Supports database transactions. The transaction endpoint locks the wallet row and commits the balance update and history entry together so concurrent requests cannot overwrite each other’s changes. |

Both tables store timestamps in UTC with millisecond precision. `POST /setup` returns generated IDs as strings to match the assignment.

## Transactions page

The sidebar opens the Transactions page for the saved wallet. Search matches the description, type, ID, amount, or date. Filter by Credit or Debit, sort by date or amount in either direction, and use Previous and Next to move between pages. Export CSV downloads every matching row across all pages in the selected order. Clear the search and select All to export the complete history.

For an interview, explain that the API returns transactions in pages. The frontend requests batches until it reaches the end, then searches, sorts, and paginates that full collection. It compares amounts as exact integer ten-thousandths. Home uses the summary endpoint for its totals and compares the current balance with the opening balance when available. The table and CSV use the same sorted, filtered results. The table displays one page at a time.

The existing API uses offset pagination. Changes made concurrently while history is being fetched can affect the result. Reload the page to refresh it.

## Deployment checklist

The app currently runs locally. Follow these steps when preparing the hosted demo.

1. **MySQL.** Provision a MySQL 8 database for demo data. Apply `backend/database/schema.sql` using a schema administrator. If your provider assigns the database name or forbids `CREATE DATABASE`, select the assigned database and apply the two table definitions there. Give the API account read access to both tables, insert access to both tables, and permission to update `wallets.balance`.
2. **Backend hosting changes.** The current server binds to `127.0.0.1` and allows local frontend origins. Before deploying, make the bind address configurable and use the address required by the host, commonly `0.0.0.0`. Add the hosted frontend’s exact HTTPS origin to the backend’s CORS allowlist. If the MySQL host requires TLS, configure certificate verification in the connection pool.
3. **Backend service.** Use `backend` as the working directory. Set the host-provided `PORT` and configure `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME` in the host’s environment settings. Set `DB_SERVER_PUBLIC_KEY` only if the connection setup requires it. Build with `npm ci --omit=dev` and start with `npm start`. Check that `GET /health` returns HTTP 200, then run a wallet request to verify the database connection.
4. **Frontend hosting.** Use `frontend` as the working directory. Set `VITE_API_URL` to the backend’s public HTTPS origin before running `npm ci` and `npm run build`. Publish `frontend/dist` and configure an SPA fallback to `index.html` so refreshing `/transactions` works.
5. **Submission checks.** Verify wallet setup, reload, credit, debit, an insufficient-balance rejection, history pagination and sorting, and CSV export using demo data. Add the final frontend and API URLs to this README. Keep the GitHub repository private, keep credentials out of it, and leave the hosted demo APIs accessible without authentication as required by the assignment.
