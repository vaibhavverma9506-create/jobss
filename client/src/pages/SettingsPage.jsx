import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Mail, Save, Loader2, Unplug } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { StatusBadge, formatIST } from '../components/UiPrimitives.jsx';

export function SettingsPage() {
  const { showToast } = useToast();
  const [settings, setSettings] = useState(null);
  const [resumes, setResumes] = useState([]);
  const [gmailStatus, setGmailStatus] = useState(null);
  const [cronLogs, setCronLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [rolesText, setRolesText] = useState('');
  const [locationsText, setLocationsText] = useState('');
  const [careerUrlsText, setCareerUrlsText] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, gRes, rRes, cRes] = await Promise.all([
        apiRequest('/settings'),
        apiRequest('/gmail/status'),
        apiRequest('/resumes'),
        apiRequest('/cron/logs')
      ]);
      const s = sRes.settings;
      setSettings(s);
      setRolesText((s.preferredRoles || []).join(', '));
      setLocationsText((s.preferredLocations || []).join(', '));
      setCareerUrlsText((s.careerPageUrls || []).join('\n'));
      setGmailStatus(gRes);
      setResumes(rRes.items || []);
      setCronLogs(cRes.items || []);
    } catch (err) {
      showToast(err.message || 'Failed to load settings', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        agentEnabled: Boolean(settings.agentEnabled),
        autoSendEnabled: Boolean(settings.autoSendEnabled),
        indiaOnly: settings.indiaOnly !== false,
        searchIntervalMinutes: Number(settings.searchIntervalMinutes),
        maxDailyDrafts: Number(settings.maxDailyDrafts),
        maxDailyEmails: Number(settings.maxDailyEmails),
        minMatchScore: Number(settings.minMatchScore),
        jobMaxAgeDays: Number(settings.jobMaxAgeDays),
        geminiModel: settings.geminiModel,
        defaultResumeId: settings.defaultResumeId || null,
        emailSignature: settings.emailSignature,
        followUpIntervalDays: Number(settings.followUpIntervalDays),
        enabledProviders: settings.enabledProviders,
        preferredRoles: rolesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        preferredLocations: locationsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        careerPageUrls: careerUrlsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean)
      };

      const res = await apiRequest('/settings', { method: 'PATCH', body: payload });
      setSettings(res.settings);
      showToast('Agent settings saved!', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConnectGmail = async () => {
    try {
      const res = await apiRequest('/gmail/connect');
      window.location.href = res.url;
    } catch (err) {
      showToast(err.message || 'Failed to start Gmail OAuth', 'error');
    }
  };

  const handleDisconnectGmail = async () => {
    try {
      await apiRequest('/gmail/disconnect', { method: 'POST' });
      showToast('Gmail disconnected', 'info');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  if (loading || !settings) {
    return (
      <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Settings, Gmail OAuth & Cron Logs
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Configure search sources, AI thresholds, Gmail integration, and inspect scheduled runs.
        </p>
      </div>

      {/* Mode Banner */}
      {settings.autoSendEnabled ? (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 p-4 flex items-center gap-3 text-sm text-amber-900 dark:text-amber-200">
          <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0" />
          <div>
            <span className="font-semibold">Auto-Send Enabled:</span> Eligible job emails (and{' '}
            <code className="font-mono">emails.json</code> drafts) will be sent automatically up to{' '}
            <span className="font-semibold">{settings.maxDailyEmails}/day</span> with duplicate protection and PDF résumé attached.
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-4 flex items-center gap-3 text-sm text-emerald-900 dark:text-emerald-200">
          <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
          <div>
            <span className="font-semibold">Manual Approval Mode:</span> Scheduled cron jobs and AI
            generation only create <code className="font-mono">PENDING_APPROVAL</code> drafts until
            you explicitly click Approve &amp; Send.
          </div>
        </div>
      )}

      {/* Gmail OAuth Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-brand-50 dark:bg-brand-950 text-brand-600">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold text-slate-900 dark:text-white">
              Gmail REST API (OAuth 2.0)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {gmailStatus?.gmailConnected
                ? `Connected as ${gmailStatus.gmailEmail}`
                : 'Not connected. Connect your Gmail account to send approved applications and sync HR replies.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {gmailStatus?.gmailConnected ? (
            <button
              onClick={handleDisconnectGmail}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm font-medium"
            >
              <Unplug className="w-4 h-4" />
              <span>Disconnect Gmail</span>
            </button>
          ) : (
            <button
              onClick={handleConnectGmail}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium"
            >
              <Mail className="w-4 h-4" />
              <span>Connect Gmail</span>
            </button>
          )}
        </div>
      </div>

      {/* Agent Settings Form */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5 text-sm"
      >
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Agent Configuration
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
            <input
              type="checkbox"
              checked={settings.agentEnabled}
              onChange={(e) =>
                setSettings((s) => ({ ...s, agentEnabled: e.target.checked }))
              }
            />
            <span className="font-medium">Agent Enabled</span>
          </label>

          <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
            <input
              type="checkbox"
              checked={Boolean(settings.autoSendEnabled)}
              onChange={(e) =>
                setSettings((s) => ({ ...s, autoSendEnabled: e.target.checked }))
              }
            />
            <span className="font-medium">Auto-Send Job Emails</span>
          </label>

          <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
            <input
              type="checkbox"
              checked={settings.indiaOnly !== false}
              onChange={(e) =>
                setSettings((s) => ({ ...s, indiaOnly: e.target.checked }))
              }
            />
            <span className="font-medium">India / Open Remote Only</span>
          </label>

          <div>
            <label className="block font-medium mb-1">Search Interval (minutes)</label>
            <input
              type="number"
              min={15}
              max={1440}
              value={settings.searchIntervalMinutes}
              onChange={(e) =>
                setSettings((s) => ({ ...s, searchIntervalMinutes: e.target.value }))
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block font-medium mb-1">Minimum Match Score (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              value={settings.minMatchScore}
              onChange={(e) => setSettings((s) => ({ ...s, minMatchScore: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block font-medium mb-1">Max Daily Drafts</label>
            <input
              type="number"
              min={1}
              max={200}
              value={settings.maxDailyDrafts}
              onChange={(e) => setSettings((s) => ({ ...s, maxDailyDrafts: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block font-medium mb-1">Max Daily Emails</label>
            <input
              type="number"
              min={1}
              max={100}
              value={settings.maxDailyEmails}
              onChange={(e) => setSettings((s) => ({ ...s, maxDailyEmails: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block font-medium mb-1">Job Posting Max Age (Days)</label>
            <input
              type="number"
              min={1}
              max={30}
              value={settings.jobMaxAgeDays}
              onChange={(e) => setSettings((s) => ({ ...s, jobMaxAgeDays: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block font-medium mb-1">Gemini Model</label>
            <input
              type="text"
              value={settings.geminiModel}
              onChange={(e) => setSettings((s) => ({ ...s, geminiModel: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block font-medium mb-1">Default Résumé</label>
            <select
              value={settings.defaultResumeId || ''}
              onChange={(e) =>
                setSettings((s) => ({ ...s, defaultResumeId: e.target.value || null }))
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">None selected</option>
              {resumes.map((r) => (
                <option key={r._id} value={r._id}>
                  {r.name} ({r.category})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium mb-1">Follow-up Interval (Days)</label>
            <input
              type="number"
              min={1}
              max={30}
              value={settings.followUpIntervalDays}
              onChange={(e) =>
                setSettings((s) => ({ ...s, followUpIntervalDays: e.target.value }))
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        <div>
          <label className="block font-medium mb-1">Preferred Roles (comma-separated)</label>
          <textarea
            rows={2}
            value={rolesText}
            onChange={(e) => setRolesText(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="block font-medium mb-1">Preferred Locations (comma-separated)</label>
          <input
            type="text"
            value={locationsText}
            onChange={(e) => setLocationsText(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="block font-medium mb-2">Job Search Providers</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {Object.entries(settings.enabledProviders || {}).map(([key, val]) => (
              <label
                key={key}
                className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800"
              >
                <input
                  type="checkbox"
                  checked={Boolean(val)}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      enabledProviders: {
                        ...s.enabledProviders,
                        [key]: e.target.checked
                      }
                    }))
                  }
                />
                <span className="text-xs font-medium">{key}</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <label className="block font-medium mb-1">
            Official Company Career Feed URLs (one JSON/RSS URL per line)
          </label>
          <textarea
            rows={2}
            value={careerUrlsText}
            onChange={(e) => setCareerUrlsText(e.target.value)}
            placeholder="https://boards-api.greenhouse.io/v1/boards/example/jobs"
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="block font-medium mb-1">Email Signature</label>
          <textarea
            rows={4}
            value={settings.emailSignature}
            onChange={(e) => setSettings((s) => ({ ...s, emailSignature: e.target.value }))}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-medium"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </form>

      {/* Cron Execution Logs */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
          Cron Execution History (IST)
        </h2>
        {cronLogs.length === 0 ? (
          <p className="text-sm text-slate-500">No scheduled or manual runs recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase">
                <tr>
                  <th className="py-2 pr-3">Started (IST)</th>
                  <th className="py-2 pr-3">Trigger</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Fetched / New / Dup</th>
                  <th className="py-2 pr-3">Drafts / Manual</th>
                  <th className="py-2 pr-3">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {cronLogs.map((log) => (
                  <tr key={log._id}>
                    <td className="py-2.5 pr-3 whitespace-nowrap">{formatIST(log.startedAt)}</td>
                    <td className="py-2.5 pr-3">{log.triggerSource}</td>
                    <td className="py-2.5 pr-3">
                      <StatusBadge status={log.status} />
                    </td>
                    <td className="py-2.5 pr-3">
                      {log.jobsFetched} / {log.jobsNew} / {log.jobsDuplicate}
                    </td>
                    <td className="py-2.5 pr-3">
                      {log.draftsGenerated} / {log.manualRequiredCount}
                    </td>
                    <td className="py-2.5 pr-3">{log.durationMs} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
