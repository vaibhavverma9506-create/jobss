import React, { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  Sparkles,
  MailWarning,
  CheckCircle2,
  Send,
  AlertTriangle,
  MessageSquare,
  Calendar,
  Clock,
  Cpu,
  Play,
  Pause
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import { apiRequest } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { CardSkeleton, formatIST } from '../components/UiPrimitives.jsx';

const PIE_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#06b6d4', '#ec4899', '#8b5cf6'];

export function OverviewPage() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);

  const loadStats = useCallback(async () => {
    try {
      const res = await apiRequest('/dashboard/stats');
      setData(res);
    } catch (err) {
      showToast(err.message || 'Failed to load dashboard stats', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadStats();
    const handler = () => loadStats();
    window.addEventListener('careerpilot:refresh', handler);
    return () => window.removeEventListener('careerpilot:refresh', handler);
  }, [loadStats]);

  const toggleAgent = async () => {
    if (!data) return;
    setToggling(true);
    try {
      const endpoint = data.agentEnabled ? '/agent/pause' : '/agent/start';
      const res = await apiRequest(endpoint, { method: 'POST' });
      setData((prev) => ({ ...prev, agentEnabled: res.agentEnabled }));
      showToast(res.agentEnabled ? 'Agent resumed' : 'Agent paused', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setToggling(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <CardSkeleton count={8} />
      </div>
    );
  }

  const m = data?.metrics || {};
  const cards = [
    { label: 'Total Jobs Found', value: m.totalJobsFound ?? 0, icon: Briefcase, tone: 'text-brand-600' },
    { label: 'Jobs Found Today', value: m.jobsFoundToday ?? 0, icon: Briefcase, tone: 'text-sky-600' },
    { label: 'High Match Jobs', value: m.highMatchJobs ?? 0, icon: Sparkles, tone: 'text-emerald-600' },
    { label: 'Pending Emails', value: m.pendingEmails ?? 0, icon: MailWarning, tone: 'text-amber-600' },
    { label: 'Approved Emails', value: m.approvedEmails ?? 0, icon: CheckCircle2, tone: 'text-cyan-600' },
    { label: 'Emails Sent Today', value: m.emailsSentToday ?? 0, icon: Send, tone: 'text-emerald-600' },
    { label: 'Total Emails Sent', value: m.totalEmailsSent ?? 0, icon: Send, tone: 'text-indigo-600' },
    { label: 'Failed Emails', value: (m.failedEmails ?? 0) + (m.deliveryUnknownEmails ?? 0), icon: AlertTriangle, tone: 'text-rose-600' },
    { label: 'HR Replies', value: m.hrReplies ?? 0, icon: MessageSquare, tone: 'text-teal-600' },
    { label: 'Upcoming Interviews', value: m.upcomingInterviews ?? 0, icon: Calendar, tone: 'text-purple-600' },
    {
      label: 'Last Search Time (IST)',
      value: m.lastSearchTimeFormatted || 'Not run yet',
      icon: Clock,
      tone: 'text-slate-600 dark:text-slate-300',
      smallText: true
    },
    {
      label: 'Next Scheduled Search',
      value: m.nextScheduledSearchFormatted || 'Via Cron-job.org (30m)',
      icon: Clock,
      tone: 'text-slate-600 dark:text-slate-300',
      smallText: true
    },
    {
      label: 'Gemini API Usage (Today)',
      value: `${m.geminiApiUsage?.requestsToday ?? 0} req (${m.geminiApiUsage?.errorsToday ?? 0} err)`,
      icon: Cpu,
      tone: 'text-violet-600',
      smallText: true
    }
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Overview</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Automated job discovery & manual email approval pipeline ({data?.timezone || 'Asia/Kolkata'})
          </p>
        </div>

        <button
          onClick={toggleAgent}
          disabled={toggling}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
            data?.agentEnabled
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
              : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-100'
          }`}
        >
          {data?.agentEnabled ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          <span>{data?.agentEnabled ? 'Agent Active (Click to Pause)' : 'Agent Paused (Click to Resume)'}</span>
        </button>
      </div>

      {/* 13 Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm hover:shadow transition-shadow"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {c.label}
                </span>
                <Icon className={`w-4 h-4 ${c.tone}`} />
              </div>
              <div
                className={`${
                  c.smallText ? 'text-sm font-semibold' : 'text-2xl font-bold'
                } text-slate-900 dark:text-white truncate`}
                title={String(c.value)}
              >
                {c.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
            7-Day Discovery & Sent Emails (IST)
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.charts?.dailyTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="jobs" name="Jobs Discovered" fill="#6366f1" radius={[6, 6, 0, 0]} />
                <Bar dataKey="emailsSent" name="Emails Sent" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
            Jobs by Source Provider
          </h2>
          {(data?.charts?.providers || []).length === 0 ? (
            <p className="text-sm text-slate-500 py-16 text-center">No jobs discovered yet.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.charts.providers}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {data.charts.providers.map((entry, idx) => (
                      <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Recent Activity */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
          Recent Agent Activity
        </h2>
        {(data?.recentActivities || []).length === 0 ? (
          <p className="text-sm text-slate-500">No recorded activity yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.recentActivities.map((act) => (
              <div key={act._id} className="py-2.5 flex items-start justify-between gap-4 text-sm">
                <div className="flex items-start gap-2.5">
                  <span
                    className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                      act.level === 'error'
                        ? 'bg-rose-500'
                        : act.level === 'warn'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    }`}
                  />
                  <div>
                    <p className="text-slate-800 dark:text-slate-200">{act.message}</p>
                    <p className="text-xs text-slate-400 uppercase tracking-wide">{act.category}</p>
                  </div>
                </div>
                <span className="text-xs text-slate-400 whitespace-nowrap">
                  {formatIST(act.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
