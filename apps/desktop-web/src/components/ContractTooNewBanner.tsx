import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';

/**
 * 服务端回滚等场景：客户端契约版本高于服务端 max_client_contract。
 * 不阻止使用，只给一条可关闭的提示；服务端恢复（下次协商不再是 client_too_new）后自动消失。
 */
export function ContractTooNewBanner({ maxClient }: { maxClient: string | null }) {
  const zh = useI18n().language.startsWith('zh');
  const [dismissed, setDismissed] = useState<string | null>(null);

  // 上限变化（或恢复后再次出现）时重新提示
  useEffect(() => {
    if (maxClient === null) setDismissed(null);
  }, [maxClient]);

  if (maxClient === null || dismissed === maxClient) return null;
  return (
    <div
      role="status"
      className="fixed left-1/2 top-2 z-50 flex max-w-[min(640px,92vw)] -translate-x-1/2 items-center gap-2 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-pop"
    >
      <span>
        {zh
          ? '服务端正在维护或版本回退，部分功能可能暂时不可用。'
          : 'The server is under maintenance or has been rolled back; some features may be temporarily unavailable.'}
      </span>
      <button
        type="button"
        aria-label={zh ? '关闭提示' : 'Dismiss'}
        className="inline-flex size-5 shrink-0 items-center justify-center rounded hover:bg-foreground/10"
        onClick={() => setDismissed(maxClient)}
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}
