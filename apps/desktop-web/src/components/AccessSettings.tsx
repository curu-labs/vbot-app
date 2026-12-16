import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { FolderOpen, Laptop, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Input } from '@vbot/ui/components/input';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { DeviceView, DeviceGrant } from '../transport/c2.ts';
import { getRustDesktopController } from '../rustDesktopBridge';

type Props = { controller: CloudBotBridgeController };
const grants: Record<DeviceGrant, string> = {
  never: '关闭本机访问',
  ask: '允许读取，编辑和命令需确认',
  edit: '允许读取和编辑，命令需确认',
  all: '允许读取、编辑和执行命令',
};

function DesktopCard({ device, update, busy }: {
  device: DeviceView;
  update: (method: string, params: Record<string, unknown>) => void;
  busy: boolean;
}) {
  const [name, setName] = useState(device.name);
  const id = { runner_id: device.runner_id };
  const save = (grant: DeviceGrant, label?: string) =>
    update('device.set_grant', { ...id, grant, ...(label ? { name: label } : {}) });
  return (
    <section className="space-y-3 rounded-xl border border-border p-4">
      <div className="flex items-center gap-2">
        <Laptop className="size-4 shrink-0" />
        <strong className="truncate text-sm">{device.name || device.hostname}</strong>
        <span className={device.online ? 'text-xs text-emerald-600' : 'text-xs text-muted-foreground'}>
          {device.online ? '在线' : '离线'}
        </span>
        {!device.online && (
          <Button variant="ghost" size="sm" className="ml-auto" disabled={busy}
            onClick={() => update('device.delete', id)}>解绑</Button>
        )}
      </div>
      <p className="break-all text-xs text-muted-foreground">
        {device.hostname} · {device.os} · {device.arch} · {device.runner_id}
      </p>
      <div className="flex gap-2">
        <Input aria-label="设备名称" value={name} onChange={e => setName(e.target.value)} maxLength={80} />
        <Button variant="secondary" disabled={busy || !name.trim() || name.trim() === device.name}
          onClick={() => save(device.grant, name.trim())}>重命名</Button>
      </div>
      <select className="w-full rounded-lg border border-input bg-background p-2 text-sm" aria-label="本机访问权限"
        value={device.grant} disabled={busy} onChange={e => save(e.target.value as DeviceGrant)}>
        {Object.entries(grants).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      {device.allow_rules.length > 0 && (
        <div className="space-y-1">
          <h4 className="text-xs font-medium">已记住的操作</h4>
          {device.allow_rules.map(rule => (
            <div className="flex items-center gap-2" key={rule}>
              <code title={rule} className="min-w-0 flex-1 truncate text-xs">{rule.replace(/^exact:/, '')}</code>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => update('device.rules.delete', { ...id, rule })}>
                <Trash2 className="size-3" />撤销
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function DeviceSettings({ controller }: Props) {
  const desktop = getRustDesktopController();
  const subscribe = useCallback((notify: () => void) => desktop?.subscribe(notify) ?? (() => {}), [desktop]);
  const directory = useSyncExternalStore(subscribe, () => desktop?.getSnapshot().localBot?.workspace_root);
  const [devices, setDevices] = useState<DeviceView[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(async (method?: string, params: Record<string, unknown> = {}) => {
    setBusy(true);
    setError('');
    try {
      if (method) await controller.callCloudRpc(method, params);
      const result = await controller.callCloudRpc<{ devices: DeviceView[] }>('device.list', {});
      setDevices(result.devices);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }, [controller]);
  useEffect(() => { void refresh(); }, [refresh]);
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <p className="flex-1 text-sm text-muted-foreground">
          同事平时在云电脑上工作。这里的授权适用于所有同事访问已连接的本机目录。敏感操作仍需确认。关闭访问会清除已记住的操作。
        </p>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void refresh()}>
          <RefreshCw className="size-3" />刷新
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {desktop && (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h4 className="text-sm">本机可访问目录</h4>
            <p title={directory} className="truncate font-mono text-xs text-muted-foreground">{directory || '尚未选择'}</p>
          </div>
          <Button variant="outline" size="sm" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              await desktop.chooseDeviceFolder();
              await refresh();
            } catch (err) {
              setError(String(err));
            } finally {
              setBusy(false);
            }
          }}>
            <FolderOpen className="size-3" />选择目录
          </Button>
        </div>
      )}
      {devices?.length === 0 && <p className="py-6 text-center text-sm">尚未登记电脑。请先在桌面端选择本机工作目录。</p>}
      {devices?.map(d => <DesktopCard key={d.runner_id + ':' + d.name} device={d} update={refresh} busy={busy} />)}
    </div>
  );
}
