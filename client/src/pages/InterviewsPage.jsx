import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Plus, ExternalLink } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { EmptyState, Modal, StatusBadge, formatIST } from '../components/UiPrimitives.jsx';

export function InterviewsPage() {
  const { showToast } = useToast();
  const [interviews, setInterviews] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    companyName: '',
    roleTitle: '',
    roundName: 'Technical Round 1',
    scheduledAt: '',
    meetingLink: '',
    notes: ''
  });

  const loadTracker = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/interviews');
      setInterviews(res.items || []);
      setAssignments(res.assignments || []);
    } catch (err) {
      showToast(err.message || 'Failed to load interviews', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadTracker();
  }, [loadTracker]);

  const handleAddInterview = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/interviews', {
        method: 'POST',
        body: { ...form, scheduledAt: form.scheduledAt ? form.scheduledAt + '+05:30' : null }
      });
      showToast('Interview added', 'success');
      setModalOpen(false);
      setForm({
        companyName: '',
        roleTitle: '',
        roundName: 'Technical Round 1',
        scheduledAt: '',
        meetingLink: '',
        notes: ''
      });
      loadTracker();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleStatusChange = async (id, status) => {
    try {
      await apiRequest(`/interviews/${id}`, { method: 'PATCH', body: { status } });
      showToast('Interview status updated', 'success');
      loadTracker();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Interview & Assignment Tracker
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track scheduled rounds, meeting links, and take-home assignment deadlines.
          </p>
        </div>

        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium"
        >
          <Plus className="w-4 h-4" />
          <span>Add Interview</span>
        </button>
      </div>

      {/* Interviews */}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Interviews</h2>
        {loading ? (
          <div className="h-32 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
        ) : interviews.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title="No interviews scheduled yet"
            description="Interview invitations detected from HR replies or added manually appear here."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {interviews.map((iv) => (
              <div
                key={iv._id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-slate-900 dark:text-white">
                      {iv.companyName} — {iv.roleTitle}
                    </h3>
                    <p className="text-xs text-slate-500">{iv.roundName}</p>
                  </div>
                  <StatusBadge status={iv.status} />
                </div>

                <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  <p>Time (IST): {iv.scheduledAt ? formatIST(iv.scheduledAt) : 'TBD'}</p>
                  {iv.meetingLink && (
                    <a
                      href={iv.meetingLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-brand-600 hover:underline"
                    >
                      <span>Join Meeting</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {iv.notes && <p className="text-slate-500 pt-1">{iv.notes}</p>}
                </div>

                <div className="pt-2 flex items-center gap-2">
                  <select
                    value={iv.status}
                    onChange={(e) => handleStatusChange(iv._id, e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  >
                    {['SCHEDULED', 'COMPLETED', 'RESCHEDULED', 'CANCELLED', 'OFFER', 'REJECTED'].map(
                      (st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Assignments */}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Assignments</h2>
        {assignments.length === 0 ? (
          <p className="text-sm text-slate-500">No assignments tracked yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {assignments.map((a) => (
              <div
                key={a._id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-semibold text-slate-900 dark:text-white">
                      {a.title} ({a.companyName})
                    </h3>
                    <p className="text-xs text-slate-500">{a.roleTitle}</p>
                  </div>
                  <StatusBadge status={a.status} />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Deadline: {a.deadlineAt ? formatIST(a.deadlineAt) : 'Not specified'}
                </p>
                {a.description && <p className="text-xs text-slate-500">{a.description}</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Interview">
        <form onSubmit={handleAddInterview} className="space-y-4 text-sm">
          <div>
            <label className="block font-medium mb-1">Company Name</label>
            <input
              required
              value={form.companyName}
              onChange={(e) => setForm((f) => ({ ...f, companyName: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Role Title</label>
            <input
              required
              value={form.roleTitle}
              onChange={(e) => setForm((f) => ({ ...f, roleTitle: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Round</label>
              <input
                value={form.roundName}
                onChange={(e) => setForm((f) => ({ ...f, roundName: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Date & Time (IST)</label>
              <input
                type="datetime-local"
                value={form.scheduledAt}
                onChange={(e) => setForm((f) => ({ ...f, scheduledAt: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Meeting Link</label>
            <input
              value={form.meetingLink}
              onChange={(e) => setForm((f) => ({ ...f, meetingLink: e.target.value }))}
              placeholder="https://meet.google.com/..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-brand-600 text-white font-medium"
            >
              Save Interview
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
