import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { FolderOpen, Laptop, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Input } from '@vbot/ui/components/input';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import { accountApi } from '../api/domains/index.ts';
import type { ApiClient } from '../api/client.ts';
import { errorMessageForUi } from '../api/errors.ts';
import type { components } from '../api/types.ts';
import { getRustDesktopController } from '../rustDesktopBridge';

type DeviceView = components['schemas']['DeviceView'];
type DeviceGrant = components['schemas']['DeviceGrant'];
/** 对设备的一次修改；完成后列表会整体刷新。 */
type DeviceUpdate = (api: ApiClient) => Promise<unknown>;

type Props = { controller: CloudBotBridgeController };
const grants = (zh: boolean): Record<DeviceGrant, string> => zh ? {
  never: '关闭本机访问',
  ask: '允许读取，编辑和命令需确认',
  edit: '允许读取和编辑，命令需确认',
  all: '允许读取、编辑和执行命令',
} : {
  never: 'No access to this computer',
  ask: 'Allow reading; edits and commands need approval',
  edit: 'Allow reading and editing; commands need approval',
  all: 'Allow reading, editing and running commands',
};

function DesktopCard({ device, update, busy }: {
  device: DeviceView;
  update: (task: DeviceUpdate) => void;
  busy: boolean;
}) {
  const zh = useI18n().language.startsWith('zh');
  const [name, setName] = useState(device.name);
  const id = device.runner_id;
  const save = (grant: DeviceGrant, label?: string) =>
    update((api) => accountApi.setDeviceGrant(api, id, { grant, ...(label ? { name: label } : {}) }));
  return (
    <section className="space-y-3 rounded-xl border border-border p-4">
      <div className="flex items-center gap-2">
        <Laptop className="size-4 shrink-0" />
        <strong className="truncate text-sm">{device.name || device.hostname}</strong>
        <span className={device.online ? 'text-xs text-emerald-600' : 'text-xs text-muted-foreground'}>
          {device.online ? (zh ? '在线' : 'Online') : (zh ? '离线' : 'Offline')}
        </span>
        {!device.online && (
          <Button variant="ghost" size="sm" className="ml-auto" disabled={busy}
            onClick={() => update((api) => accountApi.deleteDevice(api, id))}>{zh ? '解绑' : 'Unlink'}</Button>
        )}
      </div>
      <p className="break-all text-xs text-muted-foreground">
        {device.hostname} · {device.os} · {device.arch} · {device.runner_id}
      </p>
      <div className="flex gap-2">
        <Input aria-label={zh ? '设备名称' : 'Device name'} value={name} onChange={e => setName(e.target.value)} maxLength={80} />
        <Button variant="secondary" disabled={busy || !name.trim() || name.trim() === device.name}
          onClick={() => save(device.grant, name.trim())}>{zh ? '重命名' : 'Rename'}</Button>
      </div>
      <select className="w-full rounded-lg border border-input bg-background p-2 text-sm" aria-label={zh ? '本机访问权限' : 'Local access permission'}
        value={device.grant} disabled={busy} onChange={e => save(e.target.value as DeviceGrant)}>
        {Object.entries(grants(zh)).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      {device.allow_rules.length > 0 && (
        <div className="space-y-1">
          <h4 className="text-xs font-medium">{zh ? '已记住的操作' : 'Remembered actions'}</h4>
          {device.allow_rules.map(rule => (
            <div className="flex items-center gap-2" key={rule}>
              <code title={rule} className="min-w-0 flex-1 truncate text-xs">{rule.replace(/^exact:/, '')}</code>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => update((api) => accountApi.deleteDeviceRule(api, id, rule))}>
                <Trash2 className="size-3" />{zh ? '撤销' : 'Revoke'}
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function DeviceSettings({ controller }: Props) {
  const zh = useI18n().language.startsWith('zh');
  const desktop = getRustDesktopController();
  const subscribe = useCallback((notify: () => void) => desktop?.subscribe(notify) ?? (() => {}), [desktop]);
  const directory = useSyncExternalStore(subscribe, () => desktop?.getSnapshot().localBot?.workspace_root);
  const [devices, setDevices] = useState<DeviceView[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(async (task?: DeviceUpdate) => {
    setBusy(true);
    setError('');
    try {
      if (task) await task(controller.api);
      const result = await accountApi.listDevices(controller.api);
      setDevices(result.devices);
    } catch (err) {
      setError(errorMessageForUi(err));
    } finally {
      setBusy(false);
    }
  }, [controller]);
  useEffect(() => { void refresh(); }, [refresh]);
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <p className="flex-1 text-sm text-muted-foreground">
          {zh
            ? '同事平时在云电脑上工作。这里的授权适用于所有同事访问已连接的本机目录。敏感操作仍需确认。关闭访问会清除已记住的操作。'
            : 'Teammates normally work on their cloud computers. This permission applies to every teammate accessing the connected local folder. Sensitive actions still need approval. Turning off access clears remembered actions.'}
        </p>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void refresh()}>
          <RefreshCw className="size-3" />{zh ? '刷新' : 'Refresh'}
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {desktop && (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h4 className="text-sm">{zh ? '本机可访问目录' : 'Accessible local folder'}</h4>
            <p title={directory} className="truncate font-mono text-xs text-muted-foreground">{directory || (zh ? '尚未选择' : 'Not selected')}</p>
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
            <FolderOpen className="size-3" />{zh ? '选择目录' : 'Choose folder'}
          </Button>
        </div>
      )}
      {devices?.length === 0 && <p className="py-6 text-center text-sm">{zh ? '尚未登记电脑。请先在桌面端选择本机工作目录。' : 'No computers registered yet. Choose a local working folder in the desktop app first.'}</p>}
      {devices?.map(d => <DesktopCard key={d.runner_id + ':' + d.name} device={d} update={refresh} busy={busy} />)}
    </div>
  );
}
