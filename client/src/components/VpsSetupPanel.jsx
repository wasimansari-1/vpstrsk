import React, { useState } from 'react';
import { Plus, Trash2, Terminal, Play, CheckCircle2, Globe } from 'lucide-react';
import { api } from '../api';

export default function VpsSetupPanel({ allowedDomains, onRefresh }) {
  const [newDomain, setNewDomain] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [testOrigin, setTestOrigin] = useState('https://clone-domain-a.xyz');
  const [testDomain, setTestDomain] = useState('api.km2-official.com');
  const [testResult, setTestResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const handleAddDomain = async (e) => {
    e.preventDefault();
    if (!newDomain.trim()) return;
    setBusy(true);
    try {
      await api.addAllowedDomain(newDomain.trim(), newLabel.trim());
      setNewDomain('');
      setNewLabel('');
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDomain = async (id) => {
    await api.deleteAllowedDomain(id);
    onRefresh();
  };

  const handleRunTest = async () => {
    setBusy(true);
    try {
      const res = await api.testGateway(testOrigin, testDomain);
      setTestResult(res);
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Allowed Domains Whitelist */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
            <Globe className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Official Allowed Domains (Whitelist)
            </h3>
            <p className="text-xs text-slate-500">
              Any other Origin calling your VPS APIs is automatically flagged as a Bypass Attempt.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddDomain} className="mb-4 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
            placeholder="e.g. app.yourdomain.com"
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-yellow-400 focus:outline-none"
          />
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="Label (optional)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-yellow-400 focus:outline-none sm:w-36"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-yellow-300 bg-yellow-50 px-3.5 py-2 text-xs font-semibold text-yellow-950 hover:bg-yellow-100"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Domain
          </button>
        </form>

        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {allowedDomains.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500">
              No allowed domains configured yet.
            </div>
          ) : (
            allowedDomains.map((d) => (
              <div key={d._id} className="flex items-center justify-between px-3.5 py-2.5">
                <div>
                  <div className="font-mono text-xs font-semibold text-slate-900">{d.domain}</div>
                  {d.label && <div className="text-[11px] text-slate-500">{d.label}</div>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                    Official
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteDomain(d._id)}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    title="Remove"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Live Gateway Simulator & VPS Connection */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-yellow-200 bg-yellow-50 text-yellow-800">
            <Terminal className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Test Live KM2 Gateway (Block / Custom News)
            </h3>
            <p className="text-xs text-slate-500">
              Simulate a request from any Origin to verify Block or Custom News response immediately.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500">
                Simulated Origin
              </label>
              <input
                type="text"
                value={testOrigin}
                onChange={(e) => setTestOrigin(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500">
                Target Domain
              </label>
              <input
                type="text"
                value={testDomain}
                onChange={(e) => setTestDomain(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleRunTest}
            className="inline-flex items-center gap-1.5 rounded-lg border border-yellow-300 bg-yellow-50 px-4 py-2 text-xs font-semibold text-yellow-950 hover:bg-yellow-100"
          >
            <Play className="h-3.5 w-3.5" />
            Send Test Request to /gateway/test/live-odds
          </button>

          {testResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>VPS Response Preview</span>
                <span
                  className={`rounded px-2 py-0.5 font-mono text-[11px] ${
                    testResult.status >= 400
                      ? 'border border-rose-200 bg-rose-50 text-rose-900'
                      : 'border border-yellow-200 bg-yellow-50 text-yellow-900'
                  }`}
                >
                  HTTP {testResult.status}
                </span>
              </div>
              <pre className="max-h-40 overflow-auto font-mono text-[11px] text-slate-800">
                {JSON.stringify(testResult.body, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
