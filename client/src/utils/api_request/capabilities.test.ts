import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAPABILITIES_FALLBACK, getCapabilities } from './capabilities';

describe('getCapabilities', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns server capabilities', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"management":true,"preview":true}', { headers: { 'Content-Type': 'application/json' } })));
    await expect(getCapabilities()).resolves.toEqual({ management: true, preview: true });
  });

  it('falls back to the legacy read-only set on failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 500 })));
    await expect(getCapabilities()).resolves.toEqual({ management: false, preview: false, zip: false });
    expect(CAPABILITIES_FALLBACK).toEqual({ management: false, preview: false, zip: false });
  });
});
