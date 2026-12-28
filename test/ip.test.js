import { describe, it, expect } from 'vitest';
import {
  normalizeIp,
  isValidIp,
  getIpVersion,
  getPublicIpVersion,
  getClientIp,
  getClientIP,
  ipDetectionHeader
} from '../src/lib/ip.js';

describe('IP utilities', () => {
  describe('normalizeIp / validation', () => {
    it('accepts valid IPv4', () => {
      expect(normalizeIp('203.0.113.10')).toBe('203.0.113.10');
      expect(isValidIp('0.0.0.0')).toBe(true);
      expect(isValidIp('255.255.255.255')).toBe(true);
    });

    it('rejects IPv4 segments with ambiguous leading zeros', () => {
      // Leading-zero dotted quads are ambiguous (often parsed as octal). Reject for safety.
      expect(normalizeIp('01.002.003.004')).toBeNull();
    });

    it('rejects invalid IPv4', () => {
      expect(normalizeIp('256.1.2.3')).toBeNull();
      expect(normalizeIp('1.2.3')).toBeNull();
      expect(normalizeIp('1.2.3.4.5')).toBeNull();
      expect(normalizeIp('abc.def.ghi.jkl')).toBeNull();
      expect(normalizeIp('')).toBeNull();
      expect(normalizeIp(null)).toBeNull();
    });

    it('accepts and canonicalizes IPv6', () => {
      expect(normalizeIp('2001:0db8:0000:0000:0000:ff00:0042:8329')).toBe('2001:db8::ff00:42:8329');
      expect(normalizeIp('2001:db8::ff00:42:8329')).toBe('2001:db8::ff00:42:8329');
      expect(normalizeIp('::1')).toBe('::1');
      expect(normalizeIp('::')).toBe('::');
      expect(normalizeIp('0:0:0:0:0:0:0:1')).toBe('::1');
      expect(normalizeIp('2001:db8::1')).toBe('2001:db8::1');
    });

    it('accepts expanded IPv6', () => {
      expect(normalizeIp('2001:0db8:0a0b:12f0:0000:0000:0000:0001')).toBe('2001:db8:a0b:12f0::1');
    });

    it('handles IPv4-mapped IPv6 by extracting IPv4 by default', () => {
      expect(normalizeIp('::ffff:127.0.0.1')).toBe('127.0.0.1');
      expect(normalizeIp('::ffff:203.0.113.10')).toBe('203.0.113.10');
      expect(normalizeIp('0:0:0:0:0:ffff:203.0.113.10')).toBe('203.0.113.10');
    });

    it('can keep IPv4-mapped IPv6 as IPv6 when extractMapped is false', () => {
      expect(normalizeIp('::ffff:127.0.0.1', { extractMapped: false })).toBe('::ffff:7f00:1');
    });

    it('strips brackets and zone id', () => {
      expect(normalizeIp('[::1]')).toBe('::1');
      expect(normalizeIp('fe80::1%eth0')).toBe('fe80::1');
    });

    it('rejects invalid IPv6', () => {
      expect(normalizeIp('gggg::1')).toBeNull();
      expect(normalizeIp('2001:db8::1::2')).toBeNull();
      expect(normalizeIp('2001:db8:1:2:3:4:5:6:7')).toBeNull();
      expect(normalizeIp(':')).toBeNull();
      expect(normalizeIp(':::')).toBeNull();
    });
  });

  describe('version detection', () => {
    it('detects IPv4', () => {
      expect(getPublicIpVersion('203.0.113.10')).toBe(4);
      expect(getIpVersion('203.0.113.10')).toBe(4);
    });

    it('detects IPv6', () => {
      expect(getPublicIpVersion('2001:db8::1')).toBe(6);
      expect(getIpVersion('2001:db8::1')).toBe(6);
    });

    it('treats IPv4-mapped IPv6 as IPv4 for public version', () => {
      expect(getPublicIpVersion('::ffff:203.0.113.10')).toBe(4);
      expect(getIpVersion('::ffff:203.0.113.10')).toBe(6);
    });

    it('returns null for invalid', () => {
      expect(getPublicIpVersion('nope')).toBeNull();
      expect(getIpVersion('nope')).toBeNull();
    });
  });

  describe('getClientIp', () => {
    function req(headers = {}, options = {}) {
      const init = { headers };
      if (Object.prototype.hasOwnProperty.call(options, 'cf')) {
        init.cf = options.cf;
      }
      return new Request('https://example.test', init);
    }

    it('prefers CF-Connecting-IP', () => {
      const result = getClientIp(
        req({ 'CF-Connecting-IP': '198.51.100.5', 'X-Forwarded-For': '203.0.113.1' }),
        { trustProxyHeaders: true }
      );
      expect(result).toEqual({ ip: '198.51.100.5', source: 'cf-connecting-ip' });
    });

    it('ignores forwarding headers when not trusted', () => {
      const result = getClientIp(
        req({ 'X-Forwarded-For': '203.0.113.1', 'X-Real-IP': '203.0.113.2' }),
        { trustProxyHeaders: false }
      );
      expect(result).toEqual({ ip: null, source: 'none' });
    });

    it('uses X-Real-IP when trusted and CF-Connecting-IP missing', () => {
      const result = getClientIp(req({ 'X-Real-IP': '203.0.113.2' }), { trustProxyHeaders: true });
      expect(result).toEqual({ ip: '203.0.113.2', source: 'x-real-ip' });
    });

    it('uses left-most X-Forwarded-For when trusted', () => {
      const result = getClientIp(req({ 'X-Forwarded-For': '203.0.113.9, 10.0.0.1, 10.0.0.2' }), {
        trustProxyHeaders: true
      });
      expect(result).toEqual({ ip: '203.0.113.9', source: 'x-forwarded-for' });
    });

    it('rejects spoofed/invalid forwarding values', () => {
      const result = getClientIp(req({ 'X-Forwarded-For': 'not-an-ip' }), {
        trustProxyHeaders: true
      });
      expect(result).toEqual({ ip: null, source: 'none' });
    });

    it('normalizes IPv6 in CF-Connecting-IP', () => {
      const result = getClientIp(req({ 'CF-Connecting-IP': '2001:DB8::1' }), {});
      expect(result).toEqual({ ip: '2001:db8::1', source: 'cf-connecting-ip' });
    });

    it('prefers real IPv6 from CF-Connecting-IPv6 over a Pseudo IPv4 value', () => {
      const result = getClientIp(
        req({
          'CF-Connecting-IP': '240.0.0.1',
          'CF-Connecting-IPv6': '2401:4900:c0f5:761f:e9d7:8b47:1124:2285'
        }),
        {}
      );
      expect(result).toEqual({
        ip: '2401:4900:c0f5:761f:e9d7:8b47:1124:2285',
        source: 'cf-connecting-ipv6'
      });
    });

    it('uses CF-Connecting-IPv6 when CF-Connecting-IP is absent and proxy trust is enabled', () => {
      const result = getClientIp(
        req({ 'CF-Connecting-IPv6': '2401:db8::1' }, { cf: { colo: 'CDG' } }),
        { trustProxyHeaders: true }
      );
      expect(result).toEqual({ ip: '2401:db8::1', source: 'cf-connecting-ipv6' });
    });

    it('uses True-Client-IP on Cloudflare-verified requests when proxy trust is enabled', () => {
      const result = getClientIp(
        req({ 'True-Client-IP': '203.0.113.7' }, { cf: { colo: 'CDG' } }),
        { trustProxyHeaders: true }
      );
      expect(result).toEqual({ ip: '203.0.113.7', source: 'true-client-ip' });
    });

    it('ignores forgeable fallback headers on Cloudflare requests by default', () => {
      const result = getClientIp(
        req(
          { 'True-Client-IP': '203.0.113.7', 'CF-Connecting-IPv6': '2401:db8::1' },
          { cf: { colo: 'CDG' } }
        ),
        {}
      );
      expect(result).toEqual({ ip: null, source: 'none' });
    });

    it('returns null for a Pseudo IPv4 without a real IPv6 address', () => {
      const request = req({ 'CF-Connecting-IP': '240.0.0.1' }, { cf: { colo: 'CDG' } });
      expect(getClientIp(request, {})).toEqual({ ip: null, source: 'none' });
      const detection = getClientIP(request, {});
      expect(detection.status).toBe('missing');
      expect(detection.reason).toBe('pseudo-ipv4-without-ipv6');
    });

    it('ignores spoofed True-Client-IP and CF-Connecting-IPv6 without Cloudflare context', () => {
      const result = getClientIp(
        req({
          'True-Client-IP': '203.0.113.7',
          'CF-Connecting-IPv6': '2401:db8::1',
          'CF-Ray': 'abc'
        }),
        {}
      );
      expect(result).toEqual({ ip: null, source: 'none' });
    });
  });

  describe('getClientIP (centralized detection + diagnostics)', () => {
    function req(headers = {}, options = {}) {
      const init = { headers };
      if (Object.prototype.hasOwnProperty.call(options, 'cf')) {
        init.cf = options.cf;
      }
      return new Request('https://example.test', init);
    }

    it('validates IPv4 and identifies version 4', () => {
      const result = getClientIP(req({ 'CF-Connecting-IP': '203.0.113.10' }));
      expect(result.ip).toBe('203.0.113.10');
      expect(result.version).toBe(4);
      expect(result.source).toBe('cf-connecting-ip');
      expect(result.status).toBe('ok');
      expect(result.reason).toBe('cf-connecting-ip');
      expect(ipDetectionHeader(result)).toBe('ok:cf-connecting-ip');
    });

    it('validates compressed IPv6 and identifies version 6', () => {
      const result = getClientIP(req({ 'CF-Connecting-IP': '2001:db8::1' }));
      expect(result.ip).toBe('2001:db8::1');
      expect(result.version).toBe(6);
      expect(result.status).toBe('ok');
    });

    it('validates expanded IPv6 and normalizes it', () => {
      const result = getClientIP(
        req({ 'CF-Connecting-IP': '2001:0db8:0000:0000:0000:0000:0000:0001' })
      );
      expect(result.ip).toBe('2001:db8::1');
      expect(result.version).toBe(6);
      expect(result.status).toBe('ok');
    });

    it('normalizes IPv4-mapped IPv6 to IPv4 version 4', () => {
      const result = getClientIP(req({ 'CF-Connecting-IP': '::ffff:203.0.113.10' }));
      expect(result.ip).toBe('203.0.113.10');
      expect(result.version).toBe(4);
      expect(result.status).toBe('ok');
    });

    it('reports invalid IPv4 without trusting forwarding headers', () => {
      const result = getClientIP(
        req({
          'CF-Connecting-IP': '999.1.2.3',
          'X-Forwarded-For': '198.51.100.1',
          'X-Real-IP': '198.51.100.2'
        })
      );
      expect(result.ip).toBeNull();
      expect(result.version).toBeNull();
      expect(result.status).toBe('invalid');
      expect(result.reason).toBe('invalid-cf-connecting-ip');
      expect(result.diagnostics.headers.cfConnectingIp).toBe('invalid');
      expect(result.diagnostics.headers.xForwardedFor).toBe('untrusted');
      expect(ipDetectionHeader(result)).toBe('invalid:invalid-cf-connecting-ip');
    });

    it('reports invalid IPv6 without fabricating an address', () => {
      const result = getClientIP(req({ 'CF-Connecting-IP': '2001:db8:::1' }));
      expect(result.ip).toBeNull();
      expect(result.version).toBeNull();
      expect(result.status).toBe('invalid');
      expect(result.reason).toBe('invalid-cf-connecting-ip');
    });

    it('reports missing trusted IP metadata distinctly from invalid values', () => {
      const result = getClientIP(req({}, { cf: { colo: 'CDG' } }));
      expect(result.ip).toBeNull();
      expect(result.version).toBeNull();
      expect(result.source).toBe('none');
      expect(result.status).toBe('missing');
      expect(result.reason).toBe('missing-trusted-ip-headers');
      expect(result.diagnostics.cfMetadataPresent).toBe(true);
      expect(result.diagnostics.headers).toEqual({
        cfConnectingIp: 'absent',
        cfConnectingIpv6: 'absent',
        trueClientIp: 'absent',
        xRealIp: 'untrusted',
        xForwardedFor: 'untrusted'
      });
      expect(ipDetectionHeader(result)).toBe('missing:missing-trusted-ip-headers');
    });

    it('handles empty and whitespace-only CF-Connecting-IP', () => {
      for (const value of ['', '   ']) {
        const result = getClientIP(req({ 'CF-Connecting-IP': value }));
        expect(result.ip).toBeNull();
        expect(result.status).toBe('missing');
        expect(result.diagnostics.headers.cfConnectingIp).toBe('absent');
      }
    });

    it('never records actual IP addresses in diagnostics', () => {
      const ips = ['203.0.113.10', '2001:db8::1', '240.0.0.1'];
      const result = getClientIP(
        req(
          {
            'CF-Connecting-IP': ips[0],
            'CF-Connecting-IPv6': ips[1],
            'True-Client-IP': ips[2],
            'X-Forwarded-For': '198.51.100.9'
          },
          { cf: { colo: 'CDG' } }
        ),
        { trustProxyHeaders: true }
      );
      const serialized =
        JSON.stringify(result.diagnostics) + JSON.stringify(ipDetectionHeader(result));
      for (const ip of ips) {
        expect(serialized).not.toContain(ip);
      }
      expect(serialized).not.toContain('198.51.100.9');
    });
  });
});
