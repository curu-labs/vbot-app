import type { QuestionOption, ToolCall, UserQuestion } from '../types';

export interface NormalizedQuestionOption {
    label: string;
    value: string;
    description?: string;
    recommended?: boolean;
}

/** Answer widget of a question (C2 `QuestionSpec.input_type`). */
export type QuestionWidget = 'single_select' | 'multi_select' | 'text' | 'date' | 'datetime';

export interface NormalizedQuestion {
    /** Answer key: the question id when the asker gave one, else the question text. */
    key: string;
    question: string;
    header?: string;
    multiSelect: boolean;
    options: NormalizedQuestionOption[];
    /**
     * Widget to render. Taken from the question's explicit `inputType`; a question
     * without one is a select when it has options, else free text — the question
     * text is never inspected to guess a type.
     *
     * 'date' / 'datetime' with options keep the options as presets next to the picker.
     */
    inputType: QuestionWidget;
    /** A free-text "Other" row next to the options: only for questions without an explicit type. */
    allowOther: boolean;
    required: boolean;
    placeholder?: string;
}

/** 'YYYY-MM-DD' → 本地时区午夜的 Date；格式不对或日期不存在（2026-02-30、6 位年份）返回 undefined。 */
export function parseIsoDate(value: string): Date | undefined {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!m) return undefined;
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const date = new Date(y, mo - 1, d);
    // Date 会把 2026-02-30 悄悄进位成 3 月，回读比对才能识破。
    return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d ? date : undefined;
}

/** 用本地年月日拼接，不能用 toISOString（UTC 会让东八区的日期少一天）。 */
export function formatIsoDate(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const isIsoDate = (value: string): boolean => parseIsoDate(value) !== undefined;

/** 'HH:mm'（24 小时制）。 */
export function isIsoTime(value: string): boolean {
    const m = /^(\d{2}):(\d{2})$/.exec(value);
    return m !== null && Number(m[1]) < 24 && Number(m[2]) < 60;
}

/** 'YYYY-MM-DDTHH:mm'：本地时间，无秒、无时区（C2 datetime 题的答案格式）。 */
export function isIsoDateTime(value: string): boolean {
    const parts = value.split('T');
    return parts.length === 2 && isIsoDate(parts[0]) && isIsoTime(parts[1]);
}

/** Joins a picked date and time into 'YYYY-MM-DDTHH:mm'; '' until both are valid. */
export function joinIsoDateTime(date: string, time: string): string {
    return isIsoDate(date) && isIsoTime(time) ? `${date}T${time}` : '';
}

/** Splits 'YYYY-MM-DDTHH:mm' (or a partial draft) back into its date and time. */
export function splitIsoDateTime(value: string): { date: string; time: string } {
    const [date = '', time = ''] = value.split('T');
    return { date, time };
}

export function normalizeQuestionOption(option: string | QuestionOption): NormalizedQuestionOption {
    if (typeof option === 'string') {
        return { label: option, value: option };
    }

    return {
        label: option.label,
        value: option.value ?? option.label,
        description: option.description,
        ...(option.recommended ? { recommended: true } : {}),
    };
}

const WIDGETS: readonly QuestionWidget[] = ['single_select', 'multi_select', 'text', 'date', 'datetime'];

export function normalizeQuestion(question: UserQuestion): NormalizedQuestion | null {
    const text = question.question.trim();
    if (!text) return null;
    const options = Array.isArray(question.options)
        ? question.options.map(normalizeQuestionOption).filter((option) => option.label.trim())
        : [];
    const explicit = question.inputType && WIDGETS.includes(question.inputType) ? question.inputType : undefined;
    const inputType: QuestionWidget = explicit
        ?? (options.length === 0 ? 'text' : question.multiSelect === true ? 'multi_select' : 'single_select');

    return {
        key: question.id?.trim() || text,
        question: text,
        header: question.header,
        multiSelect: inputType === 'multi_select',
        // A text question has nothing to pick from.
        options: inputType === 'text' ? [] : options,
        inputType,
        allowOther: !explicit && options.length > 0,
        required: question.required === true,
        ...(question.placeholder ? { placeholder: question.placeholder } : {}),
    };
}

/**
 * The AskUserQuestion payload as it reaches the UI. Both `ToolCall.confirmationData`
 * and `PendingApproval` carry these fields, so the normalizer works on either.
 */
export interface QuestionSource {
    questions?: UserQuestion[];
    question?: string;
    questionOptions?: Array<string | QuestionOption>;
}

export function normalizeQuestionSource(source: QuestionSource | undefined): NormalizedQuestion[] {
    const structuredQuestions = source?.questions;
    if (Array.isArray(structuredQuestions) && structuredQuestions.length > 0) {
        return structuredQuestions.map(normalizeQuestion).filter((question): question is NormalizedQuestion => question !== null);
    }

    const fallbackQuestion = source?.question?.trim();
    if (!fallbackQuestion) return [];
    const single = normalizeQuestion({ question: fallbackQuestion, options: source?.questionOptions });
    return single ? [single] : [];
}

export function getNormalizedQuestions(toolCall: ToolCall): NormalizedQuestion[] {
    return normalizeQuestionSource(toolCall.confirmationData);
}

/**
 * The answer string of one question as C2 `question.respond` expects it:
 * single select → the option value; multi select → a JSON array string of the
 * values; text → the text; date → 'YYYY-MM-DD'; datetime → 'YYYY-MM-DDTHH:mm'.
 * `picked` are the chosen option values, `custom` the typed (or picked) free value.
 * Returns '' while the question is unanswered or the free value is malformed.
 */
export function encodeQuestionAnswer(question: NormalizedQuestion, picked: readonly string[], custom: string): string {
    const free = custom.trim();
    switch (question.inputType) {
        case 'multi_select': {
            const values = free ? [...picked, free] : [...picked];
            return values.length > 0 ? JSON.stringify(values) : '';
        }
        case 'single_select':
            return free || picked[0] || '';
        case 'text':
            return free;
        case 'date':
            return picked[0] || (isIsoDate(free) ? free : '');
        case 'datetime':
            return picked[0] || (isIsoDateTime(free) ? free : '');
    }
}

/** Human-readable form of an encoded answer (multi-select values shown by label). */
export function displayQuestionAnswer(question: NormalizedQuestion, encoded: string): string {
    const labelOf = (value: string) => question.options.find((o) => o.value === value)?.label ?? value;
    if (question.inputType !== 'multi_select' || !encoded) return encoded ? labelOf(encoded) : encoded;
    try {
        const values = JSON.parse(encoded) as unknown;
        return Array.isArray(values) ? values.map((v) => labelOf(String(v))).join(', ') : encoded;
    } catch {
        return encoded;
    }
}

/**
 * A single free-text question is answered in the composer's answer strip.
 * Multiple questions, questions with options, and date questions (which need
 * the picker) use the question card.
 */
export function isComposerAnsweredQuestionSet(questions: NormalizedQuestion[]): boolean {
    // 多道自由文本题复用问题卡逐题采集，避免 Composer 仅提交首题的一段文本。
    return questions.length === 1 && questions[0].inputType === 'text';
}

export function shouldAnswerQuestionInComposer(toolCall: ToolCall): boolean {
    if (toolCall.confirmationType !== 'user_question') return false;
    return isComposerAnsweredQuestionSet(getNormalizedQuestions(toolCall));
}
