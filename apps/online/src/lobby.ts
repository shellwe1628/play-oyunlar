/**
 * The waiting line of the quick match (pure): whoever says hello waits, and the first two that play
 * the same version are paired. A pair gets the id of a fresh room; the lobby then forgets both.
 */
import { readToServer, type ToPhone } from '@oyun/core/net';
import { ARENA } from '../../../games/okcu/src/sim/arena';

export interface LobbyHost {
  send(conn: string, m: ToPhone): void;
  close(conn: string): void;
  /** opens a room for a matched pair and gives its id; false when it could not */
  open(): Promise<string | null>;
  /** remembers that this connection waits, with its key (null: it does not any more) */
  mark(conn: string, key: string | null): void;
}

export class Lobby {
  private readonly line: { conn: string; key: string }[] = [];

  constructor(private readonly host: LobbyHost, waiting: Iterable<[string, string]> = []) {
    for (const [conn, key] of waiting) this.line.push({ conn, key });
  }

  get waiting(): number {
    return this.line.length;
  }

  async message(conn: string, text: unknown): Promise<void> {
    const m = readToServer(text);
    if (m?.t !== 'hello' || this.line.some((w) => w.conn === conn)) return this.refuse(conn, 'bad');
    if (m.v !== ARENA.version) return this.refuse(conn, 'old');
    // the same player again (a second tap, a new line): only the newest one waits
    for (const w of this.line.filter((x) => x.key === m.key)) this.refuse(w.conn, 'moved');
    const foe = this.line.shift();
    if (!foe) {
      this.line.push({ conn, key: m.key });
      this.host.mark(conn, m.key);
      this.host.send(conn, { t: 'queue', n: 1 });
      return;
    }
    this.host.mark(foe.conn, null);
    const id = await this.host.open().catch(() => null);
    for (const c of [foe.conn, conn]) {
      this.host.send(c, id ? { t: 'go', id } : { t: 'err', code: 'busy' });
      this.host.close(c);
    }
  }

  closed(conn: string): void {
    const i = this.line.findIndex((w) => w.conn === conn);
    if (i >= 0) this.line.splice(i, 1);
  }

  private refuse(conn: string, code: 'bad' | 'old' | 'moved'): void {
    this.closed(conn);
    this.host.mark(conn, null);
    this.host.send(conn, { t: 'err', code });
    this.host.close(conn);
  }
}
