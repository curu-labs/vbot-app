/**
 * 用户消息卡（主消息流）。
 * 悬停/键盘聚焦显示编辑入口；点击后原位置内联编辑（textarea + 保存/取消）；
 * 保存前强制确认：选择回退范围（代码+对话 / 仅对话 / 仅代码，对齐 CLI rewind），
 * 展示被移除的后续消息数量、上下文回退提示与文件检查点 diff 统计。
 * 仅用户消息可编辑；会话运行中或存在待审 Diff 时禁用。
 */
import { memo } from 'react';
import { useUIHost } from '../../context/UIHostContext';
import type { ChatMessage } from '../../types';
import { useStore } from '../../store/useStore';
import { autosizeTextarea, useUserMessageEdit } from '../../hooks/useUserMessageEdit';
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '../../components/dialog';
import useCopy from '../../hooks/useCopy';
import { Button } from '../../components/button';
import AttachmentList from '../AttachmentList';
import { Message, MessageContent } from '../../components/message';
import { Bubble, BubbleContent } from '../../components/bubble';
import { Check, CopyIcon, Pencil, RotateCcw } from 'lucide-react';
import { cn } from 'cn';

/** 元信息行里的操作按钮：与 Bot 消息头部的复制按钮同一视觉语言（无边框、悬停淡底）。 */
const metaActionClass =
  'inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border-none bg-transparent px-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40';

interface UserMessageProps {
  msg: ChatMessage;
  sessionId: string;
  renderOwnAttachments?: boolean;
}

