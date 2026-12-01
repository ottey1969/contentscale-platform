'use strict';

const https = require('node:https');
const dns = require('node:dns').promises;
const {validateUrl, publicV4} = require('./growth-public-html-reader.cjs');

// Keep the TLS hostname and connect only to an address vetted by Growth's public reader.
async function fetchGrowthWordPressJson(raw, {headers, method = 'GET', body, signal = AbortSignal.timeout(12000), limit = 128 * 1024} = {},
 {lookup = dns.lookup, request = https.request} = {}) {
 if (!['GET','POST'].includes(method) || (method === 'GET' && body !== undefined) ||
     (method === 'POST' && (typeof body !== 'string' || Buffer.byteLength(body) > 4 * 1024 * 1024))) {
  throw Error('WORDPRESS_REQUEST_INVALID');
 }
 const url = validateUrl(raw);
 signal.throwIfAborted();
 const addresses = await lookup(url.hostname, {family: 4, all: true, verbatim: true});
 signal.throwIfAborted();
 const address = addresses.find(record => publicV4(record.address))?.address;
 if (!address) throw Error('WORDPRESS_PUBLIC_ADDRESS_REQUIRED');

 return new Promise((resolve, reject) => {
  const req = request(url, {
   method, headers, signal, agent: false, family: 4, autoSelectFamily: false, rejectUnauthorized: true,
   lookup(_hostname, _options, callback) { callback(null, address, 4); }
  }, res => {
   res.on('error', reject);
   const mime = String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
   if (res.statusCode !== (method === 'GET' ? 200 : 201) || mime !== 'application/json') {
    resolve({ok: false, status: res.statusCode});
    res.destroy();
    return;
   }
   const chunks = [];
   let bytes = 0;
   res.on('data', chunk => {
    bytes += chunk.length;
    if (bytes > limit) {
     const error = Error('WORDPRESS_RESPONSE_TOO_LARGE');
     reject(error);
     res.destroy(error);
     return;
    }
    chunks.push(chunk);
   });
   res.on('end', () => resolve({ok: true, status: res.statusCode, json: async () => JSON.parse(Buffer.concat(chunks).toString('utf8'))}));
  });
  req.on('error', reject);
  req.end(body);
 });
}

module.exports = {fetchGrowthWordPressJson};
