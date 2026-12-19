import {
  createContext,
  createElement,
  Fragment,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, errorMessage } from "../lib/api";
import { isRemoteImageSource, RemoteImagesAllowedContext } from "../lib/remoteImages";
import {
  htmlHoldsText,
  imageCandidates,
  isVoidHtmlTag,
  type HtmlAttributes,
  type HtmlElement,
  type HtmlNode,
} from "../lib/safeRichHtml";

interface SafeRichHtmlRenderContextValue {
  notePath: string;
  onError: (message: string) => void;
}

const SafeRichHtmlRenderContext =
  createContext<SafeRichHtmlRenderContextValue | null>(null);

export function SafeRichHtmlRenderProvider({
  notePath,
  onError,
  children,
}: SafeRichHtmlRenderContextValue & { children: ReactNode }) {
  const value = useMemo(() => ({ notePath, onError }), [notePath, onError]);
  return (
    <SafeRichHtmlRenderContext.Provider value={value}>
      {children}
    </SafeRichHtmlRenderContext.Provider>
  );
}

/** Attributes that only say how to choose an image, or that Denote decides itself. */
const NOT_RENDERED = new Set(["media", "rel", "src", "srcset", "target", "type"]);

/** What an allowed element gets on the page. An anchor must not clash with the ids of the app. */
export function htmlDomAttributes(tag: string, attributes: HtmlAttributes): Record<string, string> {
  const { id, name, ...rest } = attributes;
  const anchor = [id, name].filter((value) => value !== undefined).join(" ");
  return {
    ...Object.fromEntries(Object.entries(rest).filter(([key]) => !NOT_RENDERED.has(key))),
    ...(anchor ? { "data-denote-anchor": anchor } : {}),
    ...(tag === "a" && rest.href !== undefined ? { "data-denote-safe-rich-html-link": "" } : {}),
  };
}

const REACT_NAMES: Record<string, string> = { colspan: "colSpan", rowspan: "rowSpan", valign: "vAlign" };

export function SafeHtml({ nodes }: { nodes: readonly HtmlNode[] }): ReactNode {
  return nodes.map((node, index) => {
    if (node.type === "comment") return null;
    return node.type === "text"
      ? <Fragment key={index}>{node.value}</Fragment>
      : <SafeElement key={index} element={node} />;
  });
}

function SafeElement({ element }: { element: HtmlElement }) {
  const { tag, attributes } = element;
  if (tag === "img") return <SafeImage attributes={attributes} />;
  if (tag === "picture") return <SafePicture element={element} />;
  const props = Object.fromEntries(Object.entries(htmlDomAttributes(tag, attributes)).map(([name, value]) =>
    [REACT_NAMES[name] ?? name, name === "open" ? true : value]));
  if (isVoidHtmlTag(tag)) return createElement(tag, props);
  // Line breaks between rows or list items are not text.
  const children = htmlHoldsText(tag)
    ? element.children
    : element.children.filter((child) => child.type === "element");
  const isRow = (child: HtmlNode) => child.type === "element" && child.tag === "tr";
  if (tag === "table" && children.some(isRow)) {
    return createElement(tag, props,
      <SafeHtml nodes={children.filter((child) => !isRow(child))} />,
      <tbody><SafeHtml nodes={children.filter(isRow)} /></tbody>);
  }
  return createElement(tag, props, <SafeHtml nodes={children} />);
}

/** Uses the first source that fits, as a browser does, but follows the theme of Denote. */
function SafePicture({ element }: { element: HtmlElement }) {
  const theme = useTheme();
  const parts = element.children.filter((child) => child.type === "element");
  const image = parts.find(({ tag }) => tag === "img");
  const source = parts.find(({ tag, attributes }) => tag === "source" && mediaMatches(attributes.media, theme));
  return image
    ? <SafeImage attributes={image.attributes} source={source && imageCandidates(source.attributes.srcset)[0]} />
    : null;
}

function mediaMatches(media: string | undefined, theme: string): boolean {
  if (!media) return true;
  const scheme = /^\s*\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)\s*$/i.exec(media);
  return scheme ? scheme[1].toLowerCase() === theme : window.matchMedia?.(media).matches ?? false;
}

function useTheme(): string {
  const current = () => document.documentElement.dataset.theme === "light" ? "light" : "dark";
  const [theme, setTheme] = useState(current);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(current()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    setTheme(current());
    return () => observer.disconnect();
  }, []);
  return theme;
}

function SafeImage({ attributes, source }: { attributes: HtmlAttributes; source?: string }) {
  const image = {
    src: source ?? attributes.src,
    alt: attributes.alt ?? "",
    remote: isRemoteImageSource(source ?? attributes.src),
  };
  const context = useContext(SafeRichHtmlRenderContext);
  const remoteImagesAllowed = useContext(RemoteImagesAllowedContext);
  const [localSource, setLocalSource] = useState<string | null>(
    image.remote && remoteImagesAllowed ? image.src : null,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (image.remote) {
      setLocalSource(remoteImagesAllowed ? image.src : null);
      setFailed(false);
      return;
    }
    let active = true;
    setLocalSource(null);
    setFailed(false);
    if (!context) {
      setFailed(true);
      return;
    }
    api
      .readImageDataUrl(image.src, context.notePath)
      .then((source) => {
        if (active) {
          setLocalSource(source);
        }
      })
      .catch((caught: unknown) => {
        if (active) {
          setFailed(true);
          context.onError(errorMessage(caught));
        }
      });
    return () => {
      active = false;
    };
  }, [context, image.remote, image.src, remoteImagesAllowed]);

  if (image.remote && !remoteImagesAllowed) {
    return (
      <span className="safe-rich-html__image-blocked" role="img"
        aria-label={`${image.alt || "Remote image"} (remote image blocked)`}>
        Remote image blocked. Enable Load remote images in Settings → Editor.
      </span>
    );
  }
  if (failed) {
    return (
      <span className="safe-rich-html__image-error" role="img" aria-label={image.alt}>
        Image unavailable: {image.alt || image.src}
      </span>
    );
  }
  if (!localSource) {
    return (
      <span className="safe-rich-html__image-loading" aria-live="polite">
        Loading image: {image.alt || image.src}
      </span>
    );
  }
  return (
    <img
      {...htmlDomAttributes("img", attributes)}
      src={localSource}
      alt={image.alt}
      loading="lazy"
      referrerPolicy={image.remote ? "no-referrer" : undefined}
      draggable={false}
    />
  );
}
