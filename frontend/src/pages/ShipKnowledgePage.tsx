import React, { useState } from 'react';
import { Send, BookOpen } from 'lucide-react';
import { api } from '../lib/api';

const SUGGESTED_QUESTIONS = [
  'What is the overhaul interval for the Cargo Pump Mechanical Seal Kit?',
  'Which part number is used for the Main Engine Turbocharger Nozzle Ring?',
  'What checks are required for the Inert Gas Scrubber Deck Seal?',
];

export function ShipKnowledgePage() {
  const [question, setQuestion] = useState('');
  const [vessel, setVessel] = useState('all');
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string; citations?: any[] }[]>([]);
  const [asking, setAsking] = useState(false);
  const [activeCitation, setActiveCitation] = useState<any | null>(null);

  const ask = async (qText?: string) => {
    const q = (qText ?? question).trim();
    if (!q) return;
    setQuestion('');
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setAsking(true);
    try {
      const res = (await api.post('/knowledge/chat', { question: q, vessel_name: vessel !== 'all' ? vessel : undefined })).data;
      setMessages((prev) => [...prev, { role: 'assistant', text: res.answer, citations: res.citations }]);
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="af-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[var(--brand)]" />
            <span>Ship Knowledge RAG Chat</span>
          </h1>
          <p className="text-xs text-[var(--mut)]">
            Query indexed ship manuals with exact page citations powered by Agent 6 (Knowledge RAG).
          </p>
        </div>

        <select value={vessel} onChange={(e) => setVessel(e.target.value)} className="cosmos-input text-xs">
          <option value="all">All vessels</option>
          <option value="MV Pacific Horizon">MV Pacific Horizon</option>
          <option value="MT Ocean Vanguard">MT Ocean Vanguard</option>
          <option value="MV Coral Star">MV Coral Star</option>
        </select>
      </section>

      <div className="af-card p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((sq) => (
            <button
              key={sq}
              onClick={() => ask(sq)}
              className="px-3 py-1.5 rounded-full text-xs bg-[var(--card2)] border border-[var(--bd)] hover:border-[var(--brand)] cursor-pointer text-left"
            >
              {sq}
            </button>
          ))}
        </div>

        <div className="space-y-3 min-h-[240px] max-h-[420px] overflow-y-auto p-3 rounded-xl bg-[var(--bg)] border border-[var(--bd)]">
          {messages.length === 0 ? (
            <div className="text-xs text-[var(--mut)] text-center py-16">
              Ask a marine engineering question or click a suggested prompt above.
            </div>
          ) : (
            messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl text-xs whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-[var(--brand)]/15 border border-[var(--brand)]/30 ml-12'
                    : 'bg-[var(--card2)] border border-[var(--bd)] mr-12'
                }`}
              >
                <div className="font-bold mb-1 text-[11px] text-[var(--mut)]">
                  {m.role === 'user' ? 'Engineer' : 'Knowledge Agent'}
                </div>
                <div>{m.text}</div>
                {m.citations && m.citations.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2 pt-2 border-t border-[var(--bd)]">
                    {m.citations.map((c, cIdx) => (
                      <button
                        type="button"
                        key={cIdx}
                        onClick={() => setActiveCitation(c)}
                        className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-[var(--brand)]/10 text-[var(--brand)] hover:bg-[var(--brand)]/20 cursor-pointer"
                      >
                        [{c.manual_name} · Page {c.page_number}]
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask();
          }}
          className="flex gap-2"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about part numbers, maintenance intervals, or equipment specs…"
            className="cosmos-input flex-1 text-xs"
          />
          <button type="submit" disabled={asking} className="af-btn-pri px-4 py-2 text-xs flex items-center gap-1.5">
            <Send className="w-3.5 h-3.5" /> {asking ? 'Searching…' : 'Ask'}
          </button>
        </form>

        {activeCitation && (
          <div className="p-3.5 rounded-xl bg-[var(--card2)] border border-[var(--brand)]/40 text-xs space-y-1">
            <div className="flex items-center justify-between">
              <strong>
                {activeCitation.manual_name} · Page {activeCitation.page_number} ({activeCitation.vessel_name})
              </strong>
              <button onClick={() => setActiveCitation(null)} className="text-[var(--mut)] hover:text-[var(--tx)]">
                Close
              </button>
            </div>
            <p className="text-[var(--mut)] font-mono text-[11px]">{activeCitation.excerpt}</p>
          </div>
        )}
      </div>
    </div>
  );
}
