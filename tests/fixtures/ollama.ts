import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout } from "node:timers/promises";
import { testReply } from "./replies";

export const providerBase = process.env.PRISM_TEST_OLLAMA_URL ?? "http://127.0.0.1:31143";

export default async function startMockProvider() {
  const server = createServer(async (request, response) => {
    try {
      if (request.method === "GET" && request.url === "/api/tags") {
        response.writeHead(200, { "Content-Type": "application/json" }).end('{"models":[{"name":"prism-test"}]}');
        return;
      }
      const bytes: Buffer[] = [];
      for await (const chunk of request) bytes.push(chunk);
      const { messages, model } = JSON.parse(Buffer.concat(bytes).toString("utf8"));
      const prompt = messages?.at(-1)?.content;
      if (request.url !== "/api/chat" || messages?.[0]?.role !== "system" ||
          model !== "prism-test" || typeof prompt !== "string") {
        response.writeHead(400).end();
        return;
      }
      if (prompt === "模拟请求失败") {
        response.writeHead(503).end();
        return;
      }

      response.writeHead(200, { "Content-Type": "application/x-ndjson" });
      if (prompt === "模拟流式中断") {
        response.end(JSON.stringify({ message: { content: "流中断前收到的内容。" } }) + "\n");
        return;
      }
      for (const content of testReply(prompt).match(/[\s\S]{1,105}/gu) ?? []) {
        await setTimeout(24);
        if (response.destroyed) return;
        response.write(JSON.stringify({ message: { content } }) + "\n");
      }
      response.end('{"done":true}\n');
    } catch {
      response.destroy();
    }
  });

  server.listen(Number(new URL(providerBase).port), "127.0.0.1");
  await once(server, "listening");
  return () => {
    server.close();
    server.closeAllConnections();
  };
}
