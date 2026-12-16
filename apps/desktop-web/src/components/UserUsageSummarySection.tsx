import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, RefreshCw } from 'lucide-react';
import { BotAvatar } from './BotAvatar.tsx';
import { Button } from '@vbot/ui/components/button';
import { DatePicker } from '@vbot/ui/components/DatePicker';
import { parseIsoDate } from '@vbot/ui/utils/questionUtils';
import { cn } from '@vbot/ui/lib/utils';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { BotSummary } from '../botClient.ts';

interface UsageRowItem {
  key: string;
  name: string;
  deleted?: boolean;
  input: number;
  cache_read: number;
  output: number;
  total?: number;
  calls: number;
}

interface UsageCellItem {
  purpose?: string;
  bucket: string;
  bot_id: string;
  model: string;
  input: number;
  cache_read: number;
  output: number;
  total?: number;
  calls: number;
}

interface UserUsageReportData {
  range: string;
  tz_offset_minutes: number;
  by_hour: boolean;
  totals: UsageRowItem;
  by_time: UsageRowItem[];
  by_model: UsageRowItem[];
  by_purpose?: UsageRowItem[];
  by_bot: UsageRowItem[];
  cells: UsageCellItem[];
}

const RANGES = [
  { id: '24h', label: '24 小时', labelEn: '24 hours', buckets: 25, hour: true, stride: 6 },
  { id: '7d', label: '7 天', labelEn: '7 days', buckets: 8, hour: false, stride: 1 },
  { id: '30d', label: '30 天', labelEn: '30 days', buckets: 31, hour: false, stride: 5 },
] as const;

const PALETTE = [
  '#0b62c4',
  '#f08a24',
  '#2e9e5b',
  '#8b5cf6',
  '#2fa4e7',
  '#e5557a',
  '#d9a400',
  '#17a2b8',
];
const REST_COLOR = '#9ca3af';
const TOP_SERIES = 7;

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

function cacheRate(r: { input: number; cache_read: number }): string {
  return r.input > 0 ? `${Math.round((r.cache_read / r.input) * 100)}%` : '—';
}

