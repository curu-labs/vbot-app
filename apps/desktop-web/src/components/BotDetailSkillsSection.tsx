import { useCallback, useEffect, useState } from 'react';
import { ChevronRight, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { ConfirmAction } from './ConfirmAction';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { Alert, AlertDescription } from '@vbot/ui/components/alert';
import { Button } from '@vbot/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@vbot/ui/components/dialog';
import { Field, FieldDescription, FieldLabel } from '@vbot/ui/components/field';
import { Input } from '@vbot/ui/components/input';
import { MarkdownContent } from '@vbot/ui/components/MarkdownContent';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import type { BotSkillItem, BotSummary } from '../botClient.ts';

interface BotDetailSkillsSectionProps {
  bot?: BotSummary;
  controller: CloudBotBridgeController;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

/** 一行技能：名称 + 说明，点击打开完整预览；actions 只有自己的技能才有。 */
function SkillRow({
  skill,
  onOpen,
  actions,
}: {
  skill: BotSkillItem;
  onOpen: () => void;
  actions?: React.ReactNode;
}) {
  const zh = useI18n().language.startsWith('zh');
  return (
    <li className="py-2.5">
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={onOpen}
          title={zh ? '查看完整内容' : 'View full content'}
          className="-mx-1 min-w-0 flex-1 cursor-pointer rounded-lg border-0 bg-transparent px-1 py-0.5 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex items-center gap-1.5">
            <span className="min-w-0 truncate font-mono text-base font-medium text-foreground">{skill.name}</span>
            {skill.used_by_bot && (
              <span className="shrink-0 rounded bg-primary/10 px-1.5 text-sm text-primary">{zh ? '本岗位常用' : 'Used by this role'}</span>
            )}
          </span>
          <span className="mt-0.5 block line-clamp-2 text-sm leading-5 text-muted-foreground">{skill.description}</span>
        </button>
        {actions && <div className="flex shrink-0 items-center gap-0.5">{actions}</div>}
      </div>
    </li>
  );
}

export function BotDetailSkillsSection({
  bot,
  controller,
  onStatus,
  onError,
}: BotDetailSkillsSectionProps) {
  const zh = useI18n().language.startsWith('zh');
  const [deleting, setDeleting] = useState<BotSkillItem | null>(null);
  const [skills, setSkills] = useState<BotSkillItem[]>([]);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [body, setBody] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadSkills = useCallback(async () => {
    try {
      const res = await controller.callCloudRpc<{ skills: BotSkillItem[] }>('skills.list', {
        bot_id: bot?.bot_id,
        include_body: true,
      });
      setSkills(Array.isArray(res?.skills) ? res.skills : []);
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    }
  }, [bot?.bot_id, controller, onError]);

  useEffect(() => {
    void loadSkills();
  }, [loadSkills]);

  const userSkills = skills.filter((s) => s.scope === 'user');
  const publicSkills = skills.filter((s) => s.scope === 'public');
  const preview = skills.find((s) => s.skill_id === previewId);

  // 新建和编辑共用一个弹窗；编辑时带入原内容
  const openEditor = (sk?: BotSkillItem) => {
    setEditingId(sk?.skill_id ?? null);
    setName(sk?.name ?? '');
    setDescription(sk?.description ?? '');
    setBody(sk?.body ?? '');
    setFormErr(null);
    setEditorOpen(true);
  };

  const handleSaveSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !description.trim() || !body.trim()) {
      setFormErr(zh ? '名称、使用场景和正文都要填写。' : 'Name, when to use, and instructions are all required.');
      return;
    }
    setBusy(true);
    setFormErr(null);
    try {
      await controller.callCloudRpc('skills.save', {
        ...(editingId ? { skill_id: editingId } : {}),
        name: name.trim(),
        description: description.trim(),
        body: body.trim(),
      });
      onStatus(editingId
        ? (zh ? `已更新技能 ${name.trim()}` : `Skill ${name.trim()} updated`)
        : (zh ? `已新建技能 ${name.trim()}` : `Skill ${name.trim()} created`));
      setEditorOpen(false);
      await loadSkills();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async (sk: BotSkillItem) => {
    setBusy(true);
    onError(null);
    try {
      await controller.callCloudRpc('skills.undo', {
        skill_id: sk.skill_id,
        expect_sha256: sk.sha256,
      });
      onStatus(zh ? `已撤销对「${sk.name}」的最近一次修改` : `Undid the latest change to ${sk.name}`);
      await loadSkills();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (sk: BotSkillItem) => {
    setDeleting(null);
    setBusy(true);
    onError(null);
    try {
      await controller.callCloudRpc('skills.delete', { skill_id: sk.skill_id });
      onStatus(zh ? `已删除技能 ${sk.name}` : `Skill ${sk.name} deleted`);
      await loadSkills();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 text-base">
      {deleting && (
        <ConfirmAction
          title={zh ? '删除这项技能？' : 'Delete this skill?'}
          description={zh ? `删除后，使用「${deleting.name}」的同事将无法继续调用这项技能。` : `Teammates using ${deleting.name} will lose access to this skill.`}
          confirmLabel={zh ? '删除技能' : 'Delete skill'}
          onClose={() => setDeleting(null)}
          onConfirm={() => void handleDelete(deleting)}
        />
      )}

      <section className="flex flex-col gap-1.5" aria-label={zh ? '我的技能' : 'My skills'}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="m-0 text-base font-medium text-foreground">
            {zh ? '我的技能' : 'My skills'} <span className="font-normal tabular-nums text-muted-foreground">{userSkills.length}</span>
          </h3>
          <Button type="button" size="sm" variant="outline" onClick={() => openEditor()}>
            <Plus data-icon="inline-start" />
            {zh ? '新建技能' : 'New skill'}
          </Button>
        </div>

        {userSkills.length === 0 ? (
          <p className="m-0 rounded-lg border border-dashed border-border p-4 text-center text-base leading-5 text-muted-foreground">
            {zh
              ? '还没有自己的技能。把常做的事写成一份步骤说明，同事遇到类似场景就会照着做；也可以在对话里让同事把刚跑通的流程存成技能。'
              : 'No skills of your own yet. Write down a routine task as step-by-step instructions and teammates will follow them in similar situations. You can also ask a teammate in chat to save a workflow that just worked as a skill.'}
          </p>
        ) : (
          <ul className="m-0 list-none divide-y divide-border/60 p-0">
            {userSkills.map((sk) => (
              <SkillRow
                key={sk.skill_id}
                skill={sk}
                onOpen={() => setPreviewId(sk.skill_id)}
                actions={
                  <>
                    {sk.can_undo && (
                      <Button type="button" size="xs" variant="ghost" disabled={busy} onClick={() => void handleUndo(sk)}>
                        <RotateCcw data-icon="inline-start" />
                        {zh ? '撤销修改' : 'Undo change'}
                      </Button>
                    )}
                    <Button type="button" size="xs" variant="ghost" onClick={() => openEditor(sk)}>
                      {zh ? '编辑' : 'Edit'}
                    </Button>
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      disabled={busy}
                      aria-label={zh ? `删除技能 ${sk.name}` : `Delete skill ${sk.name}`}
                      onClick={() => setDeleting(sk)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 />
                    </Button>
                  </>
                }
              />
            ))}
          </ul>
        )}
      </section>

      {publicSkills.length > 0 && (
        <details className="group border-t border-border/60 pt-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-base font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <span>
              {zh ? '平台内置技能' : 'Built-in skills'} <span className="font-normal tabular-nums text-muted-foreground">{publicSkills.length}</span>
            </span>
            <ChevronRight className="size-3.5 text-muted-foreground transition-transform motion-reduce:transition-none group-open:rotate-90" />
          </summary>
          <ul className="m-0 mt-1 list-none divide-y divide-border/60 p-0">
            {publicSkills.map((sk) => (
              <SkillRow key={sk.skill_id} skill={sk} onOpen={() => setPreviewId(sk.skill_id)} />
            ))}
          </ul>
        </details>
      )}

      <Dialog open={!!preview} onOpenChange={(o) => { if (!o) setPreviewId(null); }}>
        {/* 固定高度的内容框，正文再长也只在框内滚动 */}
        <DialogContent className="max-h-[88vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-[clamp(36rem,60vw,60rem)]">
          <DialogHeader className="pr-8">
            <DialogTitle className="font-mono">{preview?.name}</DialogTitle>
            <DialogDescription>{preview?.description}</DialogDescription>
          </DialogHeader>
          <div className="h-[56vh] min-h-0 overflow-y-auto rounded-lg border border-border/60 bg-muted/20 px-3 py-2">
            {preview?.body ? (
              <MarkdownContent content={preview.body} className="text-base" />
            ) : (
              <p className="m-0 text-base text-muted-foreground">{zh ? '这项技能没有正文。' : 'This skill has no content.'}</p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPreviewId(null)}>
              {zh ? '关闭' : 'Close'}
            </Button>
            {preview?.scope === 'user' && (
              <Button
                type="button"
                onClick={() => {
                  openEditor(preview);
                  setPreviewId(null);
                }}
              >
                {zh ? '编辑' : 'Edit'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-h-[88vh] sm:max-w-[clamp(36rem,60vw,60rem)]">
          <DialogHeader className="pr-8">
            <DialogTitle>{editingId ? (zh ? '编辑技能' : 'Edit skill') : (zh ? '新建技能' : 'New skill')}</DialogTitle>
            <DialogDescription>
              {zh ? '技能是一份写给同事的步骤说明，遇到对应场景时会按它办。不要写入密码或 token。' : 'A skill is a set of instructions for teammates, followed when the matching situation comes up. Do not include passwords or tokens.'}
            </DialogDescription>
          </DialogHeader>
          <form id="bot-skill-form" onSubmit={(e) => void handleSaveSkill(e)} className="space-y-3">
            {formErr && (
              <Alert variant="destructive">
                <AlertDescription className="[overflow-wrap:anywhere]">{formErr}</AlertDescription>
              </Alert>
            )}
            <Field>
              <FieldLabel htmlFor="skill-name">{zh ? '名称' : 'Name'}</FieldLabel>
              <Input
                id="skill-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="weekly-report"
                autoComplete="off"
                spellCheck={false}
                className="font-mono"
              />
              <FieldDescription className="text-sm">{zh ? '小写字母和连字符，同事靠它来调用。' : 'Lowercase letters and hyphens; teammates use it to call the skill.'}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="skill-desc">{zh ? '什么时候用' : 'When to use'}</FieldLabel>
              <Input
                id="skill-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={zh ? '例如：每周五整理本周进展并发给团队' : 'e.g. Every Friday, summarize the week\'s progress and send it to the team'}
                autoComplete="off"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="skill-body">{zh ? '步骤说明' : 'Instructions'}</FieldLabel>
              <textarea
                id="skill-body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={10}
                placeholder={zh ? '用 Markdown 写下具体步骤、注意事项和产出格式' : 'Write the steps, notes and output format in Markdown'}
                className="w-full min-w-0 resize-y rounded-lg border border-input bg-transparent px-2.5 py-2 text-base leading-5 transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
              />
            </Field>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setEditorOpen(false)}>
              {zh ? '取消' : 'Cancel'}
            </Button>
            <Button type="submit" form="bot-skill-form" disabled={busy}>
              {busy ? (zh ? '保存中…' : 'Saving…') : (zh ? '保存' : 'Save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
