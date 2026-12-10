import React, { useCallback, useEffect, useState } from 'react';
import { Inbox, RefreshCw, Loader2, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { EmptyState, formatIST } from '../components/UiPrimitives.jsx';

const CATEGORIES = [
  '',
  'Interview Invitation',
  'Assignment Received',
  'Résumé Requested',
  'Application Accepted',
  'Application Rejected',
  'General Response',
  'Follow-up Required',
  'Bounced'
];

export function RepliesPage() {
  const { showToast } = useToast();
  const [replies, setReplies] = useState([]);
  const [category, setCategory] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const loadReplies = useCallback(async () => {
    setLoading(true);
    try {
      const qs = category ? `?category=${encodeURIComponent(category)}` : '';
      const res = await apiRequest(`/replies${qs}`);
      setReplies(res.items || []);
    } catch (err) {
      showToast(err.message || 'Failed to load replies', 'error');
    } finally {
      setLoading(false);
    }
  }, [category, showToast]);

  useEffect(() => {
    loadReplies();
  }, [loadReplies]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await apiRequest('/replies/sync', { method: 'POST' });
      showToast(
        `Synced ${res.syncedCount || 0} new replies (${res.draftsCreated || 0} suggested reply drafts queued).`,
        'success'
      );
      loadReplies();
    } catch (err) {
      showToast(err.message || 'Failed to sync Gmail replies', 'error');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">HR Replies</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            AI-classified recruiter responses & bounce alerts. Suggested replies always require manual approval.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          >
            {CATEGORIES.map((c) => (
              <option key={c || 'all'} value={c}>
                {c || 'All Categories'}
              </option>
            ))}
          </select>

          <button
            onClick={handleSync}
            disabled={syncing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-medium"
          >
            {syncing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>{syncing ? 'Syncing...' : 'Sync Gmail Replies'}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="h-44 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : replies.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No HR replies synced yet"
          description="Connect Gmail in Settings and click 'Sync Gmail Replies' to classify recruiter responses."
        />
      ) : (
        <div className="space-y-4">
          {replies.map((r) => (
            <div
              key={r._id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-slate-900 dark:text-white">
                      {r.subject || '(No Subject)'}
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300">
                      {r.category}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    From: {r.fromName ? `${r.fromName} <${r.fromEmail}>` : r.fromEmail} •{' '}
                    {r.companyName !== 'unknown' ? `${r.companyName} (${r.roleTitle}) • ` : ''}
                    {formatIST(r.receivedAt)}
                  </p>
                </div>

                {r.suggestedDraftId && (
                  <Link
                    to="/pending"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-medium"
                  >
                    <span>Review Suggested Reply</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>

              {r.aiSummary && (
                <p className="text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="font-semibold">AI Summary:</span> {r.aiSummary}
                </p>
              )}

              <p className="text-xs text-slate-600 dark:text-slate-400 whitespace-pre-wrap">
                {r.bodyText || r.snippet}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
