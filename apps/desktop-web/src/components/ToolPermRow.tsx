import { useId, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Alert, AlertDescription } from '@vbot/ui/components/alert';
import { Button } from '@vbot/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@vbot/ui/components/dialog';
import { cn } from '@vbot/ui/lib/utils';
import type { RemoteMcpToolItem } from '../botClient.ts';
import type { ToolMode } from './appPermissions.ts';

export const TOOL_MODES: Array<{ mode: ToolMode; label: string; labelEn: string; bar: string; on: string; text: string }> = [
  { mode: 'allow', label: '总是允许', labelEn: 'Always allow', bar: 'bg-success', on: 'bg-success text-success-foreground', text: 'text-success' },
  { mode: 'ask', label: '每次询问', labelEn: 'Ask every time', bar: 'bg-warning', on: 'bg-warning text-warning-foreground', text: 'text-warning' },
  { mode: 'deny', label: '禁止', labelEn: 'Deny', bar: 'bg-destructive', on: 'bg-destructive text-destructive-foreground', text: 'text-destructive' },
];

/**
 * 一个 MCP 工具的权限行：同事详情的「工具权限」弹窗和应用连接详情共用，样式和用词保持一致。
 * 传 onMode 时可切换权限；不传则只显示当前权限（应用连接详情不属于某位同事，没法改）。
 */
