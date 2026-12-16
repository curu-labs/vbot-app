/** 刚刚 / 5 分钟前 / 昨天 …；超过一个月显示日期。 */
export function ago(ms: number, zh: boolean): string {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return zh ? '刚刚' : 'just now';
  const f = new Intl.RelativeTimeFormat(zh ? 'zh-CN' : 'en', { numeric: 'auto' });
  const m = Math.round(s / 60);
  if (m < 60) return f.format(-m, 'minute');
  const h = Math.round(m / 60);
  if (h < 24) return f.format(-h, 'hour');
  const d = Math.round(h / 24);
  return d < 30 ? f.format(-d, 'day') : new Date(ms).toLocaleDateString(zh ? 'zh-CN' : 'en');
}
