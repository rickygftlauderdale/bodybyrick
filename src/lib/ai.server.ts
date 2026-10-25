import { createOpenAI } from "@ai-sdk/openai";
import { streamText } from "ai";

const GATEWAY = "https://ai.gateway.lovable.dev/v1";
const MODEL = "openai/gpt-6-astra";

/** Streams a draft from Lovable AI and returns the final text. Server-only. */
export async function generateDraft(instructions: string, prompt: string): Promise<string> {
  const apiKey = process.env['LOVABLE_API_KEY'];
  if (!apiKey) throw new Error("AI is not configured for this app.");
  let runId: string | undefined;
  const provider = createOpenAI({
    baseURL: GATEWAY,
    apiKey,
    headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: async (input, init) => {
      const headers = new Headers(init?.headers);
      if (runId) headers.set("X-Lovable-AIG-Run-ID", runId);
      const res = await fetch(input, { ...init, headers });
      runId ??= res.headers.get("X-Lovable-AIG-Run-ID") ?? undefined;
      if (!res.ok) {
        const body = await res.clone().text().catch(() => "");
        let message = "The AI couldn't draft a reply right now.";
        if (res.status === 402) message = "AI credits are used up. Add credits to keep using AI drafts.";
        else if (res.status === 429) message = "Too many AI requests. Please wait a minute and try again.";
        else if (res.status === 403) message = "AI drafting isn't available for this workspace right now.";
        console.error("AI gateway error", res.status, body.slice(0, 300));
        throw new Error(message);
      }
      return res;
    },
  });
  let failure: unknown;
  const result = streamText({
    model: provider.responses(MODEL),
    system: instructions,
    prompt,
    onError: ({ error }) => {
      failure = error;
    },
    providerOptions: {
      openai: {
        store: false,
        forceReasoning: true,
        reasoningEffort: "low",
        reasoningSummary: "auto",
        include: ["reasoning.encrypted_content"],
      },
    },
  });
  const text = (await result.text).trim();
  if (failure) throw failure instanceof Error ? failure : new Error("AI draft failed.");
  if (!text) throw new Error("The AI returned an empty draft. Write your reply manually.");
  return text;
}
