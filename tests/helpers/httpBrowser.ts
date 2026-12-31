import { request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface BrowserReply {
  status: number;
  location: string;
  body: string;
}
export interface BrowserRequest {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

let browsers = 0;

/** A browser behind an https proxy, with an address of its own, that keeps the cookies it is given. */
export function httpBrowser(server: Server, host: string) {
  const cookies = new Map<string, string>();
  const address = `198.51.${100 + (++browsers >> 8)}.${browsers & 255}`;
  return function send(path: string, { method = "GET", headers = {}, body }: BrowserRequest = {}) {
    const cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    const sent = {
      host,
      "x-forwarded-proto": "https",
      "x-forwarded-for": address,
      ...(cookie ? { cookie } : {}),
      ...headers,
    };
    return new Promise<BrowserReply>((resolve, reject) => {
      const { port } = server.address() as AddressInfo;
      const req = httpRequest({ port, host: "127.0.0.1", path, method, headers: sent });
      req.on("error", reject).on("response", (res) => {
        for (const line of res.headers["set-cookie"] ?? []) {
          const [pair] = line.split(";");
          const split = pair.indexOf("=");
          cookies.set(pair.slice(0, split), pair.slice(split + 1));
        }
        let text = "";
        res.setEncoding("utf8").on("data", (chunk) => (text += chunk));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, location: res.headers.location ?? "", body: text }));
      });
      req.end(body);
    });
  };
}
