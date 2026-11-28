import React, { useState, useEffect } from 'react';
import { Newspaper, X, Send, Square } from 'lucide-react';

export default function CustomNewsModal({ target, onClose, onSave, onStop, saving }) {
  const [title, setTitle] = useState('KM2 Security Notice');
  const [message, setMessage] = useState('');
  const [mode, setMode] = useState('override');

  useEffect(() => {
    if (target) {
      setTitle(target.rule?.customNewsTitle || 'KM2 Security Notice');
      setMessage(
        target.rule?.customNewsMessage ||
          'Unauthorized API usage detected. Please contact the administrator.'
      );
      setMode(target.rule?.customNewsMode || 'override');
    }
  }, [target]);

  if (!target) return null;

  const isActive = Boolean(target.rule?.customNewsEnabled);

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({
      identifier: target.origin,
      type: 'origin',
      action: 'start_news',
      customNewsTitle: title,
      customNewsMessage: message,
      customNewsMode: mode,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-yellow-200 bg-yellow-50 text-yellow-800">
              <Newspaper className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Custom News Response Control
              </h3>
              <p className="font-mono text-xs text-slate-500">{target.origin}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Delivery Mode
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMode('override')}
                className={`rounded-lg border px-3 py-2.5 text-left text-xs transition ${
                  mode === 'override'
                    ? 'border-yellow-300 bg-yellow-50 text-yellow-950 font-semibold'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="font-semibold">Override API Response</div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  Replaces API data with your custom news on every request.
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMode('inject')}
                className={`rounded-lg border px-3 py-2.5 text-left text-xs transition ${
                  mode === 'inject'
                    ? 'border-yellow-300 bg-yellow-50 text-yellow-950 font-semibold'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="font-semibold">Inject into API JSON</div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  Adds a <code className="font-mono">news</code> object inside API JSON.
                </div>
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              News Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-100"
              placeholder="e.g. KM2 Security Notice"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Custom News Message (Sent in every API response)
            </label>
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-100"
              placeholder="Type the exact news/message you want this origin to receive..."
              required
            />
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-4">
            {isActive ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => onStop(target.origin)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-900 hover:bg-rose-100 disabled:opacity-50"
              >
                <Square className="h-3.5 w-3.5" />
                Stop Custom News
              </button>
            ) : (
              <span className="text-xs text-slate-500">
                Applies immediately on KM2 (72.61.172.110)
              </span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg border border-yellow-300 bg-yellow-50 px-4 py-2 text-xs font-semibold text-yellow-950 hover:bg-yellow-100 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {isActive ? 'Update & Keep Running' : 'Start Custom News'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
