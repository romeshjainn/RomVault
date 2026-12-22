// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryCache, type QueryCache } from "@/lib/query/query-cache";
import { QueryCacheProvider, useQuery, useQueryCache } from "@/lib/query/use-query";

let root: Root;
let container: HTMLDivElement;
let cache: QueryCache;

const load = vi.fn(async () => "loaded");
const seen: string[] = [];

function Section() {
  const { data } = useQuery({ key: "section", load, staleMs: 60_000 });
  seen.push(data ?? "skeleton");
  return <p>{data ?? "skeleton"}</p>;
}

async function render(node: React.ReactNode) {
  await act(async () => root.render(<QueryCacheProvider cache={cache}>{node}</QueryCacheProvider>));
  for (let i = 0; i < 8; i++) await act(async () => await Promise.resolve());
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  load.mockClear();
  seen.length = 0;
  cache = createQueryCache();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  cache.dispose();
  container.remove();
});

describe("useQuery", () => {
  it("loads once for several components and shows no skeleton on revisit", async () => {
    await render(
      <>
        <Section />
        <Section />
      </>,
    );
    expect(container.textContent).toBe("loadedloaded");
    expect(load).toHaveBeenCalledTimes(1);

    await render(null);
    seen.length = 0;
    await render(<Section />);
    expect(seen).not.toContain("skeleton");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("doesn't refetch fresh data on reconnect or tab return", async () => {
    await render(<Section />);
    await act(async () => {
      window.dispatchEvent(new Event("online"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("refetches a mounted section when it is invalidated, keeping the old data on screen", async () => {
    await render(<Section />);
    seen.length = 0;
    load.mockResolvedValueOnce("updated");
    await act(async () => cache.invalidate("section"));
    await render(<Section />);
    expect(container.textContent).toBe("updated");
    expect(seen).not.toContain("skeleton");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("refetches when invalidated while the first load is still running", async () => {
    let finish: (value: string) => void = () => undefined;
    load.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    await render(<Section />);
    await act(async () => cache.invalidate("section"));
    await act(async () => finish("outdated"));
    await render(<Section />);
    expect(container.textContent).toBe("loaded");
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe("useQueryCache without a provider", () => {
  it("keeps one cache while mounted and disposes it on unmount", async () => {
    const caches = new Set<QueryCache>();
    function Local() {
      caches.add(useQueryCache());
      return <Section />;
    }
    const last = () => [...caches].at(-1)!;
    await act(async () => root.render(<Local />));
    const mounted = last();
    await act(async () => root.render(<Local />));
    expect(last()).toBe(mounted);
    await mounted.fetch("local", async () => "kept", { staleMs: 60_000 });
    expect(mounted.getSnapshot("local").data).toBe("kept");
    act(() => root.unmount());
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(mounted.getSnapshot("local").data).toBeUndefined();
    root = createRoot(container);
  });
});
