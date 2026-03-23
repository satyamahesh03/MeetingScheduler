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

2. **Set up Environment Variables:**
   - Copy `.env.example` to `.env` in the root or `backend` folder.
   - Paste your API keys into the `.env`.

3. **Run the Application:**

   **Start the backend (Express server):**
   ```bash
   cd backend
   npm start
   ```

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
