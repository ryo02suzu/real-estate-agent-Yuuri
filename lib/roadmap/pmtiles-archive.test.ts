import { open, readFile } from "node:fs/promises";
import { PMTiles, type Source } from "pmtiles";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NetError } from "../net";
import { openArchive, pmtilesProtocol } from "./pmtiles-archive";

// アプリに入っている地価のタイル（public/data/）。z13 の千代田区のタイルを読む
const PATH = "public/data/land-price-2026-2026.pmtiles";
const Z = 13;
const tileAt = (lat: number, lng: number): [number, number] => {
  const n = 2 ** Z;
  const r = (lat * Math.PI) / 180;
  return [Math.floor(((lng + 180) / 360) * n), Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)];
};
const [X, Y] = tileAt(35.6895, 139.7441);

async function bytes(offset: number, length: number): Promise<ArrayBuffer> {
  const fh = await open(PATH, "r");
  try {
    const buf = Buffer.alloc(length);
    const { bytesRead } = await fh.read(buf, 0, length, offset);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + bytesRead);
  } finally {
    await fh.close();
  }
}

/** 最初の fails 回だけ失敗する読み方（通信の失敗。アプリの読み方は読み直しても届かなかったとき NetError を投げる）。reads は読んだ範囲 */
function flaky(fails = 1, error: () => Error = () => new NetError("noanswer", "MICHILU のデータ置き場")): Source & { reads: number[] } {
  let left = fails;
  const reads: number[] = [];
  return {
    reads,
    getKey: () => PATH,
    getBytes: async (offset, length) => {
      reads.push(offset);
      if (left-- > 0) throw error();
      return { data: await bytes(offset, length) };
    },
  };
}

describe("PMTiles のファイルの入れ物（失敗したら読み直せる。RES-02）", () => {
  it("pmtiles のままだと、見出しを 1 回読めなかったファイルは、通信が戻っても読めないまま（直した理由）", async () => {
    const pm = new PMTiles(flaky(1, () => new TypeError("Failed to fetch")));
    await expect(pm.getZxy(Z, X, Y)).rejects.toThrow("Failed to fetch");
    await expect(pm.getZxy(Z, X, Y)).rejects.toThrow("Failed to fetch");
  });

  it("1 回失敗しても、次に読むときは新しく読み始めて読める", async () => {
    const src = flaky();
    const a = openArchive(src, "MICHILU のデータ置き場");
    expect(a.source).toBe("MICHILU のデータ置き場");
    await expect(a.getZxy(Z, X, Y)).rejects.toMatchObject({ kind: "noanswer", source: "MICHILU のデータ置き場" });
    const res = await a.getZxy(Z, X, Y);
    expect(res?.data.byteLength).toBeGreaterThan(0);
    const direct = await new PMTiles(flaky(0)).getZxy(Z, X, Y);
    expect(new Uint8Array(res!.data)).toEqual(new Uint8Array(direct!.data));
    // 読めたあとは見出しを読み直さない（同じ入れ物を使い続ける）
    const headers = src.reads.filter((o) => o === 0).length;
    await a.getZxy(Z, X, Y);
    expect(src.reads.filter((o) => o === 0).length).toBe(headers);
  });

  it("止める合図で中断したときは、入れ物を捨てない（見出しを読み直さない）", async () => {
    const src = flaky(0);
    const a = openArchive(src);
    await a.getHeader();
    const ac = new AbortController();
    ac.abort();
    await expect(a.getZxy(Z, X, Y, ac.signal)).rejects.toThrow();
    await a.getZxy(Z, X, Y);
    expect(src.reads.filter((o) => o === 0)).toHaveLength(1);
  });

  it("ファイルの形が読めない（PMTiles でないものが返った）ときは unreadable の失敗にする", async () => {
    const junk: Source = { getKey: () => "junk", getBytes: async (_o, length) => ({ data: new Uint8Array(length).fill(7).buffer }) };
    await expect(openArchive(junk, "MICHILU のデータ置き場").getZxy(Z, X, Y)).rejects.toMatchObject({ kind: "unreadable", source: "MICHILU のデータ置き場" });
  });
});

describe("地図の pmtiles://（maplibre の addProtocol に渡す読み方）", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("1 回目が失敗しても（ここでは断られた 403。読み直さない失敗）、次のタイルからは読める。見出しは maplibre の形で返す", async () => {
    const file = await readFile(PATH);
    let fail = 1;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (fail-- > 0) return new Response("", { status: 403 });
        const [, a, b] = /bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get("range") ?? "")!;
        const part = file.subarray(+a, +b + 1);
        return new Response(part, { status: 206, headers: { "Content-Length": String(part.length), "Content-Range": `bytes ${a}-${b}/${file.length}` } });
      }),
    );
    const url = "https://example.test/land-price.pmtiles";
    await expect(pmtilesProtocol({ url: `pmtiles://${url}/${Z}/${X}/${Y}` }, new AbortController())).rejects.toMatchObject({ kind: "blocked", status: 403 });
    const tile = await pmtilesProtocol({ url: `pmtiles://${url}/${Z}/${X}/${Y}` }, new AbortController());
    expect((tile.data as Uint8Array).byteLength).toBeGreaterThan(0);
    const json = await pmtilesProtocol({ url: `pmtiles://${url}`, type: "json" }, new AbortController());
    expect(json.data).toMatchObject({ tiles: [`pmtiles://${url}/{z}/{x}/{y}`], maxzoom: Z });
    // データの無いタイル（海の上）は空のタイル
    const [sx, sy] = tileAt(30, 150);
    const sea = await pmtilesProtocol({ url: `pmtiles://${url}/${Z}/${sx}/${sy}` }, new AbortController());
    expect(sea.data).toEqual(new Uint8Array());
  });
});
