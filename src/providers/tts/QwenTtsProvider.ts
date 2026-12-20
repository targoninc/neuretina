import { ConfigurationError, ProviderError } from "../../core/errors.ts";
import { requestJson, requestRaw } from "../../infra/http/request.ts";
import { convertToOggOpus } from "./convertToOggOpus.ts";
import type {
  SpeechAudio,
  SpeechRequest,
  TextToSpeechProvider,
} from "../../capabilities/tts/TtsProvider.ts";
export interface QwenTtsOptions {
  baseUrl: string;
  model: string;
  voiceId: string;
  outputFormat: string;
  requestFormat?: string;
  language?: string;
  speed?: number;
  apiKey?: string;
  timeoutMs?: number;
}
export class QwenTtsProvider implements TextToSpeechProvider {
  readonly name = "qwen-tts";
  readonly defaultVoiceId: string;
  constructor(private readonly options: QwenTtsOptions) {
    this.defaultVoiceId = options.voiceId;
  }
  async verify(): Promise<string> {
    if (!this.options.baseUrl) {
      throw new ConfigurationError(
        "Qwen TTS is not configured. Set QWEN_TTS_BASE_URL to your local server, e.g. http://127.0.0.1:8880/v1.",
      );
    }
    const response = await requestJson<{ data?: unknown[] }>(
      this.name,
      `${this.options.baseUrl}/models`,
      {
        headers: this.options.apiKey
          ? { Authorization: `Bearer ${this.options.apiKey}` }
          : {},
      },
    );
    const models = Array.isArray(response.data) ? response.data.length : undefined;
    return `reachable${models !== undefined ? `, ${models} model(s)` : ""}`;
  }
  async synthesize(request: SpeechRequest): Promise<SpeechAudio> {
    if (!this.options.baseUrl) {
      throw new ConfigurationError(
        "Qwen TTS is not configured. Set QWEN_TTS_BASE_URL to your local server, e.g. http://127.0.0.1:8880/v1.",
      );
    }
    // `outputFormat` is what the engine delivers; `requestFormat` (when set)
    // is what the server is asked for, and the gap is closed with a local
    // ffmpeg conversion below.
    const desired = describeSpeechFormat(request.outputFormat ?? this.options.outputFormat);
    const requested = this.options.requestFormat
      ? describeSpeechFormat(this.options.requestFormat)
      : desired;
    const payload: Record<string, unknown> = {
      model: request.modelId ?? this.options.model,
      input: request.text,
      voice: request.voiceId ?? this.options.voiceId,
      response_format: requested.format,
    };
    if (this.options.language) payload.language = this.options.language;
    if (this.options.speed !== undefined && this.options.speed !== 1) {
      payload.speed = this.options.speed;
    }
    const response = await requestRaw(
      this.name,
      `${this.options.baseUrl}/audio/speech`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "audio/*",
          ...(this.options.apiKey ? { Authorization: `Bearer ${this.options.apiKey}` } : {}),
        },
        body: JSON.stringify(payload),
      },
      { retries: 2, timeoutMs: this.options.timeoutMs },
    );
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength === 0) {
      throw new ProviderError(this.name, "the local TTS server returned empty audio");
    }
    // Some servers ignore response_format and always return WAV; trust the
    // response's content type when it names an audio format we know.
    let resolved = describeContentType(response.headers.get("content-type")) ?? requested;
    let data = new Uint8Array(buffer);
    // Voice bubbles need Ogg/Opus: when the server delivered something else
    // (WAV, usually), convert it locally with ffmpeg. If that is unavailable,
    // keep the original audio rather than losing it.
    if (desired.format === "opus" && resolved.format !== "opus") {
      const converted = await convertToOggOpus(data);
      if (converted) {
        data = converted;
        resolved = FORMATS.opus!;
      }
    }
    return { data, mimeType: resolved.mimeType, extension: resolved.extension };
  }
}
interface SpeechFormat {
  format: string;
  mimeType: string;
  extension: string;
}
const FORMATS: Record<string, SpeechFormat> = {
  wav: { format: "wav", mimeType: "audio/wav", extension: "wav" },
  mp3: { format: "mp3", mimeType: "audio/mpeg", extension: "mp3" },
  // OpenAI-style "opus" is Ogg Opus, which Matrix clients render as a voice bubble.
  opus: { format: "opus", mimeType: "audio/ogg", extension: "ogg" },
  flac: { format: "flac", mimeType: "audio/flac", extension: "flac" },
  aac: { format: "aac", mimeType: "audio/aac", extension: "aac" },
  pcm: { format: "pcm", mimeType: "audio/pcm", extension: "pcm" },
};
function describeSpeechFormat(value: string): SpeechFormat {
  return FORMATS[value.toLowerCase()] ?? FORMATS.mp3!;
}
const CONTENT_TYPES: Record<string, SpeechFormat> = {
  "audio/wav": FORMATS.wav!,
  "audio/x-wav": FORMATS.wav!,
  "audio/wave": FORMATS.wav!,
  "audio/mpeg": FORMATS.mp3!,
  "audio/mp3": FORMATS.mp3!,
  "audio/ogg": FORMATS.opus!,
  "audio/flac": FORMATS.flac!,
  "audio/x-flac": FORMATS.flac!,
  "audio/aac": FORMATS.aac!,
  "audio/pcm": FORMATS.pcm!,
  "audio/l16": FORMATS.pcm!,
};
function describeContentType(value: string | null): SpeechFormat | undefined {
  if (!value) return undefined;
  return CONTENT_TYPES[value.split(";")[0]!.trim().toLowerCase()];
}
