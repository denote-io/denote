import { ExternalLink } from "lucide-react";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import type { PhrasingContent, RootContent } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { errorMessage } from "../lib/api";
import { pluginGuideUrl } from "../lib/pluginCatalog";
import { systemPathForDisplay } from "../lib/systemPath";
import type { PluginView } from "../types";

interface GuideSection {
  title: PhrasingContent[];
  blocks: RootContent[];
}

type RenderText = (text: string) => ReactNode;

/** Never loads images or opens links. `renderText` can replace plain text. */
export function PluginMarkdown({ markdown, renderText }: { markdown: string; renderText?: RenderText }) {
  const blocks = useMemo(() => fromMarkdown(markdown).children, [markdown]);
  return <div className="plugin-guide__content">{blocks.map((block, index) => renderBlock(block, `help-${index}`, renderText))}</div>;
}

interface InstalledPluginGuideProps {
  plugin: PluginView;
  onRead: (pluginId: string) => Promise<string | null>;
  onOpenLink: (url: string) => void;
}

/** The guide in the plugin's package, or a link to it when no package is on disk. */
export function InstalledPluginGuide({ plugin, onRead, onOpenLink }: InstalledPluginGuideProps) {
  const [result, setResult] = useState<
    { guide: string | null; failure: string | null } | null
  >(null);
  const pluginId = plugin.catalog.manifest.id;
  const packageKey = [
    plugin.status,
    plugin.enabled,
    plugin.runtimeManifest?.version,
    plugin.catalog.artifact.sha256,
  ].join(":");

  useEffect(() => {
    let current = true;
    onRead(pluginId).then(
      (guide) => {
        if (current) setResult({ guide, failure: null });
      },
      (error: unknown) => {
        console.error(`Unable to read the guide of ${pluginId}:`, error);
        if (current) {
          setResult({ guide: null, failure: systemPathForDisplay(errorMessage(error)) });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [onRead, packageKey, pluginId]);

  if (result?.guide != null) {
    return <PluginGuide guide={result.guide} />;
  }
  const url = pluginGuideUrl(plugin.catalog);
  return (
    <section className="plugin-guide">
      <h6>How to use</h6>
      {!result ? (
        <p role="status">Loading guide…</p>
      ) : result.failure ? (
        <p className="plugin-card__error" role="alert">
          The guide can't be shown, but the plugin still works. {result.failure}
        </p>
      ) : (
        <>
          <p>The guide is included when you install the plugin.</p>
          {url ? (
            <button
              type="button"
              className="secondary-button plugin-guide__open"
              onClick={() => onOpenLink(url)}
            >
              <ExternalLink aria-hidden="true" size={14} />
              Read the guide on GitHub
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}

export function PluginGuide({ guide }: { guide: string }) {
  const sections = useMemo(() => guideSections(guide), [guide]);

  return (
    <section className="plugin-guide">
      <h6>How to use</h6>
      {sections.map((section, sectionIndex) => (
        <div
          className="plugin-guide__section"
          key={`${plainText(section.title)}:${sectionIndex}`}
        >
          <strong className="plugin-guide__section-title">
            {renderInline(section.title, `section-${sectionIndex}`)}
          </strong>
          <div className="plugin-guide__content">
            {section.blocks.map((block, blockIndex) =>
              renderBlock(block, `section-${sectionIndex}-block-${blockIndex}`),
            )}
          </div>
        </div>
      ))}
    </section>
  );
}

function guideSections(guide: string): GuideSection[] {
  const root = fromMarkdown(guide);
  const sections: GuideSection[] = [];
  let current: GuideSection | null = null;

  for (const node of root.children) {
    if (node.type === "heading" && node.depth === 1) {
      continue;
    }
    if (node.type === "heading" && node.depth === 2) {
      current = { title: node.children, blocks: [] };
      sections.push(current);
      continue;
    }
    if (!current) {
      current = { title: [{ type: "text", value: "Guide" }], blocks: [] };
      sections.push(current);
    }
    current.blocks.push(node);
  }

  return sections;
}

function renderBlock(node: RootContent, key: string, renderText?: RenderText): ReactNode {
  switch (node.type) {
    case "paragraph":
      return <p key={key}>{renderInline(node.children, key, renderText)}</p>;
    case "heading":
      return (
        <strong className="plugin-guide__subheading" key={key}>
          {renderInline(node.children, key, renderText)}
        </strong>
      );
    case "blockquote":
      return (
        <blockquote key={key}>
          {node.children.map((child, index) =>
            renderBlock(child, `${key}-quote-${index}`, renderText),
          )}
        </blockquote>
      );
    case "list": {
      const List = node.ordered ? "ol" : "ul";
      return (
        <List key={key} start={node.ordered ? node.start ?? undefined : undefined}>
          {node.children.map((item, itemIndex) => (
            <li key={`${key}-item-${itemIndex}`}>
              {item.children.map((child, childIndex) =>
                renderBlock(
                  child,
                  `${key}-item-${itemIndex}-block-${childIndex}`,
                  renderText,
                ),
              )}
            </li>
          ))}
        </List>
      );
    }
    case "code":
      return (
        <pre key={key} tabIndex={0}>
          <code className={node.lang ? `language-${node.lang}` : undefined}>
            {node.value}
          </code>
        </pre>
      );
    case "thematicBreak":
      return <hr key={key} />;
    case "html":
      return (
        <pre key={key} tabIndex={0}>
          <code>{node.value}</code>
        </pre>
      );
    case "definition":
      return null;
    default:
      return null;
  }
}

function renderInline(
  nodes: PhrasingContent[],
  keyPrefix: string,
  renderText?: RenderText,
): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-inline-${index}`;
    switch (node.type) {
      case "text":
        return <Fragment key={key}>{renderText ? renderText(node.value) : node.value}</Fragment>;
      case "strong":
        return (
          <strong className="plugin-guide__emphasis" key={key}>
            {renderInline(node.children, key, renderText)}
          </strong>
        );
      case "emphasis":
        return <em key={key}>{renderInline(node.children, key, renderText)}</em>;
      case "inlineCode":
        return <code key={key}>{node.value}</code>;
      case "break":
        return <br key={key} />;
      case "link":
        return (
          <span className="plugin-guide__link" key={key} title={node.url}>
            {renderInline(node.children, key, renderText)}
            <span className="plugin-guide__link-url"> ({node.url})</span>
          </span>
        );
      case "linkReference":
        return (
          <span className="plugin-guide__link" key={key}>
            {renderInline(node.children, key, renderText)}
          </span>
        );
      case "image":
        return (
          <span key={key}>
            {node.alt?.trim() || "Image"}
          </span>
        );
      case "imageReference":
        return (
          <span key={key}>
            {node.alt?.trim() || "Image"}
          </span>
        );
      case "footnoteReference":
        return <sup key={key}>{node.label}</sup>;
      case "html":
        return <code key={key}>{node.value}</code>;
      default:
        return null;
    }
  });
}

function plainText(nodes: PhrasingContent[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case "text":
        case "inlineCode":
          return node.value;
        case "strong":
        case "emphasis":
        case "link":
        case "linkReference":
          return plainText(node.children);
        case "image":
        case "imageReference":
          return node.alt ?? "";
        case "footnoteReference":
          return node.label;
        default:
          return "";
      }
    })
    .join("");
}
