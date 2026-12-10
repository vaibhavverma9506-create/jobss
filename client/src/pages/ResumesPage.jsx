import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Upload, Eye, Trash2, Star, Loader2 } from 'lucide-react';
import { apiRequest, fetchResumeBlobUrl } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { EmptyState, Modal, formatIST } from '../components/UiPrimitives.jsx';

const CATEGORIES = [
  'Full Stack Developer',
  'Backend Developer',
  'Frontend Developer',
  'Software Engineer',
  'General Résumé'
];

export function ResumesPage() {
  const { showToast } = useToast();
  const [resumes, setResumes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [previewModal, setPreviewModal] = useState({ open: false, url: '', title: '' });
  const [form, setForm] = useState({
    name: '',
    category: 'Full Stack Developer',
    extractedSummary: '',
    isDefault: false,
    file: null
  });

  const loadResumes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/resumes');
      setResumes(res.items || []);
    } catch (err) {
      showToast(err.message || 'Failed to load résumés', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadResumes();
  }, [loadResumes]);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!form.file) {
      showToast('Please select a PDF file', 'error');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', form.file);
      fd.append('name', form.name);
      fd.append('category', form.category);
      fd.append('extractedSummary', form.extractedSummary);
      fd.append('isDefault', String(form.isDefault));

      await apiRequest('/resumes/upload', {
        method: 'POST',
        body: fd,
        isFormData: true
      });
      showToast('Résumé uploaded to persistent storage!', 'success');
      setForm({
        name: '',
        category: 'Full Stack Developer',
        extractedSummary: '',
        isDefault: false,
        file: null
      });
      loadResumes();
    } catch (err) {
      showToast(err.message || 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleView = async (r) => {
    try {
      const url = await fetchResumeBlobUrl(r._id);
      setPreviewModal({ open: true, url, title: `${r.name} (${r.fileName})` });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSetDefault = async (id) => {
    try {
      await apiRequest(`/resumes/${id}/default`, { method: 'PATCH' });
      showToast('Default résumé updated', 'success');
      loadResumes();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDelete = async (id) => {
    try {
      await apiRequest(`/resumes/${id}`, { method: 'DELETE' });
      showToast('Résumé deleted', 'info');
      loadResumes();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Résumé Manager</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Upload and manage role-specific PDF résumés stored in Vercel-compatible persistent storage.
        </p>
      </div>

      {/* Upload Form */}
      <form
        onSubmit={handleUpload}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4"
      >
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Upload New PDF Résumé
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <label className="block font-medium mb-1">Display Name</label>
            <input
              required
              placeholder="e.g. Vaibhav Full Stack v2"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Target Category</label>
            <select
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">PDF File (max 5 MB)</label>
            <input
              type="file"
              accept="application/pdf"
              required
              onChange={(e) => setForm((f) => ({ ...f, file: e.target.files?.[0] || null }))}
              className="w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-brand-50 file:text-brand-700 dark:file:bg-brand-950 dark:file:text-brand-300"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">
            Key Verified Highlights (sent to Gemini instead of full raw PDF)
          </label>
          <textarea
            rows={3}
            placeholder="Summarize verified skills, coursework, and projects from this résumé..."
            value={form.extractedSummary}
            onChange={(e) => setForm((f) => ({ ...f, extractedSummary: e.target.value }))}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.isDefault}
              onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))}
              className="rounded border-slate-300"
            />
            <span>Set as default résumé</span>
          </label>

          <button
            type="submit"
            disabled={uploading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-medium"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>{uploading ? 'Uploading...' : 'Upload PDF'}</span>
          </button>
        </div>
      </form>

      {/* Résumés List */}
      {loading ? (
        <div className="h-32 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : resumes.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No résumés uploaded yet"
          description="Upload at least one PDF résumé so you can attach it when approving application emails."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {resumes.map((r) => (
            <div
              key={r._id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <span>{r.name}</span>
                      {r.isDefault && (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                          Default
                        </span>
                      )}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {r.category} • {r.fileName} • {(r.fileSize / 1024).toFixed(1)} KB
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Storage: {r.storageProvider} • Updated {formatIST(r.updatedAt)}
                    </p>
                  </div>
                </div>
                {r.extractedSummary && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-3 line-clamp-3">
                    {r.extractedSummary}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => handleView(r)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview PDF</span>
                </button>
                {!r.isDefault && (
                  <button
                    onClick={() => handleSetDefault(r._id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Star className="w-3.5 h-3.5" />
                    <span>Set Default</span>
                  </button>
                )}
                <button
                  onClick={() => handleDelete(r._id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={previewModal.open}
        onClose={() => {
          if (previewModal.url) URL.revokeObjectURL(previewModal.url);
          setPreviewModal({ open: false, url: '', title: '' });
        }}
        title={previewModal.title}
        maxWidth="max-w-4xl"
      >
        {previewModal.url && (
          <iframe
            src={previewModal.url}
            title="PDF Résumé Preview"
            className="w-full h-[72vh] rounded-xl border border-slate-200 dark:border-slate-800"
          />
        )}
      </Modal>
    </div>
  );
}
