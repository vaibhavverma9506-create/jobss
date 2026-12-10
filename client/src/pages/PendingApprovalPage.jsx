import React, { useCallback, useEffect, useState } from 'react';
import {
  MailCheck,
  Edit3,
  Eye,
  FileText,
  Sparkles,
  Copy,
  Send,
  XCircle,
  Trash2,
  ExternalLink,
  CheckSquare,
  Square,
  RefreshCw,
  ShieldAlert,
  Users,
  Loader2
} from 'lucide-react';
import { apiRequest, fetchResumeBlobUrl } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { EmptyState, Modal, StatusBadge } from '../components/UiPrimitives.jsx';

export function PendingApprovalPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState('PENDING_APPROVAL');
  const [drafts, setDrafts] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState(new Set());

  // Modals
  const [previewDraft, setPreviewDraft] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [confirmApproveDraft, setConfirmApproveDraft] = useState(null);
  const [confirmBulkModal, setConfirmBulkModal] = useState(false);
  const [resumePdfModal, setResumePdfModal] = useState({ open: false, url: '', title: '' });
  const [busyId, setBusyId] = useState('');
  const [contactsSummary, setContactsSummary] = useState(null);
  const [batchSize, setBatchSize] = useState(5);
  const [outreachRole, setOutreachRole] = useState('Software Engineer / Full Stack Developer Intern');
  const [generatingContacts, setGeneratingContacts] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const endpoint =
        tab === 'FAILED'
          ? '/emails/failed'
          : `/emails/pending?status=${encodeURIComponent(tab)}`;
      const [draftRes, resumeRes, contactRes] = await Promise.all([
        apiRequest(endpoint),
        apiRequest('/resumes'),
        apiRequest('/emails/contacts-summary').catch(() => null)
      ]);
      setDrafts(draftRes.items || []);
      setResumes(resumeRes.items || []);
      if (contactRes) setContactsSummary(contactRes);
      setSelectedIds(new Set());
    } catch (err) {
      showToast(err.message || 'Failed to load email drafts', 'error');
    } finally {
      setLoading(false);
    }
  }, [tab, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handlePreviewResume = async (resumeId, resumeName) => {
    if (!resumeId) {
      showToast('No résumé attached to this draft yet.', 'error');
      return;
    }
    try {
      const url = await fetchResumeBlobUrl(resumeId);
      setResumePdfModal({ open: true, url, title: resumeName || 'Résumé Preview' });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editDraft) return;
    setBusyId(editDraft._id);
    try {
      await apiRequest(`/emails/${editDraft._id}`, {
        method: 'PATCH',
        body: {
          recipientEmail: editDraft.recipientEmail,
          subject: editDraft.subject,
          body: editDraft.body,
          resumeId: editDraft.resumeId?._id || editDraft.resumeId || null
        }
      });
      showToast('Draft updated. Explicit approval required before sending.', 'success');
      setEditDraft(null);
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  const handleChangeAttachment = async (draftId, resumeId) => {
    try {
      await apiRequest(`/emails/${draftId}`, {
        method: 'PATCH',
        body: { resumeId: resumeId || null }
      });
      showToast('Attachment updated', 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRegenerate = async (draftId) => {
    setBusyId(draftId);
    try {
      await apiRequest(`/emails/${draftId}/regenerate`, { method: 'POST' });
      showToast('Email regenerated with Gemini AI', 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  const handleCopy = async (draft) => {
    const text = `Subject: ${draft.subject}\n\n${draft.body}`;
    await navigator.clipboard.writeText(text);
    showToast('Copied email subject & body to clipboard', 'success');
  };

  const handleApproveAndSend = async (draftId) => {
    setBusyId(draftId);
    try {
      const res = await apiRequest(`/emails/${draftId}/approve`, { method: 'POST', body: {} });
      showToast(res.message || 'Email approved and sent!', 'success');
      setConfirmApproveDraft(null);
      loadData();
    } catch (err) {
      showToast(err.message || 'Send failed', 'error');
      loadData();
    } finally {
      setBusyId('');
    }
  };

  const handleGenerateFromContacts = async () => {
    setGeneratingContacts(true);
    try {
      const res = await apiRequest('/emails/generate-from-contacts', {
        method: 'POST',
        body: { batchSize: Number(batchSize), roleTitle: outreachRole }
      });
      showToast(
        res.autoSent
          ? `Generated ${res.created || 0} & auto-sent ${res.sentCount || 0} email(s) (${res.remainingCount || 0} remaining in emails.json).`
          : `Generated ${res.created || 0} drafts one-by-one (${res.remainingCount || 0} remaining in emails.json).`,
        res.errors?.length ? 'info' : 'success'
      );
      loadData();
    } catch (err) {
      showToast(err.message || 'Failed generating drafts from emails.json', 'error');
    } finally {
      setGeneratingContacts(false);
    }
  };

  const handleBulkApprove = async () => {
    const ids = Array.from(selectedIds);
    setBusyId('bulk');
    try {
      const res = await apiRequest('/emails/bulk-approve', {
        method: 'POST',
        body: { draftIds: ids, confirmed: true }
      });
      const okCount = (res.results || []).filter((r) => r.ok).length;
      const failCount = (res.results || []).length - okCount;
      showToast(
        `Bulk send complete: ${okCount} sent${failCount ? `, ${failCount} failed` : ''}.`,
        failCount ? 'info' : 'success'
      );
      setConfirmBulkModal(false);
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  const handleReject = async (draftId) => {
    try {
      await apiRequest(`/emails/${draftId}/reject`, { method: 'POST', body: {} });
      showToast('Email draft rejected', 'info');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDelete = async (draftId) => {
    try {
      await apiRequest(`/emails/${draftId}`, { method: 'DELETE' });
      showToast('Draft deleted', 'info');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleReconcile = async (draftId) => {
    setBusyId(draftId);
    try {
      const res = await apiRequest(`/emails/${draftId}/reconcile`, { method: 'POST' });
      showToast(`Reconciled delivery status: ${res.reconciledAs}`, 'info');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  const selectedDrafts = drafts.filter((d) => selectedIds.has(d._id));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Email Approval Queue</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Review, edit, verify attachments, and explicitly approve every outgoing email.
          </p>
        </div>

        {tab === 'PENDING_APPROVAL' && selectedIds.size > 0 && (
          <button
            onClick={() => setConfirmBulkModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium shadow-sm"
          >
            <Send className="w-4 h-4" />
            <span>Approve & Send Selected ({selectedIds.size})</span>
          </button>
        )}
      </div>

      {/* Company Outreach Generator from server/config/emails.json */}
      {tab === 'PENDING_APPROVAL' && contactsSummary && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Users className="w-4 h-4 text-brand-600" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Company Outreach Queue (emails.json)
              </h2>
              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300">
                {contactsSummary.remainingCount} remaining / {contactsSummary.validCount} valid
              </span>
              {contactsSummary.smtpConfigured && !contactsSummary.gmailConnected && (
                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                  Nodemailer SMTP Ready
                </span>
              )}
              {contactsSummary.gmailConnected && (
                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                  Gmail Connected
                </span>
              )}
              {contactsSummary.autoSendEnabled && (
                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                  Auto-Send Active
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {contactsSummary.autoSendEnabled
                ? 'Generates personalized drafts one-by-one using Gemini and auto-sends them immediately with your default PDF résumé.'
                : 'Generates personalized drafts one-by-one using Gemini per company domain and saves them here for your approval.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={outreachRole}
              onChange={(e) => setOutreachRole(e.target.value)}
              placeholder="Target Role"
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs w-56"
            />
            <select
              value={batchSize}
              onChange={(e) => setBatchSize(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            >
              <option value={1}>1 email</option>
              <option value={5}>5 emails</option>
              <option value={10}>10 emails</option>
              <option value={20}>20 emails</option>
            </select>
            <button
              onClick={handleGenerateFromContacts}
              disabled={generatingContacts || contactsSummary.remainingCount === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-xs font-medium"
            >
              {generatingContacts ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{generatingContacts ? 'Generating...' : 'Generate One-by-One'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { key: 'PENDING_APPROVAL', label: 'Pending Approval' },
          { key: 'MANUAL_APPLICATION_REQUIRED', label: 'Manual Application Required' },
          { key: 'FAILED', label: 'Failed / Delivery Unknown' }
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
              tab === t.key
                ? 'bg-brand-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-44 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
      ) : drafts.length === 0 ? (
        <EmptyState
          icon={MailCheck}
          title={`No items in ${tab.replace(/_/g, ' ').toLowerCase()}`}
          description="New high-match opportunities discovered by the agent will appear here for your review."
        />
      ) : (
        <div className="space-y-4">
          {drafts.map((draft) => {
            const attachedId = draft.resumeId?._id || draft.resumeId || '';
            const attachedName =
              draft.resumeId?.name || draft.resumeName || 'No résumé selected';
            const isSelected = selectedIds.has(draft._id);

            return (
              <div
                key={draft._id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {tab === 'PENDING_APPROVAL' && (
                      <button
                        onClick={() => toggleSelect(draft._id)}
                        className="mt-1 text-slate-400 hover:text-brand-600"
                        aria-label="Select email"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-5 h-5 text-brand-600" />
                        ) : (
                          <Square className="w-5 h-5" />
                        )}
                      </button>
                    )}

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                          {draft.roleTitle} — {draft.companyName}
                        </h3>
                        <StatusBadge status={draft.status} />
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                          {draft.matchScore}% Match
                        </span>
                        {draft.isFollowUp && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300">
                            Follow-up Reply
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        To:{' '}
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {draft.recipientEmail || 'No verified email published'}
                        </span>{' '}
                        • Source:{' '}
                        {draft.sourceVerification?.emailVerifiedFromPosting
                          ? `Verified on ${draft.sourceVerification.sourceProvider}`
                          : draft.sourceVerification?.sourceProvider || 'Manual / Reply'}
                      </p>
                    </div>
                  </div>

                  {/* Attachment selector */}
                  <div className="flex items-center gap-2">
                    <select
                      value={attachedId}
                      onChange={(e) => handleChangeAttachment(draft._id, e.target.value)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    >
                      <option value="">Select Résumé PDF...</option>
                      {resumes.map((r) => (
                        <option key={r._id} value={r._id}>
                          {r.name} ({r.category})
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={() => handlePreviewResume(attachedId, attachedName)}
                      title="Preview attached résumé PDF"
                      className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs"
                    >
                      <FileText className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Subject & Plain Text Body */}
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Subject: {draft.subject}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {draft.body}
                  </p>
                </div>

                {(draft.failureReason || draft.deliveryUncertaintyReason) && (
                  <div className="flex items-start gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-800 dark:text-rose-200">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{draft.deliveryUncertaintyReason || draft.failureReason}</span>
                  </div>
                )}

                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => setPreviewDraft(draft)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                    <button
                      onClick={() =>
                        setEditDraft({
                          ...draft,
                          resumeId: attachedId
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      onClick={() => handleRegenerate(draft._id)}
                      disabled={busyId === draft._id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>AI Regenerate</span>
                    </button>
                    <button
                      onClick={() => handleCopy(draft)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </button>
                    {draft.applyUrl && (
                      <a
                        href={draft.applyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Official Link</span>
                      </a>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => handleReject(draft._id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-medium hover:bg-amber-50 dark:hover:bg-amber-950/40"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                    <button
                      onClick={() => handleDelete(draft._id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>

                    {draft.status === 'DELIVERY_UNKNOWN' ? (
                      <button
                        onClick={() => handleReconcile(draft._id)}
                        disabled={busyId === draft._id}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-medium"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Reconcile Status</span>
                      </button>
                    ) : (
                      draft.status !== 'MANUAL_APPLICATION_REQUIRED' &&
                      draft.status !== 'REJECTED' && (
                        <button
                          onClick={() => setConfirmApproveDraft(draft)}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium shadow-sm"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Approve & Send</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Preview Modal */}
      <Modal
        open={Boolean(previewDraft)}
        onClose={() => setPreviewDraft(null)}
        title="Email Preview"
      >
        {previewDraft && (
          <div className="space-y-3 text-sm">
            <p>
              <span className="font-semibold">To:</span> {previewDraft.recipientEmail || 'N/A'}
            </p>
            <p>
              <span className="font-semibold">Subject:</span> {previewDraft.subject}
            </p>
            <p>
              <span className="font-semibold">Attachment:</span>{' '}
              {previewDraft.resumeId?.fileName || previewDraft.resumeName || 'Default Résumé'}
            </p>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 whitespace-pre-wrap leading-relaxed">
              {previewDraft.body}
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Modal */}
      <Modal
        open={Boolean(editDraft)}
        onClose={() => setEditDraft(null)}
        title="Edit Email Draft"
      >
        {editDraft && (
          <form onSubmit={handleSaveEdit} className="space-y-4 text-sm">
            <div>
              <label className="block font-medium mb-1">Recipient Email</label>
              <input
                type="email"
                value={editDraft.recipientEmail}
                onChange={(e) =>
                  setEditDraft((d) => ({ ...d, recipientEmail: e.target.value }))
                }
                placeholder="hr@company.com"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Subject</label>
              <input
                type="text"
                required
                value={editDraft.subject}
                onChange={(e) => setEditDraft((d) => ({ ...d, subject: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Email Body</label>
              <textarea
                rows={9}
                required
                value={editDraft.body}
                onChange={(e) => setEditDraft((d) => ({ ...d, body: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditDraft(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === editDraft._id}
                className="px-4 py-2 rounded-xl bg-brand-600 text-white font-medium"
              >
                Save Changes
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Single Approve & Send Confirmation Modal */}
      <Modal
        open={Boolean(confirmApproveDraft)}
        onClose={() => setConfirmApproveDraft(null)}
        title="Confirm Explicit Approval & Send"
        maxWidth="max-w-lg"
      >
        {confirmApproveDraft && (
          <div className="space-y-4 text-sm">
            <p className="text-slate-600 dark:text-slate-300">
              You are about to send this application email immediately via{' '}
              <span className="font-semibold">
                {contactsSummary?.smtpConfigured && !contactsSummary?.gmailConnected
                  ? 'Nodemailer SMTP'
                  : 'your connected Gmail account'}
              </span>
              :
            </p>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-4 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <p>
                <span className="font-semibold">Company:</span> {confirmApproveDraft.companyName}
              </p>
              <p>
                <span className="font-semibold">Recipient:</span> {confirmApproveDraft.recipientEmail}
              </p>
              <p>
                <span className="font-semibold">Subject:</span> {confirmApproveDraft.subject}
              </p>
              <p>
                <span className="font-semibold">Attachment:</span>{' '}
                {confirmApproveDraft.resumeId?.fileName || confirmApproveDraft.resumeName || 'Default Résumé'}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmApproveDraft(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={() => handleApproveAndSend(confirmApproveDraft._id)}
                disabled={busyId === confirmApproveDraft._id}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
              >
                {busyId === confirmApproveDraft._id ? 'Sending...' : 'Confirm & Send Email'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk Approve Confirmation Modal */}
      <Modal
        open={confirmBulkModal}
        onClose={() => setConfirmBulkModal(false)}
        title={`Confirm Bulk Approval (${selectedDrafts.length} Emails)`}
      >
        <div className="space-y-4 text-sm">
          <p className="text-slate-600 dark:text-slate-300">
            Verify each recipient and résumé attachment before sending:
          </p>
          <div className="max-h-64 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
            {selectedDrafts.map((d) => (
              <div key={d._id} className="p-3">
                <p className="font-semibold">
                  {d.companyName} — {d.roleTitle}
                </p>
                <p className="text-xs text-slate-500">
                  To: {d.recipientEmail} • Attachment: {d.resumeId?.fileName || d.resumeName || 'Default Résumé'}
                </p>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setConfirmBulkModal(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              onClick={handleBulkApprove}
              disabled={busyId === 'bulk'}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
            >
              {busyId === 'bulk' ? 'Sending...' : `Approve & Send All (${selectedDrafts.length})`}
            </button>
          </div>
        </div>
      </Modal>

      {/* Résumé PDF Viewer Modal */}
      <Modal
        open={resumePdfModal.open}
        onClose={() => {
          if (resumePdfModal.url) URL.revokeObjectURL(resumePdfModal.url);
          setResumePdfModal({ open: false, url: '', title: '' });
        }}
        title={resumePdfModal.title}
        maxWidth="max-w-4xl"
      >
        {resumePdfModal.url && (
          <iframe
            src={resumePdfModal.url}
            title="Résumé PDF Preview"
            className="w-full h-[70vh] rounded-xl border border-slate-200 dark:border-slate-800"
          />
        )}
      </Modal>
    </div>
  );
}
