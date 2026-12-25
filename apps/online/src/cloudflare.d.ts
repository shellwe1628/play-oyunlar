/** The few pieces of Cloudflare's runtime this server uses (its own types are a big package for six names). */
interface CfSocket extends WebSocket {
  serializeAttachment(v: unknown): void;
  deserializeAttachment(): unknown;
}
declare const WebSocketPair: new () => { 0: CfSocket; 1: CfSocket };
declare class WebSocketRequestResponsePair {
  constructor(request: string, response: string);
}
interface CfStorage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, v: unknown): Promise<void>;
  deleteAll(): Promise<void>;
  setAlarm(at: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}
interface CfState {
  storage: CfStorage;
  acceptWebSocket(ws: CfSocket): void;
  getWebSockets(): CfSocket[];
  setWebSocketAutoResponse(p: WebSocketRequestResponsePair): void;
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>;
}
interface CfNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(url: string | Request, init?: RequestInit): Promise<Response> };
}
interface CfLimiter {
  limit(o: { key: string }): Promise<{ success: boolean }>;
}
interface ResponseInit {
  webSocket?: WebSocket;
}
