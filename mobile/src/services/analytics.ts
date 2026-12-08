import { backend } from './backend';

export const trendMetrics = {
  requests: 'Requests created',
  accepted: 'Orders accepted',
  completed: 'Completed pickups',
  expired: 'Expired requests',
  repeated: 'Repeat purchases',
} as const;
export type TrendMetric = keyof typeof trendMetrics;
export type TrendDay = Record<TrendMetric, number | null> & { day: string };
export type Period =
  | { preset: 'today' | '7d' | '30d' | '90d' }
  | { preset: 'custom'; startDay: string; endDay: string };
export type AnalyticsOverview = {
  zone: string;
  startDay: string;
  endDay: string;
  asOf: string;
  pickupSince: string;
  hostelName: string | null;
  minimumHostelCount: number;
  totals: Omit<TrendDay, 'day'> & {
    reports: number | null;
    unassignedReports: number | null;
    support: null;
    activeHostels: number;
    activeSellers: number | null;
    registered: number | null;
  };
  trends: TrendDay[];
};
export type HostelMetrics = Pick<TrendDay, 'requests' | 'completed' | 'expired'> & {
  id: string;
  name: string;
  active: boolean;
  staged: boolean;
  activeSellers: number | null;
};
export type HostelAnalyticsPage = { rows: HostelMetrics[]; nextCursor: string | null };

const dateArgs = (period: Period) => ({
  preset: period.preset,
  start_day: period.preset === 'custom' ? period.startDay : null,
  end_day: period.preset === 'custom' ? period.endDay : null,
});

export async function loadAnalytics(period: Period, hostel: string | null, signal: AbortSignal) {
  if (!backend) throw new Error('Analytics needs a live connection.');
  const { data, error } = await backend
    .rpc('hb_admin_analytics_v1', { ...dateArgs(period), hostel_id: hostel })
    .abortSignal(signal);
  if (error) throw error;
  return data as AnalyticsOverview;
}

export async function loadHostelAnalytics(
  period: Period,
  cursor: string | null,
  signal: AbortSignal,
) {
  if (!backend) throw new Error('Analytics needs a live connection.');
  const { data, error } = await backend
    .rpc('hb_admin_analytics_hostels_v1', { ...dateArgs(period), after_id: cursor })
    .abortSignal(signal);
  if (error) throw error;
  return data as HostelAnalyticsPage;
}
