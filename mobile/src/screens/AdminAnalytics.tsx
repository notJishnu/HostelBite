import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import {
  loadAnalytics,
  loadHostelAnalytics,
  trendMetrics,
  type AnalyticsOverview,
  type HostelAnalyticsPage,
  type Period,
  type TrendDay,
  type TrendMetric,
} from '../services/analytics';
import { useMe, useStore } from '../state/Store';
import { Button, Chip, Copy, Empty, Field, Heading, Notice, Page } from '../ui/components';
import { design, usePalette } from '../ui/theme';

const presets = [
  ['today', 'Today'],
  ['7d', 'Last 7 days'],
  ['30d', 'Last 30 days'],
  ['90d', 'Last 90 days'],
  ['custom', 'Custom'],
] as const;
const trendKeys = Object.keys(trendMetrics) as TrendMetric[];
const formatCount = new Intl.NumberFormat('en-IN');
const kolkataDay = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const coverageTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  dateStyle: 'medium',
  timeStyle: 'short',
});

function count(value: number | null) {
  return value === null ? '—' : formatCount.format(value);
}

function localDate(date: Date) {
  const parts = kolkataDay.formatToParts(date);
  return ['year', 'month', 'day']
    .map((part) => parts.find(({ type }) => type === part)?.value)
    .join('-');
}

function Card({ children, grid = false }: React.PropsWithChildren<{ grid?: boolean }>) {
  const c = usePalette();
  return (
    <View
      style={{
        ...(grid ? { flexGrow: 1, flexBasis: 144 } : {}),
        backgroundColor: c.surface,
        borderColor: c.line,
        borderWidth: 1,
        borderRadius: design.radius.card,
        padding: design.space.lg,
        gap: 6,
      }}
    >
      {children}
    </View>
  );
}

function Trend({ days, metric }: { days: TrendDay[]; metric: TrendMetric }) {
  const c = usePalette();
  const [width, setWidth] = useState(0);
  const [showValues, setShowValues] = useState(false);
  const [page, setPage] = useState(0);
  const height = 108;
  const values = days.map((day) => day[metric]);
  const peak = Math.max(1, ...values.map((value) => value ?? 0));
  const points = values.map((value, i) =>
    value === null
      ? null
      : {
          x: 4 + (days.length === 1 ? (width - 8) / 2 : (i * (width - 8)) / (days.length - 1)),
          y: height - 4 - (value / peak) * (height - 8),
        },
  );
  const visible = days.slice(page * 14, (page + 1) * 14);
  return (
    <Card>
      <Copy bold>{trendMetrics[metric]}</Copy>
      {values.every((value) => value === null) ? (
        <Copy muted>No displayable counts for this period.</Copy>
      ) : (
        <>
          <Copy size={13} muted>
            Scale: 0 to {count(peak)} per day
          </Copy>
          <View
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
            style={{ height, borderBottomWidth: 1, borderColor: c.line }}
          >
            {width > 8 &&
              points.map((point, i) => {
                if (!point) return null;
                const previous = points[i - 1];
                if (!previous) {
                  return (
                    <View
                      key={days[i].day}
                      style={{
                        position: 'absolute',
                        left: point.x - 2,
                        top: point.y - 2,
                        width: 4,
                        height: 4,
                        borderRadius: 2,
                        backgroundColor: c.primary,
                      }}
                    />
                  );
                }
                const dx = point.x - previous.x;
                const dy = point.y - previous.y;
                const length = Math.hypot(dx, dy);
                return (
                  <View
                    key={days[i].day}
                    style={{
                      position: 'absolute',
                      width: length,
                      height: 2,
                      left: (point.x + previous.x - length) / 2,
                      top: (point.y + previous.y) / 2 - 1,
                      backgroundColor: c.primary,
                      transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
                    }}
                  />
                );
              })}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <Copy size={13} muted>
              {days[0]?.day}
            </Copy>
            {days.length > 1 && (
              <Copy size={13} muted>
                {days.at(-1)?.day}
              </Copy>
            )}
          </View>
          <Button
            title={showValues ? 'Hide daily values' : 'Show daily values'}
            kind="outline"
            onPress={() => setShowValues(!showValues)}
          />
          {showValues && (
            <>
              {visible.map((day) => (
                <Copy key={day.day}>
                  {day.day} · {day[metric] === null ? 'Unavailable or hidden' : count(day[metric])}
                </Copy>
              ))}
              {page > 0 && (
                <Button title="Previous dates" kind="outline" onPress={() => setPage(page - 1)} />
              )}
              {(page + 1) * 14 < days.length && (
                <Button title="Next dates" kind="outline" onPress={() => setPage(page + 1)} />
              )}
            </>
          )}
        </>
      )}
    </Card>
  );
}

