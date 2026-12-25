import { AsyncLocalStorage } from "node:async_hooks";
const listeners = new WeakMap();
const own = new AsyncLocalStorage();
/** Runs the tool's own calls (a picture, a saved page), which say nothing about the flow. */
export function unheard(work) {
    return own.run(true, work);
}
function pageOf(object) {
    const it = object;
    if (it?._type === "Page")
        return object;
    return it?._page ?? it?._frame?._page ?? undefined;
}
/** Calls `heard` for every call about any page of this page's browser. Returns how to stop. */
export function listen(to, heard) {
    const connection = to._connection;
    if (typeof connection?.sendMessageToServer !== "function")
        return () => undefined;
    let all = listeners.get(connection);
    if (!all) {
        const set = new Set();
        const send = connection.sendMessageToServer;
        connection.sendMessageToServer = function (object, method, ...rest) {
            // The recorder answers for every frame it gets, whoever's page is moving.
            if (set.size > 0 && own.getStore() !== true && !method.startsWith("screencast")) {
                const page = pageOf(object);
                const route = object;
                const first = [];
                for (const each of set) {
                    if (route?._type === "Route") {
                        if (method === "fulfill" && route.request)
                            each({ route: pageOfRoute(route.request()), url: route.request().url() });
                    }
                    else if (page) {
                        const wait = each({ page, method });
                        if (wait)
                            first.push(wait);
                    }
                }
                if (first.length > 0)
                    return Promise.all(first).then(() => send.call(this, object, method, ...rest));
            }
            return send.call(this, object, method, ...rest);
        };
        listeners.set(connection, set);
        all = set;
    }
    all.add(heard);
    const mine = all;
    return () => mine.delete(heard);
}
function pageOfRoute(request) {
    try {
        return request.frame().page();
    }
    catch {
        return undefined;
    }
}
/** What a person would do, or what brings another page up. Reading a value is not one of them. */
export function isAct(method) {
    return /^(goto|reload|goBack|goForward|setContent|click|dblclick|tap|fill|type|press|check|uncheck|hover|selectOption|setInputFiles|dragAndDrop|drop|dispatchEvent|focus|bringToFront|keyboard\w+|mouse\w+|touchscreen\w+)$/.test(method);
}
