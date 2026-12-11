# 🛒 UZA KIDIGITALI

**UZA KIDIGITALI** is a full-featured Point-of-Sale (POS) & Business Management web application built for Kenyan SMEs. It integrates M-Pesa payments, inventory management, customer tracking, employee management, expense tracking, receipt generation, and more — all powered by Supabase as the backend.

---

## 🚀 Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19 + TypeScript |
| Build Tool | Vite 8 |
| Backend / DB | Supabase (PostgreSQL + Auth + Realtime) |
| State Management | Zustand + TanStack React Query |
| Routing | React Router DOM v7 |
| Forms | React Hook Form |
| Payments | M-Pesa (Daraja API) |
| PDF / Receipts | jsPDF + html2canvas |
| QR Codes | qrcode.react |
| Notifications | react-hot-toast |
| Icons | Lucide React |
| Linting | Oxlint |

---

## 📋 Prerequisites

Make sure you have the following installed before proceeding:

- **Node.js** v18 or higher → [Download](https://nodejs.org/)
- **npm** v9 or higher (comes with Node.js)
- A **Supabase** account → [supabase.com](https://supabase.com)
- **Git** (optional, for cloning) → [git-scm.com](https://git-scm.com)

---

## ⚙️ Local Setup & Installation

### 1. Clone the Repository

```bash
git clone <your-repo-url>
cd "UZA KIDIGTALI"
```

Or simply navigate into the project folder if you already have it locally.

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env.local` file in the root of the project (it already exists if you cloned the repo). Fill it with your Supabase credentials:

```env
# UZA KIDIGITALI — Supabase Configuration
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key

# Optional: WhatsApp Business Cloud API (for receipt delivery — V1.1)
VITE_WHATSAPP_API_URL=
VITE_WHATSAPP_TOKEN=
```

> **Where to find your Supabase credentials:**
> 1. Go to [app.supabase.com](https://app.supabase.com)
> 2. Open your project → **Settings** → **API**
> 3. Copy the **Project URL** and **anon/public** key

### 4. Set Up the Supabase Database

Apply all database migrations to your Supabase project. The migration files are located in `supabase/migrations/`.

**Option A — Supabase CLI (recommended):**

```bash
# Install Supabase CLI if not already installed
npm install -g supabase

# Link your project (get your project-ref from the Supabase dashboard URL)
supabase link --project-ref your-project-ref

# Push all migrations to your remote Supabase project
supabase db push
```

**Option B — Supabase Dashboard SQL Editor:**
- Navigate to your project → **SQL Editor**
- Paste and run each migration file in chronological order (by filename date)

### 5. Run the Development Server

```bash
npm run dev
```

The app will start at **[http://localhost:5173](http://localhost:5173)** by default.

> Vite uses port `5173` by default. If the port is occupied, it will automatically pick the next available one — check your terminal output for the exact URL.

---

## 📜 Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the local development server with Hot Module Reload (HMR) |
| `npm run build` | Type-check and build the production bundle to `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run Oxlint static analysis on source files |

---

## 🗂️ Project Structure

```
UZA KIDIGTALI/
├── public/                  # Static public assets
├── src/
│   ├── assets/              # Images and static assets
│   ├── components/          # Shared/layout UI components
│   │   └── layout/          # BottomNav, AuthGuard, etc.
│   ├── contexts/            # React Contexts (e.g. AuthContext)
│   ├── features/            # Feature modules (one folder per domain)
│   │   ├── auth/            # Login, register, password reset
│   │   ├── dashboard/       # Dashboard & analytics overview
│   │   ├── pos/             # Point-of-Sale interface
│   │   ├── products/        # Product management
│   │   ├── inventory/       # Stock tracking
│   │   ├── customers/       # Customer management
│   │   ├── employees/       # Employee management
│   │   ├── suppliers/       # Supplier management
│   │   ├── expenses/        # Expense tracking
│   │   ├── mpesa/           # M-Pesa payment integration
│   │   ├── receipts/        # Receipt generation (PDF/QR)
│   │   ├── reports/         # Business reports
│   │   ├── transfers/       # Stock transfers
│   │   ├── notifications/   # In-app notifications
│   │   ├── settings/        # App settings
│   │   └── audit/           # Audit log
│   ├── hooks/               # Custom React hooks
│   ├── lib/                 # Supabase client & utility libraries
│   ├── App.tsx              # Root app component & routing
│   ├── main.tsx             # App entry point
│   ├── index.css            # Global styles & design tokens
│   └── App.css              # App-level styles
├── supabase/
│   └── migrations/          # Supabase SQL migration files (run in order)
├── .env.local               # Environment variables (do NOT commit this file)
├── .gitignore
├── index.html               # HTML entry point
├── package.json
├── vite.config.ts           # Vite configuration
├── tsconfig.json            # TypeScript base config
└── tsconfig.app.json        # TypeScript app config
```

---

## 🔐 Authentication

Authentication is handled entirely by **Supabase Auth**. Users must register and log in before accessing the app. The `AuthGuard` component (`src/components/layout/AuthGuard.tsx`) protects all private routes and redirects unauthenticated users to the login page.

---

## 💳 M-Pesa Integration

M-Pesa STK Push is integrated via the **Safaricom Daraja API**. After logging in, navigate to **Settings → M-Pesa** to enter your Daraja API credentials (Consumer Key, Consumer Secret, Shortcode, Passkey, and Callback URL).

---

## 🛠️ Troubleshooting

| Problem | Solution |
|---|---|
| `npm install` fails | Ensure Node.js ≥ 18: run `node --version` to verify |
| Blank page on `localhost:5173` | Check `.env.local` — ensure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set |
| Supabase auth errors | Verify your project URL and anon key match what's in the Supabase dashboard |
| Port already in use | Vite auto-selects the next free port — check terminal output for the actual URL |
| Database / table errors | Run the migrations: `supabase db push` or apply SQL files manually in the dashboard |
| M-Pesa STK Push not working | Confirm Daraja credentials are saved in Settings and your callback URL is publicly accessible |

---

## 📄 License

This project is proprietary. All rights reserved.

