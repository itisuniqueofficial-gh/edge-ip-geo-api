/**
 * Endpoint definitions are the single source of truth for routing and docs.
 * Each endpoint declares:
 * - path: canonical path
 * - methods: allowed methods
 * - description: human-readable description
 * - category: grouping for docs
 * - handler: function(meta, request, url, config) => value (plain response payload)
 * - scalar: if true, plain-text output is the raw value; otherwise JSON-stringified
 */

import { buildHttp, buildLocation, buildNetwork, buildTls } from './cloudflare.js';
import { safeHeadersSnapshot } from './headers.js';

export const API_VERSION = '1.0.0';

function metaBase(meta) {
  return {
    ip: meta.ip,
    version: meta.ipVersion
  };
}

function buildEndpoints() {
  return [
    // Basic
    {
      path: '/ip',
      methods: ['GET'],
      category: 'Basic information',
      description: 'Returns the client IP address and detected IP version.',
      scalar: false,
      handler: (meta) => metaBase(meta)
    },
    {
      path: '/ip/version',
      methods: ['GET'],
      category: 'Basic information',
      description: 'Returns the detected IP version (4 or 6).',
      scalar: true,
      handler: (meta) => (meta.ipVersion === null ? null : meta.ipVersion)
    },
    {
      path: '/country',
      methods: ['GET'],
      category: 'Basic information',
      description: 'Returns the client country code (ISO 3166-1 alpha-2) when available.',
      scalar: true,
      handler: (meta) => meta.country
    },
    {
      path: '/continent',
      methods: ['GET'],
      category: 'Basic information',
      description: 'Returns the client continent code when available.',
      scalar: true,
      handler: (meta) => meta.continent
    },
    {
      path: '/region',
      methods: ['GET'],
      category: 'Basic information',
      description: 'Returns the client region/state name when available.',
      scalar: true,
      handler: (meta) => meta.region
    },
    {
      path: '/city',
      methods: ['GET'],
      category: 'Basic information',
      description: 'Returns the client city when available.',
      scalar: true,
      handler: (meta) => meta.city
    },
    {
      path: '/postalCode',
      methods: ['GET'],
      category: 'Basic information',
      description: 'Returns the client postal code when available.',
      scalar: true,
      handler: (meta) => meta.postalCode
    },
    {
      path: '/latitude',
      methods: ['GET'],
      category: 'Basic information',
      description: 'Returns the approximate latitude when available.',
      scalar: true,
      handler: (meta) => meta.latitude
    },
    {
      path: '/longitude',
      methods: ['GET'],
      category: 'Basic information',
      description: 'Returns the approximate longitude when available.',
      scalar: true,
      handler: (meta) => meta.longitude
    },
    {
      path: '/timezone',
      methods: ['GET'],
      category: 'Basic information',
      description: 'Returns the client timezone (IANA) when available.',
      scalar: true,
      handler: (meta) => meta.timezone
    },
    {
      path: '/isp',
      methods: ['GET'],
      category: 'Basic information',
      description: 'Returns the AS organization/ISP name when available.',
      scalar: true,
      handler: (meta) => meta.asOrganization
    },
    {
      path: '/asn',
      methods: ['GET'],
      category: 'Basic information',
      description: 'Returns the Autonomous System Number (ASN) when available.',
      scalar: true,
      handler: (meta) => meta.asn
    },
    {
      path: '/colo',
      methods: ['GET'],
      category: 'Basic information',
      description: 'Returns the Cloudflare colo code serving the request when available.',
      scalar: true,
      handler: (meta) => meta.colo
    },
    {
      path: '/ua',
      methods: ['GET'],
      category: 'Basic information',
      description: 'Returns the User-Agent string sent by the client.',
      scalar: true,
      handler: (meta) => meta.userAgent
    },

    // Network
    {
      path: '/network',
      methods: ['GET'],
      category: 'Network information',
      description: 'Returns network-related information (IP, ASN, ISP, colo, protocol).',
      scalar: false,
      handler: (meta) => buildNetwork(meta)
    },
    {
      path: '/http',
      methods: ['GET'],
      category: 'Network information',
      description: 'Returns HTTP/TLS connection information for the request.',
      scalar: false,
      handler: (meta, request) => buildHttp(meta, request)
    },
    {
      path: '/tls',
      methods: ['GET'],
      category: 'Network information',
      description: 'Returns TLS information when the request used TLS.',
      scalar: false,
      handler: (meta) => buildTls(meta)
    },
    {
      path: '/headers',
      methods: ['GET'],
      category: 'Network information',
      description:
        'Returns a safe subset of request headers (sensitive headers are never exposed).',
      scalar: false,
      handler: (_meta, request) => safeHeadersSnapshot(request)
    },

    // Combined
    {
      path: '/meta',
      methods: ['GET'],
      category: 'Combined information',
      description: 'Returns a compact metadata object combining identity and location.',
      scalar: false,
      handler: (meta) => ({
        ip: meta.ip,
        version: meta.ipVersion,
        country: meta.country,
        continent: meta.continent,
        region: meta.region,
        regionCode: meta.regionCode,
        city: meta.city,
        postalCode: meta.postalCode,
        latitude: meta.latitude,
        longitude: meta.longitude,
        timezone: meta.timezone,
        isp: meta.asOrganization,
        asn: meta.asn,
        colo: meta.colo,
        userAgent: meta.userAgent
      })
    },
    {
      path: '/location',
      methods: ['GET'],
      category: 'Combined information',
      description: 'Returns location-related fields for the client IP.',
      scalar: false,
      handler: (meta) => buildLocation(meta)
    },
    {
      path: '/full',
      methods: ['GET'],
      category: 'Combined information',
      description: 'Returns the full, combined response (location, network, http, headers).',
      scalar: false,
      handler: (meta, request) => ({
        ip: meta.ip,
        version: meta.ipVersion,
        location: buildLocation(meta),
        network: buildNetwork(meta),
        http: buildHttp(meta, request),
        headers: safeHeadersSnapshot(request)
      })
    }
  ];
}

// Built once per isolate; the definitions are static and never mutated.
const ENDPOINTS = Object.freeze(buildEndpoints());
const ENDPOINTS_BY_PATH = new Map(ENDPOINTS.map((e) => [e.path, e]));

export function getEndpoints() {
  return ENDPOINTS;
}

export function getEndpointByPath(pathname) {
  return ENDPOINTS_BY_PATH.get(pathname) || null;
}

export function listEndpointPaths() {
  return getEndpoints().map((e) => e.path);
}