function UserMessageImpl({ msg, sessionId, renderOwnAttachments = true }: UserMessageProps) {
  const {
    t,
    language,
    busy,
    canEdit,
    showInlineEditor,
    draft,
    editSubmitting,
    canSubmitDraft,
    confirmOpen,
    rewindMode,
    setRewindMode,
    removedCount,
    preview,
    canRestoreCode,
    codeMode,
    modeOptions,
    previewText,
    disabledReason,
    showRetry,
    timestamp,
    textareaRef,
    editButtonRef,
    saveButtonRef,
    beginInlineEdit,
    openConfirm,
    openCheckpointRestore,
    closeConfirm,
    confirmSave,
    cancelEdit,
  } = useUserMessageEdit(msg, sessionId);
  const { residentSession } = useUIHost();
  const { copied, copyToClipboard } = useCopy();

  return (
    <Message
      align="end"
      data-slot="user-message"
      data-editing={showInlineEditor ? 'true' : undefined}
      data-testid={showInlineEditor ? 'user-message-editing' : 'user-message'}
      className="group/user-msg mt-3 mb-2.5 flex-col text-base data-[align=end]:flex-col"
    >
      {showInlineEditor ? (
        <div
          data-slot="user-edit-card"
          className="overflow-hidden rounded-3xl border border-border bg-secondary shadow-card transition-[border-color,box-shadow] duration-180 focus-within:border-primary focus-within:shadow-focus"
        >
          <div
            data-slot="user-edit-title"
            className="flex items-center gap-1.5 px-[11px] pt-2 text-xs font-semibold text-primary select-none [&_svg]:size-[11px]"
          >
            <Pencil size={11} />
            <span>{t('V2.Edit.ConfirmTitle')}</span>
          </div>
          <textarea
            ref={textareaRef}
            data-slot="user-edit-textarea"
            className="block max-h-[320px] min-h-[52px] w-full resize-none overflow-y-auto border-none bg-transparent px-[11px] pt-1.5 pb-2.5 font-sans text-base leading-[1.55] text-foreground outline-none placeholder:text-muted-foreground"
            value={draft}
            rows={Math.min(10, Math.max(2, draft.split('\n').length))}
            aria-label={t('V2.Edit.Edit')}
            disabled={editSubmitting}
            onChange={(e) => {
              useStore.getState().updateEditDraft(e.target.value);
              autosizeTextarea(e.currentTarget);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                if (!editSubmitting) cancelEdit();
              } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                openConfirm(canSubmitDraft ? 'conversation' : 'code');
              }
            }}
          />
          <div
            data-slot="user-edit-toolbar"
            className="flex min-h-[38px] items-center gap-2 border-t border-border bg-background py-[5px] pr-[7px] pl-[11px]"
          >
            <div
              data-slot="user-edit-hint"
              className="min-w-0 flex-1 truncate font-mono text-xs leading-[1.4] text-muted-foreground select-none"
            >
              {t('V2.Edit.EditingHint')}
            </div>
            <div data-slot="user-edit-actions" className="flex shrink-0 gap-1">
              <button
                type="button"
                data-slot="user-edit-cancel"
                className="flex min-h-[26px] cursor-pointer items-center justify-center rounded-xl border border-transparent bg-muted px-2.5 py-1 text-xs font-medium text-foreground hover:border-border hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
                disabled={editSubmitting}
                onClick={cancelEdit}
              >
                {t('V2.Edit.Cancel')}
              </button>
              {canRestoreCode && (
                <button
                  type="button"
                  data-slot="user-edit-rewind-code"
                  className="flex min-h-[26px] cursor-pointer items-center justify-center rounded-xl border border-transparent bg-transparent px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={editSubmitting}
                  onClick={() => openConfirm('code')}
                >
                  {t('V2.Edit.RewindCode')}
                </button>
              )}
              <button
                ref={saveButtonRef}
                type="button"
                data-slot="user-edit-save"
                className="flex min-h-[26px] cursor-pointer items-center justify-center rounded-xl border border-transparent bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:enabled:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:cursor-not-allowed disabled:bg-accent disabled:text-muted-foreground disabled:opacity-70"
                disabled={!canSubmitDraft}
                onClick={() => openConfirm('conversation')}
              >
                {editSubmitting ? '…' : t('V2.Edit.Save')}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <MessageContent className="gap-0">
          {(msg.content || !msg.attachments?.length) && <Bubble variant="muted" align="end" className="max-w-[95%]">
            <BubbleContent className="rounded-2xl border-border px-3.5 text-base wrap-anywhere">
              {msg.content}
            </BubbleContent>
          </Bubble>}
          {(timestamp || msg.content) && (
            // 元信息行：占位在气泡正下方（不再绝对定位悬挂在气泡边缘），预留固定高度，
            // 悬停/键盘聚焦时淡入，不引起布局抖动，也不会被滚动容器裁剪或与相邻消息重叠。
            <div
              data-slot="user-message-meta"
              className="mt-0.5 flex h-6 items-center justify-end gap-1 pr-0.5 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover/user-msg:opacity-100 group-focus-within/user-msg:opacity-100 pointer-coarse:opacity-100"
            >
              {timestamp && (
                <time
                  data-slot="user-message-time"
                  className="mr-0.5 font-mono text-xs whitespace-nowrap tabular-nums"
                  dateTime={msg.timestamp}
                  title={new Date(msg.timestamp!).toLocaleString(language)}
                >
                  {timestamp}
                </time>
              )}
              <div data-slot="user-message-actions" className="flex items-center gap-0.5 [&_svg]:size-3.5 [&_svg]:stroke-[1.6]">
                {!residentSession && <>
                  <button
                    ref={editButtonRef}
                    data-slot="message-action"
                    className={metaActionClass}
                    aria-label={t('V2.Edit.Edit')}
                    title={disabledReason ?? t('V2.Edit.Edit')}
                    disabled={!canEdit}
                    onClick={beginInlineEdit}
                  >
                    <Pencil aria-hidden="true" />
                    {t('V2.Edit.Edit')}
                  </button>
                  <button
                    type="button"
                    data-slot="checkpoint-restore-btn"
                    data-testid="restore-checkpoint-btn"
                    className={metaActionClass}
                    aria-label={t('V2.Edit.RestoreCheckpoint')}
                    title={disabledReason ?? t('V2.Edit.RestoreCheckpoint')}
                    disabled={!canEdit}
                    onClick={openCheckpointRestore}
                  >
                    <RotateCcw />
                    {t('V2.Edit.RestoreCheckpoint')}
                  </button>
                </>}
                {msg.content && (
                  <button
                    type="button"
                    data-slot="message-action"
                    className={cn(metaActionClass, 'w-6 justify-center px-0')}
                    aria-label={copied ? t('Agent.MessageCopied') : t('Agent.CopyMessage')}
                    title={copied ? t('Agent.MessageCopied') : t('Agent.CopyMessage')}
                    onClick={() => copyToClipboard(msg.content)}
                  >
                    {copied ? <Check aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
                  </button>
                )}
              </div>
            </div>
          )}
          {renderOwnAttachments && <AttachmentList
            className="mt-1.5 ml-auto w-fit max-w-[88%]"
            items={msg.attachments?.map((attachment, idx) => ({
              id: `${attachment.name}-${idx}`,
              ...attachment
            }))}
          />}
          {msg.editStatus && (
            <span
              data-slot="user-edited-tag"
              className="mt-1.5 ml-auto inline-flex cursor-pointer items-center rounded-full border border-border bg-accent px-[7px] py-px font-mono text-xs tracking-[0.04em] text-muted-foreground hover:border-muted-foreground hover:text-foreground"
            >
              {msg.editStatus === 'files_rewound'
                ? t('V2.Edit.FilesRewoundTag')
                : msg.filesRewound ? t('V2.Edit.EditedFilesRewound') : t('V2.Edit.EditedTag')}
            </span>
          )}
          {showRetry && (
            <div
              data-slot="user-edit-retry"
              className="mt-1.5 ml-auto flex items-center gap-2 text-xs text-muted-foreground"
            >
              <span>{t('V2.Edit.RetryNote')}</span>
              <button
                data-slot="user-edit-retry-btn"
                className="flex cursor-pointer items-center rounded-xl border border-border bg-transparent px-2 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
                disabled={editSubmitting || busy}
                onClick={() => useStore.getState().retryLastEdit()}
              >
                {t('V2.Edit.Retry')}
              </button>
            </div>
          )}
        </MessageContent>
      )}

      <Dialog open={confirmOpen} onOpenChange={(open) => { if (!open) closeConfirm(); }}>
        <DialogContent
          data-slot="edit-confirm-dialog"
          className="w-[90%] max-w-[420px] rounded-3xl border border-border bg-secondary px-[18px] py-4 shadow-pop"
          showCloseButton={false}
        >
          <DialogTitle data-slot="edit-confirm-title" className="mb-2.5 text-base font-semibold">
            {t('V2.Edit.ConfirmTitle')}
          </DialogTitle>
          <div
            data-slot="edit-mode-seg"
            className="mb-2.5 flex gap-0.5 rounded-xl border border-border bg-muted p-0.5"
            role="radiogroup"
            aria-label={t('V2.Edit.ModeLabel')}
          >
            {modeOptions.map((opt) => (
              <button
                key={opt.mode}
                type="button"
                role="radio"
                data-slot="edit-mode-option"
                className="flex-1 cursor-pointer rounded-xl border-0 bg-transparent px-2 py-1 text-xs text-secondary-foreground hover:enabled:bg-accent aria-checked:bg-secondary aria-checked:font-semibold aria-checked:text-foreground disabled:cursor-default disabled:opacity-45"
                aria-checked={rewindMode === opt.mode}
                disabled={opt.disabled}
                onClick={() => setRewindMode(opt.mode)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div
            data-slot="edit-confirm-stats"
            data-testid="rewind-preview"
            className="mb-2.5 flex items-baseline gap-2 text-xs text-muted-foreground"
          >
            {previewText ?? (
              <>
                <span>{t('V2.Edit.PreviewFiles', { 0: String(preview!.filesChanged.length) })}</span>
                <span data-slot="edit-confirm-insertions" className="font-mono text-success">
                  +{preview!.insertions}
                </span>
                <span data-slot="edit-confirm-deletions" className="font-mono text-destructive">
                  −{preview!.deletions}
                </span>
              </>
            )}
          </div>
          <ul
            data-slot="edit-confirm-list"
            className="m-0 grid list-disc gap-1.5 pl-[18px] text-sm text-secondary-foreground"
          >
            {rewindMode !== 'code' && (
              <li><strong>{t('V2.Edit.ConfirmRemoved', { 0: String(removedCount) })}</strong></li>
            )}
            <li>{rewindMode === 'code' ? t('V2.Edit.ConfirmCodeContext') : t('V2.Edit.ConfirmContext')}</li>
            {codeMode
              ? <li data-slot="edit-confirm-warn" className="text-primary">{t('V2.Edit.ConfirmFilesRestore')}</li>
              : <li>{t('V2.Edit.ConfirmFilesKept')}</li>}
          </ul>
          <DialogFooter>
            <Button
              variant='outline'
              onClick={closeConfirm}
            >
              {t('V2.Edit.Cancel')}
            </Button>
            <Button
              onClick={confirmSave}
              disabled={codeMode && !canRestoreCode}
            >
              {rewindMode === 'code' ? t('V2.Edit.ConfirmSubmitCode') : t('V2.Edit.ConfirmSubmit')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Message>
  );
}
/** 流式 flush 不替换用户消息对象：memo 让历史用户行跳过重渲染 */
export const UserMessage = memo(UserMessageImpl);
