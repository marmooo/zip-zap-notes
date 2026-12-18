// NPS density fix test for Zip Zap Notes (Deno).
// Place at the repository root and run: deno test nps-fix_test.js
import { DIFFICULTIES, thinNotes } from "../src/rhythm-game.js";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// Representative NPS: same definition as patched measureNps
// (4s sliding windows from the first note, 70th percentile).
function measureNps(times) {
  if (times.length === 0) return 0;
  const duration = times[times.length - 1] - times[0];
  if (duration <= 4) return times.length / duration;
  const counts = [];
  let left = 0, right = 0;
  const t0 = times[0];
  for (let t = t0; t + 4 <= t0 + duration; t += 1) {
    while (left < times.length && times[left] < t) left++;
    if (right < left) right = left;
    while (right < times.length && times[right] < t + 4) right++;
    counts.push(right - left);
  }
  counts.sort((a, b) => a - b);
  return counts[Math.min(counts.length - 1, Math.floor(counts.length * 0.7))] /
    4;
}

function maxInWindow(times, win) {
  let best = 0, left = 0;
  for (let right = 0; right < times.length; right++) {
    while (times[right] - times[left] >= win) left++;
    best = Math.max(best, right - left + 1);
  }
  return best;
}

// Peak simultaneously blocked lanes and the smallest free-lane run,
// evaluated at every block start (the binding instants).
function coverageStats(notes, laneCount) {
  let peak = 0;
  let minFreeRun = laneCount;
  for (const n of notes) {
    const t = n.startTime;
    const occ = new Array(laneCount).fill(false);
    let blocked = 0;
    for (const m of notes) {
      if (m.startTime <= t && t < m.endTime) {
        for (let l = m.lane; l < m.lane + m.width; l++) {
          if (!occ[l]) {
            occ[l] = true;
            blocked++;
          }
        }
      }
    }
    peak = Math.max(peak, blocked);
    let run = 0, best = 0;
    for (let l = 0; l < laneCount; l++) {
      run = occ[l] ? 0 : run + 1;
      best = Math.max(best, run);
    }
    minFreeRun = Math.min(minFreeRun, best);
  }
  return { peak, minFreeRun };
}

function avgCoverage(notes, laneCount) {
  if (notes.length === 0) return 0;
  const span = notes[notes.length - 1].startTime - notes[0].startTime;
  if (span <= 0) return 0;
  let area = 0;
  for (const n of notes) area += n.width * (n.endTime - n.startTime);
  return area / (laneCount * span);
}

function gridNotes(
  { bpm, div, dur, seconds, offset = 0, pitches = [60, 64], gap = null },
) {
  const notes = [];
  const step = 60 / bpm / div;
  for (let t = offset; t < offset + seconds; t += step) {
    if (gap && t >= gap[0] && t < gap[1]) continue;
    pitches.forEach((p, k) => {
      notes.push({
        noteNumber: p,
        startTime: t,
        endTime: t + dur,
        channel: k,
        programNumber: 0,
      });
    });
  }
  notes.sort((a, b) => a.startTime - b.startTime);
  return notes;
}

function chart(notes, diffName) {
  const result = thinNotes(notes, 6, DIFFICULTIES[diffName]);
  const times = result.map((r) => r.startTime);
  return { result, times, rep: measureNps(times) };
}

function assertInBand(name, notes, diffName) {
  const [lo, hi] = DIFFICULTIES[diffName].targetNps;
  const { result, rep } = chart(notes, diffName);
  assert(
    rep >= lo && rep <= hi,
    `${name} ${diffName}: rep=${
      rep.toFixed(2)
    } not in [${lo}, ${hi}] (chart=${result.length})`,
  );
  return { result, rep };
}

function assertInvariants(name, result, diffName, maxCover) {
  const cfg = DIFFICULTIES[diffName];
  const { peak, minFreeRun } = coverageStats(result, 6);
  assert(
    peak <= maxCover,
    `${name} ${diffName}: peak blocked lanes=${peak} > ${maxCover}`,
  );
  assert(
    minFreeRun >= 2,
    `${name} ${diffName}: minFreeRun=${minFreeRun} < 2`,
  );
  const area = avgCoverage(result, 6);
  assert(
    area <= cfg.avgCoverage * 1.3,
    `${name} ${diffName}: avg coverage=${
      area.toFixed(3)
    } vs target=${cfg.avgCoverage}`,
  );
}

