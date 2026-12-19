import { lazy, useState, type ComponentType } from "react";

/**
 * A lazy component that does not suspend once `preload` finished, because React
 * keeps a loading message up for about 300 ms. The error boundary that shows a
 * failed load must call `retry`, so that the next one to open loads again.
 */
export function preloadable<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  let loaded: ComponentType<Props> | null = null;
  let loading: Promise<ComponentType<Props>> | null = null;
  const request = () => loading ??= load().then(
    (component) => loaded = component,
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  const createLazy = () => lazy(() => request().then((component) => ({ default: component })));
  let Lazy = createLazy();

  function Preloadable(props: Props) {
    // Changing this while it is open would discard the open component.
    const [Component] = useState<ComponentType<Props>>(() => loaded ?? Lazy as unknown as ComponentType<Props>);
    return <Component {...props} />;
  }
  return Object.assign(Preloadable, {
    retry: (): void => {
      if (!loaded && !loading) Lazy = createLazy();
    },
    preload: async (): Promise<void> => {
      try {
        await request();
      } catch (error) {
        console.warn("Loading a part of the app ahead of time failed. It loads again when needed.", error);
      }
    },
  });
}
