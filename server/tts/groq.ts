import { userErrorThrown } from "../user-errors.ts";

const API = "https://api.groq.com/openai/v1";
const MODEL = "whisper-large-v3-turbo";

export async function transcribe(audio: Uint8Array, mime: string, key: string, api = API, language?: string): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([audio as Uint8Array<ArrayBuffer>], { type: mime }), "speech.wav");
  form.append("model", MODEL);
  form.append("temperature", "0");
  form.append("response_format", "json");
  if (language) form.append("language", language);
  let res: Response;
  try {
    res = await fetch(`${api.replace(/\/+$/, "")}/audio/transcriptions`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}` },
      body: form,
      redirect: "error",
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw userErrorThrown("serverError.voice.fishTranscribeConnection");
  }
  const body = await res.json().catch(() => null) as { text?: unknown; error?: { message?: unknown } } | null;
  if (!res.ok) throw new Error(`Groq refused to hear you (${res.status}). ${typeof body?.error?.message === "string" ? body.error.message : ""}`.trim());
  return typeof body?.text === "string" ? body.text.trim() : "";
}
