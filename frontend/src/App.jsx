import { useState, useRef, useEffect } from 'react';
import { Send, Cpu, CheckCircle2, CalendarDays, Clock, Bot, AlignLeft } from 'lucide-react';

export default function App() {
  const getTodayLocal = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const [inputStr, setInputStr] = useState("Show me all my scheduled meetings.");
  const [meetDate, setMeetDate] = useState("");
  const [meetTime, setMeetTime] = useState("");
  const [meetDesc, setMeetDesc] = useState("");

  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([]);
  const logsEndRef = useRef(null);

  const scrollToBottom = () => {
    logsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!inputStr) return;

    if (meetDate && meetDate < getTodayLocal()) {
      setMessages(prev => [...prev, { type: "error", content: "Invalid Input: Cannot schedule a meeting on a past date." }]);
      return;
    }
    if (meetDate === getTodayLocal() && meetTime) {
      const now = new Date();
      const [h, m] = meetTime.split(':');
      now.setHours(h, m, 0, 0);
      if (now < new Date()) {
        setMessages(prev => [...prev, { type: "error", content: "Invalid Input: This time has already passed today!" }]);
        return;
      }
    }

    setLoading(true);

    let finalPrompt = inputStr;
    const rules = [];
    if (meetDate) rules.push(`Date: ${meetDate}`);
    if (meetTime) rules.push(`Time: ${meetTime}`);
    if (meetDesc) rules.push(`Description: "${meetDesc}"`);

    if (rules.length > 0) {
      finalPrompt += `\n\n[SYSTEM INSTRUCTION]: Constrain your execution strictly using ${rules.join(' | ')}. For booking, these override all other inputs, including injecting the Description directly into the calendar payload.`;
    }

    setMessages([{
      type: "human",
      content: `Task: ${inputStr}${rules.length > 0 ? `\nTarget Constraints: ${rules.join(' | ')}` : ''}`
    }]);

    try {
      const resp = await fetch('http://127.0.0.1:8000/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ message: finalPrompt })
      });
      const data = await resp.json();
      if (data.logs && data.logs.length > 0) {
        setMessages(data.logs);
      } else if (data.error) {
        setMessages(prev => [...prev, { type: "error", content: data.error }]);
      }
    } catch (err) {
      console.error(err);
      setMessages(prev => [...prev, { type: "error", content: "Failed to connect to backend on port 8000." }]);
    }
    setLoading(false);
  };

  return (
    <div className="layout-centered">
      <main className="main-card">
        <header className="header-simple">
          <div className="header-brand">
            <div className="logo-box"><Bot size={20} /></div>
            <h2>CalAI Meeting Scheduler</h2>
          </div>
          <div className="status-badge"><span className="pulse"></span> Active Sync</div>
        </header>

        <div className="sandbox-area">
          <div className="agent-logs custom-scroll">
            {messages.length === 0 && !loading && (
              <div className="empty-state">
                <Cpu size={48} className="empty-icon" />
                <h3>Awaiting Instructions</h3>
                <p>Deploy a multi-step workflow by submitting a task below.</p>
              </div>
            )}

            {messages.map((m, i) => (
              <div key={i} className={`log-entry ${m.type}`}>
                <div className="log-header">
                  {m.type === 'human' && <span className="badge user">User Trigger</span>}
                  {m.type === 'thought' && <span className="badge ai">Agent Reasoning</span>}
                  {m.type === 'tool_result' && <span className="badge tool">System Integration</span>}
                  {m.type === 'ai_final' && <span className="badge final"><CheckCircle2 size={14} /> Final Response</span>}
                  {m.type === 'error' && <span className="badge err">System Error</span>}
                </div>
                <div className="log-body">{m.content}</div>
              </div>
            ))}

            {loading && (
              <div className="loading-state">
                <div className="loader-bars">
                  <div className="bar"></div><div className="bar"></div><div className="bar"></div>
                </div>
                <span>Executing Agentic Workflow...</span>
              </div>
            )}
            <div ref={logsEndRef} />
          </div>

          <div className="action-bar">
            <form onSubmit={handleSubmit} className="prompt-form-container">
              <div className="main-input-row">
                <div className="input-wrapper">
                  <textarea
                    value={inputStr}
                    onChange={e => setInputStr(e.target.value)}
                    placeholder="Describe your meeting or task here..."
                    disabled={loading}
                    rows={1}
                  />
                </div>
              </div>

              <div className="controls-toolbar">
                <div className="dt-group date-pill">
                  <CalendarDays size={14} className="dt-icon" />
                  <input type="date" value={meetDate} min={getTodayLocal()} onChange={e => setMeetDate(e.target.value)} className="dt-input" />
                </div>
                <div className="dt-group time-pill">
                  <Clock size={14} className="dt-icon" />
                  <input type="time" value={meetTime} onChange={e => setMeetTime(e.target.value)} className="dt-input" />
                </div>
                <div className="dt-group desc-pill">
                  <AlignLeft size={14} className="dt-icon" />
                  <input type="text" value={meetDesc} onChange={e => setMeetDesc(e.target.value)} placeholder="Add description..." className="dt-input desc-input" />
                </div>
                <button className="run-button-nexus" type="submit" disabled={loading} title="Schedule & Notify">
                  <Send size={18} />
                </button>
              </div>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
