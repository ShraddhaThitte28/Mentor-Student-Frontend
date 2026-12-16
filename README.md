# 1-on-1 Mentor–Student Platform – Frontend Repository

> **Complete Project Documentation:** For the complete project documentation covering the introduction, research, technology stack, libraries, system architecture, database design, security, application functionality, API and WebSocket specifications, testing, screenshots, and deployment architecture, please refer to the [Complete Project Documentation](https://github.com/ShraddhaThitte28/mentor-student-platform/blob/main/docs/PROJECT_DOCUMENTATION.md).

---

## Live Deployment & Project Repositories

| Resource | Link / Status |
| :--- | :--- |
| **Live Frontend Application (Vercel)** | Deployment pending |
| **Live Backend API (Render)** | Deployment pending |
| **Live Yjs Collaboration Server (Render)** | Deployment pending |
| **Frontend Repository** | https://github.com/ShraddhaThitte28/Mentor-Student-Frontend |
| **Backend Repository** | https://github.com/ShraddhaThitte28/Mentor-Student-Backend |
| **Complete Project Documentation** | [Complete Project Documentation](https://github.com/ShraddhaThitte28/mentor-student-platform/blob/main/docs/PROJECT_DOCUMENTATION.md) |

---

## 1. Project Title and Introduction

**Project Title:** 1-on-1 Mentor–Student Platform  
**Repository:** 1-on-1 Mentor–Student Platform – Frontend Repository  
**Project Type:** Internship Project

The **1-on-1 Mentor–Student Platform – Frontend Repository** delivers the browser-based client application for a real-time one-on-one programming mentorship platform. Built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, and **Tailwind CSS 4**, this frontend provides role-based authentication for **Mentors** and **Students**, session creation and link-based joining, an integrated **Monaco + Yjs** real-time collaborative code editor, persistent **FastAPI WebSocket** session chat, and peer-to-peer **WebRTC** audio/video calling inside a unified `/session/[id]` workspace.

---

## 2. Internship Project Overview

This application was developed as an **internship project** to design and engineer a production-ready, real-time collaborative web platform using modern full-stack engineering practices. Rather than building an isolated prototype, the frontend is structured as an independently deployable **Next.js** repository designed to integrate cleanly with a **FastAPI + PostgreSQL** backend, an authorized **Node.js Yjs WebSocket collaboration server**, and **Supabase Auth**.

Every core frontend workflow — authentication guards, role-based dashboard actions, CRDT code synchronization, reconnect-safe chat history recovery, and WebRTC media lifecycle management — is implemented with strict TypeScript typing and zero hardcoded credentials.

---

## 3. Research / Background Study

Prior to implementation, a technical study was conducted across common remote mentoring workflows and real-time browser collaboration technologies:

1. **Fragmented Remote Mentoring Tools:** Conventional 1-on-1 coding sessions typically combine a separate video conferencing tool, an external messaging app, and passive screen sharing. Screen sharing prevents simultaneous co-editing and introduces visual latency when debugging code together.
2. **Operational Transformation (OT) vs. CRDTs (Yjs):** Conflict-free Replicated Data Types (CRDTs), specifically **Yjs**, allow concurrent edits from multiple clients to converge mathematically without a heavy central OT lock server, and recover cleanly after brief network disconnects.
3. **Hybrid Real-Time Channel Architecture:** Separating binary CRDT code synchronization (dedicated Yjs WebSocket server) from JSON application messaging (FastAPI WebSockets for persisted chat and WebRTC signaling) prevents large document sync frames from blocking chat or signaling messages and simplifies independent scaling.
4. **Asymmetric JWT Authentication (`ES256`):** Modern browser SPAs/Next.js apps benefit from delegated authentication via Supabase Auth, where the browser never holds database credentials or secret keys and presents short-lived `ES256` access tokens verified against public JWKS endpoints on the backend.

---

## 4. Problem Statement

Mentors and students conducting remote 1-on-1 coding sessions face four recurring problems:

1. **No Unified Workspace:** Switching between separate video, chat, and code-sharing tools breaks focus during live debugging and walkthroughs.
2. **Passive Screen Sharing Limitations:** Students cannot type directly into the mentor's shared screen, slowing down hands-on learning.
3. **Lack of Structured Session Control:** Ad-hoc links lack role enforcement (mentor vs. student), membership isolation, and a clean "End Session" boundary that locks collaboration once mentoring concludes.
4. **Fragile Real-Time Connections:** Page refreshes or transient Wi-Fi drops frequently cause lost chat messages, duplicate entries, stale user presence, or unreleased camera/microphone tracks.

---

## 5. Proposed Solution

This frontend solves those problems through a single integrated workspace:

- **Dedicated Role Onboarding:** `/signup` allows new users to register explicitly as a **Mentor** or **Student** via Supabase Auth and synchronizes their role to PostgreSQL through FastAPI.
- **Role-Aware Dashboard (`/dashboard`):** Mentors create new sessions and share session IDs/links; Students join available sessions; both can view and re-enter their assigned sessions.
- **Unified Live Session Room (`/session/[id]`):** Combines three synchronized real-time modules side by side:
  - **Monaco + Yjs Collaborative Editor** with live remote cursors and JavaScript/Python language switching.
  - **Persistent Session Chat** backed by FastAPI WebSockets and PostgreSQL with UUID-based deduplication on reconnect.
  - **1-on-1 WebRTC Video/Audio Panel** with camera/microphone toggles, peer state indicators, and clean media release.
- **Lifecycle Enforcement:** When the assigned Mentor ends a session, the UI transitions into read-only mode, disables chat/calling, and releases local media tracks cleanly.

---

## 6. Project Objectives

1. Deliver a responsive, strongly typed Next.js App Router frontend for 1-on-1 Mentor–Student collaboration.
2. Integrate **Supabase Auth** cleanly with safe configuration guards and zero exposure of private keys.
3. Implement role-specific Mentor and Student dashboards and protected session routing.
4. Embed **Monaco Editor** synchronized via **Yjs**, **y-monaco**, and an authorized **y-websocket** server isolated per session ID.
5. Integrate real-time **FastAPI WebSocket** chat with chronological PostgreSQL history recovery and reconnect deduplication.
6. Implement 1-on-1 **WebRTC** audio/video calling with authenticated signaling and reliable device cleanup.
7. Maintain clean ESLint checks (`0 errors, 0 warnings`), clean Next.js production builds, and Vercel-ready configuration.

---

## 7. Frontend Technology Stack and Reasons for Choosing Each Technology

| Layer | Technology | Version (`package.json`) | Reason for Selection |
| :--- | :--- | :--- | :--- |
| **Framework** | Next.js (App Router) | `16.5.1` | File-system routing (`/signup`, `/login`, `/dashboard`, `/session/[id]`), Turbopack builds, and first-class Vercel deployment |
| **UI Library** | React / React DOM | `19.3.1` | Declarative component architecture for managing concurrent editor, chat, and WebRTC states |
| **Language** | TypeScript | `^5` | Compile-time type safety across API payloads, WebSocket events, and React component props |
| **Styling** | Tailwind CSS + `@tailwindcss/turbopack` | `4.3.3` | Utility-first responsive layout and clean workspace styling without bulky CSS frameworks |
| **Authentication** | `@supabase/supabase-js` | `^2.120.0` | Official Supabase client for signup, login, session persistence, and `ES256` JWT retrieval |
| **Code Editor** | `monaco-editor` + `@monaco-editor/react` | `0.52.2` / `^4.7.0` | VS Code-grade syntax highlighting, indentation, and editor APIs; pinned to `0.52.2` for full ESM compatibility with `y-monaco@0.1.6` |
| **CRDT Sync** | `yjs` + `y-monaco` + `y-websocket` | `13.6.33` / `^0.1.6` / `3.1.0` | Proven conflict-free collaborative editing, remote cursor/selection awareness, and automatic offline-edit resynchronization |
| **Chat & Signaling** | Native Browser `WebSocket` API | Web Standard | Zero-dependency direct compatibility with FastAPI native WebSocket endpoints (`/ws/session/{id}`, `/ws/video/{id}`) |
| **Video / Audio** | Native Browser `RTCPeerConnection` (WebRTC) | Web Standard | Low-latency peer-to-peer audio/video streaming directly between Mentor and Student browsers |
| **Linting** | ESLint + `eslint-config-next` | `^10` / `16.5.1` | Enforces Next.js, React Hooks, and TypeScript quality rules |

---

## 8. Libraries and Dependencies

### Production Dependencies (`dependencies`)
- **`next` (`16.5.1`)**: Core React framework providing App Router navigation, dynamic `[id]` routes, and optimized production bundling.
- **`react` & `react-dom` (`19.3.1`)**: UI rendering engine and lifecycle hooks (`useState`, `useEffect`, `useRef`, `useCallback`).
- **`@supabase/supabase-js` (`^2.120.0`)**: Browser authentication client used in `src/lib/supabase.ts` to sign up, sign in, sign out, and read active access tokens.
- **`monaco-editor` (`0.52.2`) & `@monaco-editor/react` (`^4.7.0`)**: Embeds the Monaco code editor with `ssr: false` dynamic loading and JavaScript/Python language modes.
- **`yjs` (`13.6.33`)**: CRDT document model (`Y.Doc`, `Y.Text("monaco")`) ensuring conflict-free real-time merging.
- **`y-monaco` (`^0.1.6`)**: Binds `Y.Text` and Yjs awareness states directly to the Monaco editor instance for live text and remote cursor synchronization.
- **`y-websocket` (`3.1.0`)**: Provides `WebsocketProvider` to connect the browser `Y.Doc` to the authorized Yjs collaboration server with automatic reconnection.

### Development Dependencies (`devDependencies`)
- **`typescript` (`^5`)**, **`@types/node`**, **`@types/react`**, **`@types/react-dom`**: Static type checking and IDE IntelliSense.
- **`tailwindcss` (`4.3.3`) & `@tailwindcss/turbopack` (`4.3.3`)**: Tailwind CSS v4 compiler integrated with Next.js Turbopack.
- **`eslint` (`^10`) & `eslint-config-next` (`16.5.1`)**: Static code analysis and Next.js/React lint verification.

---

## 9. Frontend Architecture

```mermaid
flowchart TB
    subgraph Pages["Next.js App Router Pages (src/app/)"]
        Home["/ Landing Page"]
        Signup["/signup Role Registration"]
        Login["/login Authentication"]
        Dash["/dashboard Mentor & Student Hub"]
        Room["/session/[id] SessionRoomClient"]
    end

    subgraph Components["Real-Time Workspace Components (src/components/)"]
        Editor["CollaborativeCodeEditor\n(Monaco + Yjs + y-monaco)"]
        Chat["SessionChatPanel\n(Native WebSocket + History)"]
        Video["VideoCallPanel\n(WebRTC RTCPeerConnection)"]
    end

    subgraph Lib["Service & Integration Layer (src/lib/)"]
        Supa["supabase.ts\n(Supabase Auth Client)"]
        Api["api.ts & sessions.ts\n(Bearer JWT REST Helpers)"]
        ChatLib["chat.ts\n(REST History + WS URL)"]
        WebRTCLib["webrtc.ts\n(STUN Config + WS URL)"]
    end

    Home --> Signup
    Home --> Login
    Signup --> Supa
    Signup --> Api
    Login --> Supa
    Dash --> Supa
    Dash --> Api
    Dash --> Room

    Room --> Editor
    Room --> Chat
    Room --> Video

    Editor -->|"WSS /{sessionId}?token=..."| Collab["Authorized Yjs Collab Server"]
    Chat --> ChatLib
    ChatLib -->|"HTTPS + WSS /ws/session/{id}"| FastAPI["FastAPI Backend"]
    Video --> WebRTCLib
    WebRTCLib -->|"WSS /ws/video/{id}"| FastAPI
    Api -->|"HTTPS /api/auth & /api/sessions"| FastAPI
    Supa -->|"Auth API"| Supabase["Supabase Auth (ES256)"]
```

---

## 10. Folder Structure

```text
Mentor-Student-Frontend/
├── docs/
│   └── screenshots/                      # Genuine screenshots of the running frontend
│       ├── 01_landing_page.png
│       ├── 02_signup_role_selection.png
│       ├── 03_login_page.png
│       └── 04_dashboard_auth_guard.png
├── public/                               # Static SVG assets
├── src/
│   ├── app/
│   │   ├── globals.css                   # Tailwind CSS v4 styles + remote cursor CSS rules
│   │   ├── layout.tsx                    # Root layout, metadata, font loading
│   │   ├── page.tsx                      # Public landing page with auth navigation
│   │   ├── signup/
│   │   │   └── page.tsx                  # Registration with Mentor / Student role selection
│   │   ├── login/
│   │   │   └── page.tsx                  # Email/password login page
│   │   ├── dashboard/
│   │   │   └── page.tsx                  # Protected role-aware Mentor/Student dashboard
│   │   └── session/
│   │       └── [id]/
│   │           ├── page.tsx              # Dynamic route wrapper for /session/[id]
│   │           └── SessionRoomClient.tsx # Integrated workspace (Editor + Chat + Video + End Session)
│   ├── components/
│   │   ├── CollaborativeCodeEditor.tsx   # Monaco + Yjs + y-monaco + authorized y-websocket
│   │   ├── SessionChatPanel.tsx          # Persistent FastAPI WebSocket chat with reconnect recovery
│   │   └── VideoCallPanel.tsx            # 1-on-1 WebRTC video/audio call panel
│   └── lib/
│       ├── supabase.ts                   # Supabase browser client & safe env config check
│       ├── api.ts                        # FastAPI auth API helpers (sync-profile, me, role tests)
│       ├── sessions.ts                   # FastAPI session lifecycle helpers (create, join, end, get, list)
│       ├── chat.ts                       # Chat history fetch & WS URL builder (http->ws / https->wss)
│       └── webrtc.ts                     # STUN server parsing & WebRTC signaling WS URL builder
├── .env.example                          # Public environment variable template (placeholders only)
├── .gitignore                            # Excludes .env*.local, node_modules/, .next/, build artifacts
├── eslint.config.mjs                     # ESLint flat config
├── next.config.ts                        # Next.js configuration
├── package.json                          # Dependencies and scripts
├── package-lock.json                     # Locked dependency versions
├── tsconfig.json                         # TypeScript compiler config
├── vercel.json                           # Vercel deployment configuration
└── README.md                             # This file
```

---

## 11. Application Pages and Components

| File / Route | Purpose |
| :--- | :--- |
| `/` ([src/app/page.tsx](./src/app/page.tsx)) | Landing page introducing the Real-Time Coding & Mentoring Workspace with navigation to Sign Up, Log In, and Dashboard. |
| `/signup` ([src/app/signup/page.tsx](./src/app/signup/page.tsx)) | Creates a new Supabase Auth user with explicit **Student** or **Mentor** role selection and calls `POST /api/auth/sync-profile` to persist the trusted role in PostgreSQL. |
| `/login` ([src/app/login/page.tsx](./src/app/login/page.tsx)) | Authenticates existing users via Supabase Auth email/password login and redirects to `/dashboard`. |
| `/dashboard` ([src/app/dashboard/page.tsx](./src/app/dashboard/page.tsx)) | Protected route verifying Supabase configuration, active session token, and PostgreSQL profile (`GET /api/auth/me`). Displays Mentor controls (Create Session, copy link) or Student controls (Join Session by ID), plus the user's session list and logout button. |
| `/session/[id]` ([SessionRoomClient.tsx](./src/app/session/[id]/SessionRoomClient.tsx)) | Verifies session membership via `GET /api/sessions/{id}`, coordinates live session state (`scheduled` / `active` / `ended`), renders the Collaborative Editor, Chat Panel, and Video Call Panel, and provides the Mentor-only **End Session** control. |
| [CollaborativeCodeEditor.tsx](./src/components/CollaborativeCodeEditor.tsx) | Loads Monaco client-side (`ssr: false`), initializes `Y.Doc` + `MonacoBinding` + `WebsocketProvider`, renders connection state and collaborator presence, supports JavaScript and Python syntax modes, and switches to read-only when the session ends. |
| [SessionChatPanel.tsx](./src/components/SessionChatPanel.tsx) | Fetches chronological chat history (`GET /api/sessions/{id}/messages`), connects to `/ws/session/{id}?token=...`, reconciles messages by UUID to prevent duplicates, auto-reconnects with exponential backoff, and locks input on `session_ended`. |
| [VideoCallPanel.tsx](./src/components/VideoCallPanel.tsx) | Manages `RTCPeerConnection`, local/remote `<video>` elements, Start/End Call, Microphone Mute/Unmute, Camera On/Off, WebSocket signaling over `/ws/video/{id}?token=...`, ICE recovery, and guaranteed `MediaStreamTrack.stop()` cleanup. |

---

## 12. Complete Functionality Explanation

1. **Authentication & Safe Configuration Guard:** On startup, `src/lib/supabase.ts` checks for valid `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` values. If missing, protected pages display a clear, non-crashing configuration guard with a link back to Login rather than throwing an unhandled runtime error.
2. **Role-Synchronized Onboarding:** During signup, the user selects `student` or `mentor`. Once Supabase Auth issues an `ES256` token, the frontend sends it to `POST /api/auth/sync-profile`. Thereafter, the frontend reads the authoritative role from `GET /api/auth/me` (PostgreSQL).
3. **Session Creation & Joining:** A Mentor creates a session (`POST /api/sessions/create`) and shares the resulting session UUID or `/session/{id}` link. A Student enters the session ID (`POST /api/sessions/join`), transitioning the session from `scheduled` to `active`.
4. **Live Collaborative Editing:** Inside `/session/{id}`, both participants connect to the isolated Yjs room matching `session.id`. Edits merge automatically via CRDTs, remote cursors display with user identity, and participants can toggle between JavaScript and Python.
5. **Real-Time Chat & Reconnect Recovery:** Messages sent in `SessionChatPanel` are persisted by FastAPI in PostgreSQL before broadcast. On page refresh or reconnect, the panel reloads history and deduplicates by server UUID.
6. **1-on-1 WebRTC Calling:** Clicking **Start Call** requests camera/microphone access, creates an `RTCPeerConnection`, exchanges SDP offer/answer and ICE candidates via `/ws/video/{id}`, and renders local and remote video streams with mute/camera controls.
7. **Session Termination:** When the Mentor clicks **End Session**, FastAPI marks the session `ended` and broadcasts `session_ended`, causing the editor to lock read-only, chat input to disable, and any active video call to stop and release devices.

---

## 13. Backend, Supabase and WebSocket Integration

- **Supabase Auth (`src/lib/supabase.ts`):** Handles browser-side signup, login, logout, and session refresh using only the public Project URL and public Publishable Key.
- **FastAPI REST API (`src/lib/api.ts`, `src/lib/sessions.ts`, `src/lib/chat.ts`):** Attaches `Authorization: Bearer <supabase_access_token>` to all protected REST calls against `NEXT_PUBLIC_API_URL`.
- **FastAPI WebSockets (`src/lib/chat.ts`, `src/lib/webrtc.ts`):** Automatically converts `http://` → `ws://` and `https://` → `wss://` when connecting to:
  - Chat: `/ws/session/{session_id}?token=<access_token>`
  - WebRTC Signaling: `/ws/video/{session_id}?token=<access_token>`
- **Authorized Yjs Collaboration Server (`src/components/CollaborativeCodeEditor.tsx`):** Connects via `WebsocketProvider` to `<NEXT_PUBLIC_COLLAB_WS_URL>/{session_id}?token=<access_token>`. The server verifies session membership with FastAPI before upgrading the connection.

---

## 14. Screenshots with Explanations

The screenshots below were genuinely captured from the live running local Next.js application (`http://localhost:3001`).

### 14.1 Landing Page (`/`)
![Landing Page](docs/screenshots/01_landing_page.png)  
*Figure 1: Public landing page displaying the platform title, overview of the Real-Time Coding & Mentoring Workspace, and direct navigation to Sign Up, Log In, and Dashboard.*

### 14.2 User Registration & Mentor/Student Role Selection (`/signup`)
![Signup and Role Selection](docs/screenshots/02_signup_role_selection.png)  
*Figure 2: Account creation screen powered by Supabase Auth featuring Email, Password, and explicit **Student** / **Mentor** role selection controls.*

### 14.3 User Login Page (`/login`)
![Login Page](docs/screenshots/03_login_page.png)  
*Figure 3: Login screen allowing registered Mentors and Students to sign in and access their role-specific dashboard.*

### 14.4 Protected Dashboard Configuration & Auth Guard (`/dashboard`)
![Dashboard Auth Guard](docs/screenshots/04_dashboard_auth_guard.png)  
*Figure 4: Safe configuration and authentication guard on `/dashboard` verifying that unauthenticated/unconfigured clients cannot bypass access controls.*

### 14.5 Authenticated & Live Hardware Workspace Screenshots (Placeholders — Pending)

The following interactive screens are **implemented in code** and verified via TypeScript compilation, ESLint, production build, and backend/Yjs automated integration suites, but **live browser screenshots are currently pending** for the exact reasons noted below:

- **Mentor Dashboard, Student Dashboard, Session Creation & Session Joining:** *Screenshot placeholder — Pending.* Blocked locally because `frontend/.env.local` currently contains a placeholder for `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` rather than a live browser-authenticated Supabase session.
- **Session Room (`/session/[id]`), Collaborative Code Editor, Language Selector & Real-Time Chat:** *Screenshot placeholder — Pending.* Requires an authenticated Mentor + Student browser session with a real Supabase Publishable Key.
- **1-on-1 WebRTC Video Call Interface:** *Screenshot placeholder — Pending.* Requires two authenticated browser sessions with live camera/microphone permissions.

*(Genuine screenshots of these authenticated views will be added immediately after configuring the live Supabase Publishable Key / completing cloud deployment and running the two-browser walkthrough.)*

---

## 15. Local Installation and Setup

### Prerequisites
- **Node.js** `>= 18` (verified on `v24.11.0`) and **npm**
- Running **FastAPI Backend** (`http://127.0.0.1:8000`) and **Authorized Yjs Collaboration Server** (`ws://127.0.0.1:1234`) from [Mentor-Student-Backend](https://github.com/ShraddhaThitte28/Mentor-Student-Backend)
- A **Supabase** project with Project URL and public Publishable Key

### Installation Steps

```bash
# 1. Clone the frontend repository
git clone https://github.com/ShraddhaThitte28/Mentor-Student-Frontend.git
cd Mentor-Student-Frontend

# 2. Install dependencies
npm install

# 3. Create your local environment file from the template
cp .env.example .env.local
# Edit .env.local with your local/Supabase values (never commit .env.local)

# 4. Run the development server
npm run dev
```

Open `http://localhost:3000` (or `http://localhost:3001` if started with `npm run dev -- -p 3001`).

---

## 16. Environment Variables

Copy `.env.example` to `.env.local` for local development. **Never commit real keys or `.env.local` to Git.**

| Variable Name | Required | Placeholder / Example Format | Description |
| :--- | :---: | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | `https://<your-project-ref>.supabase.co` | Public Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | `<paste-your-sb_publishable_key-here>` | Public Supabase Publishable Key (never use a secret or `service_role` key) |
| `NEXT_PUBLIC_API_URL` | Yes | `http://127.0.0.1:8000` (local) / `https://<api-host>` (prod) | FastAPI backend base URL without trailing slash |
| `NEXT_PUBLIC_COLLAB_WS_URL` | Yes | `ws://127.0.0.1:1234` (local) / `wss://<collab-host>` (prod) | Authorized Yjs WebSocket collaboration server URL |
| `NEXT_PUBLIC_WEBRTC_STUN_URLS` | Optional | `stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302` | Comma-separated STUN server URLs for WebRTC ICE negotiation |

---

## 17. Development and Production Build Commands

| Task | Command | Verified Result |
| :--- | :--- | :--- |
| **Start Development Server** | `npm run dev` | Locally demonstrated on `http://localhost:3001` (`HTTP 200`) |
| **Run ESLint** | `npm run lint` | **PASS** — `0 errors, 0 warnings` |
| **Build Production Bundle** | `npm run build` | **PASS** — Next.js `16.5.1` Turbopack compiled in `6.1s` (all routes generated cleanly) |
| **Start Production Server** | `npm run start` | Serves the compiled `.next` production build |

---

## 18. Deployment Information

- **Target Platform:** **Vercel** (pre-configured via `vercel.json`)
- **Current Status:** **Deployment pending**
- **Planned Configuration:**
  - **Repository:** `ShraddhaThitte28/Mentor-Student-Frontend`
  - **Framework Preset:** `Next.js`
  - **Root Directory:** `.`
  - **Build Command:** `npm run build`
  - **Environment Variables:** Configure all five `NEXT_PUBLIC_*` variables in Vercel Project Settings pointing to the deployed Render `https://` API and `wss://` Yjs server URLs, then register the assigned Vercel URL in Render `CORS_ORIGINS`, Render `ALLOWED_ORIGINS`, and Supabase Auth URL Configuration.

---

## 19. Conclusion

The **1-on-1 Mentor–Student Platform – Frontend Repository** delivers a clean, modular, type-safe Next.js client engineered for real-time 1-on-1 programming mentorship. By unifying Supabase role-based authentication, session management, Monaco + Yjs collaborative editing, persistent FastAPI WebSocket chat, and peer-to-peer WebRTC calling into a single workspace, the frontend removes tool fragmentation while preserving strict security boundaries and Vercel deployment readiness.

---

## 20. References

1. **Next.js Documentation (App Router):** https://nextjs.org/docs
2. **React 19 Documentation:** https://react.dev/
3. **TypeScript Documentation:** https://www.typescriptlang.org/docs/
4. **Tailwind CSS Documentation:** https://tailwindcss.com/docs
5. **Supabase Auth & JavaScript Client Documentation:** https://supabase.com/docs/guides/auth
6. **Monaco Editor Documentation:** https://microsoft.github.io/monaco-editor/
7. **Yjs CRDT Framework Documentation:** https://docs.yjs.dev/
8. **MDN WebRTC API Documentation:** https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API
9. **MDN WebSocket API Documentation:** https://developer.mozilla.org/en-US/docs/Web/API/WebSocket
10. **Vercel Next.js Deployment Guide:** https://vercel.com/docs/frameworks/nextjs
