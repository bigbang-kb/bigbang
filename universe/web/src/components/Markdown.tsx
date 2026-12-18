// Renders knowledge base markdown safely: no raw HTML, only http(s), mailto
// and relative links, and no images loaded from anywhere (each becomes a link).
// Links between pages open inside the viewer.
import type { ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { resolvePageLink, type PageLink } from "../links";
import { Mermaid } from "./Mermaid";

interface Props {
  text: string;
  /** The page being shown, to resolve relative links against. */
  pagePath: string;
  onOpenPage: (path: string, section?: string) => void;
  /** Overrides how links to pages are found, for text that isn't a page. */
  resolveLink?: (href: string) => PageLink;
  /** Renders a link its own way (e.g. a citation chip); undefined falls back to the default. */
  renderAnchor?: (href: string, children: ReactNode) => ReactNode | undefined;
  /** Draw Mermaid diagrams (default true). Off while an answer is still streaming. */
  diagrams?: boolean;
}

export function Markdown({ text, pagePath, onOpenPage, resolveLink, renderAnchor, diagrams = true }: Props) {
  const components: Components = {
    a({ href, children }) {
      const custom = href && renderAnchor ? renderAnchor(href, children) : undefined;
      if (custom !== undefined) return custom;
      const target = href ? (resolveLink ?? ((h) => resolvePageLink(pagePath, h)))(href) : null;
      if (target) {
        return (
          <a
            href={`#${target.path}`}
            onClick={(e) => {
              e.preventDefault();
              onOpenPage(target.path, target.section);
            }}
          >
            {children}
          </a>
        );
      }
      if (href?.startsWith("#")) return <a href={href}>{children}</a>;
      return (
        <a href={href} target="_blank" rel="noopener noreferrer nofollow">
          {children}
        </a>
      );
    },
    img({ src, alt }) {
      return (
        <a href={typeof src === "string" ? src : undefined} target="_blank" rel="noopener noreferrer nofollow">
          [image: {alt || "untitled"}]
        </a>
      );
    },
    code({ className, children }) {
      const language = /language-([\w-]+)/.exec(className ?? "")?.[1];
      if (language === "mermaid" && diagrams) return <Mermaid code={textOf(children)} />;
      return <code className={className}>{children}</code>;
    },
    // A diagram is drawn on the page, not inside a code block.
    pre({ node, children }) {
      const first = node?.children[0];
      const classes = first?.type === "element" && first.tagName === "code" ? first.properties.className : undefined;
      if (diagrams && Array.isArray(classes) && classes.includes("language-mermaid")) return <>{children}</>;
      return <pre>{children}</pre>;
    },
  };

  return (
    <div className="prose max-w-none">
      <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}

function textOf(children: ReactNode): string {
  if (typeof children === "string") return children;
  if (Array.isArray(children)) return children.map(textOf).join("");
  return "";
}
