import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export function QuickGuideModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const steps = [
    {
      title: '1. Run 1-Click Live PP-OCR Extraction',
      desc: 'Click "1-Click Live PP-OCR Demo" on the Dashboard or upload any PDF/image manual in Run & Upload Studio to extract parts & maintenance jobs.',
    },
    {
      title: '2. Review Low-Confidence Fallout Items',
      desc: 'Open Fallout Review to inspect extractions below 82% confidence, edit fields inline, and click Approve & Publish.',
    },
    {
      title: '3. Dispatch Maintenance & Auto-Balance',
      desc: 'Open Parts & Maintenance to dispatch tickets, mark jobs complete, or Auto-Balance workloads evenly across Priya, Rahul, and Anita.',
    },
    {
      title: '4. Switch Views & Color Themes',
      desc: 'Use "View as" in the top-right to switch between Admin and Engineer views, press Ctrl+K for Command Palette, or pick any of the 4 color themes.',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="af-card w-full max-w-lg p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">Quick-Start Operator Guide</h2>
          <button onClick={onClose} className="text-[var(--mut)] hover:text-[var(--tx)]" aria-label="Close guide">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="space-y-3">
          {steps.map((s) => (
            <div key={s.title} className="p-3 rounded-xl bg-[var(--card2)] border border-[var(--bd)]">
              <div className="text-xs font-bold text-[var(--brand)]">{s.title}</div>
              <p className="text-xs text-[var(--mut)] mt-1">{s.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
