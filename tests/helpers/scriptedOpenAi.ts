/** A stand-in for the OpenAI service on a real port: it answers each chat request from a script. */
import http from "node:http";
import type { AddressInfo } from "node:net";

export type ScriptedAnswer = Record<string, unknown>;
export interface ScriptedOpenAi {
  /** Given the whole prompt; undefined makes the service refuse, as with a bad key. */
  answer: (prompt: string) => ScriptedAnswer | undefined | Promise<ScriptedAnswer | undefined>;
  /** What an `answer` threw, such as a failed expectation. */
  errors: unknown[];
  close: () => Promise<void>;
}

async function readPrompt(req: http.IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const { messages } = JSON.parse(Buffer.concat(chunks).toString()) as { messages: { content: string }[] };
  return messages.map((message) => message.content).join("\n---\n");
}

/** Points the OpenAI SDK at the stand-in until `close`. */
export async function startScriptedOpenAi(answer: ScriptedOpenAi["answer"]): Promise<ScriptedOpenAi> {
  const saved = { OPENAI_API_KEY: process.env.OPENAI_API_KEY, OPENAI_BASE_URL: process.env.OPENAI_BASE_URL };
  const service: ScriptedOpenAi = { answer, errors: [], close: async () => undefined };
  const server = http.createServer((req, res) => {
    void (async () => {
      let reply: ScriptedAnswer | undefined;
      try {
        reply = await service.answer(await readPrompt(req));
      } catch (error) {
        service.errors.push(error);
      }
      res.writeHead(reply ? 200 : 401, { "Content-Type": "application/json" });
      res.end(JSON.stringify(reply ? { choices: [{ message: { content: JSON.stringify(reply) } }] } : { error: {} }));
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.OPENAI_API_KEY = "test-key";
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  service.close = async () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };
  return service;
}
