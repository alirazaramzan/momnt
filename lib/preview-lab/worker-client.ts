import type {
  PreviewWorkerRequest,
  PreviewWorkerResponse,
} from "./types";

/**
 * Thin browser client around `preview.worker.ts`.
 * Processes one file at a time per request promise and cleans up on terminate.
 */
export class PreviewWorkerClient {
  private worker: Worker | null = null;
  private pending = new Map<
    string,
    {
      resolve: (value: PreviewWorkerResponse) => void;
      reject: (reason: Error) => void;
    }
  >();

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;

    const worker = new Worker(
      new URL("./preview.worker.ts", import.meta.url),
      { type: "module" }
    );

    worker.addEventListener(
      "message",
      (event: MessageEvent<PreviewWorkerResponse>) => {
        const payload = event.data;
        const entry = this.pending.get(payload.id);
        if (!entry) return;
        this.pending.delete(payload.id);
        entry.resolve(payload);
      }
    );

    worker.addEventListener("error", (event: ErrorEvent) => {
      const error = new Error(
        event.message || "The preview worker crashed unexpectedly."
      );
      for (const [, entry] of this.pending) {
        entry.reject(error);
      }
      this.pending.clear();
      worker.terminate();
      this.worker = null;
    });

    this.worker = worker;
    return worker;
  }

  process(request: PreviewWorkerRequest): Promise<PreviewWorkerResponse> {
    return new Promise((resolve, reject) => {
      try {
        const worker = this.ensureWorker();
        this.pending.set(request.id, { resolve, reject });
        worker.postMessage(request);
      } catch (err) {
        reject(
          err instanceof Error
            ? err
            : new Error("Could not start the preview Web Worker.")
        );
      }
    });
  }

  terminate(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.pending.clear();
  }
}
