<a id="top"></a>

<p align="center">
  <img src="docs/assets/nutrilens-logo.png" alt="NutriLens AI Logo" width="420" />
</p>

<p align="center">
  <video src="https://raw.githubusercontent.com/PruthviRajG25/NutriLens-Al/main/docs/assets/nutrilens-demo.mp4" width="100%" controls autoplay loop muted playsinline>
    <a href="docs/assets/nutrilens-demo.mp4">🎬 Watch NutriLens AI Demo Video</a>
  </video>
</p>

**✨ AI-Powered Personalized Nutrition and Health Intelligence Platform**

![React](https://img.shields.io/badge/Frontend-React_%2B_Vite_%2B_TS-2563EB?style=flat-square&logo=react&logoColor=white)
![Node.js](https://img.shields.io/badge/Backend-Express_%2B_TypeScript-16A34A?style=flat-square&logo=nodedotjs&logoColor=white)
![FastAPI](https://img.shields.io/badge/AI_Service-FastAPI_%2B_Python-0F766E?style=flat-square&logo=fastapi&logoColor=white)
![MongoDB](https://img.shields.io/badge/Database-MongoDB-15803D?style=flat-square&logo=mongodb&logoColor=white)

> 🚀 **Quick Jump:** Ready to run the app? Start at [Chapter 3 — Quick Start Guide](#-chapter-3--quick-start-guide) to launch all three services in minutes.

---

<a id="table-of-contents"></a>
## 📚 Table of Contents

- [📖 Chapter 1 — Overview & Core Capabilities](#-chapter-1--overview--core-capabilities)
  - [🎯 1.1 What NutriLens AI Does](#-11-what-nutrilens-ai-does)
  - [🧭 1.2 Key Principles](#-12-key-principles)
- [🏗️ Chapter 2 — System Architecture](#-chapter-2--system-architecture)
  - [🔁 2.1 Service Flow Diagram](#-21-service-flow-diagram)
  - [🗂️ 2.2 Repository Structure](#-22-repository-structure)
- [🚀 Chapter 3 — Quick Start Guide](#-chapter-3--quick-start-guide)
  - [✅ 3.1 Prerequisites Checklist](#-31-prerequisites-checklist)
  - [🔐 3.2 Environment Configuration](#-32-environment-configuration)
  - [🟢 3.3 Run the Backend (`server/`)](#-33-run-the-backend-server)
  - [🧠 3.4 Run the AI Service (`ai-service/`)](#-34-run-the-ai-service-ai-service)
  - [💻 3.5 Run the Frontend (`client/`)](#-35-run-the-frontend-client)
  - [🩺 3.6 Verify Everything Is Healthy](#-36-verify-everything-is-healthy)
- [🤖 Chapter 4 — AI Nutritionist & Voice Modes](#-chapter-4--ai-nutritionist--voice-modes)
  - [⚖️ 4.1 Chat Modes Comparison](#-41-chat-modes-comparison)
  - [🎙️ 4.2 Voice Input & Text-to-Speech (TTS)](#-42-voice-input--text-to-speech-tts)
  - [🛡️ 4.3 Privacy & External AI Consent](#-43-privacy--external-ai-consent)
- [🧪 Chapter 5 — Scripts & Testing Reference](#-chapter-5--scripts--testing-reference)
- [🛠️ Chapter 6 — Troubleshooting](#-chapter-6--troubleshooting)
- [🌿 Chapter 7 — Git Branch Strategy & Documentation](#-chapter-7--git-branch-strategy--documentation)

---

## 📖 Chapter 1 — Overview & Core Capabilities

### 🎯 1.1 What NutriLens AI Does

NutriLens AI combines deterministic nutrition calculations with OCR, PDF parsing, and source-grounded AI assistance:

- 📸 **Food Label Scanning (NutriScan):** Extracts nutrition values from packaged food photos and computes Nutri-Grade scores deterministically.
- 📄 **Lab Report Extraction:** Reads text-based PDFs with PyMuPDF and falls back to Tesseract OCR for scanned PDFs or images.
- 👤 **Personalized Health Profile:** Stores dietary preferences, allergies, health goals, and BMI calculations per user.
- 🤖 **AI Nutritionist & Voice Agent:** Answers nutrition questions using local **Ollama**, trusted nutrition references (**WHO, FDA, USDA FoodData Central, ICMR-NIN**), and optional external LLM support.
- 📊 **Tracking & Recommendations:** Surfaces allergy-safe food swaps, trends, and feedback loops backed by MongoDB.

### 🧭 1.2 Key Principles

| Principle | How It Works |
| :--- | :--- |
| 🔒 **Client-Server Isolation** | `client/` only calls `server/` via `/api/*`. The browser never talks to `ai-service/` directly. |
| 🧮 **Deterministic Health Logic** | BMI, nutrition scoring, and allergy filtering run deterministically in Node.js — never guessed by an LLM. |
| 🛡️ **Privacy by Default** | External LLM calls stay disabled unless you configure `LLM_API_KEY` and explicitly check the consent box. |
| 🔄 **Graceful Fallbacks** | If an external LLM is unconfigured or unreachable, chat falls back to local **Ollama** (grounded in references) and then to trusted reference snippets. |

[⬆️ Back to Contents](#-table-of-contents)

---

## 🏗️ Chapter 2 — System Architecture

### 🔁 2.1 Service Flow Diagram

```mermaid
flowchart LR
    U["🧑 User Browser"] --> C["💻 client/\nReact + Vite (:5173)"]
    C -->|"/api/* proxy"| S["🟢 server/\nExpress + TS (:5000)"]
    S --> DB[("🍃 MongoDB\n(:27017)")]
    S --> A["🧠 ai-service/\nFastAPI (:8000)"]
    A --> OCR["🔍 Tesseract OCR &\nPyMuPDF"]
    A --> RAG["📚 Trusted Corpus\nWHO · FDA · USDA · ICMR-NIN"]
    A --> OLL["🦙 Local Ollama\n(default local LLM)"]
    A --> TTS["🔊 Edge TTS\n(audio/mpeg)"]
    A -.->|"only with consent + API key"| EXT["☁️ External LLM\n(OpenAI-compatible)"]
```

### 🗂️ 2.2 Repository Structure

```text
NutriLens-AI/
├── 💻 client/        # React + TypeScript + Vite + Tailwind CSS frontend
├── 🟢 server/        # Node.js + Express + TypeScript + MongoDB backend
├── 🧠 ai-service/    # Python + FastAPI + Tesseract + PyMuPDF + Ollama/RAG + Edge TTS
├── 📚 docs/          # Architecture, API contract, database design, and testing plan
├── .gitignore
└── 📘 README.md
```

[⬆️ Back to Contents](#-table-of-contents)

---

## 🚀 Chapter 3 — Quick Start Guide

### ✅ 3.1 Prerequisites Checklist

- [ ] 🟢 **Node.js 18+** (tested with Node 24) and **npm**
- [ ] 🐍 **Python 3.11+** (tested with Python 3.13)
- [ ] 🍃 **MongoDB** running locally at `mongodb://127.0.0.1:27017/nutrilens_ai` (or a MongoDB Atlas URI)
- [ ] 🔍 **Tesseract OCR** *(optional)* — needed for image/scanned-PDF OCR (`C:\Program Files\Tesseract-OCR\tesseract.exe` on Windows)
- [ ] 🦙 **Ollama** *(optional, recommended)* — enables fast local AI chat and voice answers

### 🔐 3.2 Environment Configuration

Copy each service's `.env.example` to `.env` before starting. Click any service below to expand its template:

<details>
<summary><strong>💻 1. Frontend — <code>client/.env</code></strong></summary>

```env
VITE_API_BASE_URL=/api
VITE_USE_MOCK_API=false
```

> ⚠️ Never place secret keys in `VITE_*` variables — Vite exposes them to the browser.
</details>

<details>
<summary><strong>🟢 2. Backend — <code>server/.env</code></strong></summary>

```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017/nutrilens_ai
JWT_SECRET=<generate-a-strong-32+-char-secret>
JWT_EXPIRES_IN=7d
CORS_ORIGINS=http://localhost:5173
AI_SERVICE_URL=http://127.0.0.1:8000
AI_SERVICE_TIMEOUT_MS=20000
CLIENT_URL=http://localhost:5173

# Optional integrations
USDA_API_KEY=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:5000/api/auth/google/callback
```
</details>

<details>
<summary><strong>🧠 3. AI Service — <code>ai-service/.env</code></strong></summary>

```env
APP_ENV=development
HOST=127.0.0.1
PORT=8000

# Optional Tesseract path if not already on PATH
TESSERACT_CMD=

# Optional OpenAI-compatible external LLM credentials
LLM_API_KEY=
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
```
</details>

### 🟢 3.3 Run the Backend (`server/`, port `5000`)

```bash
cd server
npm install
npm run dev
```

### 🧠 3.4 Run the AI Service (`ai-service/`, port `8000`)

```bash
cd ai-service
python -m venv .venv
.venv\Scripts\activate          # Windows PowerShell
# source .venv/bin/activate     # macOS / Linux
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 💻 3.5 Run the Frontend (`client/`, port `5173`)

```bash
cd client
npm install
npm run dev
```

🎉 Open **http://localhost:5173** in your browser. Vite automatically proxies `/api` requests to `http://127.0.0.1:5000`.

### 🩺 3.6 Verify Everything Is Healthy

| Service | Check URL | Expected Result |
| :--- | :--- | :--- |
| 💻 **Frontend** | `http://localhost:5173` | NutriLens AI web app loads (`HTTP 200`) |
| 🟢 **Backend** | `http://127.0.0.1:5000/api/health` | `{"success":true,"data":{"service":"nutrilens-server","status":"ok"}}` |
| 🧠 **AI Service** | `http://127.0.0.1:8000/health` | `{"service":"nutrilens-ai-service","status":"ok",...}` |

[⬆️ Back to Contents](#-table-of-contents)

---

## 🤖 Chapter 4 — AI Nutritionist & Voice Modes

### ⚖️ 4.1 Chat Modes Comparison

| Mode | Toggle State | Engine Used | Context Included |
| :--- | :--- | :--- | :--- |
| 🦙 **Ollama Voice Agent** | `Ollama Agent: ON` (external unchecked) | Local Ollama model | Question + language (`en` / `hi`) + optional attached scan/report |
| ☁️ **Source-Grounded (External LLM)** | `Allow external AI processing` checked + `LLM_API_KEY` set | OpenAI-compatible API | Dietary profile, allergies, goals, attached scan/report, top 3 RAG references |
| 📚 **Source-Grounded (Local Ollama)** | `Allow external AI processing` unchecked (or no `LLM_API_KEY`) | Local Ollama model | Dietary profile, allergies, goals, attached scan/report, top 3 RAG references |
| 🧾 **Reference Snippet Fallback** | Neither external LLM nor Ollama available | Local corpus lookup | Top matching snippets from WHO, FDA, USDA, and ICMR-NIN |

### 🎙️ 4.2 Voice Input & Text-to-Speech (TTS)

- 🎤 **Speech Input:** Uses the browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`). Works best in Chrome or Edge.
- 🔊 **Speech Output (Auto-speak & Listen):** Uses neural TTS via `ai-service` (`edge-tts`) and falls back to browser `speechSynthesis` if unavailable.
- 🚫 **No Echo / Overlap:** In-flight TTS requests are cancelled via `AbortController` and a generation token so rapid replies or clicking **Stop** never overlap.

### 🛡️ 4.3 Privacy & External AI Consent

- 🔒 External LLM processing is **off by default**.
- ✅ When checked **and** `LLM_API_KEY` is configured in `ai-service/.env`, your message, recent chat history, dietary preferences, allergies, and goals are sent to your configured provider.
- 🏠 Leave it unchecked to keep processing local on your machine.

[⬆️ Back to Contents](#-table-of-contents)

---

## 🧪 Chapter 5 — Scripts & Testing Reference

Click a service below to view its available commands:

<details>
<summary><strong>💻 Frontend scripts (<code>client/</code>)</strong></summary>

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Vite dev server on port `5173` |
| `npm run build` | Type-check (`tsc -b`) and build production bundle |
| `npm run lint` | Run Oxlint checks |
| `npm run test` | Run frontend utility tests (`node --test`) |
| `npm run preview` | Preview the production build locally |
</details>

<details>
<summary><strong>🟢 Backend scripts (<code>server/</code>)</strong></summary>

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Express dev server with `tsx watch` on port `5000` |
| `npm run build` | Compile TypeScript into `dist/` |
| `npm run start` | Run compiled production server |
| `npm run test` | Run backend domain logic tests |
</details>

<details>
<summary><strong>🧠 AI Service commands (<code>ai-service/</code>)</strong></summary>

| Command | Purpose |
| :--- | :--- |
| `uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload` | Start FastAPI dev server |
| `pytest` | Run AI service unit tests |
</details>

[⬆️ Back to Contents](#-table-of-contents)

---

## 🛠️ Chapter 6 — Troubleshooting

Click any issue below to reveal the fix:

<details>
<summary><strong>❌ <code>ModuleNotFoundError: No module named 'edge_tts'</code></strong></summary>

Ensure you are using the virtual environment inside `ai-service/.venv` and reinstall dependencies:
```bash
cd ai-service
.venv\Scripts\python.exe -m pip install -r requirements.txt
```
</details>

<details>
<summary><strong>😕 AI answers look generic or quote raw guidelines only</strong></summary>

- If `LLM_API_KEY` is empty in `ai-service/.env`, external OpenAI processing is skipped.
- Make sure **Ollama** is running locally so Source-Grounded chat can synthesize accurate answers from the retrieved references instead of falling back to static snippets.
</details>

<details>
<summary><strong>🔊 Voice playback echoes or overlaps</strong></summary>

Refresh the browser tab so it loads the latest `client/src/utils/voiceSupport.ts`, which cancels in-flight `/voice-agent/tts` requests and prevents neural TTS and browser `speechSynthesis` from playing at the same time.
</details>

<details>
<summary><strong>🔑 Google Sign-In fails locally</strong></summary>

Verify `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI=http://localhost:5000/api/auth/google/callback` are set in `server/.env`, then restart `server/`.
</details>

<details>
<summary><strong>🔍 Tesseract OCR shows unavailable in <code>/health</code></strong></summary>

Install Tesseract OCR and set `TESSERACT_CMD` in `ai-service/.env` to the executable path (e.g. `C:\Program Files\Tesseract-OCR\tesseract.exe`), then restart `ai-service/`.
</details>

[⬆️ Back to Contents](#-table-of-contents)

---

## 🌿 Chapter 7 — Git Branch Strategy & Documentation

### 🔀 Branch Strategy

- 🏁 `main` — Stable project releases
- 🔧 `develop` — Combined integration branch
- 💻 `feature/frontend` — Frontend development (`client/`)
- 🟢 `feature/backend` — Backend development (`server/`)
- 🧠 `feature/ai-service` — AI & document processing (`ai-service/`)

### 📚 Shared Project Documentation

- 🏗️ [Architecture](docs/architecture.md)
- 🔌 [API Contract](docs/api-contract.md)
- 🗄️ [Database Design](docs/database-design.md)
- 🧪 [Testing Plan](docs/testing-plan.md)

[⬆️ Back to Top](#top)
