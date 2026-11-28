import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Globe,
  Newspaper,
  Pause,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Square,
  SlidersHorizontal,
} from 'lucide-react';
import { api } from './api';
import CustomNewsModal from './components/CustomNewsModal';
import VpsSetupPanel from './components/VpsSetupPanel';

function formatTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function StatusBadge({ status }) {
  if (status === 'blocked') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-900">
        <Ban className="h-3 w-3" />
        Blocked
      </span>
    );
  }
  if (status === 'allowed') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-900">
        <ShieldCheck className="h-3 w-3" />
        Allowed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-yellow-200 bg-yellow-50 px-2 py-0.5 text-xs font-semibold text-yellow-900">
      <Activity className="h-3 w-3" />
      Monitored
    </span>
  );
}

function ResponseTypeBadge({ type, statusCode }) {
  if (type === 'blocked' || statusCode === 403) {
    return (
      <span className="inline-flex items-center rounded border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-900">
        {statusCode} BLOCKED
      </span>
    );
  }
  if (type === 'custom_news') {
    return (
      <span className="inline-flex items-center rounded border border-yellow-200 bg-yellow-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-yellow-900">
        {statusCode} CUSTOM NEWS
      </span>
    );
  }
  if (type === 'error' || statusCode >= 400) {
    return (
      <span className="inline-flex items-center rounded border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-900">
        {statusCode} ERROR
      </span>
    );
  }
  if (type === 'bypass_detected') {
    return (
      <span className="inline-flex items-center rounded border border-yellow-200 bg-yellow-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-yellow-900">
        {statusCode} BYPASS
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
      {statusCode} API OK
    </span>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState('origins');
  const [range, setRange] = useState('all');
  const [stats, setStats] = useState(null);
  const [logsData, setLogsData] = useState({ logs: [], total: 0 });
  const [allowedDomains, setAllowedDomains] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const inFlightRef = useRef(false);
  const pendingTimerRef = useRef(null);

  // Filters
  const [originFilter, setOriginFilter] = useState('');
  const [domainFilter, setDomainFilter] = useState('');
  const [bypassOnly, setBypassOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Custom News Modal
  const [newsModalTarget, setNewsModalTarget] = useState(null);

  const loadAll = useCallback(async (silent = false) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (!silent) setLoading(true);
    try {
      const [statsRes, logsRes, domainsRes] = await Promise.all([
        api.getStats(range),
        api.getLogs({
          origin: originFilter,
          domain: domainFilter,
          bypassOnly,
          search: searchQuery,
          limit: 60,
        }),
        api.getAllowedDomains(),
      ]);
      setStats(statsRes);
      setLogsData(logsRes);
      setAllowedDomains(domainsRes.domains || []);
      setErrorMsg('');
    } catch (err) {
      if (!silent) {
        setErrorMsg(err.message || 'Failed to connect to KM2 Tracker API');
      }
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [range, originFilter, domainFilter, bypassOnly, searchQuery]);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  // Throttled Live SSE updates (max once every 3s, never overlaps or fluctuates)
  useEffect(() => {
    const es = new EventSource('/api/stream');
    es.onopen = () => setLiveConnected(true);
    es.onerror = () => setLiveConnected(false);

    const scheduleRefresh = () => {
      if (!autoRefresh) return;
      if (pendingTimerRef.current) return;
      pendingTimerRef.current = setTimeout(() => {
        pendingTimerRef.current = null;
        loadAll(true);
      }, 3000);
    };

    es.addEventListener('request', scheduleRefresh);
    es.addEventListener('rule', () => loadAll(true));
    return () => {
      es.close();
      if (pendingTimerRef.current) {
        clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
    };
  }, [loadAll, autoRefresh]);

  const handleRuleAction = async (payload) => {
    setSaving(true);
    try {
      await api.ruleAction(payload);
      setNewsModalTarget(null);
      await loadAll();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  const inspectOriginLogs = (origin) => {
    setOriginFilter(origin);
    setDomainFilter('');
    setActiveTab('logs');
  };

  const inspectDomainLogs = (domain) => {
    setDomainFilter(domain);
    setOriginFilter('');
    setActiveTab('logs');
  };

  const summary = stats?.summary || {};
  const origins = stats?.origins || [];
  const domains = stats?.domains || [];

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-800">
              <Server className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900">
                  KM2 VPS Request Tracker
                </h1>
                <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                  {stats?.vps?.ip || '72.61.172.110'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                    liveConnected
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-yellow-200 bg-yellow-50 text-yellow-900'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      liveConnected ? 'bg-emerald-600' : 'bg-yellow-600'
                    }`}
                  />
                  {liveConnected ? 'Live Stream' : 'Connecting'}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Origin Telemetry, Anti-Bypass Guard &amp; Custom News Response Control
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {[
                { id: '1h', label: '1H' },
                { id: '6h', label: '6H' },
                { id: '24h', label: '24H' },
                { id: '7d', label: '7D' },
                { id: 'all', label: 'All' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setRange(t.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    range === t.id
                      ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                autoRefresh
                  ? 'border-yellow-200 bg-yellow-50 text-yellow-900 hover:bg-yellow-100'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {autoRefresh ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {autoRefresh ? 'Pause Live' : 'Resume Live'}
            </button>

            <button
              type="button"
              onClick={() => loadAll(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
        {errorMsg && (
          <div className="flex items-center gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Requests</span>
              <Activity className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {(summary.totalRequests || 0).toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Avg latency {summary.avgLatencyMs || 0} ms
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Active Domains</span>
              <Globe className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {summary.uniqueDomainsCount || 0}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Domains hitting KM2</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Unique Origins</span>
              <SlidersHorizontal className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
              {summary.uniqueOriginsCount || 0}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Tracked request sources</div>
          </div>

          <div className="rounded-xl border border-yellow-200 bg-yellow-50/60 p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-yellow-900">
              <span>Bypass Attempts</span>
              <ShieldAlert className="h-4 w-4 text-yellow-700" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-yellow-950">
              {(summary.bypassAttempts || 0).toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-yellow-800">Unauthorized API calls</div>
          </div>

          <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-rose-900">
              <span>Blocked Requests</span>
              <Ban className="h-4 w-4 text-rose-700" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-rose-950">
              {(summary.blockedRequests || 0).toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-rose-800">
              {summary.activeBlockedRules || 0} blocked origins
            </div>
          </div>

          <div className="rounded-xl border border-yellow-200 bg-yellow-50/60 p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-yellow-900">
              <span>Custom News Active</span>
              <Newspaper className="h-4 w-4 text-yellow-700" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-yellow-950">
              {summary.activeCustomNewsRules || 0}
            </div>
            <div className="mt-1 text-[11px] text-yellow-800">
              {(summary.customNewsSent || 0).toLocaleString()} news responses sent
            </div>
          </div>
        </section>

        {/* Navigation Tabs */}
        <div className="border-b border-slate-200">
          <nav className="-mb-px flex flex-wrap gap-6">
            {[
              { id: 'origins', label: `Origin Control (${origins.length})` },
              { id: 'domains', label: `Domains (${domains.length})` },
              { id: 'logs', label: `Live Request & Response Log (${logsData.total || 0})` },
              { id: 'setup', label: 'Whitelist & Gateway Test' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`border-b-2 pb-3 text-sm font-semibold transition ${
                  activeTab === tab.id
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </div>

        {/* TAB 1: ORIGIN CONTROL */}
        {activeTab === 'origins' && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Origin-Wise Traffic, Bypass Detection &amp; Response Control
              </h2>
              <p className="text-xs text-slate-500">
                Exact persisted counts per Origin. Block/Unblock any Origin or inject Custom News into every API response sent to it.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3">Origin / Source</th>
                    <th className="px-4 py-3">Domains Hit</th>
                    <th className="px-4 py-3 text-right">Requests</th>
                    <th className="px-4 py-3 text-right">Bypass / Errors</th>
                    <th className="px-4 py-3">Last VPS Response</th>
                    <th className="px-4 py-3">Policy Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {origins.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                        No traffic recorded yet on KM2 (72.61.172.110).
                      </td>
                    </tr>
                  ) : (
                    origins.map((item) => {
                      const isBlocked = item.rule?.status === 'blocked';
                      const newsActive = Boolean(item.rule?.customNewsEnabled);

                      return (
                        <tr key={item.origin} className="hover:bg-slate-50/70">
                          <td className="max-w-[220px] px-4 py-3.5 align-top">
                            <button
                              type="button"
                              onClick={() => inspectOriginLogs(item.origin)}
                              className="break-all text-left font-mono text-xs font-semibold text-slate-900 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-700"
                            >
                              {item.origin}
                            </button>
                            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                              <Clock className="h-3 w-3 shrink-0" />
                              <span>{formatTime(item.lastSeen)}</span>
                            </div>
                            {item.ips?.length > 0 && (
                              <div className="mt-0.5 break-all font-mono text-[11px] text-slate-400">
                                IP: {item.ips.slice(0, 2).join(', ')}
                              </div>
                            )}
                          </td>

                          <td className="min-w-[260px] max-w-[360px] px-4 py-3.5 align-top">
                            <div className="flex flex-wrap gap-1">
                              {item.domainsHit.map((d) => (
                                <span
                                  key={d}
                                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-800"
                                >
                                  {d}
                                </span>
                              ))}
                            </div>
                            <div className="mt-2 space-y-1">
                              {(item.endpoints || []).map((ep) => (
                                <div
                                  key={ep.path}
                                  className="flex items-center justify-between gap-2 rounded border border-slate-100 bg-slate-50/80 px-2 py-0.5 text-[11px]"
                                >
                                  <span className="truncate font-mono text-slate-700" title={ep.path}>
                                    {ep.path}
                                  </span>
                                  <span className="shrink-0 rounded bg-white px-1.5 py-0.2 font-mono font-semibold tabular-nums text-slate-900 border border-slate-200">
                                    {ep.count.toLocaleString()}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-right align-top font-mono text-sm font-bold tabular-nums text-slate-900">
                            {item.totalRequests.toLocaleString()}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                            <div className="flex flex-col items-end gap-1">
                              {item.bypassCount > 0 && (
                                <span className="inline-block rounded border border-yellow-200 bg-yellow-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-yellow-900">
                                  {item.bypassCount.toLocaleString()} bypass
                                </span>
                              )}
                              {item.errorCount > 0 && (
                                <span className="inline-block rounded border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-900">
                                  {item.errorCount.toLocaleString()} err
                                </span>
                              )}
                              {item.bypassCount === 0 && item.errorCount === 0 && (
                                <span className="text-[11px] text-slate-400">Clean</span>
                              )}
                            </div>
                          </td>

                          <td className="max-w-[230px] px-4 py-3.5 align-top">
                            <div className="font-mono text-[11px] font-semibold text-slate-800">
                              HTTP {item.lastStatusCode}
                            </div>
                            <div className="mt-0.5 break-all text-[11px] text-slate-500" title={item.lastResponseSummary}>
                              {item.lastResponseSummary || '—'}
                            </div>
                            {newsActive && (
                              <div className="mt-1.5 rounded border border-yellow-200 bg-yellow-50 px-2 py-1 text-[11px] text-yellow-900">
                                <span className="font-semibold">News Active:</span>{' '}
                                {item.rule.customNewsMessage}
                              </div>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 align-top">
                            <StatusBadge status={item.rule?.status || 'monitored'} />
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                            <div className="flex flex-col items-end gap-1.5">
                              {isBlocked ? (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    handleRuleAction({ identifier: item.origin, action: 'unblock' })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-yellow-300 bg-yellow-50 px-2.5 py-1 text-xs font-semibold text-yellow-950 hover:bg-yellow-100"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Unblock
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    handleRuleAction({ identifier: item.origin, action: 'block' })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-900 hover:bg-rose-100"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  Block
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => setNewsModalTarget(item)}
                                className="inline-flex items-center gap-1 rounded-lg border border-yellow-200 bg-yellow-50 px-2.5 py-1 text-xs font-semibold text-yellow-900 hover:bg-yellow-100"
                              >
                                <Newspaper className="h-3.5 w-3.5" />
                                {newsActive ? 'Edit News' : 'Custom News'}
                              </button>

                              {newsActive && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    handleRuleAction({ identifier: item.origin, action: 'stop_news' })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-900 hover:bg-rose-100"
                                >
                                  <Square className="h-3.5 w-3.5" />
                                  Stop News
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 2: DOMAINS BREAKDOWN */}
        {activeTab === 'domains' && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Domains Receiving Traffic on KM2 (72.61.172.110)
              </h2>
              <p className="text-xs text-slate-500">
                Click any domain to inspect all Origins and API requests hitting it.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3">Target Domain</th>
                    <th className="px-4 py-3 text-right">Total Requests</th>
                    <th className="px-4 py-3">Origins Calling This Domain</th>
                    <th className="px-4 py-3 text-right">Bypass</th>
                    <th className="px-4 py-3 text-right">Blocked</th>
                    <th className="px-4 py-3 text-right">Errors</th>
                    <th className="px-4 py-3">Last Seen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {domains.map((d) => (
                    <tr key={d.domain} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5 font-mono text-xs font-semibold text-slate-900">
                        <button
                          type="button"
                          onClick={() => inspectDomainLogs(d.domain)}
                          className="underline decoration-slate-300 underline-offset-2 hover:decoration-slate-700"
                        >
                          {d.domain}
                        </button>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-sm font-bold tabular-nums text-slate-900">
                        {d.totalRequests.toLocaleString()}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1">
                          {d.origins.map((orig) => (
                            <span
                              key={orig}
                              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                            >
                              {orig}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold text-yellow-900">
                        {d.bypassCount}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold text-rose-900">
                        {d.blockedCount}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-slate-700">
                        {d.errorCount}
                      </td>
                      <td className="px-4 py-3.5 text-slate-500">{formatTime(d.lastSeen)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 3: LIVE REQUEST & RESPONSE LOG */}
        {activeTab === 'logs' && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search origin, domain, API path, IP, response..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-yellow-400 focus:outline-none"
                />
              </div>

              {originFilter && (
                <button
                  type="button"
                  onClick={() => setOriginFilter('')}
                  className="rounded-lg border border-yellow-200 bg-yellow-50 px-2.5 py-1.5 font-mono text-xs text-yellow-900"
                >
                  Origin: {originFilter} ×
                </button>
              )}

              {domainFilter && (
                <button
                  type="button"
                  onClick={() => setDomainFilter('')}
                  className="rounded-lg border border-yellow-200 bg-yellow-50 px-2.5 py-1.5 font-mono text-xs text-yellow-900"
                >
                  Domain: {domainFilter} ×
                </button>
              )}

              <button
                type="button"
                onClick={() => setBypassOnly((v) => !v)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  bypassOnly
                    ? 'border-rose-200 bg-rose-50 text-rose-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Bypass Attempts Only
              </button>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-3">Time</th>
                      <th className="px-4 py-3">Domain &amp; Origin</th>
                      <th className="px-4 py-3">API Request</th>
                      <th className="px-4 py-3">Bypass / Security Note</th>
                      <th className="px-4 py-3">VPS Response Sent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {logsData.logs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                          No matching request logs found.
                        </td>
                      </tr>
                    ) : (
                      logsData.logs.map((log) => (
                        <tr key={log._id} className="hover:bg-slate-50/70">
                          <td className="whitespace-nowrap px-4 py-3 align-top font-mono text-[11px] text-slate-600">
                            <div>{formatTime(log.timestamp)}</div>
                            <div className="mt-0.5 text-slate-400">{log.latencyMs} ms</div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="font-mono text-xs font-semibold text-slate-900">
                              {log.origin}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                              Domain: {log.domain} · IP: {log.clientIp}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top font-mono text-xs">
                            <span className="mr-1.5 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                              {log.method}
                            </span>
                            <span className="text-slate-900">{log.path}</span>
                          </td>
                          <td className="max-w-xs px-4 py-3 align-top">
                            {log.isBypassAttempt ? (
                              <span className="inline-block rounded border border-yellow-200 bg-yellow-50 px-2 py-0.5 text-[11px] font-medium text-yellow-900">
                                {log.bypassReason || 'Bypass detected'}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">Authorized</span>
                            )}
                          </td>
                          <td className="max-w-sm px-4 py-3 align-top">
                            <ResponseTypeBadge type={log.responseType} statusCode={log.statusCode} />
                            <div className="mt-1 truncate font-mono text-[11px] text-slate-600" title={log.responseSummary}>
                              {log.responseSummary}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* TAB 4: WHITELIST & GATEWAY TEST */}
        {activeTab === 'setup' && (
          <VpsSetupPanel allowedDomains={allowedDomains} onRefresh={loadAll} />
        )}
      </main>

      <CustomNewsModal
        target={newsModalTarget}
        onClose={() => setNewsModalTarget(null)}
        onSave={handleRuleAction}
        onStop={(identifier) => handleRuleAction({ identifier, action: 'stop_news' })}
        saving={saving}
      />
    </div>
  );
}
