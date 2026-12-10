import React, { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  ExternalLink,
  Sparkles,
  Search,
  MapPin,
  Loader2,
  CheckCircle2
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { EmptyState, Modal, StatusBadge, formatIST } from '../components/UiPrimitives.jsx';

export function JobsPage() {
  const { showToast } = useToast();
  const [jobs, setJobs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    search: '',
    location: '',
    workMode: '',
    minScore: '',
    sortBy: 'discoveredAt'
  });
  const [selectedJob, setSelectedJob] = useState(null);
  const [generatingId, setGeneratingId] = useState('');
  const [aiQuery, setAiQuery] = useState('');
  const [aiLocation, setAiLocation] = useState('');
  const [aiSearching, setAiSearching] = useState(false);

  const loadJobs = useCallback(
    async (page = 1) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: '12',
          sortBy: filters.sortBy
        });
        if (filters.search) params.set('search', filters.search);
        if (filters.location) params.set('location', filters.location);
        if (filters.workMode) params.set('workMode', filters.workMode);
        if (filters.minScore) params.set('minScore', filters.minScore);

        const data = await apiRequest(`/jobs?${params.toString()}`);
        setJobs(data.items || []);
        setPagination(data.pagination || { page: 1, totalPages: 1, total: 0 });
      } catch (err) {
        showToast(err.message || 'Failed to load jobs', 'error');
      } finally {
        setLoading(false);
      }
    },
    [filters, showToast]
  );

  useEffect(() => {
    loadJobs(1);
    const handler = () => loadJobs(1);
    window.addEventListener('careerpilot:refresh', handler);
    return () => window.removeEventListener('careerpilot:refresh', handler);
  }, [loadJobs]);

  const handleGenerateEmail = async (jobId) => {
    setGeneratingId(jobId);
    try {
      const res = await apiRequest(`/jobs/${jobId}/generate-email`, { method: 'POST' });
      if (res.manualRequired) {
        showToast('No verified email on posting. Saved under Manual Application Required.', 'info');
      } else {
        showToast('Email draft generated and queued in Pending Approval!', 'success');
      }
      loadJobs(pagination.page);
    } catch (err) {
      showToast(err.message || 'Failed to generate email', 'error');
    } finally {
      setGeneratingId('');
    }
  };

  const handleMarkManualApplied = async (jobId) => {
    try {
      await apiRequest(`/jobs/${jobId}/mark-manual-applied`, { method: 'POST' });
      showToast('Marked as manually applied', 'success');
      loadJobs(pagination.page);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleGeminiSearch = async (e) => {
    e.preventDefault();
    setAiSearching(true);
    try {
      const res = await apiRequest('/jobs/gemini-search', {
        method: 'POST',
        body: { query: aiQuery.trim(), location: aiLocation.trim(), maxJobs: 12 }
      });
      const note = res.groundingStatus?.quotaLimited
        ? ' (Google Search grounding 429 on free tier; ranked live boards via Gemini AI)'
        : '';
      showToast(
        `Gemini AI search found ${res.jobsNew || 0} new jobs (${res.jobsDuplicate || 0} duplicates)${note}.`,
        'success'
      );
      loadJobs(1);
    } catch (err) {
      showToast(err.message || 'Gemini AI job search failed', 'error');
    } finally {
      setAiSearching(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Discovered Jobs</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {pagination.total} jobs stored • Prioritizing June 2027 internships & fresher roles
          </p>
        </div>
      </div>

      {/* Gemini AI Live Job Search */}
      <form
        onSubmit={handleGeminiSearch}
        className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/20 p-4 flex flex-col md:flex-row md:items-center gap-3"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 shrink-0">
          <Sparkles className="w-4 h-4" />
          <span>Gemini AI Job Search</span>
        </div>
        <input
          type="text"
          value={aiQuery}
          onChange={(e) => setAiQuery(e.target.value)}
          placeholder="Role or tech (e.g. React Node Full Stack Intern)"
          className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
        />
        <input
          type="text"
          value={aiLocation}
          onChange={(e) => setAiLocation(e.target.value)}
          placeholder="Location (e.g. India, Remote, Noida)"
          className="w-full md:w-56 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
        />
        <button
          type="submit"
          disabled={aiSearching}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-medium shrink-0"
        >
          {aiSearching ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          <span>{aiSearching ? 'Searching & Ranking...' : 'Search with Gemini AI'}</span>
        </button>
      </form>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            placeholder="Search role, company, skill..."
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
          />
        </div>
        <input
          type="text"
          placeholder="Location (e.g. Noida, Remote)"
          value={filters.location}
          onChange={(e) => setFilters((f) => ({ ...f, location: e.target.value }))}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
        />
        <select
          value={filters.workMode}
          onChange={(e) => setFilters((f) => ({ ...f, workMode: e.target.value }))}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
        >
          <option value="">All Work Modes</option>
          <option value="Remote">Remote</option>
          <option value="Hybrid">Hybrid</option>
          <option value="Onsite">Onsite</option>
        </select>
        <select
          value={filters.minScore}
          onChange={(e) => setFilters((f) => ({ ...f, minScore: e.target.value }))}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
        >
          <option value="">Any Match Score</option>
          <option value="75">75%+ Match</option>
          <option value="85">85%+ Match</option>
        </select>
        <select
          value={filters.sortBy}
          onChange={(e) => setFilters((f) => ({ ...f, sortBy: e.target.value }))}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
        >
          <option value="discoveredAt">Newest Discovered</option>
          <option value="matchScore">Highest Match Score</option>
          <option value="postedAt">Recently Posted</option>
        </select>
      </div>

      {/* Table / Cards */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No jobs match your filters"
          description="Click 'Run Search Now' in the top bar or wait for the next 30-minute Cron-job.org trigger."
        />
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => (
            <div
              key={job._id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setSelectedJob(job)}
                    className="text-base font-semibold text-slate-900 dark:text-white hover:text-brand-600 text-left"
                  >
                    {job.title}
                  </button>
                  <StatusBadge status={job.status} />
                  {job.matchScore !== null && job.matchScore !== undefined && (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        job.matchScore >= 75
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {job.matchScore}% Match
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {job.companyName}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {job.location} ({job.workMode})
                  </span>
                  <span>Stipend: {job.stipendOrSalary}</span>
                  <span>Source: {job.sourceProvider}</span>
                  <span>Posted: {job.postedAt ? formatIST(job.postedAt) : 'unknown'}</span>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {(job.requiredSkills || []).slice(0, 6).map((s) => (
                    <span
                      key={s}
                      className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-300"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  onClick={() => setSelectedJob(job)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Details
                </button>

                <a
                  href={job.applyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Apply Link</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                {job.status !== 'APPLIED' && (
                  <button
                    onClick={() => handleMarkManualApplied(job._id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-medium hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Mark Applied</span>
                  </button>
                )}

                <button
                  onClick={() => handleGenerateEmail(job._id)}
                  disabled={generatingId === job._id}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-xs font-medium"
                >
                  {generatingId === job._id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Generate Email</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-slate-500">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div className="flex gap-2">
            <button
              disabled={pagination.page <= 1}
              onClick={() => loadJobs(pagination.page - 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs disabled:opacity-40"
            >
              Previous
            </button>
            <button
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => loadJobs(pagination.page + 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Job Details Modal */}
      <Modal
        open={Boolean(selectedJob)}
        onClose={() => setSelectedJob(null)}
        title={selectedJob ? `${selectedJob.title} — ${selectedJob.companyName}` : ''}
        maxWidth="max-w-3xl"
      >
        {selectedJob && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-950 p-4 rounded-xl">
              <div>
                <p className="text-xs text-slate-400">Location</p>
                <p className="font-medium">{selectedJob.location}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Work Mode</p>
                <p className="font-medium">{selectedJob.workMode}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Stipend / Salary</p>
                <p className="font-medium">{selectedJob.stipendOrSalary}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Grad Eligibility</p>
                <p className="font-medium">{selectedJob.graduationEligibilityStatus || selectedJob.graduationEligibility}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Published Email</p>
                <p className="font-medium">{selectedJob.publishedEmail || 'Not published'}</p>
                {selectedJob.hiringContactSource && (
                  <a className="underline" href={selectedJob.hiringContactSource} target="_blank" rel="noopener noreferrer">
                    View hiring contact source
                  </a>
                )}
              </div>
              <div>
                <p className="text-xs text-slate-400">Match Score</p>
                <p className="font-bold text-brand-600">{selectedJob.matchScore ?? 'Not analyzed'}%</p>
              </div>
            </div>

            {selectedJob.reasonsToApply?.length > 0 && (
              <div>
                <h4 className="font-semibold mb-1">AI Reasons to Apply</h4>
                <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-300">
                  {selectedJob.reasonsToApply.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}

            {selectedJob.potentialConcerns?.length > 0 && (
              <div>
                <h4 className="font-semibold mb-1">Potential Concerns</h4>
                <ul className="list-disc pl-5 space-y-1 text-amber-700 dark:text-amber-300">
                  {selectedJob.potentialConcerns.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <h4 className="font-semibold mb-1">Job Description (Plain Text)</h4>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 whitespace-pre-wrap text-xs leading-relaxed max-h-64 overflow-y-auto">
                {selectedJob.description}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
