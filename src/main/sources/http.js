'use strict';

// One request, with the app's timeout and rate limit unless a test brings its own fetch.
const { createFetchWithTimeout } = require('../fetchWithTimeout');
const { createRateLimitedFetch } = require('../rateLimit');

const defaultFetch = createRateLimitedFetch(createFetchWithTimeout());

async function request(url, deps = {}) {
  const res = await (deps.fetch || defaultFetch)(String(url));
  if (!res.ok) throw Object.assign(new Error(`${new URL(url).hostname} answered ${res.status}`), { status: res.status });
  return res;
}

const https = (url) => (/^https:\/\//i.test(String(url || '')) ? String(url) : '');

module.exports = { request, https };
