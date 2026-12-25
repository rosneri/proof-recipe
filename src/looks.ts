import type { Page } from "@playwright/test";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Tells which page each call of the flow is about, so a check can be shown over the page it looked
 * at. Every Playwright call goes through one place in its client, with the page or frame it is
 * for; this listens there. When a version no longer has that place nothing is heard, and a check
 * is shown over the page last opened.
 */

export interface Call {
  page: Page;
  method: string;
}

type Send = (object: unknown, method: string, ...rest: unknown[]) => Promise<unknown>;

interface Connection {
  sendMessageToServer?: Send;
}

/** Given something to wait for, the call goes out once that is done. */
type Listener = (call: Call | { route: Page | undefined; url: string }) => Promise<unknown> | undefined | void;

const listeners = new WeakMap<Connection, Set<Listener>>();
const own = new AsyncLocalStorage<true>();

/** Runs the tool's own calls (a picture, a saved page), which say nothing about the flow. */
export function unheard<T>(work: () => T): T {
  return own.run(true, work);
}

function pageOf(object: unknown): Page | undefined {
  const it = object as { _type?: string; _page?: Page; _frame?: { _page?: Page } } | undefined;
  if (it?._type === "Page") return object as Page;
  return it?._page ?? it?._frame?._page ?? undefined;
}

/** Calls `heard` for every call about any page of this page's browser. Returns how to stop. */
export function listen(to: object, heard: Listener): () => void {
  const connection = (to as { _connection?: Connection })._connection;
  if (typeof connection?.sendMessageToServer !== "function") return () => undefined;
  let all: Set<Listener> | undefined = listeners.get(connection);
  if (!all) {
    const set = new Set<Listener>();
    const send: Send = connection.sendMessageToServer;
    connection.sendMessageToServer = function (this: unknown, object, method, ...rest) {
      // The recorder answers for every frame it gets, whoever's page is moving.
      if (set.size > 0 && own.getStore() !== true && !method.startsWith("screencast")) {
        const page: Page | undefined = pageOf(object);
        const route = object as { _type?: string; request?: () => { url(): string; frame(): { page(): Page } } };
        const first: Promise<unknown>[] = [];
        for (const each of set) {
          if (route?._type === "Route") {
            if (method === "fulfill" && route.request) each({ route: pageOfRoute(route.request()), url: route.request().url() });
          } else if (page) {
            const wait = each({ page, method });
            if (wait) first.push(wait);
          }
        }
        if (first.length > 0) return Promise.all(first).then(() => send.call(this, object, method, ...rest));
      }
      return send.call(this, object, method, ...rest);
    };
    listeners.set(connection, set);
    all = set;
  }
  all.add(heard);
  const mine: Set<Listener> = all;
  return () => mine.delete(heard);
}

function pageOfRoute(request: { frame(): { page(): Page } }): Page | undefined {
  try {
    return request.frame().page();
  } catch {
    return undefined;
  }
}

/** Whether a call may change what is on the page. */
export function mayChange(method: string): boolean {
  return isAct(method) || /^(evaluate|evalOn|close)/.test(method);
}

/** What a person would do, or what brings another page up. Reading a value is not one of them. */
export function isAct(method: string): boolean {
  return /^(goto|reload|goBack|goForward|setContent|click|dblclick|tap|fill|type|press|check|uncheck|hover|selectOption|setInputFiles|dragAndDrop|drop|dispatchEvent|focus|bringToFront|keyboard\w+|mouse\w+|touchscreen\w+)$/.test(method);
}
