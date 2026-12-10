import { describe, expect, it } from 'vitest'
import { draftProblem, formatPoint, inIndonesia, parseCoordinate, parsePoint } from '@/lib/geo'
import { toOutletPayload } from '@/features/outlet/schemas'

describe('parsePoint (OT-08: typed or pasted coordinates)', () => {
  it.each([
    ['-7.5559, 110.8317'],
    ['-7.5559,110.8317'],
    ['-7.5559 110.8317'],
    ['  -7.5559 ;  110.8317 '],
    ['-7,5559, 110,8317'],
    ['-7,5559,110,8317'],
    ['https://www.google.com/maps/place/Toko/@-7.5559,110.8317,17z/data=!3m1'],
    ['https://maps.google.com/?q=-7.5559,110.8317'],
  ])('reads %s', (text) => {
    expect(parsePoint(text)).toEqual({ latitude: -7.5559, longitude: 110.8317 })
  })

  it.each([[''], ['Jl. Slamet Riyadi'], ['-7.5559'], ['95, 110'], ['-7.5, 190'], ['1, 2, 3']])('refuses %s', (text) => {
    expect(parsePoint(text)).toBeNull()
  })

  it('keeps seven decimals at most', () => {
    expect(parsePoint('-7.123456789, 110.987654321')).toEqual({ latitude: -7.1234568, longitude: 110.9876543 })
  })
})

describe('single coordinates and the typed draft', () => {
  it('accepts a decimal comma and checks the range', () => {
    expect(parseCoordinate('-7,5559', 'latitude')).toBe(-7.5559)
    expect(parseCoordinate('91', 'latitude')).toBeNull()
    expect(parseCoordinate('179.5', 'longitude')).toBe(179.5)
    expect(parseCoordinate('abc', 'longitude')).toBeNull()
  })

  it('explains what is wrong with typed coordinates', () => {
    expect(draftProblem('', '')).toBeNull()
    expect(draftProblem('-7.5', '110.8')).toBeNull()
    expect(draftProblem('-7.5', '')).toContain('kosongkan keduanya')
    expect(draftProblem('-97', '110')).toContain('Garis lintang')
    expect(draftProblem('-7', 'timur')).toContain('Garis bujur')
  })

  it('flags points outside Indonesia (often swapped or a missing minus)', () => {
    expect(inIndonesia({ latitude: -7.5559, longitude: 110.8317 })).toBe(true)
    expect(inIndonesia({ latitude: 110.8317, longitude: -7.5559 })).toBe(false)
    expect(inIndonesia({ latitude: 7.5559, longitude: 110.8317 })).toBe(false)
  })

  it('formats without trailing zeros', () => {
    expect(formatPoint({ latitude: -7.5, longitude: 110.8317 })).toBe('-7.5, 110.8317')
  })
})

describe('toOutletPayload', () => {
  const base = {
    name: 'Toko',
    outlet_type_id: 't',
    region_id: 'r',
    district: 'Laweyan',
    address: '',
    whatsapp_number: '',
    sale_mode: 'cash' as const,
    visit_cycle_days: '',
    is_active: true,
    custom_fields: {},
  }

  it('sends the point as flat fields the API expects', () => {
    const payload = toOutletPayload({
      ...base,
      location: { latitude: -7.5, longitude: 110.8, source: 'gps', accuracy_m: 9 },
    })
    expect(payload).toMatchObject({
      latitude: -7.5,
      longitude: 110.8,
      location_source: 'gps',
      location_accuracy_m: 9,
    })
    expect(payload).not.toHaveProperty('location')
  })

  it('sends nulls to clear the point', () => {
    expect(toOutletPayload({ ...base, location: null })).toMatchObject({
      latitude: null,
      longitude: null,
      location_source: null,
      location_accuracy_m: null,
    })
  })
})