function Comparison({
  period,
  selectHostel,
}: {
  period: Period;
  selectHostel: (id: string, name: string) => void;
}) {
  const c = usePalette();
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [result, setResult] = useState<HostelAnalyticsPage | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [metric, setMetric] = useState<'requests' | 'completed' | 'expired' | 'activeSellers'>(
    'requests',
  );
  const metrics = {
    requests: 'Requests',
    completed: 'Pickups',
    expired: 'Expired',
    activeSellers: 'Active sellers',
  } as const;
  const cursor = cursors.at(-1) ?? null;
  useEffect(() => {
    const controller = new AbortController();
    loadHostelAnalytics(period, cursor, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) setResult(page);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [period, cursor, retry]);
  function go(next: (string | null)[]) {
    setResult(null);
    setError(false);
    setCursors(next);
  }
  const max = Math.max(1, ...(result?.rows.map((row) => row[metric] ?? 0) ?? []));
  return (
    <View style={{ gap: design.space.md }}>
      <Copy size={22} bold accessibilityRole="header">
        Compare hostels
      </Copy>
      <Copy muted>
        Choose a hostel below to filter the overview. Bars use the largest visible value on this
        page.
      </Copy>
      {error ? (
        <>
          <Notice error text="Could not load the hostel comparison." />
          <Button
            title="Retry comparison"
            kind="outline"
            onPress={() => {
              setError(false);
              setRetry(retry + 1);
            }}
          />
        </>
      ) : !result ? (
        <ActivityIndicator color={c.primary} accessibilityLabel="Loading hostel comparison" />
      ) : (
        <>
          {result.rows.length === 0 && <Copy muted>No hostels in the directory.</Copy>}
          {result.rows.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(Object.keys(metrics) as (keyof typeof metrics)[]).map((key) => (
                <Chip
                  key={key}
                  title={metrics[key]}
                  selected={metric === key}
                  onPress={() => setMetric(key)}
                />
              ))}
            </View>
          )}
          {result.rows.map((row) => {
            const value = row[metric];
            return (
              <Card key={row.id}>
                <Copy bold>
                  {row.name} · {row.staged ? 'Staged' : row.active ? 'Active' : 'Inactive'}
                </Copy>
                {value !== null && (
                  <View
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={{ backgroundColor: c.soft, borderRadius: 4, height: 8 }}
                  >
                    <View
                      style={{
                        width: `${(100 * value) / max}%`,
                        backgroundColor: c.primary,
                        borderRadius: 4,
                        height: 8,
                      }}
                    />
                  </View>
                )}
                <Copy muted>
                  Requests {count(row.requests)} · Pickups {count(row.completed)} · Expired{' '}
                  {count(row.expired)} · Active sellers {count(row.activeSellers)}
                </Copy>
                <Button
                  title={`View ${row.name}`}
                  kind="outline"
                  onPress={() => selectHostel(row.id, row.name)}
                />
              </Card>
            );
          })}
          {cursors.length > 1 && (
            <Button
              title="Previous hostels"
              kind="outline"
              onPress={() => go(cursors.slice(0, -1))}
            />
          )}
          {result.nextCursor && (
            <Button
              title="Next hostels"
              kind="outline"
              onPress={() => go([...cursors, result.nextCursor])}
            />
          )}
        </>
      )}
    </View>
  );
}

