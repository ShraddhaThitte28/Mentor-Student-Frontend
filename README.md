# 1-on-1 Mentor–Student Platform — Frontend

The official **Next.js (App Router) + React + TypeScript + Tailwind CSS** frontend for the **1-on-1 Mentor–Student Platform**, a real-time collaborative mentoring workspace supporting role-based authentication, session scheduling and joining, live CRDT-based collaborative code editing, persistent WebSocket chat, and peer-to-peer WebRTC video/audio calling.

> **Complete Project Documentation:** For the full MCA project report covering system architecture, database schema, security model, complete API/WebSocket specifications, test evidence, and deployment architecture, see **[PROJECT_DOCUMENTATION.md](https://github.com/ShraddhaThitte28/mentor-student-platform/blob/main/docs/PROJECT_DOCUMENTATION.md)** in the complete project repository.

---

## Live Application & Repositories

| Resource | Link / Status |
| :--- | :--- |
| **Live Frontend (Vercel)** | *Pending deployment* |
| **Live Backend API (Render)** | *Pending deployment* |
| **Live Yjs Collab Server (Render)** | *Pending deployment* |
| **Frontend Repository** | `https://github.com/ShraddhaThitte28/Mentor-Student-Frontend` *(pending initial push)* |
| **Backend Repository** | `https://github.com/ShraddhaThitte28/Mentor-Student-Backend` *(pending initial push)* |
| **Complete Project & Documentation Hub** | [ShraddhaThitte28/mentor-student-platform](https://github.com/ShraddhaThitte28/mentor-student-platform) |
| **Full Project Documentation** | [docs/PROJECT_DOCUMENTATION.md](https://github.com/ShraddhaThitte28/mentor-student-platform/blob/main/docs/PROJECT_DOCUMENTATION.md) |

---

## Project Overview & Objectives

Traditional remote mentoring often fragments the learning workflow across separate tools for scheduling, video calls, chat, and code sharing. This frontend unifies the complete 1-on-1 mentoring lifecycle into a single browser-based workspace:

1. **Role-Based Onboarding & Access Control:** Dedicated signup, login, and protected dashboard flows for **Mentors** and **Students** powered by Supabase Auth (`ES256` JWTs) and synchronized with FastAPI/PostgreSQL.
2. **Session Lifecycle Management:** Mentors create isolated mentoring sessions and share a session ID/link; Students join an available session; Mentors can end a session to immediately lock further collaboration and calling.
3. **Real-Time Collaborative Code Editing:** Shared **Monaco Editor** synchronized via **Yjs** CRDTs, **y-monaco**, and an authorized **Yjs WebSocket server**, featuring isolated session rooms, live remote cursors/awareness, and JavaScript/Python language switching.
4. **Persistent Session Chat:** Real-time messaging over **FastAPI WebSockets** backed by PostgreSQL with automatic history recovery and deduplication on reconnect.
5. **1-on-1 WebRTC Video & Audio Calling:** Peer-to-peer media streaming using **WebRTC** with FastAPI WebSocket signaling (SDP offer/answer and ICE candidate exchange), camera/microphone toggles, and clean media track release.

---

## Features & User Roles

### Mentor Capabilities
- Register and sign in with the `mentor` role.
- Create new mentoring sessions (`scheduled`) with optional scheduled start time.
- Copy and share the session ID or direct `/session/[id]` link with a student.
- Enter the live `/session/[id]` workspace for collaborative coding, chat, and video calling.
- End an active or scheduled session (`ended`), disconnecting real-time channels and switching the workspace into read-only mode.

### Student Capabilities
- Register and sign in with the `student` role.
- Join a mentor's session using the session ID (transitions the session to `active` and assigns the student).
- Re-enter assigned sessions directly from the dashboard.
- Collaborate in real time inside `/session/[id]` (code editor, chat, and video call) while the session is active.
- View historical chat messages even after a session has ended, while editing/sending/calling are disabled.

---

## Technology Stack & Versions

| Layer | Technology | Version (from `package.json`) | Purpose |
| :--- | :--- | :--- | :--- |
| **Framework** | Next.js (App Router) | `16.5.1` | Routing, SSR/static generation, production bundling |
| **UI Library** | React / React DOM | `19.3.1` | Component architecture and state management |
| **Language** | TypeScript | `^5` | End-to-end static typing |
| **Styling** | Tailwind CSS + `@tailwindcss/turbopack` | `4.3.3` | Utility-first responsive dark UI |
| **Authentication** | `@supabase/supabase-js` | `^2.120.0` | Supabase Auth client (signup, login, session tokens) |
| **Code Editor** | `monaco-editor` + `@monaco-editor/react` | `0.52.2` / `^4.7.0` | VS Code-grade browser code editor |
| **Real-Time CRDT** | `yjs` + `y-monaco` + `y-websocket` | `13.6.33` / `^0.1.6` / `3.1.0` | Conflict-free collaborative editing & cursor awareness |
| **Real-Time Chat & Signaling** | Native Browser `WebSocket` API | Web Standard | FastAPI WebSocket chat (`/ws/session/{id}`) & WebRTC signaling (`/ws/video/{id}`) |
| **Video / Audio** | Native Browser `RTCPeerConnection` (WebRTC) | Web Standard | 1-on-1 peer-to-peer audio/video calls |
| **Linting** | ESLint + `eslint-config-next` | `^10` / `16.5.1` | Code quality and React/Next.js lint rules |

> **Compatibility Note:** `monaco-editor` is pinned to `0.52.2` for full compatibility with `y-monaco@0.1.6` ESM imports.

---

## Frontend Architecture & Folder Structure

```text
Mentor-Student-Frontend/
├── public/                               # Static SVG assets
├── src/
│   ├── app/
│   │   ├── globals.css                   # Tailwind CSS v4 imports and remote cursor/editor styles
│   │   ├── layout.tsx                    # Root layout, fonts, metadata
│   │   ├── page.tsx                      # Landing page with auth navigation and platform overview
│   │   ├── signup/
│   │   │   └── page.tsx                  # Mentor / Student registration form (Supabase Auth + profile sync)
│   │   ├── login/
│   │   │   └── page.tsx                  # Email/password login form
│   │   ├── dashboard/
│   │   │   └── page.tsx                  # Protected role-aware dashboard (Create / Join / List sessions)
│   │   └── session/
│   │       └── [id]/
│   │           ├── page.tsx              # Dynamic session route entry
│   │           └── SessionRoomClient.tsx # Integrated 1-on-1 workspace (Editor + Chat + Video + End Session)
│   ├── components/
│   │   ├── CollaborativeCodeEditor.tsx   # Monaco + Yjs + y-monaco + authorized y-websocket client
│   │   ├── SessionChatPanel.tsx          # Real-time FastAPI WebSocket chat with history & reconnect recovery
│   │   └── VideoCallPanel.tsx            # 1-on-1 WebRTC video/audio call panel with signaling & media controls
│   └── lib/
│       ├── supabase.ts                   # Supabase browser client initialization & config validation
│       ├── api.ts                        # FastAPI auth API helpers (sync-profile, me, role checks)
│       ├── sessions.ts                   # FastAPI session lifecycle API helpers (create, join, end, get, list)
│       ├── chat.ts                       # Chat history REST fetch & WebSocket URL builder
│       └── webrtc.ts                     # WebRTC STUN configuration & signaling WebSocket URL builder
├── .env.example                          # Required public environment variable template (no real keys)
├── .gitignore                            # Excludes .env*.local, node_modules, .next, build artifacts
├── eslint.config.mjs                     # ESLint flat configuration
├── next.config.ts                        # Next.js configuration
├── package.json                          # Dependencies and scripts
├── package-lock.json                     # Locked dependency tree
├── tsconfig.json                         # TypeScript compiler configuration
├── vercel.json                           # Vercel framework and Next.js build settings
└── README.md                             # This file
```

---

## Pages & Core Components

| Route / Component | Responsibility |
| :--- | :--- |
| `/` (`src/app/page.tsx`) | Public landing page introducing the platform with direct links to Sign Up, Log In, and Dashboard. |
| `/signup` (`src/app/signup/page.tsx`) | Registers a user via Supabase Auth with explicit **Mentor** or **Student** role selection, then synchronizes the profile with `POST /api/auth/sync-profile`. |
| `/login` (`src/app/login/page.tsx`) | Authenticates an existing user via Supabase Auth and redirects to `/dashboard`. |
| `/dashboard` (`src/app/dashboard/page.tsx`) | Protected route verifying the Supabase session and backend profile (`GET /api/auth/me`). Mentors can create sessions and copy links; Students can join by session ID; both can view and open their sessions. |
| `/session/[id]` (`SessionRoomClient.tsx`) | Protected 1-on-1 workspace verifying session membership (`GET /api/sessions/{id}`). Orchestrates the collaborative code editor, session chat panel, WebRTC video panel, live status banner, and Mentor-only **End Session** control. |
| `CollaborativeCodeEditor.tsx` | Dynamically loads Monaco Editor (`ssr: false`), binds a `Y.Doc` (`Y.Text("monaco")`) via `MonacoBinding`, connects to the authorized Yjs server (`wss://.../{sessionId}?token=...`), supports JavaScript/Python language switching, shows connection status & active collaborators, and switches to read-only when the session ends. |
| `SessionChatPanel.tsx` | Loads persisted message history via `GET /api/sessions/{id}/messages`, connects to `/ws/session/{id}?token=...`, reconciles messages by UUID (preventing duplicates on reconnect), auto-reconnects with exponential backoff, and handles `session_ended` broadcasts cleanly. |
| `VideoCallPanel.tsx` | Manages `RTCPeerConnection`, local/remote media streams, microphone mute/unmute, camera on/off, start/end call, peer join/leave events, and signaling over `/ws/video/{id}?token=...`, releasing all camera/mic tracks on hangup or unmount. |

---

## Backend & Real-Time Integration

This frontend communicates with three external endpoints configured via environment variables:

1. **Supabase Auth (`NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`):**
   - Handles user registration, login, session persistence, and `ES256` access token issuance.
   - Never uses or stores a Supabase `service_role` or secret key in the browser.
2. **FastAPI Backend (`NEXT_PUBLIC_API_URL`):**
   - REST calls attach `Authorization: Bearer <supabase_access_token>` to `/api/auth/*` and `/api/sessions/*`.
   - WebSocket URLs automatically convert `https://` → `wss://` (and `http://` → `ws://`) for:
     - Chat: `/ws/session/{session_id}?token=<access_token>`
     - WebRTC Signaling: `/ws/video/{session_id}?token=<access_token>`
3. **Authorized Yjs Collaboration Server (`NEXT_PUBLIC_COLLAB_WS_URL`):**
   - Connects via `y-websocket` (`WebsocketProvider`) to `wss://<collab-host>/{session_id}?token=<access_token>`.
   - The server validates the token and session membership against FastAPI before upgrading the WebSocket.

---

## Environment Variables

Copy `.env.example` to `.env.local` for local development. **Never commit `.env.local` to Git.**

| Variable | Required | Example (Local) | Example (Production) | Description |
| :--- | :---: | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | `https://<project-ref>.supabase.co` | `https://<project-ref>.supabase.co` | Public Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | `sb_publishable_...` | `sb_publishable_...` | Public Supabase Publishable (anon) Key — **never** use `service_role` |
| `NEXT_PUBLIC_API_URL` | Yes | `http://127.0.0.1:8000` | `https://mentor-student-api.onrender.com` | FastAPI backend base URL (no trailing slash) |
| `NEXT_PUBLIC_COLLAB_WS_URL` | Yes | `ws://127.0.0.1:1234` | `wss://mentor-student-collab.onrender.com` | Authorized Yjs WebSocket server URL |
| `NEXT_PUBLIC_WEBRTC_STUN_URLS` | Optional | `stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302` | `stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302` | Comma-separated STUN server URLs for WebRTC ICE |

---

## Local Installation & Setup

### Prerequisites
- **Node.js** `>= 18` (verified on `v24.11.0`) and **npm**
- Running **FastAPI Backend** (`http://127.0.0.1:8000`) and **Yjs Collab Server** (`ws://127.0.0.1:1234`) from `Mentor-Student-Backend`
- A configured **Supabase** project (Project URL and Publishable Key)

### Steps

```bash
# 1. Clone the repository
git clone https://github.com/ShraddhaThitte28/Mentor-Student-Frontend.git
cd Mentor-Student-Frontend

# 2. Install dependencies
npm install

# 3. Configure environment variables
cp .env.example .env.local
# Edit .env.local and fill in your Supabase URL, Publishable Key, API URL, and Collab WS URL

# 4. Start the development server
npm run dev
```

Open `http://localhost:3000` (or `http://localhost:3001` if running with `npm run dev -- -p 3001`).

---

## Available Scripts

| Script | Command | Description |
| :--- | :--- | :--- |
| **Development** | `npm run dev` | Starts Next.js development server with Turbopack |
| **Production Build** | `npm run build` | Compiles TypeScript and builds optimized production bundle |
| **Production Start** | `npm run start` | Runs the compiled Next.js production server |
| **Linting** | `npm run lint` | Runs ESLint across the entire Next.js/TypeScript codebase |

---

## Verification & Build Status

Verified on this standalone frontend package:

| Check | Command | Result |
| :--- | :--- | :--- |
| Dependency Installation | `npm install` | **PASS** (`458 packages`, `0 vulnerabilities`, exit code `0`) |
| ESLint Check | `npm run lint` | **PASS** (`0 errors, 0 warnings`, exit code `0`) |
| Production Build | `npm run build` | **PASS** (Next.js `16.5.1` Turbopack compiled in `6.1s`; routes `/`, `/_not-found`, `/dashboard`, `/login`, `/session/[id]`, `/signup` built cleanly) |
| Live Two-Browser Supabase Auth & WebRTC Camera/Mic E2E | Manual browser test | **PENDING** (requires real Supabase Publishable Key in `.env.local` and two browser sessions with camera/mic) |

---

## Deployment on Vercel

This repository is pre-configured for zero-friction deployment on **Vercel** via `vercel.json`:

1. Push this repository to GitHub (`ShraddhaThitte28/Mentor-Student-Frontend`).
2. In the **Vercel Dashboard**, click **Add New → Project** and import `Mentor-Student-Frontend`.
3. Confirm settings:
   - **Framework Preset:** `Next.js`
   - **Root Directory:** `.` (repository root)
   - **Build Command:** `npm run build`
   - **Install Command:** `npm install`
4. Add the five production environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_COLLAB_WS_URL`, `NEXT_PUBLIC_WEBRTC_STUN_URLS`) using your deployed Render `https://` and `wss://` URLs.
5. Click **Deploy**.
6. After Vercel assigns your production URL (`https://<your-app>.vercel.app`), add it to:
   - Render FastAPI service `CORS_ORIGINS`
   - Render Yjs Collab service `ALLOWED_ORIGINS`
   - Supabase Dashboard → **Authentication → URL Configuration** (`Site URL` and `Redirect URLs`)

---

## Related Documentation

- **[Complete Project Documentation (PROJECT_DOCUMENTATION.md)](https://github.com/ShraddhaThitte28/mentor-student-platform/blob/main/docs/PROJECT_DOCUMENTATION.md)**
- **[Complete Project Repository (mentor-student-platform)](https://github.com/ShraddhaThitte28/mentor-student-platform)**
