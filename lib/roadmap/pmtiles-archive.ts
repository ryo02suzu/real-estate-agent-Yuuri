// PMTiles のファイル（地番の筆・都市計画・地価・建物など）を読む入れ物。データの読み込みと地図の pmtiles:// は、すべてここを通す。
// pmtiles（4.5）は、ファイルの見出し・目次を読むのに一度失敗すると、その失敗を覚えたままにする（SharedPromiseCache）。
// そのままでは、1 回の通信の失敗で、そのデータがページを開き直すまで読めなくなる（RES-02）。
// ここでは、失敗したら入れ物（PMTiles）ごと捨て、次に読むときは新しく読み始める（止める合図での中断は失敗としない）
import { EtagMismatch, FetchSource, PMTiles, TileType, type Header, type RangeResponse, type Source } from "pmtiles";
import { NetError, netRead, SOURCE } from "../net";

export type Archive = {
  /** 提供元（失敗の言い方に使う） */
  source: string;
  /** タイルを読む。無い所（データの無い所・ズームの外）は undefined */
  getZxy(z: number, x: number, y: number, signal?: AbortSignal): Promise<RangeResponse | undefined>;
  getHeader(): Promise<Header>;
};

const aborted = (e: unknown, signal?: AbortSignal) => !!signal?.aborted || (e as { name?: string } | null)?.name === "AbortError";

/**
 * HTTP の範囲指定で読む読み方。pmtiles の FetchSource と同じ読み方（範囲・ETag の食い違い・小さいファイルの 416）を、
 * lib/net.ts の読み込み（応答の無い時間で打ち切る・一時的な失敗は読み直す・失敗に種類と提供元）でする
 */
class NetSource extends FetchSource {
  constructor(
    url: string,
    private source: string,
  ) {
    super(url);
  }

  async getBytes(offset: number, length: number, signal?: AbortSignal, etag?: string): Promise<RangeResponse> {
    const headers = new Headers(this.customHeaders);
    const read = (from: number, to: number, cache?: RequestCache) => {
      headers.set("range", `bytes=${from}-${to}`);
      return netRead(this.url, { source: this.source, signal, accept: [416], init: { headers, cache, credentials: this.credentials } }, async (res) => {
        // 416（ファイルが読む範囲より小さい・ETag が変わった）は、呼ぶ側で見る
        if (res.status === 416) return { res, data: new ArrayBuffer(0) };
        let newEtag = res.headers.get("Etag");
        if (newEtag?.startsWith("W/")) newEtag = null;
        if (etag && newEtag && newEtag !== etag) {
          this.mustReload = true;
          throw new EtagMismatch(`Server returned non-matching ETag ${etag}`);
        }
        // 範囲指定に答えず、ファイル全部（ログイン画面などの HTML も）を返した
        const size = res.headers.get("Content-Length");
        if (res.status === 200 && (!size || +size > to - from + 1)) {
          void res.body?.cancel().catch(() => {});
          throw new NetError("unreadable", this.source, 200);
        }
        return { res, data: await res.arrayBuffer() };
      });
    };
    const cache: RequestCache | undefined = this.mustReload ? "reload" : this.chromeWindowsNoCache ? "no-store" : undefined;
    let got = await read(offset, offset + length - 1, cache);
    // ファイルが 16KB より小さい（見出しを読むとき）：本当の大きさで読み直す
    if (got?.res.status === 416 && offset === 0) {
      const all = got.res.headers.get("Content-Range");
      if (!all?.startsWith("bytes */")) throw new NetError("unreadable", this.source, 416);
      got = await read(0, +all.slice(8) - 1, "reload");
    }
    if (!got || got.res.status === 416) {
      this.mustReload = true;
      throw new EtagMismatch("Server returned 416");
    }
    const { res, data } = got;
    const newEtag = res.headers.get("Etag");
    return { data, etag: newEtag && !newEtag.startsWith("W/") ? newEtag : undefined, cacheControl: res.headers.get("Cache-Control") || undefined, expires: res.headers.get("Expires") || undefined };
  }
}

/**
 * PMTiles のファイルを開く。src は URL か読み方（試験のファイル）。sourceName は提供元（失敗の言い方に使う）。
 * 失敗したら入れ物を捨てるので、通信が戻れば次の読み込みで読める
 */
export function openArchive(src: string | Source, sourceName: string = SOURCE.store): Archive {
  let pm: PMTiles | undefined;
  const open = () => (pm ??= new PMTiles(typeof src === "string" ? new NetSource(src, sourceName) : src));
  const guard = async <T>(read: (p: PMTiles) => Promise<T>, signal?: AbortSignal): Promise<T> => {
    const p = open();
    try {
      return await read(p);
    } catch (e) {
      if (aborted(e, signal)) throw e;
      // 失敗を覚えた入れ物を捨てる（あとから届いた古い失敗で、新しい入れ物を捨てない）
      if (pm === p) pm = undefined;
      // ファイルの形が読めない（見出し・目次が壊れている・ファイルでないものが返った）ときも、種類と提供元の付いた失敗にする
      throw e instanceof NetError ? e : new NetError("unreadable", sourceName);
    }
  };
  return {
    source: sourceName,
    getZxy: (z, x, y, signal) => guard((p) => p.getZxy(z, x, y, signal), signal),
    getHeader: () => guard((p) => p.getHeader()),
  };
}

/** 地図の pmtiles:// が使う入れ物（ファイルの URL ごとに 1 つ） */
const mapArchives = new Map<string, Archive>();
const mapArchive = (url: string) => {
  let a = mapArchives.get(url);
  if (!a) mapArchives.set(url, (a = openArchive(url)));
  return a;
};

type ProtocolParams = { url: string; type?: string };

/**
 * maplibre の addProtocol("pmtiles", …) に渡す読み方（pmtiles の Protocol と同じ返し方。入れ物だけをここのものにする。
 * Protocol は URL ごとの PMTiles を持ち続けるので、1 回の失敗で、その地図の重ねがページを開き直すまで出なくなっていた）
 */
export async function pmtilesProtocol(params: ProtocolParams, abort: AbortController): Promise<{ data: unknown; cacheControl?: string; expires?: string }> {
  if (params.type === "json") {
    const h = await mapArchive(params.url.slice("pmtiles://".length)).getHeader();
    abort.signal.throwIfAborted();
    return { data: { tiles: [`${params.url}/{z}/{x}/{y}`], minzoom: h.minZoom, maxzoom: h.maxZoom, bounds: [h.minLon, h.minLat, h.maxLon, h.maxLat] } };
  }
  const m = params.url.match(/^pmtiles:\/\/(.+)\/(\d+)\/(\d+)\/(\d+)$/);
  if (!m) throw new Error("Invalid PMTiles protocol URL");
  const a = mapArchive(m[1]);
  const res = await a.getZxy(+m[2], +m[3], +m[4], abort.signal);
  abort.signal.throwIfAborted();
  if (res) return { data: new Uint8Array(res.data), cacheControl: res.cacheControl, expires: res.expires };
  // 無いタイル：ベクトルタイルは空のタイル、画像は無し（Protocol と同じ）
  const h = await a.getHeader();
  return { data: h.tileType === TileType.Mvt || h.tileType === TileType.Mlt ? new Uint8Array() : null };
}
