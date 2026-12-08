import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MODEL,
  ageDays,
  boardIssue,
  buildBoard,
  buildRadar,
  dataScript,
  farmSteps,
  impliedValue,
  isPreToken,
  isRankable,
  parseSnapshot,
  peerMultiples,
  stepText,
  type Snapshot,
  type SnapshotProtocol,
} from '../lib/model.ts';

function protocol(slug: string, changes: Partial<SnapshotProtocol> = {}): SnapshotProtocol {
  return {
    slug,
    name: slug,
    category: 'Lending',
    chains: ['Ethereum'],
    tvl_usd: 20_000_000,
    change_7d: 3,
    mcap_usd: null,
    listed_at: '2026-01-01',
    gecko_id: null,
    symbol: null,
    ...changes,
  };
}

function snapshot(protocols: SnapshotProtocol[], watchlist: string[] = []): Snapshot {
  return {
    as_of: '2026-11-14',
    source: 'fixture',
    floor_usd: 50_000_000,
    protocols,
    watchlist,
  };
}

test('snapshot parser rejects malformed JSON and malformed top level fields', () => {
  assert.throws(() => parseSnapshot('{'), /not JSON/);
  assert.throws(() => parseSnapshot('[]'), /not a JSON object/);
  assert.throws(() => parseSnapshot(JSON.stringify({ protocols: [] })), /as_of/);
  assert.throws(() => parseSnapshot(JSON.stringify({ as_of: '2026-11-14', source: 'x', floor_usd: -1, protocols: [], watchlist: [] })), /floor_usd/);
});

test('snapshot parser normalizes absent optional fields without inventing a token', () => {
  const raw = snapshot([protocol('plain')]);
  const result = parseSnapshot(JSON.stringify(raw));
  assert.deepEqual(result, raw);
  const missing = { ...raw, protocols: [{ slug: 'basic', name: 'Basic', tvl_usd: 2 }] };
  const parsed = parseSnapshot(JSON.stringify(missing));
  assert.equal(parsed.protocols[0]?.mcap_usd, null);
  assert.equal(parsed.protocols[0]?.symbol, null);
  assert.deepEqual(parsed.protocols[0]?.chains, []);
});

test('token classification requires all three token markers to be absent', () => {
  const base = protocol('clear');
  assert.equal(isPreToken(base), true);
  assert.equal(isPreToken({ ...base, mcap_usd: 1 }), false);
  assert.equal(isPreToken({ ...base, gecko_id: 'coin' }), false);
  assert.equal(isPreToken({ ...base, symbol: 'COIN' }), false);
});

test('rankable candidates exclude infrastructure wrappers and exchange records', () => {
  assert.equal(isRankable(protocol('candidate')), true);
  assert.equal(isRankable(protocol('bridge', { category: 'Bridge' })), false);
  assert.equal(isRankable(protocol('v2', { name: 'Pool V2' })), false);
  assert.equal(isRankable(protocol('stake', { name: 'Wrapped Ether' })), false);
  assert.equal(isRankable(protocol('cex', { name: 'Binance Savings' })), false);
});

test('age uses the sealed as-of date and handles missing dates', () => {
  assert.equal(ageDays('2026-11-14', '2026-11-13'), 1);
  assert.equal(ageDays('2026-11-14', '2026-11-15'), 0);
  assert.equal(ageDays('2026-11-14', null), null);
  assert.equal(ageDays('bad', '2026-01-01'), null);
});

test('peer multiples ignore extreme ratios and shrink sparse categories', () => {
  const data = snapshot([
    protocol('l1', { category: 'Lending', mcap_usd: 10_000_000, tvl_usd: 20_000_000 }),
    protocol('l2', { category: 'Lending', mcap_usd: 15_000_000, tvl_usd: 20_000_000 }),
    protocol('d1', { category: 'Dex', mcap_usd: 20_000_000, tvl_usd: 20_000_000 }),
    protocol('outlier', { category: 'Dex', mcap_usd: 1_000_000_000, tvl_usd: 10_000_000 }),
  ]);
  const peers = peerMultiples(data);
  assert.equal(peers.get('Dex')?.count, 1);
  assert.equal(peers.get('Lending')?.count, 2);
  assert.ok((peers.get('Dex')?.multiple ?? 0) < 1);
  assert.ok((peers.get('Other')?.multiple ?? 0) > 0);
});

test('implied value grows with TVL and retains an uncertainty range', () => {
  const peer = { multiple: 0.5, count: 4 };
  const low = impliedValue(protocol('low'), '2026-11-14', MODEL, peer);
  const high = impliedValue(protocol('high', { tvl_usd: 40_000_000 }), '2026-11-14', MODEL, peer);
  assert.ok(high.implied > low.implied);
  assert.ok(low.low < low.implied);
  assert.ok(low.high > low.implied);
  assert.ok(Number.isSafeInteger(high.implied));
});

test('growth is capped so one noisy seven-day change cannot dominate', () => {
  const peer = { multiple: 0.5, count: 4 };
  const cap = impliedValue(protocol('cap', { change_7d: 40 }), '2026-11-14', MODEL, peer);
  const extreme = impliedValue(protocol('extreme', { change_7d: 10_000 }), '2026-11-14', MODEL, peer);
  assert.equal(extreme.growthPct, MODEL.growth_cap);
  assert.equal(extreme.implied, cap.implied);
});