function Overview({ period, hostel }: { period: Period; hostel: string | null }) {
  const c = usePalette();
  const [result, setResult] = useState<AnalyticsOverview | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [metric, setMetric] = useState<TrendMetric>('requests');
  useEffect(() => {
    const controller = new AbortController();
    loadAnalytics(period, hostel, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setResult(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [period, hostel, retry]);
  if (error)
    return (
      <>
        <Notice
          error
          text="Could not load analytics. Check your dates, connection and admin access."
        />
        <Button
          title="Retry overview"
          kind="outline"
          onPress={() => {
            setError(false);
            setRetry(retry + 1);
          }}
        />
      </>
    );
  if (!result)
    return <ActivityIndicator color={c.primary} accessibilityLabel="Loading analytics" />;
  const { totals } = result;
  const coverageDay = localDate(new Date(result.pickupSince));
  return (
    <>
      <Copy size={22} bold accessibilityRole="header">
        {result.hostelName ?? 'All hostels'}
      </Copy>
      <Copy muted>
        {result.startDay} to {result.endDay} · {result.zone}
      </Copy>
      {result.startDay <= coverageDay && (
        <Notice
          text={`Pickup times were first recorded on ${coverageTime.format(new Date(result.pickupSince))} IST. Pickup and repeat totals exclude earlier events. The first covered day may be partial.`}
        />
      )}
      <Copy muted>
        Repeat counts include only purchases with a provably earlier pickup. A dash indicates
        unavailable data or a hostel count hidden for privacy (1–{result.minimumHostelCount - 1}).
      </Copy>
      {totals.requests === 0 &&
        totals.accepted === 0 &&
        totals.expired === 0 &&
        totals.completed === 0 &&
        totals.reports === 0 && <Copy muted>No marketplace activity in this period.</Copy>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: design.space.sm }}>
        {[
          ...trendKeys.map((key) => [trendMetrics[key], count(totals[key])]),
          ['Reports submitted', count(totals.reports)],
          ['Support demand', 'Unavailable'],
          ['Active hostels now', count(totals.activeHostels)],
          ['Active sellers now', count(totals.activeSellers)],
          ['Registered accounts now', count(totals.registered)],
        ].map(([label, value]) => (
          <Card key={label} grid>
            <Copy muted size={14}>
              {label}
            </Copy>
            <Copy size={22} bold>
              {value}
            </Copy>
          </Card>
        ))}
      </View>
      {(totals.unassignedReports ?? 0) > 0 && (
        <Copy muted>Reports without a recorded hostel: {count(totals.unassignedReports)}.</Copy>
      )}
      {hostel && (
        <Copy muted>Hostel totals exclude older reports whose hostel was never recorded.</Copy>
      )}
      <Copy muted>
        Registered accounts include incomplete profiles and staff. Support tickets are unavailable.
      </Copy>
      <Copy size={22} bold accessibilityRole="header">
        Daily activity
      </Copy>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {trendKeys.map((key) => (
          <Chip
            key={key}
            title={trendMetrics[key]}
            selected={metric === key}
            onPress={() => setMetric(key)}
          />
        ))}
      </View>
      <Trend key={metric} days={result.trends} metric={metric} />
    </>
  );
}

function Dashboard() {
  const [period, setPeriod] = useState<Period>({ preset: '7d' });
  const [preset, setPreset] = useState<Period['preset']>('7d');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState('');
  const [hostel, setHostel] = useState<{ id: string; name: string } | null>(null);
  const periodKey = JSON.stringify(period);
  function applyDates() {
    const valid = (day: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(day) &&
      Number.isFinite(Date.parse(day)) &&
      new Date(day).toISOString().slice(0, 10) === day;
    if (
      !valid(from) ||
      !valid(to) ||
      from > to ||
      Date.parse(to) - Date.parse(from) >= 366 * 86_400_000
    ) {
      setError('Enter valid dates in YYYY-MM-DD format. Choose up to 366 days.');
      return;
    }
    if (to > localDate(new Date())) {
      setError('The last date cannot be after today in India.');
      return;
    }
    setError('');
    if (period.preset !== 'custom' || period.startDay !== from || period.endDay !== to)
      setPeriod({ preset: 'custom', startDay: from, endDay: to });
  }
  return (
    <Page>
      <Heading
        title="Marketplace analytics"
        subtitle="Orders, pickups and hostel activity in India time."
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {presets.map(([key, title]) => (
          <Chip
            key={key}
            title={title}
            selected={preset === key}
            onPress={() => {
              setPreset(key);
              setError('');
              if (key !== 'custom' && key !== period.preset) setPeriod({ preset: key });
            }}
          />
        ))}
      </View>
      {preset === 'custom' && (
        <>
          <Field
            label="Start date (YYYY-MM-DD)"
            value={from}
            onChangeText={setFrom}
            autoCapitalize="none"
          />
          <Field
            label="End date (YYYY-MM-DD)"
            value={to}
            onChangeText={setTo}
            autoCapitalize="none"
          />
          {error ? <Notice error text={error} /> : null}
          <Button title="Apply dates" onPress={applyDates} />
        </>
      )}
      <Copy bold>Hostel filter · {hostel?.name ?? 'All hostels'}</Copy>
      {hostel ? (
        <Button title="Show all hostels" kind="outline" onPress={() => setHostel(null)} />
      ) : (
        <Copy muted>Select a hostel in the comparison below.</Copy>
      )}
      <Overview
        key={JSON.stringify([period, hostel?.id])}
        period={period}
        hostel={hostel?.id ?? null}
      />
      <Comparison
        key={periodKey}
        period={period}
        selectHostel={(id, name) => setHostel({ id, name })}
      />
    </Page>
  );
}

export function AdminAnalyticsScreen() {
  const me = useMe();
  const { mode } = useStore();
  if (!me.admin)
    return (
      <Page>
        <Empty
          icon="lock"
          title="Admin access required"
          text="Analytics is available to team admins."
        />
      </Page>
    );
  if (mode !== 'live')
    return (
      <Page>
        <Empty
          icon="bar-chart-2"
          title="Analytics unavailable"
          text="Connect to the live service to view real marketplace activity."
        />
      </Page>
    );
  return <Dashboard key={me.id} />;
}
