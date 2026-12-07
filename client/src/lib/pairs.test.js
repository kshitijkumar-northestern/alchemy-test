import { describe, expect, it } from 'vitest'
import { PAIRS_DEFAULTS, buildPairsSeries, cointegrationStatus, toPairsRequest } from './pairs.js'

describe('toPairsRequest', () => {
  it('maps the default form to the backend field names', () => {
    expect(toPairsRequest(PAIRS_DEFAULTS)).toEqual({
      stock1: 'SPY',
      stock2: 'IWM',
      start_date: null,
      end_date: null,
      z_threshold: 1,
      exit_z: 0.25,
      rolling_window: 60,
    })
  })

  it('turns edited number fields (strings from inputs) into numbers and keeps dates', () => {
    const body = toPairsRequest({
      stock1: 'KO', stock2: 'PEP', startDate: '2024-01-02', endDate: '2025-06-30',
      zThreshold: '1.5', exitZ: '0.1', rollingWindow: '90',
    })
    expect(body).toEqual({
      stock1: 'KO',
      stock2: 'PEP',
      start_date: '2024-01-02',
      end_date: '2025-06-30',
      z_threshold: 1.5,
      exit_z: 0.1,
      rolling_window: 90,
    })
    expect(typeof body.z_threshold).toBe('number')
  })

  // A cleared number input gives '' and Number('') is 0, which would quietly run a different backtest.
  const edited = (overrides) => toPairsRequest({ ...PAIRS_DEFAULTS, zThreshold: '1.5', exitZ: '0.1', rollingWindow: '90', ...overrides })

  it.each([
    ['rolling window', 'rollingWindow', 'rolling_window', 60],
    ['entry z', 'zThreshold', 'z_threshold', 1],
    ['exit z', 'exitZ', 'exit_z', 0.25],
  ])('sends the default %s when its field is empty', (_label, field, key, fallback) => {
    expect(edited({ [field]: '' })[key]).toBe(fallback)
  })

  it.each([
    ['whitespace', '  '],
    ['an overflowing number', '1e999'],
    ['text', 'abc'],
    ['null', null],
    ['undefined', undefined],
    ['NaN', NaN],
  ])('sends the default rolling window for %s', (_label, value) => {
    expect(edited({ rollingWindow: value }).rolling_window).toBe(60)
  })

  it('leaves the other number fields alone when one falls back', () => {
    expect(edited({ exitZ: '' })).toMatchObject({ z_threshold: 1.5, exit_z: 0.25, rolling_window: 90 })
  })

  it('sends an explicitly typed 0 as 0 so the backend can reject it', () => {
    const body = edited({ zThreshold: '0', exitZ: '0', rollingWindow: '0' })
    expect(body).toMatchObject({ z_threshold: 0, exit_z: 0, rolling_window: 0 })
  })
})

describe('cointegrationStatus', () => {
  it.each([
    [null, 'na'],
    [undefined, 'na'],
    [0, 'good'],
    [0.0213, 'good'],
    [0.0499, 'good'],
    [0.05, 'bad'],
    [0.5, 'bad'],
  ])('p = %s is %s', (p, status) => {
    expect(cointegrationStatus(p)).toBe(status)
  })
})

describe('buildPairsSeries', () => {
  it('returns empty series for a missing result or missing arrays', () => {
    const empty = { price: [], spread: [], z: [], pnl: [] }
    expect(buildPairsSeries(null)).toEqual(empty)
    expect(buildPairsSeries(undefined)).toEqual(empty)
    expect(buildPairsSeries({})).toEqual(empty)
    expect(buildPairsSeries({ priceSeries: [] })).toEqual(empty)
  })

  it('rebases both legs to 100 at the first point using priceA and priceB', () => {
    const { price } = buildPairsSeries({
      priceSeries: [
        { date: '2025-01-02', priceA: 200, priceB: 50 },
        { date: '2025-01-03', priceA: 250, priceB: 25 },
        { date: '2025-01-06', priceA: 150, priceB: 100 },
      ],
    })
    expect(price).toEqual([
      { date: '2025-01-02', a: 100, b: 100 },
      { date: '2025-01-03', a: 125, b: 50 },
      { date: '2025-01-06', a: 75, b: 200 },
    ])
  })

  it('leaves a leg null throughout when its first price is missing or zero', () => {
    const { price } = buildPairsSeries({
      priceSeries: [
        { date: 'd1', priceA: 0, priceB: null },
        { date: 'd2', priceA: 10, priceB: 20 },
      ],
    })
    expect(price).toEqual([
      { date: 'd1', a: null, b: null },
      { date: 'd2', a: null, b: null },
    ])
  })

  it('keeps one leg when only the other lacks a base price', () => {
    const { price } = buildPairsSeries({
      priceSeries: [
        { date: 'd1', priceA: 40, priceB: 0 },
        { date: 'd2', priceA: 50, priceB: 5 },
      ],
    })
    expect(price.map((r) => r.a)).toEqual([100, 125])
    expect(price.map((r) => r.b)).toEqual([null, null])
  })

  it('renames the entry band and builds a [lower, upper] band only when both edges exist', () => {
    const { spread } = buildPairsSeries({
      spreadSeries: [
        { date: 'd1', spread: 1.5, mean: null, entryUpper: null, entryLower: null },
        { date: 'd2', spread: 2, mean: 1, entryUpper: 3, entryLower: -1 },
        { date: 'd3', spread: 2, mean: 1, entryUpper: 3, entryLower: null },
        { date: 'd4', spread: 2, mean: 1, entryUpper: null, entryLower: -1 },
        { date: 'd5', spread: 0, mean: 0, entryUpper: 0, entryLower: 0 },
      ],
    })
    expect(spread).toEqual([
      { date: 'd1', spread: 1.5, mean: null, upper: null, lower: null, band: null },
      { date: 'd2', spread: 2, mean: 1, upper: 3, lower: -1, band: [-1, 3] },
      { date: 'd3', spread: 2, mean: 1, upper: 3, lower: null, band: null },
      { date: 'd4', spread: 2, mean: 1, upper: null, lower: -1, band: null },
      { date: 'd5', spread: 0, mean: 0, upper: 0, lower: 0, band: [0, 0] },
    ])
  })

  it('keeps only date and z from the z-score history', () => {
    const { z } = buildPairsSeries({ zHistory: [{ date: 'd1', z: -2.78, extra: 1 }, { date: 'd2', z: null }] })
    expect(z).toEqual([{ date: 'd1', z: -2.78 }, { date: 'd2', z: null }])
  })

  it('converts cumulative return to percent and treats a missing point as flat', () => {
    const { pnl } = buildPairsSeries({
      pnlSeries: [
        { date: 'd1', cumulativeReturn: 0.25 },
        { date: 'd2', cumulativeReturn: -0.5 },
        { date: 'd3', cumulativeReturn: null },
        { date: 'd4' },
        { date: 'd5', cumulativeReturn: 0 },
      ],
    })
    expect(pnl).toEqual([
      { date: 'd1', pnl: 25 },
      { date: 'd2', pnl: -50 },
      { date: 'd3', pnl: 0 },
      { date: 'd4', pnl: 0 },
      { date: 'd5', pnl: 0 },
    ])
  })
})
