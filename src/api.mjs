// Small read-only Onshape client: GET requests only, a hard call budget, and a disk cache.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export class BudgetError extends Error {}

export class Onshape {
  constructor({ accessKey, secretKey, base = 'https://cad.onshape.com', budget = 400, cacheDir = null, log = () => {} }) {
    this.base = new URL(base).origin;
    this.auth = 'Basic ' + Buffer.from(`${accessKey}:${secretKey}`).toString('base64');
    this.budget = budget;
    this.cacheDir = cacheDir;
    this.log = log;
    this.calls = 0;
    this.cached = 0;
    if (cacheDir) fs.mkdirSync(cacheDir, { recursive: true });
  }

  get left() { return this.budget - this.calls; }

  // `stamp` names the state of the thing being read (for example a modified date).
  // Answers are cached only when a stamp is given, so a changed document is read again.
  async get(route, { stamp = null, binary = false } = {}) {
    const url = new URL(route.startsWith('http') ? route : `${this.base}/api/v10${route}`);
    // Never send the key anywhere but the Onshape address the user chose.
    if (url.origin !== this.base) throw new Error(`Refusing to send the API key to ${url.origin}`);
    const file = this.cacheDir && stamp
      ? path.join(this.cacheDir, crypto.createHash('sha256').update(`${url}|${stamp}`).digest('hex').slice(0, 32))
      : null;
    if (file && fs.existsSync(file)) {
      this.cached++;
      const buf = fs.readFileSync(file);
      return binary ? buf : JSON.parse(buf.toString('utf8'));
    }
    const buf = await this.#fetch(url, binary);
    const value = binary ? buf : JSON.parse(buf.toString('utf8'));
    if (file) fs.writeFileSync(file, buf);
    return value;
  }

  async #fetch(url, binary) {
    for (let attempt = 0; ; attempt++) {
      if (this.calls >= this.budget) throw new BudgetError('Call budget used up');
      this.calls++;
      let res;
      try {
        res = await fetch(url, {
          redirect: 'manual',
          signal: AbortSignal.timeout(60_000),
          headers: { Authorization: this.auth, Accept: binary ? 'image/*' : 'application/json;charset=UTF-8;qs=0.09' },
        });
      } catch (e) {
        if (attempt < 2) { await sleep(1500 * (attempt + 1)); continue; }
        throw e;
      }
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      if ((res.status === 429 || res.status >= 500) && attempt < 3) {
        const wait = Math.min(60, Number(res.headers.get('retry-after')) || 2 ** (attempt + 1));
        this.log(`Onshape asked us to slow down (${res.status}). Waiting ${wait}s.`);
        await sleep(wait * 1000);
        continue;
      }
      const err = new Error(`Onshape answered ${res.status} for ${url.pathname}`);
      err.status = res.status;
      throw err;
    }
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