export function ToolPermRow({ tool, mode, zh, onMode, disabled }: {
  tool: RemoteMcpToolItem;
  mode: ToolMode;
  zh: boolean;
  onMode?: (mode: ToolMode) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const descId = useId();
  const current = TOOL_MODES.find((m) => m.mode === mode)!;
  return (
    <div data-slot="tool-perm-row" data-mode={mode} className="relative shrink-0 overflow-hidden rounded-xl border border-border bg-background">
      {/* 左侧状态条：不靠读文字也能扫出哪些放行、哪些要问、哪些禁止 */}
      <i className={cn('absolute inset-y-0 left-0 w-1', current.bar)} aria-hidden />
      <div className="flex items-center gap-3 py-2 pr-3 pl-4">
        {/* 整块信息区是按钮：点一下展开 / 收起完整描述 */}
        <button
          type="button"
          data-slot="tool-perm-info"
          aria-expanded={open}
          aria-controls={descId}
          onClick={() => setOpen((v) => !v)}
          className="-my-1 -ml-1 flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent px-1 py-1 text-left outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight
            aria-hidden
            className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none', open && 'rotate-90')}
          />
          <span className="min-w-0 truncate font-mono text-base font-medium text-foreground">{tool.name}</span>
          {tool.source && (
            <span className="shrink-0 rounded bg-muted px-1.5 text-xs text-muted-foreground">
              {tool.source === 'plugin' ? (zh ? '插件' : 'Plugin') : 'MCP'}
            </span>
          )}
          <span className={cn('shrink-0 rounded px-1.5 text-sm', tool.read_only ? 'text-muted-foreground' : 'bg-warning/10 text-warning')}>
            {tool.read_only ? (zh ? '标注只读' : 'Marked read-only') : (zh ? '可能修改数据' : 'May write data')}
          </span>
        </button>
        {onMode ? (
          <div role="radiogroup" aria-label={zh ? `${tool.name} 的权限` : `Permission for ${tool.name}`} className="flex shrink-0 rounded-lg bg-muted p-0.5">
            {TOOL_MODES.map(({ mode: m, label, labelEn, on }) => (
              <button
                key={m}
                type="button"
                disabled={disabled}
                role="radio"
                aria-checked={mode === m}
                data-mode={m}
                onClick={() => onMode(m)}
                className={cn(
                  'cursor-pointer rounded-md border-0 px-2.5 py-1 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                  mode === m ? on : 'bg-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {zh ? label : labelEn}
              </button>
            ))}
          </div>
        ) : (
          <span className={cn('shrink-0 text-sm font-medium', current.text)}>{zh ? current.label : current.labelEn}</span>
        )}
      </div>
      {open && (
        <div
          id={descId}
          data-slot="tool-perm-desc"
          className="border-t border-border/60 py-2 pr-4 pl-[2.375rem] text-base leading-relaxed break-words whitespace-pre-wrap text-secondary-foreground"
        >
          {tool.description?.trim() || <span className="text-muted-foreground">{zh ? '这个工具没有提供描述。' : 'This tool provides no description.'}</span>}
        </div>
      )}
    </div>
  );
}

/**
 * 工具权限弹窗：同事详情和应用连接详情共用。
 * 固定高度，标题和汇总固定在上方，只有工具列表在弹窗内滚动，工具再多也不会把弹窗拉长。
 */
export function ToolPermDialog({ open, onClose, title, description, hint, warning, tools, modeOf, onMode, disabled, loading, error, onRetry, zh }: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** 仅供读屏使用，不显示。 */
  description: string;
  /** 显示在汇总上方的一句话说明。 */
  hint?: string;
  /** 非致命告警（如 MCP 工具发现失败，列表仅含插件工具）。 */
  warning?: string;
  tools?: RemoteMcpToolItem[];
  modeOf: (tool: RemoteMcpToolItem) => ToolMode;
  /** 不传则只读。 */
  onMode?: (tool: RemoteMcpToolItem, mode: ToolMode) => void;
  disabled?: boolean;
  loading?: boolean;
  error?: string | null;
  onRetry: () => void;
  zh: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        data-slot="tool-perm-dialog"
        className="flex h-[min(86dvh,44rem)] flex-col gap-3 overflow-hidden sm:max-w-2xl"
      >
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle className="text-lg">{title}</DialogTitle>
          <DialogDescription className="sr-only">{description}</DialogDescription>
        </DialogHeader>
        {error && (
          <Alert variant="destructive" className="shrink-0">
            <AlertDescription className="[overflow-wrap:anywhere]">{error}</AlertDescription>
          </Alert>
        )}
        {warning && (
          <Alert className="shrink-0">
            <AlertDescription className="[overflow-wrap:anywhere]">{warning}</AlertDescription>
          </Alert>
        )}
        {hint && <p className="m-0 shrink-0 text-base text-muted-foreground">{hint}</p>}
        {tools && tools.length > 0 && (
          // 汇总：和列表里的颜色一一对应，先看总体再逐个调
          <div data-slot="tool-perm-summary" className="flex shrink-0 items-center gap-4 text-base">
            {TOOL_MODES.map(({ mode, label, labelEn, bar, text }) => {
              const n = tools.filter((t) => modeOf(t) === mode).length;
              return (
                <span key={mode} className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <i className={cn('size-2 rounded-full', bar)} aria-hidden />
                  {zh ? label : labelEn}
                  <b className={cn('font-semibold tabular-nums', n > 0 ? text : 'text-muted-foreground')}>{n}</b>
                </span>
              );
            })}
          </div>
        )}
        <div
          data-slot="tool-perm-list"
          className="-mx-1 flex min-h-0 flex-1 flex-col gap-1.5 overflow-x-hidden overflow-y-auto overscroll-contain px-1"
        >
          {!tools ? (
            loading
              ? <p className="m-0 py-8 text-center text-base text-muted-foreground">{zh ? '正在读取工具权限…' : 'Loading tool permissions…'}</p>
              : <Button variant="outline" size="sm" className="self-start" onClick={onRetry}>{zh ? '重试' : 'Retry'}</Button>
          ) : tools.length === 0 ? (
            <p className="m-0 rounded-lg border border-dashed border-border p-4 text-center text-base text-muted-foreground">
              {zh ? '这个应用没有提供可调用的工具。' : 'This app provides no callable tools.'}
            </p>
          ) : (
            tools.map((t) => (
              <ToolPermRow key={t.name} tool={t} zh={zh} mode={modeOf(t)} disabled={disabled}
                onMode={onMode && ((mode) => onMode(t, mode))} />
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
