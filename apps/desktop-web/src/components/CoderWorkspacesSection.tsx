/** 飞书外勤管家之外的同事不需要；这里只放与「当前同事」绑定的 Coder 常驻工作区与云端研发任务。 */
import { useCallback, useEffect, useState } from 'react';
import { Code2, ExternalLink, Play, RefreshCw } from 'lucide-react';
import { CodingGate } from './CodingGate.tsx';
import { cn } from '@vbot/ui/lib/utils';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { BotSummary } from '../botClient.ts';

interface CoderWorkspacesSectionProps {
  bot: BotSummary;
  controller: CloudBotBridgeController;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

export function CoderWorkspacesSection({ bot, controller, onStatus, onError }: CoderWorkspacesSectionProps) {
  const zh = useI18n().language.startsWith('zh');
  const botId = bot.bot_id;
  const [busy, setBusy] = useState(false);
  const [coderWorkspaces, setCoderWorkspaces] = useState<
    Array<{
      id: string;
      name: string;
      owner_name: string;
      status: string;
      runner_online: boolean;
      coder_web_ide_url?: string;
    }>
  >([]);
  const [cloudTasks, setCloudTasks] = useState<
    Array<{
      task_id: string;
      title: string;
      workspace_name: string;
      branch_name: string;
      status: string;
      coder_web_ide_url?: string;
      vscode_remote_uri?: string;
      pr_url?: string;
    }>
  >([]);
  const [pairingCmd, setPairingCmd] = useState<string | null>(null);

  const loadCoderState = useCallback(async () => {
    if (!botId) return;
    try {
      const wsRes = await controller.callCloudRpc<{
        workspaces: Array<{
          id: string;
          name: string;
          owner_name: string;
          status: string;
          runner_online: boolean;
          coder_web_ide_url?: string;
        }>;
      }>('coder.workspaces.list', { bot_id: botId });
      setCoderWorkspaces(Array.isArray(wsRes?.workspaces) ? wsRes.workspaces : []);
    } catch {
      setCoderWorkspaces([]);
    }
    try {
      const tkRes = await controller.callCloudRpc<{
        tasks: Array<{
          task_id: string;
          title: string;
          workspace_name: string;
          branch_name: string;
          status: string;
          coder_web_ide_url?: string;
          vscode_remote_uri?: string;
          pr_url?: string;
        }>;
      }>('vcoder.tasks.list', {});
      setCloudTasks(Array.isArray(tkRes?.tasks) ? tkRes.tasks : []);
    } catch {
      setCloudTasks([]);
    }
  }, [botId, controller]);

  useEffect(() => {
    void loadCoderState();
  }, [loadCoderState]);

  return (
      <section className="space-y-2 rounded-xl border border-border bg-muted/15 p-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Code2 className="size-3.5 text-primary" />
            {zh ? 'K8s Coder 常驻工作区 & VCoder Cloud 研发任务' : 'K8s Coder persistent workspaces & VCoder Cloud dev tasks'}
          </span>
          <button
            type="button"
            onClick={() => void loadCoderState()}
            className="inline-flex items-center gap-1 text-2xs text-muted-foreground hover:text-foreground"
          >
            <RefreshCw className="size-3" />
            {zh ? '刷新' : 'Refresh'}
          </button>
        </div>

        {coderWorkspaces.length === 0 ? (
          <p className="m-0 text-2xs text-muted-foreground">
            {zh
              ? '已连接个人 Coder 令牌；将此连接授权给当前同事后即可查看并按需唤醒你的常驻 Coder 工作区。'
              : 'Personal Coder token connected. Authorize this connection for the current teammate to view and wake your persistent Coder workspaces on demand.'}
          </p>
        ) : (
          <div className="space-y-1.5">
            {coderWorkspaces.map((ws) => (
              <div
                key={ws.id || ws.name}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-2xs"
              >
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-medium text-foreground">
                    {ws.owner_name}/{ws.name}
                  </span>
                  <span
                    className={cn(
                      'rounded px-1.5 py-0.2',
                      ws.status === 'running'
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : 'bg-amber-500/15 text-amber-500',
                    )}
                  >
                    {ws.status}
                  </span>
                  {ws.runner_online && (
                    <span className="rounded bg-primary/15 px-1.5 py-0.2 text-primary">
                      {zh ? 'Runner 在线' : 'Runner online'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      onError(null);
                      try {
                        const res = await controller.callCloudRpc<{
                          woke_from_sleep: boolean;
                          pairing_command?: string;
                        }>('coder.workspaces.wake', {
                          bot_id: botId,
                          workspace_owner: ws.owner_name,
                          workspace_name: ws.name,
                        });
                        if (res?.pairing_command) {
                          setPairingCmd(res.pairing_command);
                        }
                        onStatus(
                          res?.woke_from_sleep
                            ? (zh ? `已唤醒 Coder 工作区 ${ws.name}` : `Coder workspace ${ws.name} woken up`)
                            : (zh ? `Coder 工作区 ${ws.name} 已处于运行态` : `Coder workspace ${ws.name} is already running`),
                        );
                        await loadCoderState();
                      } catch (e) {
                        onError(e instanceof Error ? e.message : String(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 hover:bg-muted"
                  >
                    <Play className="size-2.5" />
                    {zh ? '唤醒 / 配对命令' : 'Wake / pairing command'}
                  </button>
                  {ws.coder_web_ide_url && (
                    <a
                      href={ws.coder_web_ide_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 text-primary hover:underline"
                    >
                      Web IDE <ExternalLink className="size-2.5" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {pairingCmd && (
          <div className="space-y-1 rounded-lg border border-primary/30 bg-primary/5 p-2">
            <div className="text-2xs font-medium text-foreground">
              {zh
                ? '首次在 Coder 终端执行一次写入连接凭据（此后由模板 coder_script 自动拉起）：'
                : 'Run this once in the Coder terminal to save the connection credentials (afterwards the template coder_script starts it automatically):'}
            </div>
            <pre className="m-0 overflow-x-auto rounded bg-background p-1.5 font-mono text-2xs">
              {pairingCmd}
            </pre>
          </div>
        )}

        {cloudTasks.length > 0 && (
          <div className="space-y-1 pt-1">
            <div className="text-2xs font-medium text-muted-foreground">
              {zh ? '最近 VCoder Cloud 独立 Worktree 研发任务' : 'Recent VCoder Cloud isolated-worktree dev tasks'}
            </div>
            {cloudTasks.filter((tk, index) => index < 5 || tk.status.startsWith('awaiting_')).map((tk) => (
              <div
                key={tk.task_id}
                className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-2xs"
              >
                <div className="min-w-0">
                  <span className="font-medium text-foreground">{tk.title}</span>
                  <span className="ml-1.5 font-mono text-muted-foreground">
                    ({tk.workspace_name} · {tk.status})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {tk.coder_web_ide_url && (
                    <a
                      href={tk.coder_web_ide_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 text-primary hover:underline"
                    >
                      {zh ? 'Web IDE 接手' : 'Take over in Web IDE'} <ExternalLink className="size-2.5" />
                    </a>
                  )}
                  {tk.vscode_remote_uri && (
                    <a
                      href={tk.vscode_remote_uri}
                      className="inline-flex items-center gap-0.5 text-primary hover:underline"
                    >
                      VS Code
                    </a>
                  )}
                  {tk.pr_url && (
                    <a
                      href={tk.pr_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 text-emerald-500 hover:underline"
                    >
                      {zh ? '查看 PR' : 'View PR'} <ExternalLink className="size-2.5" />
                    </a>
                  )}
                </div>
                {tk.status.startsWith('awaiting_') && (
                  <CodingGate taskId={tk.task_id} controller={controller} refresh={loadCoderState} />
                )}
              </div>
            ))}
          </div>
        )}
      </section>
  );
}
