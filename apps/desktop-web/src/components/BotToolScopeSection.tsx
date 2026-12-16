import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@vbot/ui/components/dialog';
import { Input } from '@vbot/ui/components/input';
import { SwitchControl } from '@vbot/ui/components/SwitchControl';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import type { BotSummary, UpdateBotParams } from '../botClient.ts';
import { ALL_TOOLS, TOOL_GROUPS, enabledToolNames, toAllowlist, unknownToolNames } from './botToolCatalog.ts';

// 常见的高危操作，一点即加；写法就是后端匹配用的正则
const SUGGESTED_RULES = [
  { label: 'git push', rule: 'git\\s+push' },
  { label: 'rm -rf', rule: 'rm\\s+-rf' },
  { label: 'npm publish', rule: 'npm\\s+publish' },
];

interface Props {
  bot: BotSummary;
  onUpdate: (patch: Omit<UpdateBotParams, 'bot_id'>, okMsg: string) => Promise<void>;
}

/** 「工具范围与必审规则」：工具用清单勾选，规则一条一条添加，改动即时保存。 */
export function BotToolScopeSection({ bot, onUpdate }: Props) {
  const zh = useI18n().language.startsWith('zh');
  const allowlist = bot.tools_allowlist ?? [];
  const rules = bot.require_rules ?? [];
  const extras = unknownToolNames(allowlist);
  const enabled = enabledToolNames(allowlist);
  const saved = toAllowlist(enabled, extras);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [draft, setDraft] = useState<Set<string>>(new Set());
  const [ruleText, setRuleText] = useState('');
  const [ruleErr, setRuleErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (patch: Omit<UpdateBotParams, 'bot_id'>, okMsg: string) => {
    setBusy(true);
    try {
      await onUpdate(patch, okMsg);
    } finally {
      setBusy(false);
    }
  };

  const openPicker = () => {
    setDraft(new Set(enabled));
    setPickerOpen(true);
  };
  const toggle = (name: string) => {
    const next = new Set(draft);
    if (!next.delete(name)) next.add(name);
    setDraft(next);
  };
  // 空白名单代表"不限制"，所以至少要留一个工具开着
  const onCount = draft.size + extras.length;
  const draftList = toAllowlist(draft, extras);
  const changed = draftList.join(',') !== saved.join(',');

  const addRule = (raw: string) => {
    const rule = raw.trim();
    if (!rule) return;
    if (rules.includes(rule)) return setRuleErr(zh ? '这条规则已经添加过了。' : 'This rule has already been added.');
    try {
      new RegExp(rule); // shortcut: 只能按 JS 语法检查，后端是 Go 正则（不支持 (?=…) 这类断言）；有校验接口后改为服务端校验
    } catch {
      return setRuleErr(zh ? '不是有效的正则表达式，请检查括号和转义。' : 'Not a valid regular expression. Check your brackets and escaping.');
    }
    setRuleErr(null);
    setRuleText('');
    void run({ require_rules: [...rules, rule] }, zh ? '必审规则已添加' : 'Review rule added');
  };

  return (
    <div className="space-y-4 pt-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="font-medium text-foreground">{zh ? '工具白名单' : 'Tool allowlist'}</div>
          <div className="text-xs text-muted-foreground">
            {saved.length === 0
              ? (zh ? `未设白名单，${ALL_TOOLS.length} 个工具都能调用` : `No allowlist set; all ${ALL_TOOLS.length} tools can be used`)
              : (zh ? `只允许 ${enabled.size} / ${ALL_TOOLS.length} 个工具` : `Only ${enabled.size} / ${ALL_TOOLS.length} tools allowed`)}
          </div>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={openPicker}>
          {zh ? '选择工具' : 'Choose tools'}
        </Button>
      </div>

      <div className="space-y-2 border-t border-border/60 pt-3">
        <div>
          <div className="font-medium text-foreground">
            {zh ? '必审规则' : 'Review rules'} {rules.length > 0 && <span className="font-normal tabular-nums text-muted-foreground">{rules.length}</span>}
          </div>
          <div className="text-xs text-muted-foreground">
            {zh ? '操作的工具名或参数命中规则时，先等你确认再执行。规则写成正则表达式。' : 'When a tool name or its arguments match a rule, it waits for your confirmation before running. Write rules as regular expressions.'}
          </div>
        </div>

        {rules.length > 0 && (
          <ul className="m-0 max-h-48 list-none space-y-1.5 overflow-y-auto overscroll-contain p-0">
            {rules.map((rule) => (
              <li key={rule} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-background py-1 pr-1 pl-3">
                <code className="min-w-0 truncate font-mono text-xs text-foreground" title={rule}>{rule}</code>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={busy}
                  aria-label={zh ? `删除规则 ${rule}` : `Delete rule ${rule}`}
                  onClick={() => void run({ require_rules: rules.filter((r) => r !== rule) }, zh ? '必审规则已删除' : 'Review rule deleted')}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        )}

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addRule(ruleText);
          }}
        >
          <Input
            value={ruleText}
            onChange={(e) => {
              setRuleText(e.target.value);
              setRuleErr(null);
            }}
            aria-label={zh ? '新的必审规则' : 'New review rule'}
            aria-invalid={ruleErr ? true : undefined}
            placeholder={zh ? '例如 git\\s+push' : 'e.g. git\\s+push'}
            autoComplete="off"
            spellCheck={false}
            className="font-mono text-xs"
          />
          <Button type="submit" size="sm" variant="outline" disabled={busy || !ruleText.trim()}>
            <Plus data-icon="inline-start" />
            {zh ? '添加' : 'Add'}
          </Button>
        </form>
        {ruleErr && <p role="alert" className="m-0 text-xs text-destructive">{ruleErr}</p>}

        {SUGGESTED_RULES.some((s) => !rules.includes(s.rule)) && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {zh ? '常用：' : 'Common:'}
            {SUGGESTED_RULES.filter((s) => !rules.includes(s.rule)).map((s) => (
              <button
                key={s.rule}
                type="button"
                disabled={busy}
                onClick={() => addRule(s.rule)}
                className="cursor-pointer rounded-md border border-dashed border-border bg-transparent px-2 py-0.5 font-mono text-xs text-muted-foreground transition-colors hover:border-solid hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        {/* 标题和底栏固定，只有列表滚动 */}
        <DialogContent data-slot="tool-scope-dialog" className="flex max-h-[min(86dvh,44rem)] flex-col gap-3 overflow-hidden sm:max-w-2xl">
          <DialogHeader className="shrink-0 pr-8">
            <DialogTitle className="text-base">{zh ? '工具白名单' : 'Tool allowlist'}</DialogTitle>
            <DialogDescription>
              {zh
                ? '只有开启的工具才能被调用，全部开启则不设限。记忆、定时任务、交付文件等基础能力和已连接应用的工具不在白名单管理范围内，始终可用。'
                : 'Only enabled tools can be used; enabling all means no restriction. Core capabilities such as memory, scheduled tasks and deliverables, plus tools from connected apps, are not managed by the allowlist and are always available.'}
            </DialogDescription>
          </DialogHeader>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground">
              {zh ? '已开启' : 'Enabled'} <b className="font-semibold text-foreground tabular-nums">{draft.size}</b> / {ALL_TOOLS.length}
            </span>
            <span className="flex gap-1">
              <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(new Set(ALL_TOOLS.map((t) => t.name)))}>
                {zh ? '全部开启' : 'Enable all'}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(new Set(ALL_TOOLS.filter((t) => t.readOnly).map((t) => t.name)))}>
                {zh ? '只留只读' : 'Read-only only'}
              </Button>
            </span>
          </div>

          <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto overscroll-contain px-1">
            {TOOL_GROUPS.map((group) => (
              <section key={group.id} aria-label={zh ? group.title : group.titleEn} className="space-y-1.5">
                <h3 className="m-0 text-xs font-medium text-muted-foreground">{zh ? group.title : group.titleEn}</h3>
                {group.tools.map((t) => {
                  const on = draft.has(t.name);
                  return (
                    <div key={t.name} data-slot="tool-scope-row" data-on={on} className="relative overflow-hidden rounded-xl border border-border bg-background">
                      {/* 左侧状态条：绿 = 只读且已开，琥珀 = 会产生改动且已开，灰 = 已关 */}
                      <i className={cn('absolute inset-y-0 left-0 w-1', !on ? 'bg-border' : t.readOnly ? 'bg-success' : 'bg-warning')} aria-hidden />
                      <div className="flex items-center gap-3 py-2 pr-3 pl-4">
                        <button
                          type="button"
                          onClick={() => toggle(t.name)}
                          disabled={on && onCount === 1}
                          className="-my-1 -ml-1 min-w-0 flex-1 cursor-pointer rounded-lg border-0 bg-transparent px-1 py-1 text-left outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed"
                        >
                          <span className="flex items-center gap-2">
                            <span className={cn('truncate text-sm font-medium', on ? 'text-foreground' : 'text-muted-foreground')}>{zh ? t.title : t.titleEn}</span>
                            <span className="shrink-0 font-mono text-2xs text-muted-foreground">{t.name}</span>
                            <span className={cn('shrink-0 rounded px-1.5 text-xs', t.readOnly ? 'text-muted-foreground' : 'bg-warning/10 text-warning')}>
                              {t.readOnly ? (zh ? '只读' : 'Read-only') : (zh ? '会产生改动' : 'Makes changes')}
                            </span>
                          </span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">{zh ? t.desc : t.descEn}</span>
                        </button>
                        <SwitchControl
                          checked={on}
                          disabled={on && onCount === 1}
                          slot="tool-scope-switch"
                          label={`${on ? (zh ? '关闭' : 'Disable ') : (zh ? '开启' : 'Enable ')}${zh ? t.title : t.titleEn}`}
                          onToggle={() => toggle(t.name)}
                        />
                      </div>
                    </div>
                  );
                })}
              </section>
            ))}
          </div>

          <DialogFooter className="shrink-0">
            <Button type="button" variant="outline" onClick={() => setPickerOpen(false)}>{zh ? '取消' : 'Cancel'}</Button>
            <Button
              type="button"
              disabled={busy || !changed}
              onClick={() => {
                setPickerOpen(false);
                void run({ tools_allowlist: draftList }, zh ? '工具白名单已更新' : 'Tool allowlist updated');
              }}
            >
              {zh ? '保存' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
