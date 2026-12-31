import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Activity, Archive, Brain, FileText, RefreshCw } from 'lucide-react';
import { BotAvatar } from './BotAvatar.tsx';
import { BrandIcon, modelBrand } from '@vbot/ui/components/modelBrand';
import { DatePicker } from '@vbot/ui/components/DatePicker';
import { parseIsoDate } from '@vbot/ui/utils/questionUtils';
import { cn } from '@vbot/ui/lib/utils';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { BotSummary } from '../botClient.ts';
import { accountApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
import type { components } from '../api/types.ts';

type UserUsageReport = components['schemas']['UserUsageReport'];

const RANGES = [
  { id: '24h', label: '24 小时', labelEn: '24 hours', buckets: 25, hour: true, stride: 6 },
  { id: '7d', label: '7 天', labelEn: '7 days', buckets: 8, hour: false, stride: 1 },
  { id: '30d', label: '30 天', labelEn: '30 days', buckets: 31, hour: false, stride: 5 },
] as const;

// Anchored on the product's teal, then stepped around the wheel so six series
// stay distinguishable without the usual rainbow.
const PALETTE = [
  '#267e8b',
  '#d98a3d',
  '#4f8a5b',
  '#7a6bb0',
  '#3e8fb0',
  '#c26b78',
  '#a58a2f',
  '#6f9e97',
];
const REST_COLOR = '#9aa4a6';
const TOP_SERIES = 7;
const RING_R = 40;
const RING_C = 2 * Math.PI * RING_R;

const PURPOSE_ICON = { main: Activity, compact: FileText, memory: Brain, legacy: Archive } as const;

type UsageRowData = components['schemas']['UsageRow'];

function UsageRankRow({ row, color, glyph, total, zh, mono = false, detail }: {
  row: UsageRowData;
  color: string;
  glyph: ReactNode;
  total: number;
  zh: boolean;
  mono?: boolean;
  detail?: string;
}) {
  const tok = rowTokens(row);
  const pct = sharePct(tok, total);
  return (
    <li className="px-5 py-3">
      <div className="flex items-center gap-2.5">
        {glyph}
        <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
          <div className="min-w-0">
            <div className={cn('truncate text-[length:calc(14px*var(--vc-font-scale,1))] font-medium text-foreground', mono && 'font-mono text-[length:calc(13px*var(--vc-font-scale,1))]')}>
              {row.name || row.key}
            </div>
            <div className="mt-0.5 text-[length:calc(12px*var(--vc-font-scale,1))] text-muted-foreground tabular-nums">
              {detail ?? `${row.calls.toLocaleString()} ${zh ? '次调用' : 'calls'}`}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="font-mono text-[length:calc(13px*var(--vc-font-scale,1))] font-medium tabular-nums text-foreground">{compactNum(tok)}</div>
            <div className="text-[length:calc(12px*var(--vc-font-scale,1))] text-muted-foreground tabular-nums">{pct}%</div>
          </div>
        </div>
      </div>
      <div className="mt-2 ml-[34px] h-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full" style={{ width: `${Math.max(pct, 2)}%`, backgroundColor: color }} />
      </div>
    </li>
  );
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatBucketKey(d: Date, hour: boolean): string {
  const day = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  return hour ? `${day} ${pad2(d.getUTCHours())}:00` : day;
}

function compactNum(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e4) return `${(n / 1e3).toFixed(1)}K`;
  return n.toLocaleString();
}

function rowTokens(r: { input: number; output: number; total?: number }): number {
  return typeof r.total === 'number' ? r.total : r.input + r.output;
}

function sharePct(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

export function UserUsageSummarySection({
  controller,
  bots,
}: {
  controller: CloudBotBridgeController;
  bots: BotSummary[];
}) {
  const zh = useI18n().language.startsWith('zh');
  const [rangeId, setRangeId] = useState<'24h' | '7d' | '30d' | 'custom'>('7d');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  // 起止日期互相约束：开始日不晚于结束日。
  const fromDay = parseIsoDate(fromDate);
  const toDay = parseIsoDate(toDate);
  const [groupBy, setGroupBy] = useState<'bot' | 'model' | 'purpose'>('bot');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverSeries, setHoverSeries] = useState<string | null>(null);
  const [data, setData] = useState<UserUsageReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const reqSeqRef = useRef(0);

  const botById = useMemo(() => new Map(bots.map((b) => [b.bot_id, b])), [bots]);
  const tzOffsetMinutes = -new Date().getTimezoneOffset();

  const loadUsage = useCallback(async () => {
    if (rangeId === 'custom' && (!fromDate || !toDate)) {
      return;
    }
    const seq = ++reqSeqRef.current;
    setBusy(true);
    setErr(null);
    try {
      const res = await accountApi.getUserUsage(controller.api, {
        range: rangeId,
        ...(rangeId === 'custom' ? { from: fromDate, to: toDate } : {}),
        tz: tzOffsetMinutes,
      });
      if (seq === reqSeqRef.current) {
        setData(res);
      }
    } catch (e) {
      if (seq === reqSeqRef.current) {
        setErr(errorMessageForUi(e));
      }
    } finally {
      if (seq === reqSeqRef.current) {
        setBusy(false);
      }
    }
  }, [controller, fromDate, rangeId, toDate, tzOffsetMinutes]);

  useEffect(() => {
    void loadUsage();
  }, [loadUsage]);

  const byBot = data?.by_bot ?? [];
  const byModel = data?.by_model ?? [];
  const totals = data?.totals ?? {
    key: '',
    name: '',
    input: 0,
    cache_read: 0,
    output: 0,
    total: 0,
    calls: 0,
  };
  const totalTokens = rowTokens(totals);

  const purposes: Record<string, string> = zh
    ? { main: '主循环', compact: '笔记整理', memory: '记忆整理', legacy: '历史未分类' }
    : { main: 'Main loop', compact: 'Note compaction', memory: 'Memory consolidation', legacy: 'Uncategorized (legacy)' };
  const byPurpose = (data?.by_purpose ?? [])
    .map((r) => ({ ...r, name: purposes[r.key] ?? r.key }))
    .sort((a, b) => rowTokens(b) - rowTokens(a));
  const activeRows = groupBy === 'bot' ? byBot : groupBy === 'purpose' ? byPurpose : byModel;
  const paintMap = useMemo(
    () =>
      new Map(
        activeRows.map((r, i) => [
          r.key,
          i < TOP_SERIES ? PALETTE[i % PALETTE.length] : REST_COLOR,
        ]),
      ),
    [activeRows],
  );

  const chartModel = useMemo(() => {
    const preset = RANGES.find((r) => r.id === rangeId) ?? RANGES[1];
    const isCustom = rangeId === 'custom';
    const hour = !isCustom && preset.hour;
    const len =
      isCustom && fromDate && toDate
        ? Math.max(1, Math.round((Date.parse(toDate) - Date.parse(fromDate)) / 86400000) + 1)
        : preset.buckets;
    const endMs =
      isCustom && toDate
        ? Date.parse(toDate)
        : Date.now() + tzOffsetMinutes * 60000;
    const stride = isCustom ? Math.max(1, Math.ceil(len / 6)) : preset.stride;

    const topRows = activeRows.slice(0, TOP_SERIES);
    const topSet = new Set(topRows.map((r) => r.key));
    const series = topRows.map((r) => ({
      key: r.key,
      name: r.name || r.key || (zh ? '默认' : 'Default'),
      color: paintMap.get(r.key) ?? REST_COLOR,
    }));
    if (activeRows.length > TOP_SERIES) {
      series.push({
        key: '__more__',
        name: groupBy === 'bot' ? (zh ? '更多同事' : 'More teammates') : (zh ? '更多模型' : 'More models'),
        color: REST_COLOR,
      });
    }

    const bucketMap = new Map<string, Map<string, number>>();
    for (const c of data?.cells ?? []) {
      const rawKey = groupBy === 'bot' ? c.bot_id : groupBy === 'purpose' ? (c.purpose ?? 'legacy') : c.model;
      const sk = topSet.has(rawKey) ? rawKey : '__more__';
      const inner = bucketMap.get(c.bucket) ?? new Map<string, number>();
      inner.set(sk, (inner.get(sk) ?? 0) + rowTokens(c));
      bucketMap.set(c.bucket, inner);
    }

    const cols = Array.from({ length: len }, (_, idx) => {
      const back = len - 1 - idx;
      const d = new Date(endMs - back * (hour ? 3600000 : 86400000));
      const key = formatBucketKey(d, hour);
      const parts = series
        .map((s) => ({ key: s.key, name: s.name, color: s.color, value: bucketMap.get(key)?.get(s.key) ?? 0 }))
        .filter((p) => p.value > 0);
      const colTotal = parts.reduce((acc, p) => acc + p.value, 0);
      const tick =
        back % stride === 0
          ? hour
            ? `${pad2(d.getUTCHours())}:00`
            : `${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`
          : '';
      return { key, parts, total: colTotal, tick };
    });

    const maxCol = Math.max(1, ...cols.map((c) => c.total));
    return { hour, cols, maxCol, series };
  }, [activeRows, data?.cells, fromDate, groupBy, paintMap, rangeId, toDate, tzOffsetMinutes, zh]);

  const preset = RANGES.find((r) => r.id === rangeId);
  const periodText = rangeId === 'custom'
    ? (fromDate && toDate ? `${fromDate} – ${toDate}` : (zh ? '自定义区间' : 'Custom range'))
    : zh ? `过去 ${preset?.label ?? ''}` : `Last ${preset?.labelEn ?? ''}`;
  const cachePct = totals.input > 0 ? Math.min(100, Math.round((totals.cache_read / totals.input) * 100)) : 0;
  const cacheText = data && totals.input > 0 ? `${cachePct}%` : '—';
  const summaryRows = groupBy === 'bot' ? byBot : groupBy === 'model' ? byModel : byPurpose;
  const summaryTitle = groupBy === 'bot'
    ? (zh ? '按同事汇总' : 'By teammate')
    : groupBy === 'model'
      ? (zh ? '按模型汇总' : 'By model')
      : (zh ? '按用途核对用量' : 'By purpose');
  const summaryCount = groupBy === 'bot'
    ? (zh ? `${summaryRows.length} 位同事` : `${summaryRows.length} teammates`)
    : groupBy === 'model'
      ? (zh ? `${summaryRows.length} 个模型` : `${summaryRows.length} models`)
      : (zh ? `${summaryRows.length} 类用途` : `${summaryRows.length} purposes`);
  const heroStats = [
    { label: zh ? '输入' : 'Input', value: compactNum(totals.input) },
    { label: zh ? '输出' : 'Output', value: compactNum(totals.output) },
    { label: zh ? '调用' : 'Calls', value: totals.calls.toLocaleString() },
    { label: zh ? '缓存读取' : 'Cache read', value: compactNum(totals.cache_read) },
  ];

  return (
    <div className="space-y-5 text-[length:calc(13px*var(--vc-font-scale,1))]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-0.5 rounded-lg bg-muted/70 p-0.5">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={rangeId === r.id}
              onClick={() => setRangeId(r.id)}
              className={cn(
                'h-7 rounded-md px-2.5 text-[length:calc(13px*var(--vc-font-scale,1))] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
                rangeId === r.id
                  ? 'bg-background text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {zh ? r.label : r.labelEn}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={rangeId === 'custom'}
            onClick={() => setRangeId('custom')}
            className={cn(
              'h-7 rounded-md px-2.5 text-[length:calc(13px*var(--vc-font-scale,1))] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
              rangeId === 'custom'
                ? 'bg-background text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {zh ? '自定义' : 'Custom'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => void loadUsage()}
          disabled={busy}
          title={zh ? '刷新用量' : 'Refresh usage'}
          aria-label={zh ? '刷新用量' : 'Refresh usage'}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-50"
        >
          <RefreshCw className={cn('size-3.5', busy && 'motion-safe:animate-spin')} />
        </button>
      </div>

      {rangeId === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
          <span className="text-muted-foreground">{zh ? '日期范围：' : 'Date range:'}</span>
          <DatePicker
            aria-label={zh ? '开始日期' : 'Start date'}
            className="h-8 w-36 rounded-md text-[length:calc(13px*var(--vc-font-scale,1))]"
            placeholder={zh ? '开始日期' : 'Start date'}
            value={fromDate}
            onChange={setFromDate}
            disabled={toDay && { after: toDay }}
          />
          <span className="text-muted-foreground">{zh ? '至' : 'to'}</span>
          <DatePicker
            aria-label={zh ? '结束日期' : 'End date'}
            className="h-8 w-36 rounded-md text-[length:calc(13px*var(--vc-font-scale,1))]"
            placeholder={zh ? '结束日期' : 'End date'}
            value={toDate}
            onChange={setToDate}
            disabled={fromDay && { before: fromDay }}
          />
          <span className="text-[length:calc(11px*var(--vc-font-scale,1))] text-muted-foreground">
            {zh ? '按当前时区 ' : 'By current time zone '}UTC{tzOffsetMinutes >= 0 ? `+${tzOffsetMinutes / 60}` : tzOffsetMinutes / 60}
          </span>
        </div>
      )}

      {err && (
        <div className="rounded-lg border border-destructive/30 bg-destructive-subtle px-3 py-2 text-[length:calc(13px*var(--vc-font-scale,1))] text-destructive-subtle-foreground">
          {err}
        </div>
      )}

      {/* Hero: the total, the cache ring, and the few numbers that explain them. */}
      <section data-slot="usage-hero" className="relative overflow-hidden rounded-2xl border border-primary/20 bg-primary/[0.07]">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: 'radial-gradient(circle, var(--vc-ocean-dot) 1px, transparent 1.4px)',
            backgroundSize: '9px 9px',
            maskImage: 'linear-gradient(115deg, transparent 30%, #000 52%, transparent 74%)',
          }}
        />
        <div className="relative flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="min-w-0">
            <p className="text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground">{periodText}</p>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-[clamp(30px,5.4vw,40px)] leading-none font-semibold tracking-tight tabular-nums text-foreground">
                {data ? compactNum(totalTokens) : '—'}
              </span>
              <span className="text-[length:calc(14px*var(--vc-font-scale,1))] text-muted-foreground">tokens</span>
            </div>
            <dl className="mt-4 grid w-fit grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-4">
              {heroStats.map((stat) => (
                <div key={stat.label}>
                  <dt className="text-[length:calc(12px*var(--vc-font-scale,1))] text-muted-foreground">{stat.label}</dt>
                  <dd className="mt-0.5 font-mono text-[length:calc(13px*var(--vc-font-scale,1))] font-medium tabular-nums text-foreground">{stat.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="flex items-center gap-3 sm:flex-col sm:gap-2">
            <div
              role="img"
              aria-label={zh ? `缓存命中率 ${cacheText}` : `Cache hit rate ${cacheText}`}
              className="relative grid size-[104px] shrink-0 place-items-center"
            >
              <svg viewBox="0 0 96 96" aria-hidden className="absolute inset-0 size-full -rotate-90">
                <circle cx="48" cy="48" r={RING_R} fill="none" stroke="var(--vc-muted)" strokeWidth="7" />
                <circle
                  cx="48" cy="48" r={RING_R} fill="none" stroke="var(--vc-primary)" strokeWidth="7" strokeLinecap="round"
                  strokeDasharray={`${(cachePct / 100) * RING_C} ${RING_C}`}
                />
              </svg>
              <div className="relative text-center">
                <div className="font-mono text-[length:calc(18px*var(--vc-font-scale,1))] leading-none font-semibold tabular-nums text-foreground">{cacheText}</div>
                <div className="mt-1 text-[length:calc(11px*var(--vc-font-scale,1))] leading-none text-muted-foreground">{zh ? '缓存命中' : 'Cache hit'}</div>
              </div>
            </div>
            <p className="text-[length:calc(12px*var(--vc-font-scale,1))] text-muted-foreground sm:text-center">
              {zh ? '缓存读取单独统计' : 'Cache reads counted separately'}
            </p>
          </div>
        </div>
      </section>

      {/* Trend: one stacked column per bucket, grouped the same way as the ranking below. */}
      <section data-slot="usage-trend" className="rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 pb-2.5">
          <div>
            <h3 className="m-0 text-[length:calc(14px*var(--vc-font-scale,1))] font-semibold text-foreground">{zh ? '用量趋势' : 'Tokens over time'}</h3>
            <p className="mt-0.5 text-[length:calc(12px*var(--vc-font-scale,1))] text-muted-foreground">
              {chartModel.hour ? (zh ? '按小时' : 'Hourly') : (zh ? '按天' : 'Daily')}
            </p>
          </div>
          <div role="group" aria-label={zh ? '分组维度' : 'Breakdown'} className="inline-flex rounded-lg bg-muted/70 p-0.5">
            {([
              ['bot', zh ? '按同事' : 'By teammate'],
              ['model', zh ? '按模型' : 'By model'],
              ['purpose', zh ? '按用途' : 'By purpose'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={groupBy === id}
                onClick={() => setGroupBy(id)}
                className={cn(
                  'h-7 rounded-md px-2.5 text-[length:calc(12px*var(--vc-font-scale,1))] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
                  groupBy === id ? 'bg-background text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="px-5 pb-4">
          <div className="relative pl-8">
            <div className="pointer-events-none absolute inset-0">
              {[1, 0.5].map((level) => (
                <div key={level} className="absolute inset-x-0 flex items-center" style={{ bottom: `${level * 100}%` }}>
                  <span className="w-7 shrink-0 translate-y-1/2 text-right font-mono text-[length:calc(11px*var(--vc-font-scale,1))] leading-none text-muted-foreground tabular-nums">
                    {compactNum(Math.round(chartModel.maxCol * level))}
                  </span>
                  <span className="ml-1 h-px flex-1 bg-border/60" />
                </div>
              ))}
              <span className="absolute inset-x-0 bottom-0 ml-8 h-px bg-border" />
            </div>

            <div
              className="relative flex h-44 items-end gap-1"
              onMouseLeave={() => { setHoverIdx(null); setHoverSeries(null); }}
            >
              {chartModel.cols.map((col, idx) => (
                <div
                  key={col.key}
                  onMouseEnter={() => setHoverIdx(idx)}
                  className={cn(
                    'flex h-full flex-1 flex-col justify-end transition-opacity',
                    hoverIdx !== null && hoverIdx !== idx && 'opacity-45',
                  )}
                >
                  {col.total > 0 ? (
                    <div
                      className="flex w-full flex-col gap-px overflow-hidden rounded-t-[3px]"
                      style={{ height: `${Math.max(3, (col.total / chartModel.maxCol) * 100)}%` }}
                    >
                      {col.parts.map((p) => (
                        <div
                          key={p.key}
                          className="min-h-px transition-opacity"
                          style={{
                            flexGrow: p.value,
                            backgroundColor: p.color,
                            opacity: hoverSeries && p.key !== hoverSeries ? 0.22 : 1,
                          }}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="h-px w-full bg-border" />
                  )}
                </div>
              ))}

              {hoverIdx !== null && chartModel.cols[hoverIdx] && (
                <div className="pointer-events-none absolute top-0 right-1 z-10 min-w-44 rounded-lg border border-border bg-popover px-2.5 py-2 text-[length:calc(12px*var(--vc-font-scale,1))] shadow-lg">
                  <div className="font-mono text-[length:calc(11px*var(--vc-font-scale,1))] text-muted-foreground">{chartModel.cols[hoverIdx].key}</div>
                  <div className="mt-0.5 text-[length:calc(13px*var(--vc-font-scale,1))] font-semibold tabular-nums text-foreground">
                    {compactNum(chartModel.cols[hoverIdx].total)} <span className="font-normal text-muted-foreground">tokens</span>
                  </div>
                  <div className="mt-1.5 space-y-1">
                    {chartModel.cols[hoverIdx].parts.map((p) => (
                      <div key={p.key} className="flex items-center gap-2">
                        <i className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: p.color }} aria-hidden />
                        <span className="min-w-0 flex-1 truncate text-muted-foreground">{p.name}</span>
                        <span className="font-mono font-medium tabular-nums">{compactNum(p.value)}</span>
                        <span className="w-8 text-right tabular-nums text-muted-foreground">
                          {sharePct(p.value, chartModel.cols[hoverIdx].total)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="mt-1 flex pl-8 font-mono text-[length:calc(11px*var(--vc-font-scale,1))] text-muted-foreground">
            {chartModel.cols.map((c) => (
              <span key={c.key} className="min-w-0 flex-1 truncate text-center">{c.tick}</span>
            ))}
          </div>

          {chartModel.series.length > 0 && (
            <div
              className="mt-2 flex flex-wrap gap-x-3 gap-y-1.5 pl-8 text-[length:calc(12px*var(--vc-font-scale,1))] text-muted-foreground"
              onMouseLeave={() => setHoverSeries(null)}
            >
              {chartModel.series.map((s) => (
                <span
                  key={s.key}
                  onMouseEnter={() => setHoverSeries(s.key)}
                  className={cn(
                    'inline-flex cursor-default items-center gap-1.5 transition-opacity',
                    hoverSeries && hoverSeries !== s.key && 'opacity-40',
                  )}
                >
                  <i className="size-2 shrink-0 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
                  {s.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* The switch lives with the chart above and drives both cards; the
          ranking headline names the dimension it is currently showing. */}
      <section data-slot="usage-ranking" className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b border-border px-5 py-3">
          <h3 className="m-0 text-[length:calc(14px*var(--vc-font-scale,1))] font-semibold text-foreground">{summaryTitle}</h3>
          <p className="mt-0.5 text-[length:calc(12px*var(--vc-font-scale,1))] text-muted-foreground">{summaryCount}</p>
        </div>

        {summaryRows.length === 0 ? (
          <p className="m-0 px-5 py-8 text-center text-[length:calc(13px*var(--vc-font-scale,1))] text-muted-foreground">
            {zh ? '该时段暂无模型调用，换个时间范围试试。' : 'No model calls in this period. Try another range.'}
          </p>
        ) : (
          <ul className="m-0 list-none divide-y divide-border/60 p-0">
            {summaryRows.map((r) => {
              if (groupBy === 'bot') {
                const liveBot = botById.get(r.key);
                return (
                  <UsageRankRow
                    key={r.key}
                    row={r}
                    color={paintMap.get(r.key) ?? REST_COLOR}
                    total={totalTokens}
                    zh={zh}
                    glyph={liveBot
                      ? <BotAvatar bot={liveBot} size={24} />
                      : <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><Archive size={13} /></span>}
                  />
                );
              }
              if (groupBy === 'model') {
                return (
                  <UsageRankRow
                    key={r.key}
                    row={r}
                    color={paintMap.get(r.key) ?? REST_COLOR}
                    total={totalTokens}
                    zh={zh}
                    mono
                    glyph={(
                      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
                        <BrandIcon brand={modelBrand('', r.key)} size={14} />
                      </span>
                    )}
                  />
                );
              }
              const PurposeIcon = PURPOSE_ICON[r.key as keyof typeof PURPOSE_ICON] ?? Activity;
              return (
                <UsageRankRow
                  key={r.key}
                  row={r}
                  color={paintMap.get(r.key) ?? REST_COLOR}
                  total={totalTokens}
                  zh={zh}
                  detail={zh
                    ? `${r.calls.toLocaleString()} 次调用，输入 ${compactNum(r.input)}，输出 ${compactNum(r.output)}`
                    : `${r.calls.toLocaleString()} calls, in ${compactNum(r.input)}, out ${compactNum(r.output)}`}
                  glyph={(
                    <span className="grid size-6 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
                      <PurposeIcon size={13} />
                    </span>
                  )}
                />
              );
            })}
          </ul>
        )}

        <p className="m-0 border-t border-border px-5 py-2.5 text-[length:calc(12px*var(--vc-font-scale,1))] text-muted-foreground">
          {zh ? '缓存读取单独统计，不计入总 Token。' : 'Cache reads are counted separately and not in the total.'}
        </p>
      </section>
    </div>
  );
}
