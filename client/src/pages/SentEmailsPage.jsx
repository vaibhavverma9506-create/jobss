import React, { useCallback, useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { EmptyState, StatusBadge, formatIST } from '../components/UiPrimitives.jsx';

export function SentEmailsPage() {
  const { showToast } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadSent = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/emails/sent');
      setItems(res.items || []);
    } catch (err) {
      showToast(err.message || 'Failed to load sent emails', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadSent();
  }, [loadSent]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Sent Emails</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Verified outgoing application emails with provider message IDs and IST timestamps.
        </p>
      </div>

      {loading ? (
        <div className="h-48 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Send}
          title="No emails sent yet"
          description="Approved emails sent through Gmail or SMTP will appear here with delivery receipts."
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Company & Role</th>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Attachment</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Sent (IST)</th>
                <th className="px-4 py-3">Provider Message ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => (
                <tr key={item._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {item.companyName}
                    </div>
                    <div className="text-xs text-slate-500">{item.roleTitle}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">{item.recipientEmail}</td>
                  <td className="px-4 py-3 text-xs max-w-xs truncate" title={item.subject}>
                    {item.subject}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {item.resumeId?.fileName || item.resumeName || '—'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={item.status} />
                  </td>
                  <td className="px-4 py-3 text-xs whitespace-nowrap">{formatIST(item.sentAt)}</td>
                  <td className="px-4 py-3 text-xs font-mono text-slate-500">
                    {item.providerMessageId || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