function pctLabel(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : '0%';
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
  const [data, setData] = useState<UserUsageReportData | null>(null);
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
      const res = await controller.callCloudRpc<UserUsageReportData>('user.usage.summary', {
        range: rangeId,
        ...(rangeId === 'custom' ? { from: fromDate, to: toDate } : {}),
        tz: tzOffsetMinutes,
      });
      if (seq === reqSeqRef.current) {
        setData(res);
      }
    } catch (e) {
      if (seq === reqSeqRef.current) {
        setErr(e instanceof Error ? e.message : String(e));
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
  const byPurpose = (data?.by_purpose ?? []).map((r) => ({ ...r, name: purposes[r.key] ?? r.key }));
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
  const botPaint = useMemo(
    () =>
      new Map(
        byBot.map((r, i) => [r.key, i < TOP_SERIES ? PALETTE[i % PALETTE.length] : REST_COLOR]),
      ),
    [byBot],
  );
  const modelPaint = useMemo(
    () =>
      new Map(
        byModel.map((r, i) => [r.key, i < TOP_SERIES ? PALETTE[i % PALETTE.length] : REST_COLOR]),
      ),
    [byModel],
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
    const seriesByKey = new Map(series.map((s) => [s.key, s]));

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
    return { hour, cols, maxCol, series, seriesByKey };
  }, [activeRows, data?.cells, fromDate, groupBy, paintMap, rangeId, toDate, tzOffsetMinutes, zh]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/30 p-1">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRangeId(r.id)}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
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
            onClick={() => setRangeId('custom')}
            className={cn(
              'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
              rangeId === 'custom'
                ? 'bg-background text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {zh ? '自定义区间' : 'Custom range'}
          </button>
        </div>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => void loadUsage()}
        >
          <RefreshCw className={cn('mr-1 size-3', busy && 'animate-spin')} />
          {zh ? '刷新' : 'Refresh'}
        </Button>
      </div>

      {rangeId === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/20 px-3 py-2">
          <span className="text-muted-foreground">{zh ? '日期范围：' : 'Date range:'}</span>
          <DatePicker
            aria-label={zh ? '开始日期' : 'Start date'}
            className="h-8 w-36 rounded-md text-xs"
            placeholder={zh ? '开始日期' : 'Start date'}
            value={fromDate}
            onChange={setFromDate}
            disabled={toDay && { after: toDay }}
          />
          <span className="text-muted-foreground">{zh ? '至' : 'to'}</span>
          <DatePicker
            aria-label={zh ? '结束日期' : 'End date'}
            className="h-8 w-36 rounded-md text-xs"
            placeholder={zh ? '结束日期' : 'End date'}
            value={toDate}
            onChange={setToDate}
            disabled={fromDay && { before: fromDay }}
          />
          <span className="text-2xs text-muted-foreground">
            {zh ? '（按当前时区 ' : '(bucketed by current time zone '}UTC{tzOffsetMinutes >= 0 ? `+${tzOffsetMinutes / 60}` : tzOffsetMinutes / 60}{zh ? ' 分桶）' : ')'}
          </span>
        </div>
      )}

      {err && (
        <div className="rounded-lg border border-destructive/30 bg-destructive-subtle px-3 py-2 text-xs text-destructive-subtle-foreground">
          {err}
        </div>
      )}

      {/* Top KPI Summary */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
          <div className="text-2xs text-muted-foreground">{zh ? '总 Token 消耗' : 'Total tokens'}</div>
          <div className="mt-1 font-mono text-base font-bold text-foreground">
            {compactNum(totalTokens)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-2xs text-muted-foreground">{zh ? '输入 Token' : 'Input tokens'}</div>
          <div className="mt-1 font-mono text-sm font-semibold text-foreground">
            {compactNum(totals.input)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-2xs text-muted-foreground">{zh ? '输出 Token' : 'Output tokens'}</div>
          <div className="mt-1 font-mono text-sm font-semibold text-foreground">
            {compactNum(totals.output)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-2xs text-muted-foreground">{zh ? '缓存命中率' : 'Cache hit rate'}</div>
          <div className="mt-1 font-mono text-sm font-semibold text-foreground">
            {cacheRate(totals)}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="text-2xs text-muted-foreground">{zh ? '模型调用次数' : 'Model calls'}</div>
          <div className="mt-1 font-mono text-sm font-semibold text-foreground">
            {totals.calls.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Stacked Trend Chart */}
      <div className="space-y-2.5 rounded-xl border border-border bg-card p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <BarChart3 className="size-3.5 text-primary" />
            <span>{zh ? `用量趋势（${chartModel.hour ? '按小时' : '按天'}）` : `Usage trend (${chartModel.hour ? 'hourly' : 'daily'})`}</span>
          </div>
          <div className="flex items-center gap-1 rounded-md border border-border bg-muted/30 p-0.5 text-2xs">
            <button
              type="button"
              onClick={() => setGroupBy('bot')}
              className={cn(
                'rounded px-2 py-0.5 font-medium',
                groupBy === 'bot' ? 'bg-background text-foreground' : 'text-muted-foreground',
              )}
            >
              {zh ? '按同事 (Bot)' : 'By teammate'}
            </button>
            <button
              type="button"
              onClick={() => setGroupBy('model')}
              className={cn(
                'rounded px-2 py-0.5 font-medium',
                groupBy === 'model' ? 'bg-background text-foreground' : 'text-muted-foreground',
              )}
            >
              {zh ? '按模型' : 'By model'}
            </button>
            {data?.by_purpose && (
              <button type="button" onClick={() => setGroupBy('purpose')}
                className={cn('rounded px-2 py-0.5 font-medium',
                  groupBy === 'purpose' ? 'bg-background text-foreground' : 'text-muted-foreground')}>
                {zh ? '按用途' : 'By purpose'}
              </button>
            )}
          </div>
        </div>

        <div
          className="relative flex h-36 items-end gap-1 border-b border-border pt-4"
          onMouseLeave={() => setHoverIdx(null)}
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
                  className="flex w-full flex-col overflow-hidden rounded-t-xs"
                  style={{ height: `${Math.max(4, (col.total / chartModel.maxCol) * 100)}%` }}
                >
                  {col.parts.map((p) => (
                    <div
                      key={p.key}
                      style={{ flexGrow: p.value, backgroundColor: p.color }}
                    />
                  ))}
                </div>
              ) : (
                <div className="h-0.5 w-full bg-muted" />
              )}
            </div>
          ))}

          {hoverIdx !== null && chartModel.cols[hoverIdx] && (
            <div className="pointer-events-none absolute top-1 right-2 z-10 rounded-lg border border-border bg-popover px-2.5 py-1.5 text-2xs shadow-md">
              <div className="font-mono font-semibold text-foreground">
                {chartModel.cols[hoverIdx].key}
              </div>
              <div className="text-muted-foreground">
                {zh ? '合计' : 'Total'} {chartModel.cols[hoverIdx].total.toLocaleString()} tokens
              </div>
              {chartModel.cols[hoverIdx].parts.map((p) => (
                <div key={p.key} className="mt-0.5 flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1">
                    <i
                      className="inline-block size-2 rounded-full"
                      style={{ backgroundColor: p.color }}
                    />
                    {p.name}
                  </span>
                  <strong className="font-mono">{compactNum(p.value)}</strong>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-between font-mono text-2xs text-muted-foreground">
          {chartModel.cols.map((c) => (
            <span key={c.key} className="flex-1 truncate text-center">
              {c.tick}
            </span>
          ))}
        </div>

        {chartModel.series.length > 0 && (
          <div className="flex flex-wrap gap-3 pt-1 text-2xs text-muted-foreground">
            {chartModel.series.map((s) => (
              <span key={s.key} className="inline-flex items-center gap-1">
                <i
                  className="inline-block size-2 rounded-full"
                  style={{ backgroundColor: s.color }}
                />
                {s.name}
              </span>
            ))}
          </div>
        )}
      </div>

      {byPurpose.length > 0 && (
        <section className="space-y-2 rounded-lg border border-border p-3 text-xs">
          <h3 className="font-medium">{zh ? '按用途核对用量' : 'Usage by purpose'}</h3>
          {byPurpose.map((row) => (
            <div key={row.key} className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
              <span>{row.name} · {row.calls.toLocaleString()}{zh ? ' 次' : ' calls'}</span>
              <span className="text-muted-foreground">{zh ? '输入' : 'Input'} {row.input.toLocaleString()} · {zh ? '输出' : 'Output'} {row.output.toLocaleString()}</span>
              <strong>{rowTokens(row).toLocaleString()} tokens</strong>
            </div>
          ))}
          <p className="text-muted-foreground">{zh ? '缓存读取已计入输入量。' : 'Cache reads are included in input.'}</p>
        </section>
      )}

      {/* Breakdown by Bot and by Model */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="space-y-2 rounded-xl border border-border bg-card p-3.5">
          <div className="flex items-center justify-between font-semibold text-foreground">
            <span>{zh ? '按同事 (Bot) 汇总' : 'Summary by teammate'}</span>
            <span className="text-2xs text-muted-foreground">{byBot.length}{zh ? ' 项' : ' items'}</span>
          </div>
          {byBot.length === 0 ? (
            <div className="py-4 text-center text-muted-foreground">{zh ? '该时段暂无模型调用' : 'No model calls in this period'}</div>
          ) : (
            byBot.map((r) => {
              const liveBot = botById.get(r.key);
              const color = botPaint.get(r.key) ?? REST_COLOR;
              const tok = rowTokens(r);
              return (
                <div key={r.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                      {!liveBot && r.deleted ? <span>🗃️</span> : <BotAvatar bot={liveBot ?? {}} size={20} />}
                      <span className="truncate">{r.name || r.key}</span>
                    </span>
                    <span className="shrink-0 font-mono text-2xs text-muted-foreground">
                      {r.calls}{zh ? ' 次' : ' calls'} · <strong className="text-foreground">{compactNum(tok)}</strong> (
                      {pctLabel(tok, totalTokens)})
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: pctLabel(tok, totalTokens),
                        backgroundColor: color,
                      }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="space-y-2 rounded-xl border border-border bg-card p-3.5">
          <div className="flex items-center justify-between font-semibold text-foreground">
            <span>{zh ? '按模型汇总' : 'Summary by model'}</span>
            <span className="text-2xs text-muted-foreground">{byModel.length}{zh ? ' 项' : ' items'}</span>
          </div>
          {byModel.length === 0 ? (
            <div className="py-4 text-center text-muted-foreground">{zh ? '该时段暂无模型调用' : 'No model calls in this period'}</div>
          ) : (
            byModel.map((r) => {
              const color = modelPaint.get(r.key) ?? REST_COLOR;
              const tok = rowTokens(r);
              return (
                <div key={r.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono font-medium text-foreground">{r.key}</span>
                    <span className="shrink-0 font-mono text-2xs text-muted-foreground">
                      {r.calls}{zh ? ' 次' : ' calls'} · <strong className="text-foreground">{compactNum(tok)}</strong> (
                      {pctLabel(tok, totalTokens)})
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: pctLabel(tok, totalTokens),
                        backgroundColor: color,
                      }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
