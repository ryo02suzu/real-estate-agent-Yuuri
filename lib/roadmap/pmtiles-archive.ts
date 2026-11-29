// PMTiles のファイル（地番の筆・都市計画・地価・建物など）を読む入れ物。データの読み込みと地図の pmtiles:// は、すべてここを通す。
// pmtiles（4.5）は、ファイルの見出し・目次を読むのに一度失敗すると、その失敗を覚えたままにする（SharedPromiseCache）。
// そのままでは、1 回の通信の失敗で、そのデータがページを開き直すまで読めなくなる（RES-02）。
// ここでは、失敗したら入れ物（PMTiles）ごと捨て、次に読むときは新しく読み始める（止める合図での中断は失敗としない）
import { FetchSource, PMTiles, TileType, type Header, type RangeResponse, type Source } from "pmtiles";

export type Archive = {
  /** 提供元（失敗の言い方に使う） */
  source: string;
  /** タイルを読む。無い所（データの無い所・ズームの外）は undefined */
  getZxy(z: number, x: number, y: number, signal?: AbortSignal): Promise<RangeResponse | undefined>;
  getHeader(): Promise<Header>;
};

/** PMTiles のファイルの置き場所（R2 とサイトの /data。提供元の呼び方） */
const STORE = "MICHILU のデータ置き場";

const aborted = (e: unknown, signal?: AbortSignal) => !!signal?.aborted || (e as { name?: string } | null)?.name === "AbortError";

/**
 * PMTiles のファイルを開く。src は URL か読み方（試験のファイル）。sourceName は提供元（失敗の言い方に使う）。
 * 失敗したら入れ物を捨てるので、通信が戻れば次の読み込みで読める
 */
export function openArchive(src: string | Source, sourceName: string = STORE): Archive {
  let pm: PMTiles | undefined;
  const open = () => (pm ??= new PMTiles(typeof src === "string" ? new FetchSource(src) : src));
  const guard = async <T>(read: (p: PMTiles) => Promise<T>, signal?: AbortSignal): Promise<T> => {
    const p = open();
    try {
      return await read(p);
    } catch (e) {
      // 失敗を覚えた入れ物を捨てる（あとから届いた古い失敗で、新しい入れ物を捨てない）
      if (!aborted(e, signal) && pm === p) pm = undefined;
      throw e;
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
