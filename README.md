# Mekala.Store

React + Vite storefront backed by **Appwrite** (Auth, Databases, Realtime, Messaging, and Appwrite Functions). The admin dashboard manages catalog products, customer accounts, personal discounts, and order status; payment processing is not connected.

## Project structure

- `frontend/` — React storefront, pages, components, contexts, and Appwrite Web SDK services.
- `backend/functions/` — Appwrite Function (`store-api`) router, order/admin handlers, notifications, and the default product catalog.
- `backend/scripts/` — Appwrite schema provisioning (`setup-appwrite.cjs`) and admin role assignment (`set-admin-role.cjs`).
- `appwrite.json` — Appwrite database, collection schemas, permissions, indexes, and function definition.

## Appwrite setup

1. Create an Appwrite project (Appwrite Cloud or self-hosted Appwrite), add a **Web** platform for `localhost` (and your production domain), and generate a server **API key for that same project**. For schema provisioning, grant `databases.read/write`, `tables.read/write`, `columns.read/write`, and `indexes.read/write`. Do not use a key from another project.
2. Install dependencies from the repository root:

   ```bash
   npm install
   ```

3. Provision the `mekala_store` database, collections, attributes, and indexes:

   ```powershell
   $env:APPWRITE_API_KEY="<your-api-key>"
   npm run appwrite:setup
   ```

   The setup script uses the endpoint and project ID in `appwrite.json` by default. If overriding them, ensure they still refer to the project where the API key was created.

4. Deploy the `store-api` Appwrite Function separately; `npm run appwrite:setup` provisions only the database and tables. Authenticate/configure the Appwrite CLI for the same project and run this from the repository root:

   ```bash
   appwrite push functions
   ```

   Alternatively, deploy the function from the Appwrite Console. Confirm its ID is `store-api` and set `APPWRITE_DATABASE_ID=mekala_store` in its environment variables (or rely on the default). A “Function with the requested ID could not be found” error means the function is not deployed to the project selected by the frontend.
5. Configure `frontend/.env.local` using `frontend/.env.local.example`:

   ```env
   VITE_APPWRITE_ENDPOINT=https://cloud.appwrite.io/v1
   VITE_APPWRITE_PROJECT_ID=<your-project-id>
   VITE_APPWRITE_DATABASE_ID=mekala_store
   VITE_APPWRITE_FUNCTION_ID=store-api
   ```

6. Start the frontend development server:

   ```bash
   npm run dev
   ```

If the storefront reports that the `catalog_products` table could not be found, run the schema provisioning command in step 3 using the same Appwrite project configured in `frontend/.env.local`. The storefront continues to show built-in products until the table is provisioned.

## Admin access

The admin portal is available at `/admin`. `/admin/register` creates a regular customer account and submits a pending request in the `admin_access_requests` collection; it does not grant admin access. To approve an administrator, run:

```powershell
$env:APPWRITE_ENDPOINT="https://cloud.appwrite.io/v1"
$env:APPWRITE_PROJECT_ID="<your-project-id>"
$env:APPWRITE_API_KEY="<your-api-key>"
npm run admin:role -- <account-email-or-userId>
```

This adds the `admin` label on the Appwrite Auth user and sets `role: "admin"` on their `users` document.

## Phone OTP & Browser Notifications

- **Phone OTP**: Configure an SMS provider (such as Twilio, Telesign, or Msg91) or Appwrite mock phone numbers in **Auth → Settings** in the Appwrite Console.
- **Browser order notifications**: Customers receive real-time in-browser notifications when signed in via Appwrite Realtime, and background Web Push via `/sw.js` + Appwrite Messaging when `VITE_APPWRITE_VAPID_KEY` and `VITE_APPWRITE_PUSH_PROVIDER_ID` are configured.

## Build & Tests

```bash
npm run typecheck
npm run test:backend
npm run build
```

## Run with Docker

```bash
docker build -t mekala-store .
docker run --rm -p 8080:80 mekala-store
```

Open `http://localhost:8080`.
