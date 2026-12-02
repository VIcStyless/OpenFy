// SPDX-License-Identifier: AGPL-3.0-only
// Speech recognition for lyrics, on the listener's device: Whisper (onnx-community/whisper-base)
// through transformers.js, loaded on demand from a pinned jsDelivr URL (allowed by the CSP in
// next.config.ts; keep the versions in sync). The model downloads once from Hugging Face and the
// browser caches it. Audio never leaves the device.

const TRANSFORMERS: string = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js";
const MODEL = "onnx-community/whisper-base";

type Out =
  | { type: "progress"; loaded: number; total: number }
  | { type: "status"; status: "loading" | "transcribing" }
  | { type: "result"; text: string; chunks: { timestamp: [number, number | null]; text: string }[] }
  | { type: "error"; message: string };

const scope = self as unknown as { postMessage: (m: Out) => void; onmessage: ((e: MessageEvent<{ audio: Float32Array; language: string | null }>) => void) | null };
type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string; chunks?: { timestamp: [number, number | null]; text: string }[] }>;
let asr: Promise<Asr> | null = null;

async function load(): Promise<Asr> {
  const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  const webgpu = !!gpu && !!(await gpu.requestAdapter().catch(() => null));
  const lib = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ TRANSFORMERS)) as {
    pipeline: (task: string, model: string, opts: Record<string, unknown>) => Promise<Asr>;
    env: { allowLocalModels: boolean };
  };
  lib.env.allowLocalModels = false;
  const files = new Map<string, { loaded: number; total: number }>();
  return lib.pipeline("automatic-speech-recognition", MODEL, {
    device: webgpu ? "webgpu" : "wasm",
    // Whisper is sensitive to quantization of its encoder: full precision on the GPU.
    dtype: webgpu ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
    progress_callback: (p: { status?: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status !== "progress" || !p.file || !p.total) return;
      files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
      let loaded = 0, total = 0;
      for (const f of files.values()) { loaded += f.loaded; total += f.total; }
      scope.postMessage({ type: "progress", loaded, total });
    },
  });
}

scope.onmessage = async (e) => {
  try {
    scope.postMessage({ type: "status", status: "loading" });
    asr ??= load();
    const run = await asr;
    scope.postMessage({ type: "status", status: "transcribing" });
    const out = await run(e.data.audio, {
      return_timestamps: true, chunk_length_s: 30, stride_length_s: 5, task: "transcribe",
      ...(e.data.language ? { language: e.data.language } : {}),
    });
    scope.postMessage({ type: "result", text: out.text ?? "", chunks: out.chunks ?? [] });
  } catch (err) {
    asr = null;
    scope.postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
