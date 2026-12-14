import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@vbot/ui/components/alert-dialog';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';

interface ConfirmActionProps {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmAction({ title, description, confirmLabel, destructive = true, onConfirm, onClose }: ConfirmActionProps) {
  const zh = useI18n().language.startsWith('zh');
  return (
    <AlertDialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <AlertDialogContent className="max-h-[88dvh] overflow-y-auto [overflow-wrap:anywhere] shadow-[0_0_0_100vmax_#0005,0_20px_64px_#0007]">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-lg font-semibold">{title}</AlertDialogTitle>
          <AlertDialogDescription className="whitespace-pre-line text-base leading-relaxed">{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel type="button">{zh ? '取消' : 'Cancel'}</AlertDialogCancel>
          <AlertDialogAction type="button" variant={destructive ? 'destructive' : 'default'} onClick={onConfirm}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
