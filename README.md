# CalAI: Intelligent Meeting Scheduler

This project demonstrates a fully autonomous AI agent capable of task decomposition, tool usage, error handling, and multi-step reasoning using **Node.js, Express, LangGraph, and Groq/Gemini**.

## Prerequisites
- Node.js (v18+)
- A Free Groq API Key and Google API Key

## Setup Instructions

1. **Install dependencies:**
   First, navigate to the `backend` and `frontend` folders and run:
   ```bash
   cd backend
   npm install

   cd ../frontend
   npm install
   ```

2. **Set up Local Configuration:**
   Since sensitive files are excluded from GitHub, you must create them manually in the `backend/` directory:

   **A. Create `backend/.env`:**
   ```env
   GROQ_API_KEY=your_groq_key_here
   GOOGLE_GEMINI_API_KEY=your_gemini_key_here
   PORT=8000
   ```

   **B. Set up Google Calendar API (`backend/credentials.json`):**
   1. Go to the [Google Cloud Console](https://console.cloud.google.com/).
   2. Enable the **Google Calendar API**.
   3. Create **OAuth 2.0 Credentials** (Desktop app).
   4. Download the JSON file and rename it to `credentials.json`.
   5. Place it directly inside the `backend/` folder.

3. **Run the Application:**

   **Start the backend (Express server):**
   ```bash
   cd backend
   npm start
   ```
   *(On first run, the terminal will provide a URL to authorize your Google account. Follow the prompt to generate `token.json`.)*

   **Start the frontend (Vite React app):**
   ```bash
   cd frontend
   npm run dev
   ```

## How It Works

1. The initial request is sent from the React frontend to the **Agent Brain** (`backend/server.js` and `backend/agent.js`).
2. The LangGraph Agent Brain interprets the request and determines which tools to use.
3. The Google Calendar tools in `backend/tools.js` handle event booking, deletions, queries, and team notifications.
4. The Agent Brain streams back its step-by-step thoughts and actions (following the proprietary ReAct framework) directly to the frontend interface. If an error occurs (such as an invalid date or model rate limit), the stateful looping kicks in and naturally attempts an auto-correction.
5. Once all background tasks succeed, the Agent generates a final, human-readable summary.

This demonstrates the core pillars of an agentic workflow: **ReAct (Reason + Act)** and **Stateful Looping** embedded into a full-stack Node.js Architecture!
