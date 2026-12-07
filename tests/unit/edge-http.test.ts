import { describe, expect, it } from 'vitest';
import { corsHeaders, DEFAULT_SITE_ORIGIN } from '../../supabase/functions/_shared/http';

const req = (origin: string) => new Request('https://example.invalid/fn', { headers: { origin } });

describe('Edge Function CORS', () => {
  it('allows only the public site origin when ALLOWED_ORIGIN is not set', () => {
    expect(DEFAULT_SITE_ORIGIN).toBe('https://teamrasco.website');
    expect(corsHeaders(req('https://teamrasco.website'), undefined)['Access-Control-Allow-Origin']).toBe('https://teamrasco.website');
    expect(corsHeaders(req('https://evil.example'), undefined)['Access-Control-Allow-Origin']).toBeUndefined();
    expect(corsHeaders(req('https://teamrasco.website'), '')['Access-Control-Allow-Origin']).toBe('https://teamrasco.website');
  });
  it('uses ALLOWED_ORIGIN when set (comma separated) instead of the default', () => {
    const allowed = 'https://a.example, https://b.example';
    expect(corsHeaders(req('https://b.example'), allowed)['Access-Control-Allow-Origin']).toBe('https://b.example');
    expect(corsHeaders(req('https://teamrasco.website'), allowed)['Access-Control-Allow-Origin']).toBeUndefined();
  });
});
