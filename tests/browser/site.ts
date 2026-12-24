import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

export interface Asked {
  method: string;
  path: string;
  headers: IncomingMessage["headers"];
}

export interface Site {
  origin: string;
  /** Every request it has received, in order. */
  asked: Asked[];
  close(): Promise<void>;
}

export type Answer = (request: IncomingMessage, response: ServerResponse, path: string) => void;

/** A real local server that remembers what it was asked. */
export async function startSite(answer: Answer): Promise<Site> {
  const asked: Asked[] = [];
  const server: Server = createServer((request, response) => {
    const path: string = request.url ?? "/";
    if (!path.startsWith("/favicon")) asked.push({ method: request.method ?? "GET", path, headers: request.headers });
    answer(request, response, path);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The site did not bind a port.");
  return {
    origin: `http://127.0.0.1:${address.port}`,
    asked,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export function html(response: ServerResponse, body: string): void {
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  response.end(body);
}

export function send(response: ServerResponse, type: string, body: Buffer | string, headers: Record<string, string> = {}): void {
  response.writeHead(200, { "content-type": type, ...headers });
  response.end(body);
}

/** A 1×1 red pixel. */
export const pixel: Buffer = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
