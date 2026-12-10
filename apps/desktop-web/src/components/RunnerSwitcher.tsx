/**
 * 对话框底栏的「执行环境」切换器：当前 Bot 的任务在哪台机器上跑。
 * 只有在线的环境可选；状态只用颜色表达。切换写回 Bot（服务端会同步会话的 runner）。
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Cloud, Laptop, Power } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@vbot/ui/components/dropdown-menu';
import { cn } from '@vbot/ui/lib/utils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { BotSummary, MachineStatusInfo, UpdateBotParams } from '../botClient.ts';
import { getRustDesktopController } from '../rustDesktopBridge.ts';

interface RunnerOption {
  id: string;
  label: string;
  kind: 'local' | 'cloud' | 'device';
  online: boolean;
}

const BUSY_TURN = new Set(['running', 'awaiting_approval', 'awaiting_question']);
const baseName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() || path;
const noopSubscribe = () => () => {};

export interface RunnerSwitcherProps {
  controller: CloudBotBridgeController;
  bot: BotSummary | null;
  machineInfo: MachineStatusInfo | null;
  onUpdateBot: (input: UpdateBotParams) => Promise<BotSummary>;
}

export function RunnerSwitcher({ controller, bot, machineInfo, onUpdateBot }: RunnerSwitcherProps) {
  const rust = getRustDesktopController();
  const cloud = useSyncExternalStore(
    (cb) => controller.subscribe(cb),
    () => controller.getSnapshot(),
  );
  const localBot = useSyncExternalStore(
    rust ? (cb) => rust.subscribe(cb) : noopSubscribe,
    () => rust?.getSnapshot().localBot ?? null,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentId = bot?.runner_id ?? '';

  // 文件面板、工作区上下文读的是全局 selectedRunnerId，跟随当前 Bot 的执行环境，避免两边不一致。
  useEffect(() => {
    if (!currentId || currentId.startsWith('auto:')) return;
    if (controller.getSnapshot().config.selectedRunnerId !== currentId) {
      controller.updateConfig({ selectedRunnerId: currentId });
    }
  }, [controller, currentId]);

  const connected = cloud.connectionStatus === 'connected';
  const onlineIds = new Set(cloud.runners.map((r) => r.runner_id));

  const options: RunnerOption[] = [];
  const seen = new Set<string>();
  const add = (opt: RunnerOption) => {
    if (seen.has(opt.id)) return;
    seen.add(opt.id);
    options.push(opt);
  };
  if (localBot) {
    add({
      id: localBot.runner_id,
      label: `本机 · ${baseName(localBot.workspace_root)}`,
      kind: 'local',
      online: connected && localBot.bot_enabled && localBot.connected_to_cloud,
    });
  }
  if (machineInfo?.machine) {
    add({
      id: machineInfo.machine.sandbox_id,
      label: '持久云电脑',
      kind: 'cloud',
      online: connected && onlineIds.has(machineInfo.machine.sandbox_id),
    });
  }
  for (const r of cloud.runners) {
    const isCloud = r.mode === 'vm' || r.mode === 'cloud_vm';
    add({
      id: r.runner_id,
      label: isCloud ? `云端电脑 · ${r.hostname || r.runner_id}` : `${r.hostname || r.runner_id} · ${baseName(r.workspace_root)}`,
      kind: isCloud ? 'cloud' : 'device',
      online: connected,
    });
  }
  const current = options.find((o) => o.id === currentId);
  const currentOnline = current?.online ?? false;
  const CurrentIcon = current?.kind === 'cloud' ? Cloud : Laptop;

  const busy = Boolean(bot && BUSY_TURN.has(bot.turn_status ?? ''));
  const disabled = !bot || !connected || busy || pending;
  const hint = !bot
    ? '请先选择同事'
    : !connected
      ? '云端未连接'
      : busy
        ? '同事正在工作，完成后才能切换执行环境'
        : `执行环境：${current?.label ?? '未知'}${currentOnline ? '' : '（不可用）'}`;

  const choose = async (id: string) => {
    if (!bot || id === currentId) return;
    setPending(true);
    setError(null);
    try {
      await onUpdateBot({ bot_id: bot.bot_id, runner_id: id });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '切换失败，请重试');
    } finally {
      setPending(false);
    }
  };

  const dot = (online: boolean) => (
    <i className={cn('size-2 shrink-0 rounded-full', online ? 'bg-success' : 'bg-destructive')} />
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className={cn('shrink-0', currentOnline ? 'text-success' : 'text-destructive', pending && 'motion-safe:animate-pulse')}
            data-testid="composer-runner-switcher"
            data-online={currentOnline ? 'true' : 'false'}
            title={error ?? hint}
            aria-label={error ?? hint}
            disabled={disabled}
          />
        }
      >
        <CurrentIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-auto min-w-56 rounded-xl p-1">
        {options.map((opt) => {
          const Icon = opt.kind === 'cloud' ? Cloud : Laptop;
          return (
            <DropdownMenuItem
              key={opt.id}
              disabled={!opt.online}
              onClick={() => void choose(opt.id)}
              aria-current={opt.id === currentId ? 'true' : undefined}
              className={cn(opt.id === currentId && 'bg-accent')}
            >
              <Icon />
              <span className="min-w-0 flex-1 truncate">{opt.label}</span>
              {dot(opt.online)}
            </DropdownMenuItem>
          );
        })}
        {options.length === 0 && <DropdownMenuItem disabled>暂无可用的执行环境</DropdownMenuItem>}
        {rust && localBot && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void rust.toggleLocalBot().catch((cause) => setError(cause instanceof Error ? cause.message : '操作失败'))}>
              <Power />
              {localBot.bot_enabled ? '暂停本机执行' : '启用本机执行'}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
