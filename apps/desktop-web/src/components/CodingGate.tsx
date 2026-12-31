import { useState } from 'react';
import { useI18n } from '@vbot/ui/i18n/I18nProvider';
import { normalizeQuestionSource, type QuestionSource } from '@vbot/ui/utils/questionUtils';
import type { CloudBotBridgeController } from '../cloudBotBridge.ts';
import { coderApi } from '../api/domains/index.ts';
import { errorMessageForUi } from '../api/errors.ts';
import type { components } from '../api/types.ts';

type Gate = components['schemas']['RemoteTaskPendingGate'];

interface Props {
  taskId: string;
  controller: CloudBotBridgeController;
  refresh: () => Promise<void>;
}

const action = 'rounded-lg border border-border px-3 py-1.5 hover:bg-accent disabled:opacity-50';
const preview = 'max-h-60 overflow-auto rounded-lg bg-background p-2 text-xs whitespace-pre-wrap wrap-anywhere';

export function CodingGate({ taskId, controller, refresh }: Props) {
  const zh = useI18n().language === 'zh-CN';
  const [gate, setGate] = useState<Gate>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [questions, setQuestions] = useState<ReturnType<typeof normalizeQuestionSource>>([]);

  const inspect = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    setGate(undefined);
    try {
      const detail = await coderApi.getRemoteTask(controller.api, taskId);
      if (detail.task.task_id !== taskId) throw new Error(zh ? '任务编号不匹配' : 'Task ID mismatch');
      const current = detail.pending_gate;
      if (!current) {
        setNotice(zh ? '目前没有待处理项' : 'No action pending');
        await refresh();
        return;
      }
      if (!current.gate_id || !['approval', 'question'].includes(current.gate_kind)) {
        throw new Error(zh ? '无法在此处理，请在 Coder 中查看。' : 'Open this task in Coder.');
      }
      if (current.gate_kind === 'question') {
        const rows = normalizeQuestionSource(current.arguments as QuestionSource);
        if (!rows.length) throw new Error(zh ? '未收到问题内容' : 'Missing question');
        setQuestions(rows);
      }
      setGate(current);
    } catch (e) {
      setError(errorMessageForUi(e));
    } finally {
      setBusy(false);
    }
  };

  const respond = async (input: { decision: 'allow_once' | 'deny' } | { answers: Record<string, string> }) => {
    if (busy || !gate) return;
    setBusy(true);
    setError('');
    try {
      // task_id 由路径传递，body 原样透传给远程任务引擎。
      await coderApi.approveRemoteTask(controller.api, taskId, { gate_id: gate.gate_id, ...input });
      setNotice(zh ? '已提交' : 'Submitted');
    } catch (e) {
      setError(errorMessageForUi(e));
    } finally {
      // Even a failed response can mean the gate advanced on another device.
      setGate(undefined);
      setBusy(false);
      await refresh();
    }
  };

  return (
    <div className="w-full min-w-0 space-y-2 text-xs wrap-anywhere">
      <button type="button" className="font-medium text-primary hover:underline" disabled={busy}
        onClick={() => gate ? setGate(undefined) : void inspect()}>
        {gate ? (zh ? '收起' : 'Collapse') : (zh ? '处理编程任务' : 'Review coding task')}
      </button>
      {notice && <span role="status" className="ml-2 text-muted-foreground">{notice}</span>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {gate && (
        <section className="space-y-2 rounded-lg border border-border bg-muted/50 p-3">
          <div className="font-semibold">{gate.tool_name}</div>
          {gate.reason && <p>{gate.reason}</p>}
          {gate.tainted && <p className="text-warning">{zh ? '任务读取过外部内容，请核对操作。' : 'Check the action carefully. This task read external content.'}</p>}
          {gate.gate_kind === 'question' ? (
            <form className="space-y-3" onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const pairs = questions.map((q, i) => {
                const custom = String(data.get('text' + i) ?? '').trim();
                const picked = data.getAll('choice' + i).map(String);
                return [q.key, custom || (q.multiSelect ? (picked.length ? JSON.stringify(picked) : '') : picked[0])];
              });
              if (pairs.some((pair) => !pair[1])) {
                setError(zh ? '请回答每个问题。' : 'Answer each question.');
                return;
              }
              void respond({ answers: Object.fromEntries(pairs) });
            }}>
              {questions.map((q, i) => (
                <fieldset key={i} disabled={busy} className="min-w-0 space-y-1">
                  <legend className="mb-1 font-medium">{q.question}</legend>
                  {q.options.map((option, j) => (
                    <label key={j} className="flex items-start gap-2 py-1">
                      <input type={q.multiSelect ? 'checkbox' : 'radio'} name={'choice' + i} value={option.value} />
                      <span>{option.label}{option.description && ' · ' + option.description}</span>
                    </label>
                  ))}
                  <input name={'text' + i} className="w-full rounded border bg-background p-2" aria-label={q.question}
                    placeholder={zh ? '自填回答会替代所选选项' : 'Custom answer overrides selection'} />
                </fieldset>
              ))}
              <button className={action} disabled={busy}>{zh ? '提交回答' : 'Submit answers'}</button>
            </form>
          ) : (
            <>
              <pre className={preview}>{JSON.stringify(gate.arguments ?? {}, null, 2)}</pre>
              {gate.outbound_preview != null && (
                <pre className={preview}>{JSON.stringify(gate.outbound_preview, null, 2)}</pre>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} className={action}
                  onClick={() => void respond({ decision: 'deny' })}>{zh ? '拒绝' : 'Deny'}</button>
                <button type="button" disabled={busy} className={action + ' bg-primary text-primary-foreground hover:bg-primary/90'}
                  onClick={() => void respond({ decision: 'allow_once' })}>{zh ? '仅批准本次' : 'Allow once'}</button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
