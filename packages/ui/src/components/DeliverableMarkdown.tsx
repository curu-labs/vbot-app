import { Component, type ReactNode } from 'react';
import { Streamdown, type Components } from 'streamdown';

// A delivered document is read-only. Never resolve workspace links, fetch images,
// execute diagram renderers, or mount the chat's file and command actions.
const allowed = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'blockquote', 'strong', 'em', 'del', 'sup', 'sub',
  'ul', 'ol', 'li', 'hr', 'br', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'img', 'a', 'input',
];
const components: Components = {
  a: ({ children }) => <span className="underline decoration-dotted">{children}</span>,
  img: ({ alt }) => alt ? <span className="text-muted-foreground">[{alt}]</span> : null,
  input: ({ checked }) => <input type="checkbox" disabled checked={Boolean(checked)} />,
  pre: ({ children }) => <pre className="my-3 overflow-x-auto rounded-md bg-muted p-3 text-base">{children}</pre>,
  code: ({ children }) => <code className="rounded-sm bg-muted px-1 text-base">{children}</code>,
  table: ({ children }) => <div className="my-3 overflow-x-auto"><table>{children}</table></div>,
};

class DocumentBoundary extends Component<{ text: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <pre className="whitespace-pre-wrap wrap-anywhere">{this.props.text}</pre>
      : this.props.children;
  }
}

export function DeliverableMarkdown({ text }: { text: string }) {
  return (
    <DocumentBoundary text={text}>
      <Streamdown
        mode="static"
        className="vc-markdown text-[length:calc(14px*var(--vc-font-scale,1))]! leading-[1.75]! wrap-anywhere [&_h1]:text-[length:calc(22px*var(--vc-font-scale,1))]! [&_h1]:mb-3 [&_h2]:mt-5 [&_table]:my-0! [&_table]:tabular-nums [&_th]:bg-muted! [&_th]:text-muted-foreground [&_th]:font-medium! [&_td]:border-x-0! [&_th]:border-x-0! [&_li]:marker:text-link"
        allowedElements={allowed}
        components={components}
        controls={false}
        skipHtml
        rehypePlugins={[]}
        remarkRehypeOptions={{ allowDangerousHtml: false }}
        urlTransform={() => null}
      >
        {text}
      </Streamdown>
    </DocumentBoundary>
  );
}
