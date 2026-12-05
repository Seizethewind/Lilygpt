import type { Request as ExpressRequest, Response as ExpressResponse } from 'express';

type ExpressRouteHandler = (req: ExpressRequest, res: ExpressResponse) => void | Promise<void>;

export async function runExpressHandlerInWorker(
  request: Request,
  handler: ExpressRouteHandler,
  params: Record<string, string> = {},
  onBackgroundTask?: (promise: Promise<unknown>) => void
): Promise<Response> {
  let body: unknown;
  if (request.method === 'POST' || request.method === 'PUT' || request.method === 'PATCH') {
    const rawBody = await request.text();
    if (rawBody.trim()) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
      }
    }
  }

  const headersObj: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headersObj[key.toLowerCase()] = value;
  });

  const closeListeners = new Set<() => void>();
  const fireClose = () => {
    for (const listener of closeListeners) {
      try {
        listener();
      } catch {
        // Ignore close listener errors.
      }
    }
    closeListeners.clear();
  };
  request.signal.addEventListener('abort', fireClose, { once: true });

  const parsedUrl = new URL(request.url);
  const queryObj = Object.fromEntries(parsedUrl.searchParams.entries());
  const reqMock = {
    method: request.method,
    path: parsedUrl.pathname,
    query: queryObj,
    headers: headersObj,
    body,
    params,
    waitUntil: onBackgroundTask,
  } as unknown as ExpressRequest;

  let statusCode = 200;
  const responseHeaders = new Headers();
  const encoder = new TextEncoder();
  let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
  let settled = false;
  let ended = false;

  return await new Promise<Response>((resolve) => {
    const settleOnce = (response: Response) => {
      if (settled) return;
      settled = true;
      resolve(response);
    };

    const ensureStream = () => {
      if (streamController) return;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller;
        },
        cancel() {
          ended = true;
          fireClose();
        },
      });
      settleOnce(new Response(stream, { status: statusCode, headers: responseHeaders }));
    };

    const resMock = {
      get writableEnded() {
        return ended;
      },
      status(code: number) {
        statusCode = code;
        return resMock;
      },
      setHeader(name: string, value: string | string[]) {
        responseHeaders.set(name, Array.isArray(value) ? value.join(', ') : value);
        return resMock;
      },
      flushHeaders() {
        ensureStream();
      },
      json(payload: unknown) {
        ended = true;
        responseHeaders.set('Content-Type', 'application/json');
        settleOnce(new Response(JSON.stringify(payload), { status: statusCode, headers: responseHeaders }));
        return resMock;
      },
      write(chunk: string | Uint8Array) {
        if (ended) return false;
        ensureStream();
        try {
          const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
          streamController?.enqueue(bytes);
        } catch {
          ended = true;
        }
        return true;
      },
      end(chunk?: string | Uint8Array) {
        if (chunk !== undefined) resMock.write(chunk);
        if (!ended) {
          ended = true;
          if (streamController) {
            try {
              streamController.close();
            } catch {
              // Ignore already-closed stream.
            }
          } else {
            settleOnce(new Response(null, { status: statusCode, headers: responseHeaders }));
          }
        }
        fireClose();
        return resMock;
      },
      on(event: string, listener: () => void) {
        if (event === 'close') closeListeners.add(listener);
        return resMock;
      },
    } as unknown as ExpressResponse;

    Promise.resolve(handler(reqMock, resMock)).catch((err) => {
      const message = err instanceof Error ? err.message : 'Internal server error.';
      if (!settled) {
        settleOnce(Response.json({ error: message }, { status: 500 }));
      } else {
        resMock.end();
      }
    });
  });
}
