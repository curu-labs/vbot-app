import { Check } from 'lucide-react';
import { Button } from '@vbot/ui/components/button';
import { DatePicker } from '@vbot/ui/components/DatePicker';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { cn } from '@vbot/ui/lib/utils';
import {
  encodeQuestionAnswer, formatIsoDate, normalizeQuestionSource, splitIsoDateTime, type NormalizedQuestion,
} from '@vbot/ui/utils/questionUtils';
import { questionSpecToUserQuestion, questionsOf } from '../chat/c2Chat.ts';
import { missingRequiredAnswer } from '../chat/pendingActions.ts';
import type { PendingInboxItem } from '../botClient.ts';

export type AnswerDrafts = Map<string, { picked: string[]; custom: string }>;

function encodeAnswers(questions: NormalizedQuestion[], drafts: AnswerDrafts): Record<string, string> {
  const answers = new Map<string, string>();
  for (const q of questions) {
    const draft = drafts.get(q.key);
    if (!draft) continue;
    const value = encodeQuestionAnswer(q, draft.picked, draft.custom);
    if (value) answers.set(q.key, value);
  }
  return Object.fromEntries(answers);
}

const inputStyle = 'min-w-0 rounded-lg border border-input bg-background p-2 text-base focus-visible:outline-1 focus-visible:outline-ring';

export function InboxQuestions({ item, drafts, update, onAnswer, onJump }: {
  item: PendingInboxItem;
  drafts: AnswerDrafts;
  update: (drafts: AnswerDrafts) => void;
  onAnswer: (answers: Record<string, string>) => void;
  onJump: () => void;
}) {
  const zh = useI18n().language.startsWith('zh');
  const questions = normalizeQuestionSource({ questions: questionsOf(item).map(questionSpecToUserQuestion) });
  if (!questions.length) {
    return <Button variant="outline" onClick={onJump}>{zh ? '去对话中回答' : 'Answer in chat'}</Button>;
  }

  const answers = encodeAnswers(questions, drafts);
  const canSkip = !questions.some(q => q.required);
  const single = questions.length === 1;
  const submitButton = !single || questions[0].inputType !== 'single_select' || questions[0].allowOther;
  return (
    <div data-slot="inbox-questions" className="space-y-3">
      {questions.map(q => {
        const { picked, custom } = drafts.get(q.key) ?? { picked: [], custom: '' };
        const apply = (values: string[], value: string, quick = false) => {
          const next = new Map(drafts).set(q.key, { picked: values, custom: value });
          update(next);
          if (quick && single) onAnswer(encodeAnswers(questions, next));
        };
        const choose = (value: string) => {
          if (!q.multiSelect) return apply([value], '', true);
          apply(picked.includes(value) ? picked.filter(v => v !== value) : [...picked, value], custom);
        };
        const isDate = q.inputType === 'date';
        const withTime = q.inputType === 'datetime';
        const { date, time } = splitIsoDateTime(custom);
        return (
          <fieldset key={q.key} className="m-0 min-w-0 space-y-2 border-0 p-0">
            <legend className="mb-2 p-0 text-base wrap-anywhere">
              {q.question}
              {q.required && <span className="ml-1.5 text-sm text-muted-foreground">{zh ? '必答' : 'Required'}</span>}
              {q.multiSelect && <span className="ml-1.5 text-sm text-muted-foreground">{zh ? '可多选' : 'Choose several'}</span>}
            </legend>
            {q.options.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {q.options.map((opt, i) => {
                  const selected = picked.includes(opt.value);
                  return (
                    <Button
                      key={i} variant="outline" aria-pressed={selected}
                      className={cn('h-auto min-h-8 max-w-full justify-start py-1.5 text-left text-sm font-normal whitespace-normal',
                        selected && 'border-primary bg-primary/10 text-link')}
                      onClick={() => choose(opt.value)}
                    >
                      {selected && <Check />}
                      <span className="min-w-0 wrap-anywhere">
                        {opt.label}
                        {opt.recommended && <span className="ml-1 text-link">{zh ? '推荐' : 'Recommended'}</span>}
                        {opt.description && <span className="block font-normal text-muted-foreground">{opt.description}</span>}
                      </span>
                    </Button>
                  );
                })}
              </div>
            )}
            {(isDate || withTime) && (
              <div className="flex flex-wrap items-center gap-2">
                {isDate && q.options.length === 0 && [zh ? '今天' : 'Today', zh ? '明天' : 'Tomorrow'].map((day, i) => (
                  <Button key={day} variant="outline" onClick={() => {
                    const local = new Date();
                    local.setDate(local.getDate() + i);
                    apply([], formatIsoDate(local), true);
                  }}>{day}</Button>
                ))}
                <DatePicker
                  value={date}
                  placeholder={q.placeholder || (zh ? '选择日期' : 'Choose date')}
                  aria-label={q.question}
                  className="h-8 w-fit min-w-32 rounded-lg text-sm"
                  onChange={next => apply([], withTime ? next + 'T' + time : next)}
                />
                {withTime && (
                  <input
                    type="time" aria-label={zh ? '选择时间' : 'Choose time'} value={time}
                    onChange={e => apply([], date + 'T' + e.target.value)} className={cn(inputStyle, 'h-8')}
                  />
                )}
              </div>
            )}
            {(q.inputType === 'text' || q.allowOther) && (
              <textarea
                aria-label={q.question}
                placeholder={q.placeholder || (zh ? '填写回答' : 'Your answer')}
                value={custom} rows={2}
                onChange={e => apply(q.multiSelect ? picked : [], e.target.value)}
                className={cn(inputStyle, 'block w-full')}
              />
            )}
          </fieldset>
        );
      })}
      {(canSkip || submitButton) && (
        <div className="flex flex-wrap justify-end gap-2">
          {canSkip && <Button variant="ghost" className="mr-auto" onClick={() => onAnswer({})}>{zh ? '跳过' : 'Skip'}</Button>}
          {submitButton && (
            <Button disabled={!Object.keys(answers).length || missingRequiredAnswer(item, answers)} onClick={() => onAnswer(answers)}>
              {zh ? '确认回复' : 'Reply'}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
