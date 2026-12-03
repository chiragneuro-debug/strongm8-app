// Removes the sound from an MP4 / MOV (what iPhones and most Android phones
// record) on the phone, before upload, without re-encoding the picture:
//   - each audio track's box in the header is renamed "free", so players
//     see a video with no sound track, and
//   - the audio data itself is overwritten with zeros, so the sound is gone
//     from the file, not just hidden.
// Nothing moves, so every offset in the file stays valid and the file keeps
// its size. Fragmented MP4s (moof/traf) are handled the same way.
// Works on a Blob with slices, so a 150 MB video is never read into memory
// whole. Anything that isn't ISO-BMFF (e.g. WebM) comes back unchanged.

export type MuteResult = { file: File; status: "muted" | "no_audio" | "unsupported" };

type Box = { type: string; start: number; size: number; header: number };

const FREE = [0x66, 0x72, 0x65, 0x65]; // "free"
const CONTAINERS = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts", "dinf", "moof", "traf", "mvex"]);

async function bytes(blob: Blob, start: number, end: number) {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

function u32(b: Uint8Array, i: number) {
  return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
}
function u64(b: Uint8Array, i: number) {
  return u32(b, i) * 2 ** 32 + u32(b, i + 4);
}
const typeAt = (b: Uint8Array, i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);

/** Top-level boxes of the file, read header by header. */
async function topBoxes(blob: Blob): Promise<Box[] | null> {
  const out: Box[] = [];
  let pos = 0;
  while (pos + 8 <= blob.size) {
    const h = await bytes(blob, pos, Math.min(pos + 16, blob.size));
    let size = u32(h, 0);
    const type = typeAt(h, 4);
    let header = 8;
    if (size === 1) {
      if (h.length < 16) return null;
      size = u64(h, 8);
      header = 16;
    } else if (size === 0) size = blob.size - pos;
    if (size < header || pos + size > blob.size || !/^[\x20-\x7e]{4}$/.test(type)) return null;
    out.push({ type, start: pos, size, header });
    pos += size;
  }
  return out;
}

/** Child boxes of an in-memory box (offsets relative to `b`). */
function children(b: Uint8Array, start: number, end: number): Box[] {
  const out: Box[] = [];
  let pos = start;
  while (pos + 8 <= end) {
    let size = u32(b, pos);
    const type = typeAt(b, pos + 4);
    let header = 8;
    if (size === 1) {
      size = u64(b, pos + 8);
      header = 16;
    } else if (size === 0) size = end - pos;
    if (size < header || pos + size > end) break;
    out.push({ type, start: pos, size, header });
    pos += size;
  }
  return out;
}

function find(b: Uint8Array, box: Box, path: string[]): Box | null {
  let cur: Box | null = box;
  for (const t of path) {
    if (!cur) return null;
    const p: Box = cur;
    cur = children(b, p.start + p.header, p.start + p.size).find((c) => c.type === t) ?? null;
  }
  return cur;
}

const payload = (box: Box) => box.start + box.header;

function handlerOf(b: Uint8Array, trak: Box) {
  const hdlr = find(b, trak, ["mdia", "hdlr"]);
  return hdlr ? typeAt(b, payload(hdlr) + 8) : null; // version/flags 4, pre_defined 4
}

function trackIdOf(b: Uint8Array, trak: Box) {
  const tkhd = find(b, trak, ["tkhd"]);
  if (!tkhd) return null;
  const p = payload(tkhd);
  return b[p] === 1 ? u32(b, p + 4 + 16) : u32(b, p + 4 + 8);
}

/** Byte ranges of every sample in a (non-fragmented) track, from stco/co64 + stsc + stsz. */
function sampleRanges(b: Uint8Array, trak: Box): [number, number][] {
  const stbl = find(b, trak, ["mdia", "minf", "stbl"]);
  if (!stbl) return [];
  const kids = children(b, payload(stbl), stbl.start + stbl.size);
  const stco = kids.find((k) => k.type === "stco");
  const co64 = kids.find((k) => k.type === "co64");
  const stsc = kids.find((k) => k.type === "stsc");
  const stsz = kids.find((k) => k.type === "stsz");
  if ((!stco && !co64) || !stsc || !stsz) return [];

  const offsets: number[] = [];
  if (stco) {
    const n = u32(b, payload(stco) + 4);
    for (let i = 0; i < n; i++) offsets.push(u32(b, payload(stco) + 8 + i * 4));
  } else {
    const n = u32(b, payload(co64!) + 4);
    for (let i = 0; i < n; i++) offsets.push(u64(b, payload(co64!) + 8 + i * 8));
  }
  const runs: { first: number; per: number }[] = [];
  const nRuns = u32(b, payload(stsc) + 4);
  for (let i = 0; i < nRuns; i++) runs.push({ first: u32(b, payload(stsc) + 8 + i * 12), per: u32(b, payload(stsc) + 8 + i * 12 + 4) });
  const fixed = u32(b, payload(stsz) + 4);
  const count = u32(b, payload(stsz) + 8);
  const size = (i: number) => (fixed ? fixed : u32(b, payload(stsz) + 12 + i * 4));

  const ranges: [number, number][] = [];
  let sample = 0;
  for (let c = 0; c < offsets.length && sample < count; c++) {
    let r = runs.length - 1;
    while (r > 0 && runs[r].first > c + 1) r--;
    const per = runs[r]?.per ?? 0;
    let len = 0;
    for (let k = 0; k < per && sample < count; k++, sample++) len += size(sample);
    if (len) ranges.push([offsets[c], offsets[c] + len]);
  }
  return ranges;
}

/** Audio data ranges in one moof, and the traf boxes to rename. */
function fragmentAudio(b: Uint8Array, moof: Box, moofFileStart: number, audioIds: Set<number>, defaults: Map<number, number>) {
  const ranges: [number, number][] = [];
  const trafs: Box[] = [];
  for (const traf of children(b, payload(moof), moof.start + moof.size).filter((k) => k.type === "traf")) {
    const kids = children(b, payload(traf), traf.start + traf.size);
    const tfhd = kids.find((k) => k.type === "tfhd");
    if (!tfhd) continue;
    const p = payload(tfhd);
    const flags = u32(b, p) & 0xffffff;
    const id = u32(b, p + 4);
    if (!audioIds.has(id)) continue;
    trafs.push(traf);
    let q = p + 8;
    let base = moofFileStart;
    if (flags & 0x1) { base = u64(b, q); q += 8; }
    if (flags & 0x2) q += 4;
    if (flags & 0x8) q += 4;
    let defSize = defaults.get(id) ?? 0;
    if (flags & 0x10) defSize = u32(b, q);
    let cursor = base;
    for (const trun of kids.filter((k) => k.type === "trun")) {
      const t = payload(trun);
      const tf = u32(b, t) & 0xffffff;
      const n = u32(b, t + 4);
      let r = t + 8;
      if (tf & 0x1) { cursor = base + (u32(b, r) | 0); r += 4; }
      if (tf & 0x4) r += 4;
      let len = 0;
      for (let i = 0; i < n; i++) {
        if (tf & 0x100) r += 4;
        if (tf & 0x200) { len += u32(b, r); r += 4; } else len += defSize;
        if (tf & 0x400) r += 4;
        if (tf & 0x800) r += 4;
      }
      if (len) ranges.push([cursor, cursor + len]);
      cursor += len;
    }
  }
  return { ranges, trafs };
}

export async function muteVideo(file: File): Promise<MuteResult> {
  try {
    const top = await topBoxes(file);
    const moovBox = top?.find((x) => x.type === "moov");
    if (!top || !moovBox || moovBox.size > 64 * 1024 * 1024) return { file, status: "unsupported" };
    const moov = await bytes(file, moovBox.start, moovBox.start + moovBox.size);
    const root: Box = { type: "moov", start: 0, size: moov.length, header: moovBox.header };

    const traks = children(moov, payload(root), root.size).filter((k) => k.type === "trak");
    const audio = traks.filter((t) => handlerOf(moov, t) === "soun");
    if (!audio.length) return { file, status: "no_audio" };
    if (audio.length === traks.length) return { file, status: "unsupported" }; // no picture: leave it

    // What to write over: [file offset, bytes]
    const patches: { at: number; data: Uint8Array }[] = [];
    const zero: [number, number][] = [];
    for (const t of audio) {
      moov.set(FREE, t.start + 4);
      zero.push(...sampleRanges(moov, t));
    }
    patches.push({ at: moovBox.start, data: moov });

    // Fragmented MP4: audio lives in moof/traf boxes too
    const audioIds = new Set(audio.map((t) => trackIdOf(moov, t)).filter((x): x is number => x != null));
    const defaults = new Map<number, number>();
    const mvex = find(moov, root, ["mvex"]);
    if (mvex) {
      for (const trex of children(moov, payload(mvex), mvex.start + mvex.size).filter((k) => k.type === "trex")) {
        defaults.set(u32(moov, payload(trex) + 4), u32(moov, payload(trex) + 16));
      }
    }
    for (const m of top.filter((x) => x.type === "moof")) {
      if (m.size > 16 * 1024 * 1024) continue;
      const moof = await bytes(file, m.start, m.start + m.size);
      const { ranges, trafs } = fragmentAudio(moof, { ...m, start: 0 }, m.start, audioIds, defaults);
      if (!trafs.length) continue;
      for (const t of trafs) moof.set(FREE, t.start + 4);
      patches.push({ at: m.start, data: moof });
      zero.push(...ranges);
    }

    // Stitch the file back together: original slices, patched headers, zeros
    const edits = [
      ...patches.map((p) => ({ from: p.at, to: p.at + p.data.length, part: p.data as BlobPart })),
      ...zero
        .filter(([a, z]) => a >= 0 && z <= file.size && z > a)
        .map(([a, z]) => ({ from: a, to: z, part: new Uint8Array(z - a) as BlobPart })),
    ].sort((x, y) => x.from - y.from);
    const parts: BlobPart[] = [];
    let pos = 0;
    for (const e of edits) {
      if (e.from < pos) continue; // overlapping range: already covered
      if (e.from > pos) parts.push(file.slice(pos, e.from));
      parts.push(e.part);
      pos = e.to;
    }
    if (pos < file.size) parts.push(file.slice(pos));
    const out = new File(parts, `muted-${file.name}`, { type: file.type, lastModified: file.lastModified });
    return { file: out, status: "muted" };
  } catch {
    return { file, status: "unsupported" };
  }
}