// Positive control: BPM160 eighth-note grid (2-note chords merge to
// one candidate each). Old code: NORMAL rep=5.50 (band 3.2-4.8 skipped).
// Fixed code: rep=4.00.
Deno.test("grid160-8th: EASY/BASIC/NORMAL/HARD stay in band", () => {
  const grid160 = gridNotes({
    bpm: 160,
    div: 2,
    dur: 0.17,
    seconds: 100,
    offset: 1.5,
  });
  assertInBand("grid160-8th", grid160, "EASY");
  assertInBand("grid160-8th", grid160, "BASIC");
  const normal160 = assertInBand("grid160-8th", grid160, "NORMAL");
  assert(
    normal160.result.length >= 360 && normal160.result.length <= 420,
    `grid160-8th NORMAL chart=${normal160.result.length} not in [360, 420]`,
  );
  assertInBand("grid160-8th", grid160, "HARD");
  assertInvariants("grid160-8th", normal160.result, "NORMAL", 2);
});

// BLADES tempo (170 BPM eighth grid): old code NORMAL rep=5.75.
Deno.test("grid170-8th: NORMAL stays in band", () => {
  const grid170 = gridNotes({
    bpm: 170,
    div: 2,
    dur: 0.17,
    seconds: 100,
    offset: 1.411764,
  });
  assertInBand("grid170-8th", grid170, "NORMAL");
});

// EXPERT on a 16th-note grid. Old code: rep=10.75 (band 7-10).
Deno.test("grid160-16th: EXPERT stays in band", () => {
  const grid16 = gridNotes({
    bpm: 160,
    div: 4,
    dur: 0.09,
    seconds: 100,
    offset: 1.5,
  });
  const expert16 = assertInBand("grid160-16th", grid16, "EXPERT");
  assertInvariants("grid160-16th", expert16.result, "EXPERT", 3);
});

// Mixed short/long chords: the stage-2 width rescale used to push the
// final density above what the search measured (old BASIC chart=266).
// The search now measures the final chart.
Deno.test("mixed-dur: BASIC/NORMAL in band, no stage-2 inflation", () => {
  const mixed = [];
  let i = 0;
  for (let t = 1.5; t < 101.5; t += 0.1875, i++) {
    const dur = i % 2 === 0 ? 1.2 : 0.17;
    [60, 64, 67].forEach((p, k) => {
      mixed.push({
        noteNumber: p,
        startTime: t,
        endTime: t + dur,
        channel: k,
        programNumber: 0,
      });
    });
  }
  mixed.sort((a, b) => a.startTime - b.startTime);
  const mixedBasic = assertInBand("mixed-dur", mixed, "BASIC");
  assert(
    mixedBasic.result.length <= 220,
    `mixed-dur BASIC chart=${mixedBasic.result.length} > 220 (stage-2 inflation)`,
  );
  assertInBand("mixed-dur", mixed, "NORMAL");
});

// Long-note ceiling: density stays below band by design (coverage caps),
// but must never exceed it.
Deno.test("long-notes: NORMAL never exceeds band", () => {
  const longNotes = gridNotes({
    bpm: 120,
    div: 2,
    dur: 1.5,
    seconds: 100,
    offset: 1.5,
  });
  const longNormal = chart(longNotes, "NORMAL");
  assert(
    longNormal.rep <= 4.8 && longNormal.rep >= 1.0,
    `long-notes NORMAL rep=${
      longNormal.rep.toFixed(2)
    } chart=${longNormal.result.length}`,
  );
  assertInvariants("long-notes", longNormal.result, "NORMAL", 2);
});

// Sparse control: 1 note/sec stays sparse (no filling).
Deno.test("sparse: NORMAL keeps notes", () => {
  const sparse = gridNotes({
    bpm: 60,
    div: 1,
    dur: 0.4,
    seconds: 60,
    pitches: [60],
  });
  const sparseChart = chart(sparse, "NORMAL");
  assert(
    sparseChart.result.length >= 58 && sparseChart.rep <= 1.25,
    `sparse NORMAL chart=${sparseChart.result.length} rep=${
      sparseChart.rep.toFixed(2)
    }`,
  );
});

// Gap control: 10s of silence must not produce a catch-up burst.
Deno.test("gap: NORMAL in band, no burst after silence", () => {
  const gapNotes = gridNotes({
    bpm: 160,
    div: 2,
    dur: 0.17,
    seconds: 100,
    offset: 1.5,
    gap: [41.5, 51.5],
  });
  const gapChart = chart(gapNotes, "NORMAL");
  const afterGap = gapChart.times.filter((t) => t >= 51.5 && t < 52.5).length;
  assert(
    gapChart.rep >= 3.2 && gapChart.rep <= 4.8,
    `gap NORMAL rep=${
      gapChart.rep.toFixed(2)
    } not in [3.2, 4.8] (chart=${gapChart.result.length})`,
  );
  assert(
    afterGap <= 5 && maxInWindow(gapChart.times, 1) <= 6,
    `gap NORMAL burst: afterGap1s=${afterGap} max1s=${
      maxInWindow(gapChart.times, 1)
    }`,
  );
});
