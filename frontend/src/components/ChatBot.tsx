import { useState, useRef, useEffect, KeyboardEvent } from "react";
import { getAuthUser } from "../api";

interface Message {
  role: "user" | "bot";
  text: string;
  ts: string;
}

async function getAIReply(
  history: { role: "user" | "assistant"; content: string }[]
): Promise<string> {
  const auth = getAuthUser();
  try {
    const response = await fetch("http://localhost:8000/chat", {
      method: "POST",
      headers: {
        "Content-Type":  "application/json",
        "Authorization": `Bearer ${auth?.token ?? ""}`,
      },
      body: JSON.stringify({ messages: history }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      return `Error ${response.status}: ${err.detail ?? "Unknown error"}`;
    }

    const data = await response.json();
    return data.reply || "I didn't get a response. Please try again.";
  } catch (e) {
    console.error("Fetch error:", e);
    return "Network error. Please check your connection and try again.";
  }
}

function nowTime() {
  return new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

const IcoBot = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2"/>
    <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
    <line x1="12" y1="3" x2="12" y2="1"/>
    <circle cx="12" cy="15" r="1"/>
  </svg>
);

export default function ChatBot() {
  const [input, setInput]   = useState("");
  const [typing, setTyping] = useState(false);
  const [msgs, setMsgs]     = useState<Message[]>([{
    role: "bot",
    text: "Hi! I'm your Chromaprint assistant. Ask me about jobs, machines, deliveries, or the production workflow.",
    ts: nowTime(),
  }]);

  const historyRef = useRef<{ role: "user" | "assistant"; content: string }[]>([]);
  const bottomRef  = useRef<HTMLDivElement>(null);
  const inputRef   = useRef<HTMLInputElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, typing]);

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 100);
  }, []);

  async function send() {
    const text = input.trim();
    if (!text) return;

    setMsgs(prev => [...prev, { role: "user", text, ts: nowTime() }]);
    setInput("");
    setTyping(true);

    historyRef.current = [...historyRef.current, { role: "user", content: text }];

    const reply = await getAIReply(historyRef.current);

    historyRef.current = [...historyRef.current, { role: "assistant", content: reply }];
    setTyping(false);
    setMsgs(prev => [...prev, { role: "bot", text: reply, ts: nowTime() }]);
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  }

  async function sendQuick(text: string) {
    setMsgs(prev => [...prev, { role: "user", text, ts: nowTime() }]);
    setTyping(true);
    historyRef.current = [...historyRef.current, { role: "user", content: text }];
    const reply = await getAIReply(historyRef.current);
    historyRef.current = [...historyRef.current, { role: "assistant", content: reply }];
    setTyping(false);
    setMsgs(prev => [...prev, { role: "bot", text: reply, ts: nowTime() }]);
  }

  const SAMPLE_QUESTIONS = [
    "What are today's risks?",
    "Summarise today's events",
    "Which jobs are delayed?",
    "What's the current production status?",
    "Show jobs in queue",
  ];

  return (
    <div className="cbp-wrapper">

      {/* Chat box */}
      <div className="cbp-root">

        {/* Page header */}
        <div className="cbp-header">
          <div className="cbp-header-left">
            <div className="cbp-avatar">
              <IcoBot />
            </div>
            <div>
              <h1 className="cbp-title">AI Assistant</h1>
              <p className="cbp-sub">
                {typing ? "Thinking…" : "Always online · Chromaprint production assistant"}
              </p>
            </div>
          </div>
          <span className={`cbp-status-dot${typing ? " cbp-status-dot--thinking" : ""}`} />
        </div>

        {/* Messages */}
        <div className="cbp-messages">
          {msgs.map((m, i) => (
            <div key={i} className={`cbp-row cbp-row--${m.role}`}>
              {m.role === "bot" && (
                <div className="cbp-bot-icon"><IcoBot /></div>
              )}
              <div className={`cbp-bubble cbp-bubble--${m.role}`}>
                {m.text.split("\n").map((line, li, arr) => (
                  <span key={li}>{line}{li < arr.length - 1 && <br />}</span>
                ))}
                <span className="cbp-ts">{m.ts}</span>
              </div>
            </div>
          ))}

          {typing && (
            <div className="cbp-row cbp-row--bot">
              <div className="cbp-bot-icon"><IcoBot /></div>
              <div className="cbp-bubble cbp-bubble--bot cbp-typing">
                <span /><span /><span />
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input bar */}
        <div className="cbp-input-bar">
          <input
            ref={inputRef}
            className="cbp-input"
            placeholder="Ask about jobs, machines, delivery status…"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={onKey}
            maxLength={400}
            disabled={typing}
          />
          <button className="cbp-send" onClick={send} disabled={!input.trim() || typing}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="2" x2="11" y2="13"/>
              <polygon points="22 2 15 22 11 13 2 9 22 2"/>
            </svg>
          </button>
        </div>

      </div>

      {/* Suggestion chips — below the chat box, always visible */}
      <div className="cbp-suggestions">
        <p className="cbp-suggestions-label">Suggestions</p>
        <div className="cbp-chips">
          {SAMPLE_QUESTIONS.map(q => (
            <button key={q} className="cbp-chip" onClick={() => sendQuick(q)} disabled={typing}>
              {q}
            </button>
          ))}
        </div>
      </div>

    </div>
  );
}
