type FreeRange = {
  start: number;
  end: number;
};

type Band = {
  low: number;
  high: number;
  pieces: FreeRange[];
};

function buildFreeRanges(
  maxMessageId: number,
  usedSorted: number[],
): FreeRange[] {
  const ranges: FreeRange[] = [];
  let next = 1;
  for (const used of usedSorted) {
    if (used > next) ranges.push({ start: next, end: used - 1 });
    next = used + 1;
  }
  if (next <= maxMessageId) {
    ranges.push({ start: next, end: maxMessageId });
  }
  return ranges;
}

// Split the channel into equal ID bands. Every band contributes at most one
// sample, so a single digest always spans the whole channel evenly.
function buildBands(
  maxMessageId: number,
  bandCount: number,
  ranges: FreeRange[],
): Band[] {
  const bands: Band[] = [];
  let rangeIndex = 0;
  for (let index = 0; index < bandCount; index += 1) {
    const low = Math.floor((index * maxMessageId) / bandCount) + 1;
    const high = Math.floor(((index + 1) * maxMessageId) / bandCount);
    while (rangeIndex < ranges.length && ranges[rangeIndex]!.end < low) {
      rangeIndex += 1;
    }
    const pieces: FreeRange[] = [];
    for (
      let scan = rangeIndex;
      scan < ranges.length && ranges[scan]!.start <= high;
      scan += 1
    ) {
      const start = Math.max(ranges[scan]!.start, low);
      const end = Math.min(ranges[scan]!.end, high);
      if (start <= end) pieces.push({ start, end });
    }
    bands.push({ low, high, pieces });
  }
  return bands;
}

// Take the midpoint of the widest free piece left in the band: it is the ID
// farthest from the used IDs and earlier samples around it. Equal-width
// pieces resolve toward the band center.
function takeBandPoint(band: Band): number | null {
  let bestIndex = -1;
  let bestSpan = -1;
  let bestCenterDistance = Number.POSITIVE_INFINITY;
  const bandCenter = (band.low + band.high) / 2;
  for (let index = 0; index < band.pieces.length; index += 1) {
    const piece = band.pieces[index]!;
    const span = piece.end - piece.start;
    const centerDistance = Math.abs(
      (piece.start + piece.end) / 2 - bandCenter,
    );
    if (
      span > bestSpan ||
      (span === bestSpan && centerDistance < bestCenterDistance)
    ) {
      bestSpan = span;
      bestCenterDistance = centerDistance;
      bestIndex = index;
    }
  }
  if (bestIndex < 0) return null;

  const piece = band.pieces[bestIndex]!;
  const id = Math.floor((piece.start + piece.end) / 2);
  const remaining: FreeRange[] = [];
  if (piece.start < id) remaining.push({ start: piece.start, end: id - 1 });
  if (id < piece.end) remaining.push({ start: id + 1, end: piece.end });
  band.pieces.splice(bestIndex, 1, ...remaining);
  return id;
}

function widestBand(bands: Band[]): Band | null {
  let best: Band | null = null;
  let bestSpan = -1;
  for (const band of bands) {
    for (const piece of band.pieces) {
      const span = piece.end - piece.start;
      if (span > bestSpan) {
        bestSpan = span;
        best = band;
      }
    }
  }
  return best;
}

// Choose one unused ID per equal-width band, plus spare IDs for bands that
// have nothing free left. Covering every band keeps the digest spread across
// the whole channel; splitting the widest free piece keeps later days from
// piling up next to earlier samples. Maximizing the minimum distance instead
// says nothing about the largest gap, so whole digests drifted into whichever
// region still had the widest holes, usually the newest messages.
export function selectUnusedMessageIds(
  maxMessageId: number,
  usedMessageIds: ReadonlySet<number>,
  requestedCount: number,
): number[] {
  if (!Number.isSafeInteger(maxMessageId) || maxMessageId <= 0) return [];
  if (!Number.isSafeInteger(requestedCount) || requestedCount <= 0) return [];

  const usedSorted = Array.from(usedMessageIds)
    .filter((id) => Number.isSafeInteger(id) && id >= 1 && id <= maxMessageId)
    .sort((a, b) => a - b);
  const freeCount = maxMessageId - usedSorted.length;
  if (freeCount <= 0) return [];
  if (freeCount <= requestedCount) {
    const all: number[] = [];
    let next = 1;
    for (const used of usedSorted) {
      for (let id = next; id < used; id += 1) all.push(id);
      next = used + 1;
    }
    for (let id = next; id <= maxMessageId; id += 1) all.push(id);
    return all;
  }

  const bands = buildBands(
    maxMessageId,
    requestedCount,
    buildFreeRanges(maxMessageId, usedSorted),
  );
  const selected: number[] = [];
  let remaining = requestedCount;
  for (const band of bands) {
    if (!band.pieces.length) continue;
    const id = takeBandPoint(band);
    if (id === null) continue;
    selected.push(id);
    remaining -= 1;
  }

  while (remaining > 0) {
    const band = widestBand(bands);
    if (!band) break;
    const id = takeBandPoint(band);
    if (id === null) break;
    selected.push(id);
    remaining -= 1;
  }

  return selected.sort((a, b) => a - b);
}
