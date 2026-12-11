import type { QuestionOption, ToolCall, UserQuestion } from '../types';

export interface NormalizedQuestionOption {
    label: string;
    value: string;
    description?: string;
}

export interface NormalizedQuestion {
    question: string;
    header?: string;
    multiSelect: boolean;
    options: NormalizedQuestionOption[];
    /**
     * 'date'：题干问的是日期。无选项时只给日期选择器；带选项（如「本周五」「暂不设置」）时
     * 保留选项，并用日期选择器取代「其他」自定义输入。答案为选项原文或 YYYY-MM-DD。
     */
    inputType?: 'date';
}

// shortcut: 只看题干关键词，agent 的工具 schema 没有题型字段；出现误判或漏判时，
// 应在 agent-core 的 AskUserQuestion schema 里加显式题型再改读该字段。
const DATE_QUESTION_RE = /日期|截止|到期|\bdeadline\b|\bdate\b/i;

function detectInputType(text: string, header: string | undefined): 'date' | undefined {
    return DATE_QUESTION_RE.test(`${text} ${header ?? ''}`) ? 'date' : undefined;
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

export function normalizeQuestionOption(option: string | QuestionOption): NormalizedQuestionOption {
    if (typeof option === 'string') {
        return { label: option, value: option };
    }

    return {
        label: option.label,
        value: option.value ?? option.label,
        description: option.description,
    };
}

export function normalizeQuestion(question: UserQuestion): NormalizedQuestion | null {
    const text = question.question.trim();
    if (!text) return null;
    const options = Array.isArray(question.options)
        ? question.options.map(normalizeQuestionOption).filter((option) => option.label.trim())
        : [];

    return {
        question: text,
        header: question.header,
        multiSelect: question.multiSelect === true,
        options,
        inputType: detectInputType(text, question.header),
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
    const rawOptions = source?.questionOptions;
    const options = Array.isArray(rawOptions)
        ? rawOptions.map(normalizeQuestionOption).filter((option) => option.label.trim())
        : [];

    return [{
        question: fallbackQuestion,
        multiSelect: false,
        options,
        inputType: detectInputType(fallbackQuestion, undefined),
    }];
}

export function getNormalizedQuestions(toolCall: ToolCall): NormalizedQuestion[] {
    return normalizeQuestionSource(toolCall.confirmationData);
}

/**
 * A single free-text question is answered in the composer's answer strip.
 * Multiple questions, questions with options, and date questions (which need
 * the picker) use the question card.
 */
export function isComposerAnsweredQuestionSet(questions: NormalizedQuestion[]): boolean {
    // 多道自由文本题复用问题卡逐题采集，避免 Composer 仅提交首题的一段文本。
    return questions.length === 1 && questions[0].options.length === 0 && !questions[0].inputType;
}

export function shouldAnswerQuestionInComposer(toolCall: ToolCall): boolean {
    if (toolCall.confirmationType !== 'user_question') return false;
    return isComposerAnsweredQuestionSet(getNormalizedQuestions(toolCall));
}