test('all watchlist slugs survive the early discovery floor', () => {
  const core = protocol('core', { tvl_usd: 80_000_000 });
  const early = protocol('early', { tvl_usd: 20_000_000 });
  const data = snapshot([core, early], ['core']);
  const board = buildBoard(data);
  assert.deepEqual(new Set(board.map((r) => r.slug)), new Set(['core', 'early']));
  assert.equal(boardIssue(board, data), null);
});

test('a live token is kept out of the pre-token board', () => {
  const data = snapshot([
    protocol('candidate'),
    protocol('trading', { mcap_usd: 20_000_000, symbol: 'TRD' }),
  ]);
  const { board, radar } = buildRadar(data);
  assert.deepEqual(board.map((r) => r.slug), ['candidate']);
  assert.deepEqual(radar.live.map((r) => r.slug), ['trading']);
});

test('ranking is stable across repeated builds and independent of input order', () => {
  const rows = [
    protocol('alpha', { tvl_usd: 31_000_000 }),
    protocol('beta', { tvl_usd: 35_000_000 }),
    protocol('gamma', { tvl_usd: 29_000_000 }),
  ];
  const a = buildBoard(snapshot(rows));
  const b = buildBoard(snapshot([...rows].reverse()));
  assert.deepEqual(a, b);
  assert.deepEqual(a.map((r) => r.rank), [1, 2, 3]);
  assert.ok(a[0]!.implied_value_usd >= a[1]!.implied_value_usd);
});

test('farm steps include a cost, time, and category-specific action', () => {
  const lending = farmSteps(protocol('loan'), 200).map(stepText);
  const dex = farmSteps(protocol('swap', { category: 'Dex' }), 200).map(stepText);
  assert.ok(lending.some((s) => s.includes('supply APY')));
  assert.ok(dex.some((s) => s.includes('impermanent-loss')));
  assert.ok(lending.every((s) => s.length >= 20 && s.length <= 600));
  assert.ok(lending.every((s) => s.includes('Cost:') && s.includes('Time:')));
});

test('board issue detects missing coverage and broken rank order', () => {
  const data = snapshot([protocol('one'), protocol('two', { tvl_usd: 25_000_000 })], ['one', 'two']);
  const board = buildBoard(data);
  assert.equal(boardIssue(board, data), null);
  assert.match(boardIssue(board.slice(1), data) ?? '', /misses/);
  assert.match(boardIssue([{ ...board[0]!, rank: 7 }, board[1]!], data) ?? '', /rank/);
});

test('dashboard data is a single offline script with matching board figures', () => {
  const data = snapshot([protocol('one')], ['one']);
  const { board, radar } = buildRadar(data);
  const script = dataScript(radar);
  assert.ok(script.startsWith('window.RADAR='));
  assert.ok(script.endsWith(';\n'));
  const parsed = JSON.parse(script.slice('window.RADAR='.length, -2));
  assert.equal(parsed.board_size, board.length);
  assert.equal(parsed.rows[0].implied_value_usd, board[0]?.implied_value_usd);
  assert.deepEqual(parsed.rows[0].farm_steps, board[0]?.farm_steps);
});

test('early discovery selection never replaces the complete watchlist', () => {
  const core = protocol('core', { tvl_usd: 80_000_000 });
  const early = Array.from({ length: 200 }, (_, i) =>
    protocol(`early-${i}`, { tvl_usd: 20_000_000 - i * 1000 }),
  );
  const data = snapshot([core, ...early], ['core']);
  const { board, radar } = buildRadar(data);
  assert.equal(board.length, 161);
  assert.ok(board.some((r) => r.slug === 'core'));
  assert.equal(radar.early_size, 160);
  assert.ok(!board.some((r) => r.slug === 'early-199'));
});

test('older age increases maturity without reversing the TVL signal', () => {
  const peer = { multiple: 0.4, count: 5 };
  const young = impliedValue(protocol('young', { listed_at: '2026-10-14' }), '2026-11-14', MODEL, peer);
  const old = impliedValue(protocol('old', { listed_at: '2023-01-01' }), '2026-11-14', MODEL, peer);
  assert.ok(old.maturityMult > young.maturityMult);
  assert.ok(old.implied > young.implied);
  assert.ok(old.maturityMult <= 1);
  assert.ok(young.maturityMult >= MODEL.maturity_floor);
});

test('invalid farm plans are refused before a dossier is built', () => {
  const data = snapshot([protocol('core')], ['core']);
  const [row] = buildBoard(data);
  assert.ok(row);
  assert.equal(boardIssue([row], data), null);
  const empty = { ...row, farm_steps: [] };
  assert.match(boardIssue([empty], data) ?? '', /farm steps/);
  const tooShort = { ...row, farm_steps: ['tiny', ...row.farm_steps.slice(1)] };
  assert.match(boardIssue([tooShort], data) ?? '', /farm step of/);
});
