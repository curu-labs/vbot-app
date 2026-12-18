import { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { Input } from '@vbot/ui/components/input';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import { memoryApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
import type { components } from '../api/types.ts';
import { ConfirmAction } from './ConfirmAction';

type UserFact = components['schemas']['UserFact'];

/** 共享画像：账号下的键值对（如时区、主仓库），所有同事每轮都会读到，同事自己只读。 */
export function SharedProfileSection({ controller, onError }: {
  controller: CloudBotBridgeController;
  onError: (msg: string | null) => void;
}) {
  const zh = useI18n().language.startsWith('zh');
  const [facts, setFacts] = useState<UserFact[]>([]);
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<UserFact | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await memoryApi.listUserFacts(controller.api);
      setFacts(res.facts ?? []);
    } catch (e) {
      onError(errorMessageForUi(e));
    }
  }, [controller, onError]);

  useEffect(() => { void load(); }, [load]);

  // 空值 = 删除，和后端约定一致
  const save = async (k: string, v: string) => {
    setBusy(true);
    onError(null);
    try {
      await memoryApi.setUserFact(controller.api, k, v);
      await load();
      return true;
    } catch (e) {
      onError(errorMessageForUi(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!key.trim() || !value.trim()) return;
    if (await save(key.trim(), value.trim())) { setKey(''); setValue(''); }
  };

  return (
    <section className="flex flex-col gap-2 border-t border-border/60 pt-4 text-base" aria-labelledby="shared-profile-title">
      <div>
        <h3 id="shared-profile-title" className="m-0 text-base font-semibold">
          {zh ? '共享画像' : 'Shared profile'} <span className="font-normal tabular-nums text-muted-foreground">{facts.length}</span>
        </h3>
        <p className="mt-0.5 mb-0 text-sm text-muted-foreground">
          {zh ? '固定不变的信息，如时区、主仓库。每位同事每轮都会读到，只有你能修改。' : 'Fixed facts such as your time zone or main repo. Every teammate reads them each turn; only you can edit.'}
        </p>
      </div>
      <form onSubmit={(e) => void submit(e)} className="grid grid-cols-[1fr_1.3fr_auto] gap-1.5">
        <Input aria-label={zh ? '画像键' : 'Profile key'} value={key} onChange={(e) => setKey(e.target.value)}
          placeholder={zh ? '键（如 timezone）' : 'Key (e.g. timezone)'} autoComplete="off" spellCheck={false} className="font-mono" />
        <Input aria-label={zh ? '画像值' : 'Profile value'} value={value} onChange={(e) => setValue(e.target.value)}
          placeholder={zh ? '值（如 Asia/Shanghai）' : 'Value (e.g. Asia/Shanghai)'} autoComplete="off" />
        <Button type="submit" variant="secondary" disabled={busy || !key.trim() || !value.trim()}>{zh ? '保存' : 'Save'}</Button>
      </form>
      {facts.length === 0 ? (
        <p className="m-0 rounded-lg border border-dashed border-border p-3 text-center text-sm text-muted-foreground">
          {zh ? '还没有共享画像。填写上方的键和值后保存。' : 'No shared profile yet. Enter a key and value above, then save.'}
        </p>
      ) : (
        <ul className="m-0 list-none divide-y divide-border/60 p-0">
          {facts.map((f) => (
            <li key={f.key} className="flex items-center justify-between gap-2 py-1.5">
              <div className="min-w-0 truncate">
                <span className="font-mono font-semibold text-foreground">{f.key}</span>
                <span className="mx-1.5 text-muted-foreground">=</span>
                <span className="text-muted-foreground">{f.value}</span>
              </div>
              <Button type="button" variant="ghost" size="icon-xs" disabled={busy}
                aria-label={`${zh ? '删除' : 'Delete'} ${f.key}`} title={zh ? '删除' : 'Delete'} onClick={() => setRemoving(f)}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {removing && (
        <ConfirmAction
          title={zh ? '删除共享信息？' : 'Remove shared information?'}
          description={zh ? `所有同事都将失去「${removing.key}」这条共享信息。` : `All teammates will lose access to “${removing.key}”.`}
          confirmLabel={zh ? '删除' : 'Delete'}
          onClose={() => setRemoving(null)}
          onConfirm={() => { const k = removing.key; setRemoving(null); void save(k, ''); }}
        />
      )}
    </section>
  );
}
