/**
 * Pure core for the SanctissiMissa Local Admin Public-Domain Work Selector,
 * Transform/Embedding Ingestor, and Ollama Scholar Chatbot.
 *
 * Admin/local-only tool (D-v3-11): NEVER imported by the end-user app bundle.
 * Zero runtime npm dependencies (Node 22+ built-ins only).
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, unlinkSync,
  writeFileSync, writeSync,
} from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { homedir, hostname } from 'node:os';
import { dirname, resolve } from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';

export const ALLOWED_PD_HOSTS = new Set([
  'www.gutenberg.org',
  'gutenberg.org',
  'archive.org',
  'ia800100.us.archive.org',
  'ccel.org',
  'www.ccel.org',
  'www.newadvent.org',
  'newadvent.org',
  'en.wikisource.org',
  'la.wikisource.org',
  'sacred-texts.com',
  'www.sacred-texts.com',
  'documentacatholicaomnia.eu',
  'www.documentacatholicaomnia.eu',
]);

export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const entries = Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Validates that a remote public-domain source URL uses HTTPS and targets
 * an allowlisted scholarly/PD repository (prevents SSRF to internal networks).
 */
export function assertSafePublicDomainUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) {
    throw new Error('Only https:// URLs are permitted for public-domain text fetching');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^(\d{1,3}\.){3}\d{1,3}$/.test(host) ||
    host.includes(':')
  ) {
    throw new Error(`Refused private or IP-literal host: ${host}`);
  }
  const isArchiveSubdomain = /^[a-z0-9-]+\.archive\.org$/.test(host);
  if (!ALLOWED_PD_HOSTS.has(host) && !isArchiveSubdomain) {
    throw new Error(
      `Host "${host}" is not in the allowlisted PD repositories (gutenberg.org, archive.org, ccel.org, newadvent.org, wikisource.org, sacred-texts.com, documentacatholicaomnia.eu)`,
    );
  }
  return parsed.toString();
}


const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
const PG_HOSTS = new Set(['gutenberg.org', 'www.gutenberg.org']);
const PG_START = /^\s*\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*\s*$/im;
const PG_END = /^\s*\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*\s*$/im;

const MARKUP_CLOSING = 'html|head|body|title|script|style|div|span|p|a|table|thead|tbody|tr|td|th|ul|ol|li|h[1-6]|b|i|em|strong|u|sup|sub|blockquote|pre|code|font|center';
const MARKUP_OPENING = 'html|head|body|meta|link|script|style|div|span|table|br|hr|img';
const MARKUP_RE = new RegExp(
  `<!DOCTYPE|<\\?xml|<!--|</(?:${MARKUP_CLOSING})\\s*>|<(?:${MARKUP_OPENING})(?:\\s[^<>\\n]*)?/?>`, 'i');

export function assertPlainText(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) throw new Error('Source text is empty');
  if (Buffer.byteLength(rawText, 'utf8') > MAX_SOURCE_BYTES) throw new Error('Source exceeds 12 MB');
  // L.41: form feed is page-break whitespace; a bare "<" followed by text is OCR noise, not markup.
  if (/[\x00-\x08\x0b\x0e-\x1f\x7f\ufffd]/.test(rawText) || MARKUP_RE.test(rawText)) {
    throw new Error('Source contains markup or invalid text. Supply the actual complete plain-text edition, not an HTML/catalogue page.');
  }
  return rawText;
}

async function fetchTextResponse(rawUrl, fetchImpl, stop) {
  let next = assertSafePublicDomainUrl(rawUrl);
  const signal = AbortSignal.any([AbortSignal.timeout(120000), ...(stop ? [stop] : [])]);
  for (let redirects = 0; redirects <= 5; redirects++) {
    const resp = await fetchImpl(next, {
      redirect: 'manual', signal,
      headers: { 'user-agent': 'SanctissiMissa-PD-Studio/3.0 (Local Curatorial Tool)', accept: 'text/plain' },
    });
    if ([301, 302, 303, 307, 308].includes(resp.status)) {
      const location = resp.headers.get('location');
      if (!location || redirects === 5) throw new Error('Public-domain source redirect limit or missing location');
      next = assertSafePublicDomainUrl(new URL(location, next).href);
      continue;
    }
    if (!resp.ok) return { status: resp.status, url: next };
    const mime = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (mime && mime !== 'text/plain' && mime !== 'application/octet-stream') {
      throw new Error('Source is not plain text. Supply the full-text TXT asset instead of a catalogue/HTML page.');
    }
    if (Number(resp.headers.get('content-length')) > MAX_SOURCE_BYTES) throw new Error('Source exceeds 12 MB');
    const chunks = [];
    let size = 0;
    for await (const chunk of resp.body) {
      size += chunk.byteLength;
      if (size > MAX_SOURCE_BYTES) throw new Error('Source exceeds 12 MB');
      chunks.push(chunk);
    }
    // Ignore BOM false preserves original bytes for archival hash and paste validation.
    const bytes = Buffer.concat(chunks);
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    assertPlainText(text);
    return { status: resp.status, url: next, text, byteLength: bytes.byteLength, sha256: sha256Hex(bytes) };
  }
  throw new Error('Public-domain source redirect limit exceeded');
}

export async function fetchPublicDomainText(url, fetchImpl = fetch) {
  const sourceUrl = assertSafePublicDomainUrl(url);
  const parsed = new URL(sourceUrl);
  const gutenberg = PG_HOSTS.has(parsed.hostname);
  const id = gutenberg && /^\/ebooks\/(\d+)(?:\.txt\.utf-8)?\/?$/.exec(parsed.pathname)?.[1];
  let result = await fetchTextResponse(id ? `https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt` : sourceUrl, fetchImpl);
  if (id && [404, 410].includes(result.status)) {
    result = await fetchTextResponse(`https://www.gutenberg.org/ebooks/${id}.txt.utf-8`, fetchImpl);
  }
  if (!result.text) throw new Error(`Upstream PD fetch returned HTTP ${result.status}`);
  if (gutenberg || PG_HOSTS.has(new URL(result.url).hostname)) {
    const normalized = result.text.replace(/\r\n?/g, '\n');
    const start = PG_START.exec(normalized);
    const end = PG_END.exec(normalized);
    if (!start || !end || end.index <= start.index + start[0].length) {
      throw new Error('Gutenberg full-text start/end markers are missing or incomplete. Review legacy sources manually.');
    }
  }
  return { sourceUrl, ...result };
}

/**
 * Strips Project Gutenberg header/footer boilerplate and normalizes line breaks.
 */
export function stripPublicDomainBoilerplate(rawText) {
  let text = assertPlainText(rawText).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').replace(/\f/g, '\n\n');
  const startMatch = PG_START.exec(text);
  if (Boolean(startMatch) !== PG_END.test(text)) throw new Error('Incomplete Gutenberg markers');
  if (startMatch) {
    text = text.slice(startMatch.index + startMatch[0].length);
  }
  const endMatch = PG_END.exec(text);
  if (endMatch) {
    text = text.slice(0, endMatch.index);
  }
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

function slugify(input) {
  return String(input ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'section';
}

const SECTION_HEADING_RE =
  /^(?:(?:BOOK|PART|CHAPTER|TREATISE|SECTION)\s+(?:[IVXLCDM]+|\d+)\b|(?:THE\s+)?(?:FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH|NINTH|TENTH|ELEVENTH|TWELFTH|THIRTEENTH)\s+BOOK\b|#{1,3}\s+.+)/i;

function splitBlock(text) {
  const chunks = [];
  let remaining = text;
  while (remaining.length > 1500) {
    const boundary = remaining.lastIndexOf(' ', 1500);
    const cut = boundary > 0 ? boundary : 1500;
    chunks.push(remaining.slice(0, cut));
    remaining = remaining.slice(cut).trimStart();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

/**
 * Transforms cleaned public-domain prose into SanctissiMissa's canonical
 * EditionContent v1 structure (`src/core/library/types.ts`).
 */
export function transformTextToEdition(work, rawText, opts = {}) {
  if (opts.language && opts.language !== 'en') throw new Error('Only English structured transformation is supported; do not label a monolingual source bilingual.');
  // L.48 point 3: acquired files are cleaned one by one before joining; the caller passes the result.
  const cleaned = typeof opts.cleanedText === 'string' ? opts.cleanedText : stripPublicDomainBoilerplate(rawText);
  if (!cleaned) {
    throw new Error('Source text is empty after boilerplate removal');
  }
  const paragraphs = cleaned
    .split(/\n\s*\n+/)
    .flatMap((paragraph) => {
      const parts = [];
      let prose = [];
      const flush = () => { if (prose.length) parts.push(prose.join(' ')); prose = []; };
      for (const line of paragraph.split('\n')) {
        const clean = line.trim();
        if (clean.length <= 120 && SECTION_HEADING_RE.test(clean)) { flush(); parts.push(clean); }
        else prose.push(clean.length > 120 ? clean.replace(/^#{1,3}\s+/, '') : clean);
      }
      flush();
      return parts;
    })
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const maxBlocksPerSection = opts.maxBlocksPerSection ?? 18;
  const sections = [];
  let current = {
    id: 'sec-1-introduction',
    title: 'Opening',
    blocks: [],
  };

  let blockCounter = 0;
  let sectionCounter = 1;

  const pushCurrent = () => {
    if (current.blocks.length > 0) {
      sections.push(current);
    }
  };

  for (const para of paragraphs) {
    const isHeading = para.length <= 120 && SECTION_HEADING_RE.test(para);
    if (isHeading) {
      if (current.blocks.length === 0 && current.title !== 'Opening') {
        blockCounter += 1;
        current.blocks.push({ id: `${String(work.catalogueId || 'ed').toLowerCase()}-b${blockCounter}`, text: current.title });
      }
      pushCurrent();
      sectionCounter += 1;
      const cleanTitle = para.replace(/^#{1,3}\s+/, '').trim();
      current = {
        id: `sec-${sectionCounter}-${slugify(cleanTitle)}`,
        title: cleanTitle,
        blocks: [],
      };
      continue;
    }

    for (const block of splitBlock(para)) {
    if (current.blocks.length >= maxBlocksPerSection) {
      pushCurrent();
      sectionCounter += 1;
      current = {
        id: `sec-${sectionCounter}-part-${sectionCounter}`,
        title: `${current.title.replace(/\s*\(cont\.\)$/, '')} (cont.)`,
        blocks: [],
      };
    }

    blockCounter += 1;
    current.blocks.push({
      id: `${String(work.catalogueId || 'ed').toLowerCase()}-b${blockCounter}`,
      text: block,
    });
    }
  }
  if (current.blocks.length === 0 && current.title !== 'Opening') {
    blockCounter += 1;
    current.blocks.push({ id: `${String(work.catalogueId || 'ed').toLowerCase()}-b${blockCounter}`, text: current.title });
  }
  pushCurrent();

  if (sections.length === 0) {
    throw new Error('No readable prose blocks could be extracted from the source text');
  }

  const editionId = opts.editionId || work.editionId || `${slugify(work.title.split(',')[0])}-en`;
  if (!/^[a-z0-9][a-z0-9-]{2,80}$/.test(editionId)) throw new Error('Invalid edition ID');
  const content = {
    schemaVersion: 1,
    editionId,
    workId: work.id,
    catalogueId: work.catalogueId,
    title: work.title,
    author: work.author,
    version: opts.version || '1.0.0',
    language: 'en',
    provenance: opts.provenance?.trim() || work.sourceNotes || 'Source provenance unreviewed.',
    rightsSummary:
      opts.rightsSummary ||
      'Rights unreviewed — not cleared for publication.',
    sections,
  };

  const canonical = canonicalJson(content);
  const bytes = Buffer.from(canonical, 'utf8');
  return {
    editionId,
    content,
    canonicalBytes: bytes,
    sha256: sha256Hex(bytes),
    byteLength: bytes.byteLength,
  };
}

/**
 * Separates historical recorded publication, exact byte verification and editorial fullness.
 */
const KNOWN_EXCERPTS = new Set([
  'confessions-en', 'imitation-of-christ-en', 'introduction-to-the-devout-life-en',
  'true-devotion-to-the-blessed-virgin-en', 'haydock-commentary-en',
]);
export function loadAdminCatalogue(repoRoot) {
  const seed = JSON.parse(readFileSync(resolve(repoRoot, 'content/library/catalogue.seed.json'), 'utf8'));
  const editionsDoc = JSON.parse(readFileSync(resolve(repoRoot, 'content/library/editions.json'), 'utf8'));
  const serviceDoc = JSON.parse(readFileSync(resolve(repoRoot, 'services/bookstore/data/catalog.json'), 'utf8'));
  const editionByWork = new Map(editionsDoc.editions.map((e) => [e.workId, e]));
  const serviceByEdition = new Map(serviceDoc.editions.map((e) => [e.editionId, e]));

  return seed.works.map((w) => {
    const ed = editionByWork.get(w.id) ?? null;
    const serving = ed && serviceByEdition.get(ed.editionId);
    const recordedStatus = ed ? (ed.access === 'free' ? 'published-free' : 'published-paid') : w.publication;
    let packageIntegrity = 'not-recorded';
    let completeness = 'unreviewed';
    if (ed) {
      packageIntegrity = 'missing';
      if (serving && /^[a-z0-9][a-z0-9-]{2,80}$/.test(ed.editionId) && serving.packageFile === `${ed.editionId}.json`) {
        try {
          const bytes = readFileSync(resolve(repoRoot, 'services/bookstore/data/packages', serving.packageFile));
          const actual = sha256Hex(bytes);
          packageIntegrity = actual === ed.sha256 && actual === serving.sha256 &&
            bytes.byteLength === ed.byteLength && bytes.byteLength === serving.byteLength ? 'verified' : 'mismatch';
        } catch (error) {
          if (error.code !== 'ENOENT') packageIntegrity = 'unreadable';
        }
      }
      if (packageIntegrity === 'verified' && serving.fullTextReviewedSha256 === serving.sha256) completeness = 'reviewed';
      else if (KNOWN_EXCERPTS.has(ed.editionId)) completeness = 'excerpt';
    }
    const canPublish = packageIntegrity === 'verified' && completeness === 'reviewed';
    const status = !ed ? recordedStatus : canPublish ? recordedStatus :
      completeness === 'excerpt' ? 'EXCERPT — PUBLICATION HOLD' : 'PUBLICATION HOLD';
    return { ...w, publishedEdition: ed, recordedStatus, packageIntegrity, completeness, status };
  });
}

/**
 * Stages an immutable, unreviewed edition; never writes a live package.
 */
function writeImmutable(path, bytes) {
  const value = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (existsSync(path)) {
    if (!readFileSync(path).equals(value)) throw Object.assign(new Error(`EEXIST: ${path} holds something else`), { code: 'EEXIST' });
    return;
  }
  // The name appears only once the whole file is written.
  const unfinished = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(unfinished, value);
    renameSync(unfinished, path);
  } finally {
    rmSync(unfinished, { force: true });
  }
}
export function writeIngestedPackage(repoRoot, pkg, embeddings = null, source = {}) {
  if (!/^[a-z0-9][a-z0-9-]{2,80}$/.test(pkg.editionId) || !/^[a-f0-9]{64}$/.test(pkg.sha256) ||
      sha256Hex(pkg.canonicalBytes) !== pkg.sha256) throw new Error('Invalid staged package identity');
  if (!pkg.content.provenance?.trim() || pkg.content.provenance === 'Source provenance unreviewed.') {
    throw new Error('Explicit source provenance required before staging');
  }
  const dir = resolve(repoRoot, 'services/bookstore/acquisition/outbox', pkg.editionId, pkg.sha256);
  mkdirSync(dir, { recursive: true });
  const packagePath = resolve(dir, 'edition.json');
  const reviewPath = resolve(dir, 'review.json');
  const sourcePath = resolve(dir, 'source.txt');
  const review = {
    schemaVersion: 1, editionId: pkg.editionId, packageSha256: pkg.sha256,
    sourceSha256: source.sha256, sourceUrl: source.sourceUrl || null,
    resolvedUrl: source.resolvedUrl || null,
    completeness: 'unreviewed', rights: 'unreviewed',
    ...(source.acquiredFiles ? { acquiredFiles: source.acquiredFiles, stagedWords: source.stagedWords } : {}),
    ...(source.oneClick ? { identityConfirmed: false, startedBy: 'one-click run', ...source.oneClick } : {}),
  };
  if (!/^[a-f0-9]{64}$/.test(source.sha256 || '') || typeof source.rawText !== 'string' || sha256Hex(Buffer.from(source.rawText, 'utf8')) !== source.sha256) throw new Error('Exact source bytes and SHA-256 required');
  writeImmutable(reviewPath, canonicalJson(review));
  writeImmutable(sourcePath, Buffer.from(source.rawText, 'utf8'));
  writeImmutable(packagePath, pkg.canonicalBytes);
  let embeddingsPath = null;
  if (embeddings && Array.isArray(embeddings.vectors)) {
    embeddingsPath = resolve(dir, 'embeddings.json');
    writeImmutable(embeddingsPath, canonicalJson(embeddings));
  }
  return { packagePath, reviewPath, sourcePath, embeddingsPath, sha256: pkg.sha256, byteLength: pkg.byteLength };
}

/**
 * Ollama client supporting both local Ollama (http://127.0.0.1:11434) and
 * Ollama Cloud / remote Ollama models (via OLLAMA_HOST + optional OLLAMA_API_KEY).
 */
export class OllamaClient {
  constructor(opts = {}) {
    this.host = (opts.host || process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/$/, '');
    this.apiKey = (opts.apiKey ?? process.env.OLLAMA_API_KEY ?? '').trim() || null;
    this.fetchImpl = opts.fetchImpl || fetch;
    const endpoint = new URL(this.host);
    if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
      throw new Error('OLLAMA_HOST must be an HTTP(S) endpoint without embedded credentials');
    }
  }

  headers() {
    const h = { 'content-type': 'application/json', accept: 'application/json' };
    if (this.apiKey) h.Authorization = `Bearer ${this.apiKey}`;
    return h;
  }

  async request(operation, options = {}, timeout = 300000) {
    const url = `${this.host}${operation}`;
    try {
      const res = await this.fetchImpl(url, { ...options, redirect: 'error', headers: this.headers(), signal: AbortSignal.timeout(timeout) });
      if (!res.ok) {
        const detail = (await res.text().catch(() => '')).slice(0, 200);
        throw new Error(`HTTP ${res.status}${detail ? ': ' + detail : ''}`);
      }
      return await res.json();
    } catch (err) {
      const details = [err.message, err.cause?.code, err.cause?.message, err.code].filter(Boolean).join(' · ');
      const redacted = this.apiKey ? details.split(this.apiKey).join('[redacted]') : details;
      throw new Error(`Ollama ${operation} at ${this.host}: ${redacted}`);
    }
  }

  async listModels() {
    const data = await this.request('/api/tags', {}, 15000);
    if (!Array.isArray(data.models)) throw new Error('Ollama /api/tags did not return a model list');
    return data.models.map((m) => ({
      name: m.name,
      size: m.size ?? 0,
      modifiedAt: m.modified_at ?? null,
      embedding: /embed|nomic|bge|all-minilm/i.test(m.name || '') || m.details?.family === 'bert',
    })).filter((m) => typeof m.name === 'string' && m.name);
  }

  async chat({ model, messages, temperature = 0.3 }) {
    if (!model) throw new Error('Ollama chat model name is required');
    const data = await this.request('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ model, messages, stream: false, options: { temperature } }),
    });
    if (typeof data.message?.content !== 'string' || !data.message.content.trim()) throw new Error('Ollama /api/chat returned no answer');
    return {
      model: data.model ?? model,
      content: data.message?.content ?? '',
      doneReason: data.done_reason ?? null,
    };
  }

  async embed({ model, inputs }) {
    if (!model) throw new Error('Ollama embedding model name is required');
    const list = Array.isArray(inputs) ? inputs : [inputs];
    const data = await this.request('/api/embed', {
      method: 'POST',
      body: JSON.stringify({ model, input: list, truncate: false }),
    });
    if (!Array.isArray(data.embeddings) || data.embeddings.length !== list.length ||
        !data.embeddings[0]?.length || data.embeddings.some((v) =>
          !Array.isArray(v) || v.length !== data.embeddings[0].length || !v.every(Number.isFinite))) {
      throw new Error('Ollama /api/embed returned an invalid vector batch');
    }
    return {
      model: data.model ?? model,
      embeddings: data.embeddings ?? [],
    };
  }
}

export function buildCuratorSystemPrompt(work) {
  const workCtx = work
    ? `Selected Work: [${work.catalogueId}] ${work.title} by ${work.author} (${work.category}).
Source notes: ${work.sourceNotes || 'None recorded yet'}.
Candidate URLs: ${(work.sourceUrls || []).join(', ') || 'None'}.
Publication stage: ${work.status || work.publication}.`
    : 'No specific work selected yet.';

  return [
    'You are the local Catholic public-domain editorial assistant for SanctissiMissa (Traditional Latin Mass 1962 missal & study library).',
    'Help the operator evaluate public-domain status (pre-1929 US / life+70 or verified PD translations), locate authoritative public-domain editions (Project Gutenberg, Internet Archive, CCEL, New Advent, Wikisource), structure sections/chapters cleanly, and draft accurate historical & liturgical commentary tied to the 1962 Roman Missal.',
    'Always clearly distinguish verified public-domain translations from modern copyrighted translations. Never fabricate citations or rights clearances.',
    workCtx,
  ].join('\n\n');
}

// ---------------------------------------------------------------------------
// L.42 — recorded ingestion state of every catalogue work, in every form.
// Reads the source register, the per-work snapshot manifests and the aggregate
// receipt. Read-only: it never opens, decompresses or hashes a package archive.
// ---------------------------------------------------------------------------
const ACQUISITION_DIR = 'services/bookstore/acquisition';

function readJsonRecord(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (err) {
    return { read: err && err.code === 'ENOENT' ? 'missing' : 'unreadable', value: null };
  }
  try {
    return { read: 'ok', value: JSON.parse(text) };
  } catch {
    return { read: 'unreadable', value: null };
  }
}

function listDirectories(path) {
  try {
    return readdirSync(path, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

function sourceFromRegisterRow(row) {
  const sources = Array.isArray(row.sources) ? row.sources : [];
  return {
    status: row.status ?? null,
    sourceCompleteness: row.sourceCompleteness ?? null,
    rights: row.rights ?? null,
    fileCount: sources.length,
    totalBytes: sources.reduce((sum, s) => sum + (typeof s?.bytes === 'number' ? s.bytes : 0), 0),
  };
}

function packageFromManifest(m) {
  return {
    updatedAt: m.updatedAt,
    processing: m.processing ?? null,
    sourceStatus: m.sourceStatus ?? null,
    sourceSha256s: (m.sources ?? []).map((s) => s.sha256),
    counts: m.counts ?? {},
    sqlite: {
      sha256: m.sqlite.sha256,
      bytes: m.sqlite.bytes ?? null,
      quickCheck: m.sqlite.quickCheck ?? null,
      foreignKeyCheck: m.sqlite.foreignKeyCheck ?? null,
    },
    embedding: {
      actualRows: m.embedding?.actualRows ?? null,
      expectedRows: m.embedding?.expectedRows ?? null,
      policy: m.embedding?.policy ?? null,
    },
    cleaning: cleaningFromManifest(m.cleaning),
  };
}

// L.52.2: what the package record says was removed or put in by scan cleaning.
// null when the package was not cleaned or the record is not in the expected shape.
export const CLEANING_RULE_LABELS = {
  R1: 'scanner notice page',
  R2: 'scanner notice lines',
  R3: 'loose page numbers',
  R4: 'repeated page headings',
  R5: 'scrambled cover and end pages',
  R6: 'missing opening put back',
};
function cleaningFromManifest(c) {
  if (!c || typeof c !== 'object' || !c.rules || typeof c.rules !== 'object') return null;
  const rules = [];
  for (const rule of Object.keys(CLEANING_RULE_LABELS)) {
    const r = c.rules[rule];
    if (r && typeof r.lines === 'number' && typeof r.words === 'number') {
      rules.push({ rule, label: CLEANING_RULE_LABELS[rule], lines: r.lines, words: r.words });
    }
  }
  const removedHeadings = Array.isArray(c.removedHeadings)
    ? c.removedHeadings.filter((h) => h && typeof h.text === 'string' && typeof h.count === 'number')
        .map((h) => ({ text: h.text, count: h.count }))
    : [];
  return { filesCleaned: typeof c.filesCleaned === 'number' ? c.filesCleaned : null, rules, removedHeadings };
}

function readWorkSnapshots(processedDir, catalogueId) {
  const snapshotsDir = resolve(processedDir, catalogueId, 'snapshots');
  let selected = null;
  let snapshotCount = 0;
  let invalidSnapshots = 0;
  for (const dir of listDirectories(snapshotsDir)) {
    const { read, value: m } = readJsonRecord(resolve(snapshotsDir, dir, 'manifest.json'));
    const valid = read === 'ok' && m && typeof m === 'object' &&
      m.catalogueId === catalogueId && typeof m.updatedAt === 'string' &&
      m.sqlite?.sha256 === dir && m.archive?.rawSha256 === dir;
    if (!valid) { invalidSnapshots++; continue; }
    snapshotCount++;
    if (!selected || m.updatedAt > selected.updatedAt) selected = m;
  }
  return { package: selected ? packageFromManifest(selected) : null, snapshotCount, invalidSnapshots };
}

export function loadIngestionState(repoRoot) {
  const acquisition = resolve(repoRoot, ACQUISITION_DIR);
  const processedDir = resolve(acquisition, 'processed');
  const seed = JSON.parse(readFileSync(resolve(repoRoot, 'content/library/catalogue.seed.json'), 'utf8'));
  const catalogueIds = seed.works.map((w) => w.catalogueId);

  const register = readJsonRecord(resolve(acquisition, 'triple-source-register.json'));
  const registerRows = new Map();
  if (register.read === 'ok') {
    if (!Array.isArray(register.value?.works)) register.read = 'unreadable';
    else for (const row of register.value.works) registerRows.set(row.catalogueId, row);
  }

  const ids = new Set([...catalogueIds, ...registerRows.keys(), ...listDirectories(processedDir)]);
  const byCatalogueId = {};
  for (const id of [...ids].sort()) {
    const row = registerRows.get(id);
    byCatalogueId[id] = { source: row ? sourceFromRegisterRow(row) : null, ...readWorkSnapshots(processedDir, id), held: null };
    // L.48 point 8: a work the pipeline marked held counts as without a package.
    const marker = readJsonRecord(resolve(processedDir, id, 'HELD.json'));
    if (marker.read === 'ok' && marker.value && typeof marker.value.reason === 'string') {
      byCatalogueId[id].held = marker.value.reason;
      byCatalogueId[id].package = null;
    }
  }

  const totals = { packages: 0, withoutPackage: 0, textBlocks: 0, embeddingInputs: 0, embeddings: 0, fullyEmbedded: 0 };
  const count = (v) => (typeof v === 'number' ? v : 0);
  for (const entry of Object.values(byCatalogueId)) {
    if (!entry.package) continue;
    const c = entry.package.counts;
    totals.packages++;
    totals.textBlocks += count(c.text_blocks);
    totals.embeddingInputs += count(c.embedding_inputs);
    totals.embeddings += count(c.embeddings);
    if (count(c.embeddings) > 0 && c.embeddings === c.embedding_inputs) totals.fullyEmbedded++;
  }
  totals.withoutPackage = catalogueIds.filter((id) => !byCatalogueId[id].package).length;

  const receiptDoc = readJsonRecord(resolve(acquisition, 'triple-ingest-receipt.json'));
  const receipt = { read: receiptDoc.read, updatedAt: null, staleWorks: 0 };
  if (receiptDoc.read === 'ok') {
    if (!Array.isArray(receiptDoc.value?.works)) receipt.read = 'unreadable';
    else {
      receipt.updatedAt = receiptDoc.value.updatedAt ?? null;
      const receiptSha = new Map(receiptDoc.value.works.map((w) => [w.catalogueId, w.sqlite?.sha256]));
      for (const [id, entry] of Object.entries(byCatalogueId)) {
        if (entry.package && receiptSha.get(id) !== entry.package.sqlite.sha256) receipt.staleWorks++;
      }
    }
  }

  return { registerRead: register.read, receipt, totals, byCatalogueId };
}

// ---------------------------------------------------------------------------
// L.48 — the acquired, hash-checked file is the source; held sources are
// refused by every door; the operator sees what a text is before staging.
// ---------------------------------------------------------------------------
export const MAX_STAGE_BYTES = MAX_SOURCE_BYTES;

export function loadSourceHolds(repoRoot) {
  const doc = readJsonRecord(resolve(repoRoot, ACQUISITION_DIR, 'source-holds.json'));
  if (doc.read !== 'ok') return { read: doc.read, holds: [] };
  const holds = doc.value?.holds;
  const valid = doc.value?.schemaVersion === 1 && Array.isArray(holds) && holds.every((h) =>
    h && typeof h === 'object' && typeof h.catalogueId === 'string' && typeof h.reason === 'string' &&
    (h.repositoryPath === null || typeof h.repositoryPath === 'string'));
  return valid ? { read: 'ok', holds } : { read: 'unreadable', holds: [] };
}

function loadRegister(repoRoot) {
  const doc = readJsonRecord(resolve(repoRoot, ACQUISITION_DIR, 'triple-source-register.json'));
  if (doc.read === 'ok' && !Array.isArray(doc.value?.works)) return { read: 'unreadable', works: [] };
  return { read: doc.read, works: doc.read === 'ok' ? doc.value.works : [] };
}

function holdFor(holds, catalogueId, repositoryPath) {
  return holds.find((h) => h.catalogueId === catalogueId && h.repositoryPath === null) ||
    holds.find((h) => h.repositoryPath !== null && h.repositoryPath === repositoryPath) || null;
}

function rowState(repoRoot, holdsDoc, catalogueId, row) {
  const repositoryPath = typeof row.repositoryPath === 'string' ? row.repositoryPath : '';
  if (holdsDoc.read !== 'ok') return { reason: 'holds-unreadable' };
  const hold = holdFor(holdsDoc.holds, catalogueId, repositoryPath);
  if (hold) return { reason: 'held', holdReason: hold.reason };
  if (row.verified === false) return { reason: 'unverified' };
  if ((row.format !== undefined && row.format !== null && row.format !== 'text') || !/\.(txt|md)$/.test(repositoryPath)) return { reason: 'not-text' };
  if (!repositoryPath.startsWith(`${ACQUISITION_DIR}/`) || repositoryPath.split('/').includes('..')) return { reason: 'missing-file' };
  let bytes;
  try {
    const full = resolve(repoRoot, repositoryPath);
    if (!statSync(full).isFile()) return { reason: 'missing-file' };
    bytes = readFileSync(full);
  } catch {
    return { reason: 'missing-file' };
  }
  if (sha256Hex(bytes) !== row.sha256) return { reason: 'hash-mismatch' };
  return { reason: null, fileBytes: bytes };
}

function acquiredRows(repoRoot, catalogueId, keepBytes) {
  const register = loadRegister(repoRoot);
  const holdsDoc = loadSourceHolds(repoRoot);
  const work = register.works.find((w) => w.catalogueId === catalogueId);
  const rows = work && Array.isArray(work.sources) ? work.sources : [];
  const files = rows.map((row) => {
    const st = rowState(repoRoot, holdsDoc, catalogueId, row);
    return {
      repositoryPath: row.repositoryPath ?? null, bytes: typeof row.bytes === 'number' ? row.bytes : 0,
      sha256: row.sha256 ?? null, sourceUrl: row.sourceUrl ?? null, retrievedUrl: row.retrievedUrl ?? null,
      eligible: st.reason === null, reason: st.reason,
      ...(st.holdReason ? { holdReason: st.holdReason } : {}),
      ...(keepBytes && st.fileBytes ? { fileBytes: st.fileBytes } : {}),
    };
  });
  const whole = holdsDoc.read === 'ok' ? holdsDoc.holds.find((h) => h.catalogueId === catalogueId && h.repositoryPath === null) : null;
  return {
    registerRead: register.read, holdsRead: holdsDoc.read, workHold: whole ? whole.reason : null,
    eligibleBytes: files.reduce((sum, f) => sum + (f.eligible ? f.bytes : 0), 0), files,
  };
}

export function listAcquiredSources(repoRoot, catalogueId) {
  return acquiredRows(repoRoot, catalogueId, false);
}

export function sourceWords(cleanedText) {
  let words = 0;
  for (const line of cleanedText.split('\n')) {
    const body = line.trim().replace(/^#{1,3}\s+/, '');
    if (body) words += body.split(/\s+/).length;
  }
  return words;
}

export function stagedWords(content) {
  const count = (text) => { const t = String(text ?? '').trim(); return t ? t.split(/\s+/).length : 0; };
  let words = 0;
  for (const section of content.sections) {
    const supplied = section.title === 'Opening' || section.title.endsWith(' (cont.)') ||
      (section.blocks.length === 1 && section.blocks[0].text === section.title);
    if (!supplied) words += count(section.title);
    for (const block of section.blocks) words += count(block.text);
  }
  return words;
}

export function loadAcquiredText(repoRoot, catalogueId, repositoryPaths) {
  if (!Array.isArray(repositoryPaths) || repositoryPaths.length === 0) throw new Error('Select at least one acquired file');
  const listing = acquiredRows(repoRoot, catalogueId, true);
  const byPath = new Map(listing.files.map((f) => [f.repositoryPath, f]));
  for (const path of repositoryPaths) {
    if (!byPath.get(path)?.eligible) throw new Error(`Not an eligible acquired source: ${path}`);
  }
  const wanted = new Set(repositoryPaths);
  const chosen = listing.files.filter((f) => f.eligible && wanted.has(f.repositoryPath));
  const total = chosen.reduce((sum, f) => sum + f.fileBytes.byteLength, 0) + 2 * (chosen.length - 1);
  if (total > MAX_STAGE_BYTES) {
    throw new Error(`Selected files total ${total} bytes; the Studio stages at most ${MAX_STAGE_BYTES}. Select fewer volumes; whole multi-volume works belong to the per-work pipeline (L.33).`);
  }
  const raws = [];
  const cleaned = [];
  const files = [];
  for (const f of chosen) {
    const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(f.fileBytes);
    assertPlainText(raw);
    // Each file is cleaned on its own: the Gutenberg end marker of volume I must not cut volume II.
    const clean = stripPublicDomainBoilerplate(raw);
    raws.push(raw);
    cleaned.push(clean);
    files.push({ repositoryPath: f.repositoryPath, sha256: f.sha256, bytes: f.fileBytes.byteLength, words: sourceWords(clean) });
  }
  const text = raws.join('\n\n');
  const bytes = Buffer.from(text, 'utf8');
  return {
    text, cleanedText: cleaned.join('\n\n'), sha256: sha256Hex(bytes), byteLength: bytes.byteLength,
    words: files.reduce((sum, f) => sum + f.words, 0), files, parts: raws,
  };
}

function cleanPart(raw) {
  try { return stripPublicDomainBoilerplate(raw); } catch { return String(raw ?? '').replace(/\r\n?/g, '\n'); }
}

const ENGLISH_WORDS = new Set('the and of to that is he was for with his not which it'.split(' '));
const LATIN_WORDS = new Set('et non est ad qui ut cum quod sed de quae per ex enim'.split(' '));

export function describeSourceText(parts) {
  const cleaned = parts.map(cleanPart);
  const nonBlank = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);
  let englishHits = 0;
  let latinHits = 0;
  const tokens = cleaned.join('\n').split(/\s+/).filter(Boolean).slice(0, 20000);
  for (const token of tokens) {
    const word = token.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
    if (ENGLISH_WORDS.has(word)) englishHits++;
    if (LATIN_WORDS.has(word)) latinHits++;
  }
  const perPart = cleaned.map((text) => ({ words: sourceWords(text), firstLine: (nonBlank(text)[0] || '').slice(0, 160) }));
  return {
    firstLines: nonBlank(cleaned[0] || '').slice(0, 12).map((l) => l.slice(0, 160)),
    words: perPart.reduce((sum, p) => sum + p.words, 0),
    language: englishHits > 2 * latinHits ? 'English' : latinHits > 2 * englishHits ? 'Latin' : 'Mixed or unknown',
    englishHits, latinHits, parts: perPart,
  };
}

const FOREIGN_KINDS = ['copyright-notice', 'licence-text', 'scanner-notice', 'front-matter', 'link-list', 'site-navigation', 'starts-mid-sentence'];
const COPYRIGHT_YEAR = /(copyright|©|\(c\)).{0,20}\b(19[3-9]\d|20\d\d)\b/i;
const OLD_YEAR = /\b(1[4-8]\d\d|19[0-2]\d|1930)\b/;
const LICENCE = /creative commons|CC BY|MIT License|Permission is hereby granted/i;
const SCANNER = /Digitized\s+by\s+Google|This\s+is\s+a\s+digital\s+copy\s+of\s+a\s+book|books\s+discoverable\s+online|Google\s+Book\s+Search/i;
const LINK_ONLY = /^\s*(\d+\.\s*)?https?:\/\/\S+\s*$/;
const NAV_NAMED = /Medieval Sourcebook|Liturgia Latina Index/i;
const NAV_GENERIC = /(Home|Index|Search|Back to)\s*[|»›]/;

function frontMatterEnd(lines) {
  if ((lines[0] || '').trim() !== '---') return -1;
  for (let i = 1; i < Math.min(lines.length, 60); i++) if (lines[i].trim() === '---') return i;
  return -1;
}

export function findForeignMaterial(parts) {
  const found = new Map();
  const hit = (kind, file, lines) => {
    if (lines.length === 0) return;
    const entry = found.get(kind);
    if (entry) entry.count += lines.length;
    else found.set(kind, { kind, count: lines.length, firstLine: lines[0] + 1, file: file + 1 });
  };
  parts.forEach((raw, file) => {
    const rawLines = String(raw).replace(/\r\n?/g, '\n').split('\n');
    const matching = (test) => rawLines.map((l, i) => (test(l) ? i : -1)).filter((i) => i >= 0);
    hit('copyright-notice', file, matching((l) => /COPYRIGHTED Project Gutenberg/i.test(l) || COPYRIGHT_YEAR.test(l) ||
      (/all rights reserved/i.test(l) && !OLD_YEAR.test(l))));
    hit('licence-text', file, matching((l) => LICENCE.test(l)));
    hit('scanner-notice', file, matching((l) => SCANNER.test(l)));
    // A scanner phrase can be broken across lines; test the whole file once when no single line matched.
    if (!found.has('scanner-notice') || found.get('scanner-notice').file !== file + 1) {
      const m = SCANNER.exec(String(raw));
      if (m && matching((l) => SCANNER.test(l)).length === 0) hit('scanner-notice', file, [String(raw).slice(0, m.index).split(/\r\n?|\n/).length - 1]);
    }

    const lines = cleanPart(raw).split('\n');
    const pick = (test) => lines.map((l, i) => (test(l) ? i : -1)).filter((i) => i >= 0);
    const fmEnd = frontMatterEnd(lines);
    if (fmEnd > 0) hit('front-matter', file, [0]);
    const fileLinks = pick((l) => l.includes('file:///'));
    const linkOnly = pick((l) => LINK_ONLY.test(l));
    if (fileLinks.length || linkOnly.length >= 3) {
      hit('link-list', file, [...new Set([...fileLinks, ...(linkOnly.length >= 3 ? linkOnly : [])])].sort((a, b) => a - b));
    }
    const named = pick((l) => NAV_NAMED.test(l));
    const generic = pick((l) => NAV_GENERIC.test(l));
    if (named.length || generic.length >= 2) {
      hit('site-navigation', file, [...new Set([...named, ...(generic.length >= 2 ? generic : [])])].sort((a, b) => a - b));
    }
    const body = fmEnd > 0 ? lines.slice(fmEnd + 1) : lines;
    const offset = fmEnd > 0 ? fmEnd + 1 : 0;
    let seen = 0;
    for (let i = 0; i < body.length && seen < 12;) {
      while (i < body.length && !body[i].trim()) i++;
      if (i >= body.length) break;
      const start = i;
      while (i < body.length && body[i].trim()) i++;
      seen++;
      const paragraph = body.slice(start, i).join('\n').trim();
      if (paragraph.length > 200) {
        if (/^[^\p{L}]*\p{Ll}/u.test(paragraph.replace(/^\[[^\]]{0,40}\]\s*/, ''))) hit('starts-mid-sentence', file, [start + offset]);
        break;
      }
    }
  });
  return FOREIGN_KINDS.filter((k) => found.has(k)).map((k) => found.get(k));
}

export function normalForm(text) {
  return cleanPart(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function textWindows(normal) {
  const words = normal.split(' ');
  if (words.length < 400) return [normal];
  return [0.1, 0.3, 0.5, 0.7, 0.9].map((p) => {
    const start = Math.floor(words.length * p);
    return words.slice(start, start + 40).join(' ');
  });
}

function resembles(windows, fileNormal) {
  if (windows.length === 1) return windows[0] === fileNormal;
  return windows.filter((w) => fileNormal.includes(w)).length >= 3;
}

const normalCache = new Map();
function registerTextFiles(repoRoot) {
  const register = loadRegister(repoRoot);
  const holdsDoc = loadSourceHolds(repoRoot);
  const out = [];
  for (const work of register.works) {
    for (const row of Array.isArray(work.sources) ? work.sources : []) {
      const path = typeof row.repositoryPath === 'string' ? row.repositoryPath : '';
      if (!/\.(txt|md)$/.test(path)) continue;
      const hold = holdsDoc.read === 'ok' ? holdFor(holdsDoc.holds, work.catalogueId, path) : null;
      const state = hold ? 'held' : rowState(repoRoot, holdsDoc, work.catalogueId, row).reason === null ? 'eligible' : 'other';
      if (state === 'other') continue;
      const key = `${resolve(repoRoot)}\n${path}\n${row.sha256}`;
      let normal = normalCache.get(key);
      if (normal === undefined) {
        try {
          normal = normalForm(readFileSync(resolve(repoRoot, path), 'utf8'));
        } catch {
          normal = null;
        }
        normalCache.set(key, normal);
      }
      if (normal !== null) out.push({ path, state, reason: hold ? hold.reason : null, normal });
    }
  }
  return out;
}

export function matchHeldText(repoRoot, text) {
  const windows = textWindows(normalForm(text));
  const files = registerTextFiles(repoRoot);
  const held = files.find((f) => f.state === 'held' && resembles(windows, f.normal));
  if (!held) return null;
  if (files.some((f) => f.state === 'eligible' && resembles(windows, f.normal))) return null;
  return { heldPath: held.path, reason: held.reason };
}

function gutenbergNumber(url) {
  if (!PG_HOSTS.has(url.hostname)) return null;
  return /\/(?:ebooks|files|cache\/epub)\/[^0-9]*(\d+)/.exec(url.pathname)?.[1] ?? null;
}

export function heldAddress(repoRoot, rawUrl) {
  let url;
  try { url = new URL(rawUrl); } catch { return null; }
  const holdsDoc = loadSourceHolds(repoRoot);
  if (holdsDoc.read !== 'ok') return null;
  const number = gutenbergNumber(url);
  for (const work of loadRegister(repoRoot).works) {
    for (const row of Array.isArray(work.sources) ? work.sources : []) {
      const hold = holdFor(holdsDoc.holds, work.catalogueId, row.repositoryPath);
      if (!hold) continue;
      for (const field of ['sourceUrl', 'retrievedUrl', 'primarySourceUrl', 'resolvedUrl']) {
        if (typeof row[field] !== 'string') continue;
        let recorded;
        try { recorded = new URL(row[field]); } catch { continue; }
        if (recorded.href === url.href || (number !== null && gutenbergNumber(recorded) === number)) {
          return { heldPath: row.repositoryPath ?? null, reason: hold.reason };
        }
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Books register (ARCHITECTURE L.53): one record per work, and the operator's
// workbook in and out. scripts/library/tracker_record.py writes the same files.
// ---------------------------------------------------------------------------

export const TRACKER_DIR = 'services/bookstore/acquisition/tracker';
export const WORKBOOK_PATH = 'tools/SanctissiMissa-Content-Acquisition-and-Archive-Register.xlsx';
const TRACKER_LOCK_STALE_MS = 30_000;
const TRACKER_LOCK_WAIT_MS = 5_000;
const WORKING_STALE_MS = 30 * 60_000;

const field = (column, allowed) => ({ column, ...(allowed ? { allowed } : {}) });
/** Closed set of stored fields; the letter is the workbook column (L.53.2). */
export const TRACKER_FIELDS = {
  operator: {
    sheet: 'Catalogue',
    fields: {
      description: field('D'),
      licensingRationale: field('K'),
      rightsStatus: field('L', ['Review required', 'Existing selection reviewed; full edition pending', 'Cleared', 'Not cleared']),
      rightsDocumentationUrl: field('M'),
      clearedTerritories: field('N'),
      editionNotes: field('P'),
      contentStatus: field('Q', ['Not prepared', 'Source acquired', 'Preparing', 'Partial selections', 'Complete pending QA', 'Complete verified']),
      evernoteArchiveUrl: field('R'),
      zightArchiveUrl: field('S'),
      otherArchiveUrl: field('T'),
      liveIndexReference: field('U'),
      sharedHostDownloadUrl: field('W'),
      downloadVerification: field('X', ['Not verified', 'Verified', 'Failed']),
      publicationDecision: field('Y', ['Hold', 'Approved']),
      wooCommerceListingId: field('AA'),
    },
  },
  sources: {
    sheet: 'Sources',
    fields: { acquiredFileOrArchiveUrl: field('J'), licenceEvidenceUrl: field('K'), verificationDate: field('L') },
  },
  package: {
    sheet: 'Packages',
    fields: {
      textCompleteness: field('R'), liveDelivery: field('S'), replacementFullEditionUrl: field('T'),
      sharedHostFileUrl: field('U'), archiveChecksumUrl: field('V'),
    },
  },
};

function trackerError(status, message, extra = {}) {
  return Object.assign(new Error(message), { status }, extra);
}

const utcNow = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

function emptyTrackerRecord(catalogueId) {
  return {
    schemaVersion: 1, catalogueId, revision: 0,
    operator: {}, sources: {}, package: {},
    pipeline: { claim: null, lastRun: null, progress: null },
    studio: { working: null, lastFetch: null, lastStage: null, run: null },
  };
}

function assertCatalogueId(catalogueId) {
  if (typeof catalogueId !== 'string' || !/^C\d{3,}$/.test(catalogueId)) {
    throw trackerError(400, `Unknown work ${catalogueId}`);
  }
}

export function readTrackerRecord(repoRoot, catalogueId) {
  assertCatalogueId(catalogueId);
  try {
    return JSON.parse(readFileSync(resolve(repoRoot, TRACKER_DIR, `${catalogueId}.json`), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return emptyTrackerRecord(catalogueId);
    throw err;
  }
}

function acquireTrackerLock(lockPath, catalogueId) {
  const started = Date.now();
  for (;;) {
    try {
      return openSync(lockPath, 'wx');
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
    try {
      if (Date.now() - statSync(lockPath).mtimeMs > TRACKER_LOCK_STALE_MS) {
        unlinkSync(lockPath);
        continue;
      }
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      continue; // released between the two calls
    }
    if (Date.now() - started > TRACKER_LOCK_WAIT_MS) {
      throw trackerError(503, `Record ${catalogueId} is busy; try again`);
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
}

/** Change one record under its lock; mutate returning false writes nothing. */
export function withTrackerRecord(repoRoot, catalogueId, mutate, tool) {
  assertCatalogueId(catalogueId);
  const dir = resolve(repoRoot, TRACKER_DIR);
  mkdirSync(dir, { recursive: true });
  const lockPath = resolve(dir, `${catalogueId}.lock`);
  const fd = acquireTrackerLock(lockPath, catalogueId);
  try {
    try {
      writeSync(fd, JSON.stringify({ tool, host: hostname(), pid: process.pid, at: utcNow() }));
    } finally {
      closeSync(fd);
    }
    const record = readTrackerRecord(repoRoot, catalogueId);
    const result = mutate(record);
    if (result === false) return result;
    record.revision += 1;
    const path = resolve(dir, `${catalogueId}.json`);
    const tmp = `${path}.tmp-${process.pid}`;
    writeFileSync(tmp, `${JSON.stringify(record, null, 2)}\n`);
    renameSync(tmp, path);
    return result;
  } finally {
    rmSync(lockPath, { force: true });
  }
}

function loadSeedWorks(repoRoot) {
  return JSON.parse(readFileSync(resolve(repoRoot, 'content/library/catalogue.seed.json'), 'utf8')).works;
}

function isRealDate(value) {
  const at = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(at.getTime()) && at.toISOString().startsWith(value);
}

function checkTrackerValue(scope, name, raw) {
  const spec = Object.hasOwn(TRACKER_FIELDS, scope) && Object.hasOwn(TRACKER_FIELDS[scope].fields, name)
    ? TRACKER_FIELDS[scope].fields[name] : null;
  if (!spec) throw trackerError(400, `Unknown field ${name}`);
  const value = String(raw ?? '').trim();
  if (spec.allowed && !spec.allowed.includes(value)) {
    throw trackerError(400, `"${value}" is not one of: ${spec.allowed.join(', ')}`);
  }
  if (name === 'verificationDate' && value && !isRealDate(value)) throw trackerError(400, 'Use a date as YYYY-MM-DD');
  if (value.length > 2000) throw trackerError(400, 'At most 2000 characters');
  return value;
}

function trackerEntries(record, scope, sourceNumber) {
  return scope === 'sources' ? record.sources[String(sourceNumber)] ?? {} : record[scope];
}

export function editTrackerField(repoRoot, edit, by = 'studio', at = utcNow()) {
  const { catalogueId, scope, sourceNumber, field: name, was } = edit;
  if (!loadSeedWorks(repoRoot).some((w) => w.catalogueId === catalogueId)) {
    throw trackerError(400, `Unknown work ${catalogueId}`);
  }
  const value = checkTrackerValue(scope, name, edit.value);
  if (scope === 'sources' && !/^[1-9]\d*$/.test(String(sourceNumber))) {
    throw trackerError(400, `Unknown field ${name}`);
  }
  let saved;
  withTrackerRecord(repoRoot, catalogueId, (record) => {
    const current = trackerEntries(record, scope, sourceNumber)[name] ?? null;
    if ((current?.value ?? '') !== String(was ?? '')) {
      throw trackerError(409, 'Changed since you loaded it', { current });
    }
    if (scope === 'sources') record.sources[String(sourceNumber)] ??= {};
    trackerEntries(record, scope, sourceNumber)[name] = { value, at, by };
    saved = record;
    return true;
  }, by);
  return { record: saved };
}

const NEXT_ACTIONS = [
  'Complete text / rights review',
  'Record rights evidence / territories',
  'Archive source',
  'Record live index',
  'Verify shared-host delivery',
  'Woo listing / operator approval',
  'Ready for release review',
];

/** The workbook's column Z, the same rule and the same seven sentences (L.53.4). */
export function nextAction(s) {
  if (s.contentStatus !== 'Complete verified' || s.rightsStatus !== 'Cleared') return NEXT_ACTIONS[0];
  if (!s.rightsDocumentationUrl || !s.clearedTerritories) return NEXT_ACTIONS[1];
  if (!s.evernoteArchiveUrl && !s.zightArchiveUrl && !s.otherArchiveUrl) return NEXT_ACTIONS[2];
  if (!s.liveIndexReference) return NEXT_ACTIONS[3];
  if (!s.sharedHostDownloadUrl || s.downloadVerification !== 'Verified') return NEXT_ACTIONS[4];
  if (s.publicationDecision !== 'Approved' || !s.wooCommerceListingId) return NEXT_ACTIONS[5];
  return NEXT_ACTIONS[6];
}

const storedValues = (entries) => Object.fromEntries(Object.entries(entries).map(([k, e]) => [k, e.value]));

function trackerCounters(operators) {
  const count = (name, value) => operators.filter((o) => o[name] === value).length;
  return {
    works: operators.length,
    existingSelections: count('contentStatus', 'Partial selections'),
    completeVerified: count('contentStatus', 'Complete verified'),
    publicationApproved: count('publicationDecision', 'Approved'),
  };
}

// --- the workbook: read every cell, patch only the cells that changed (L.53.8) ---

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const NOT_THE_WORKBOOK = 'This is not the books register workbook';

function readZipEntries(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw trackerError(400, NOT_THE_WORKBOOK);
  const entries = [];
  let p = buf.readUInt32LE(end + 16);
  for (let i = buf.readUInt16LE(end + 10); i > 0; i--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw trackerError(400, NOT_THE_WORKBOOK);
    const nameLength = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    entries.push({
      name: buf.toString('utf8', p + 46, p + 46 + nameLength),
      method: buf.readUInt16LE(p + 10), time: buf.readUInt16LE(p + 12), date: buf.readUInt16LE(p + 14),
      crc: buf.readUInt32LE(p + 16), size: buf.readUInt32LE(p + 24),
      data: buf.subarray(start, start + buf.readUInt32LE(p + 20)),
    });
    p += 46 + nameLength + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return entries;
}

function writeZipEntries(entries) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const shared = Buffer.alloc(26); // the fields both headers carry, from "version needed" on
    shared.writeUInt16LE(20, 0);
    shared.writeUInt16LE(0x0800, 2);
    shared.writeUInt16LE(e.method, 4);
    shared.writeUInt16LE(e.time, 6);
    shared.writeUInt16LE(e.date, 8);
    shared.writeUInt32LE(e.crc, 10);
    shared.writeUInt32LE(e.data.length, 14);
    shared.writeUInt32LE(e.size, 18);
    shared.writeUInt16LE(name.length, 22);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    locals.push(Buffer.from([0x50, 0x4b, 3, 4]), shared, name, e.data);
    central.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), shared, tail, name);
    offset += 30 + name.length + e.data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const MAX_ENTRY_BYTES = 32 * 1024 * 1024; // the register's largest part is under 1 MB
function entryText(e) {
  try {
    return (e.method === 0 ? e.data : inflateRawSync(e.data, { maxOutputLength: MAX_ENTRY_BYTES })).toString('utf8');
  } catch {
    throw trackerError(400, NOT_THE_WORKBOOK);
  }
}
const unescapeXml = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (_, hex, dec, name) =>
  (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec))
    : { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[name]));
const escapeXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const textRuns = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1])).join('');
const CELL = /<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;

function readCells(xml, sharedText) {
  const cells = {};
  for (const [, column, row, attributes, body = ''] of xml.matchAll(CELL)) {
    const type = attributes.match(/\st="([^"]*)"/)?.[1];
    const formula = body.match(/<f[^>]*>([\s\S]*?)<\/f>/)?.[1];
    const stored = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
    let value = null;
    if (type === 's') value = sharedText[Number(stored)] ?? null;
    else if (type === 'inlineStr') value = textRuns(body);
    else if (stored !== undefined) value = unescapeXml(stored);
    if (value !== null || formula !== undefined) {
      cells[column + row] = { value, formula: formula === undefined ? null : unescapeXml(formula) };
    }
  }
  return cells;
}

export function readWorkbook(bytes) {
  let entries;
  try {
    entries = readZipEntries(Buffer.from(bytes));
  } catch (err) {
    throw err.status ? err : trackerError(400, NOT_THE_WORKBOOK);
  }
  const byName = new Map(entries.map((e) => [e.name, e]));
  const text = (name) => {
    if (!byName.has(name)) throw trackerError(400, NOT_THE_WORKBOOK);
    return entryText(byName.get(name));
  };
  const attribute = (tag, name) => unescapeXml(tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? '');
  const targets = new Map([...text('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s[^>]*>/g)]
    .map(([tag]) => [attribute(tag, 'Id'), attribute(tag, 'Target')]));
  const sharedText = byName.has('xl/sharedStrings.xml')
    ? [...text('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)]
      .map((m) => textRuns((m[1] ?? '').replace(/<rPh[\s\S]*?<\/rPh>/g, '')))
    : [];
  const sheets = {};
  for (const [tag] of text('xl/workbook.xml').matchAll(/<sheet\s[^>]*>/g)) {
    const path = `xl/${(targets.get(attribute(tag, 'r:id')) ?? '').replace(/^\/?xl\//, '')}`;
    const xml = text(path);
    sheets[attribute(tag, 'name')] = { path, xml, cells: readCells(xml, sharedText) };
  }
  for (const { sheet } of Object.values(TRACKER_FIELDS)) {
    if (!sheets[sheet]) throw trackerError(400, NOT_THE_WORKBOOK);
  }
  return { entries, sheets, from1904: /<workbookPr\s[^>]*\bdate1904="(?:1|true)"/.test(text('xl/workbook.xml')) };
}

const columnNumber = (letters) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const inlineCell = (ref, attributes, value) =>
  `<c r="${ref}"${attributes} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;

function patchSheet(xml, changes, cached) {
  const pending = new Map(Object.entries(changes));
  let out = xml.replace(CELL, (whole, column, row, attributes, body = '') => {
    const ref = column + row;
    const hasFormula = /<f[\s>]/.test(body);
    if (hasFormula && Object.hasOwn(cached, ref)) {
      return whole.replace(/<v>[\s\S]*?<\/v>/, () => `<v>${escapeXml(String(cached[ref]))}</v>`);
    }
    if (!pending.has(ref)) return whole;
    if (hasFormula) throw new Error(`Refusing to overwrite the formula in ${ref}`);
    const value = pending.get(ref);
    pending.delete(ref);
    const kept = attributes.replace(/\st="[^"]*"/, '');
    return value === '' ? `<c r="${ref}"${kept}/>` : inlineCell(ref, kept, value);
  });
  for (const [ref, value] of pending) { // cells the sheet does not hold yet
    if (value === '') continue;
    const [, column, row] = ref.match(/^([A-Z]+)(\d+)$/);
    let found = false;
    out = out.replace(new RegExp(`(<row r="${row}"[^>]*>)([\\s\\S]*?)(</row>)`), (_, open, inner, close) => {
      found = true;
      const next = [...inner.matchAll(/<c r="([A-Z]+)\d+"/g)].find((m) => columnNumber(m[1]) > columnNumber(column));
      const at = next ? next.index : inner.length;
      return open + inner.slice(0, at) + inlineCell(ref, '', value) + inner.slice(at) + close;
    });
    if (!found) throw new Error(`Row ${row} is not in the sheet`);
  }
  return out;
}

function patchWorkbook(book, edits) {
  const sheetAt = new Map(Object.entries(book.sheets).map(([name, sheet]) => [sheet.path, { name, xml: sheet.xml }]));
  return writeZipEntries(book.entries.map((entry) => {
    const sheet = sheetAt.get(entry.name);
    const edit = sheet && edits[sheet.name];
    if (!edit) return entry;
    const xml = patchSheet(sheet.xml, edit.changes ?? {}, edit.cached ?? {});
    if (xml === sheet.xml) return entry;
    const raw = Buffer.from(xml, 'utf8');
    return { ...entry, method: 8, data: deflateRawSync(raw), size: raw.length, crc: crc32(raw) };
  }));
}

/** Every row of the workbook that the tracker stores fields for. */
function workbookRows(book) {
  const rows = [];
  for (const [scope, { sheet }] of Object.entries(TRACKER_FIELDS)) {
    const { cells } = book.sheets[sheet];
    for (const ref of Object.keys(cells)) {
      const row = ref.match(/^B(\d+)$/)?.[1];
      const catalogueId = row && cells[ref].value?.trim();
      if (!catalogueId || !/^C\d{3,}$/.test(catalogueId)) continue;
      const sourceNumber = scope === 'sources' ? Number(cells[`D${row}`]?.value) : null;
      rows.push({ scope, sheet, row: Number(row), catalogueId, sourceNumber, cells });
    }
  }
  return rows;
}

/** A spreadsheet keeps a typed date as a count of days; 1904 is the other day count Excel writes. */
function dateFromSerial(value, from1904) {
  const days = Math.floor(Number(value)) - (from1904 ? 24107 : 25569);
  const at = new Date(days * 86_400_000);
  return /^\d+(?:\.\d+)?$/.test(value) && !Number.isNaN(at.getTime()) ? at.toISOString().slice(0, 10) : value;
}

const cellValue = (cells, ref) => (cells[ref]?.value ?? '').trim();

function readRepositoryWorkbook(repoRoot) {
  try {
    return readFileSync(resolve(repoRoot, WORKBOOK_PATH));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return null;
  }
}

function requireRepositoryWorkbook(repoRoot) {
  const bytes = readRepositoryWorkbook(repoRoot);
  if (!bytes) throw trackerError(404, `The workbook is not at ${WORKBOOK_PATH}`);
  return bytes;
}

export function exportWorkbook(repoRoot) {
  const book = readWorkbook(requireRepositoryWorkbook(repoRoot));
  const works = loadSeedWorks(repoRoot);
  const records = new Map(works.map((w) => [w.catalogueId, readTrackerRecord(repoRoot, w.catalogueId)]));
  const edits = Object.fromEntries(Object.values(TRACKER_FIELDS).map(({ sheet }) => [sheet, { changes: {}, cached: {} }]));
  const listed = new Set();
  for (const { scope, sheet, row, catalogueId, sourceNumber, cells } of workbookRows(book)) {
    const record = records.get(catalogueId);
    if (!record) continue;
    const entries = trackerEntries(record, scope, sourceNumber);
    for (const [name, { column }] of Object.entries(TRACKER_FIELDS[scope].fields)) {
      const value = entries[name]?.value ?? '';
      if (value !== cellValue(cells, column + row)) edits[sheet].changes[column + row] = value;
    }
    if (scope === 'operator') {
      listed.add(catalogueId);
      edits[sheet].cached[`Z${row}`] = nextAction(storedValues(entries));
    }
  }
  const counters = trackerCounters([...listed].map((id) => storedValues(records.get(id).operator)));
  Object.assign(edits.Catalogue.cached, {
    C5: counters.works, E5: counters.existingSelections, G5: counters.completeVerified, I5: counters.publicationApproved,
  });
  return {
    bytes: patchWorkbook(book, edits),
    notInWorkbook: works.map((w) => w.catalogueId).filter((id) => !listed.has(id)),
  };
}

/** Workbook cells that only mirror another record: shown, compared, never written (L.53.2). */
function mirroredCells(work, edition) {
  const link = work.sourceUrls?.[0] ?? '';
  return {
    C: work.title, E: work.author, F: work.category, G: work.id, H: link,
    // The workbook holds the notes as plain text; the catalogue marks up links and bold.
    I: (work.sourceNotes ?? '').replace(/\[([^\]]*)\]\([^)]*\)|\*\*/g, '$1'), J: work.evidence, O: edition?.editionId ?? '',
  };
}

export function diffWorkbook(repoRoot, bytes) {
  const book = readWorkbook(bytes?.length ? bytes : requireRepositoryWorkbook(repoRoot));
  const works = new Map(loadSeedWorks(repoRoot).map((w) => [w.catalogueId, w]));
  const editions = loadStoreEditions(repoRoot);
  const differences = [];
  const ignored = [];
  for (const { scope, sheet, row, catalogueId, sourceNumber, cells } of workbookRows(book)) {
    const work = works.get(catalogueId);
    if (!work) {
      ignored.push({ cell: `${sheet}!B${row}`, reason: 'unknown work' });
      continue;
    }
    const entries = trackerEntries(readTrackerRecord(repoRoot, catalogueId), scope, sourceNumber);
    for (const [name, { column }] of Object.entries(TRACKER_FIELDS[scope].fields)) {
      const stored = cellValue(cells, column + row);
      const workbook = name === 'verificationDate' ? dateFromSerial(stored, book.from1904) : stored;
      const tracker = entries[name]?.value ?? '';
      if (workbook === tracker) continue;
      try {
        checkTrackerValue(scope, name, workbook);
      } catch {
        ignored.push({ cell: `${sheet}!${column}${row}`, reason: 'not an allowed value' });
        continue;
      }
      differences.push({ catalogueId, scope, sourceNumber, field: name, tracker, workbook });
    }
    if (scope !== 'operator') continue;
    for (const [column, value] of Object.entries(mirroredCells(work, editions.get(catalogueId)))) {
      if (cellValue(cells, column + row) !== String(value ?? '').trim()) {
        ignored.push({ cell: `${sheet}!${column}${row}`, reason: 'comes from the catalogue' });
      }
    }
  }
  return { differences, ignored };
}

export function applyWorkbookDifferences(repoRoot, differences, at = utcNow()) {
  if (!Array.isArray(differences)) throw trackerError(400, 'Tick at least one line');
  let applied = 0;
  const conflicts = [];
  for (const d of differences) {
    try {
      editTrackerField(repoRoot, { ...d, was: d.tracker, value: d.workbook }, 'workbook-import', at);
      applied++;
    } catch (err) {
      if (err.status !== 409) throw err;
      conflicts.push({ ...d, current: err.current });
    }
  }
  return { applied, conflicts };
}

// --- what is true right now, worked out on every load (L.53.3) ---

function loadStoreEditions(repoRoot) {
  const { editions } = JSON.parse(readFileSync(resolve(repoRoot, 'services/bookstore/data/catalog.json'), 'utf8'));
  return new Map(editions.map((e) => [e.catalogueId, e]));
}

function sizeText(bytes) {
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function sourceText(work) {
  const urls = work.sourceUrls ?? [];
  if (!urls.length) return work.evidence;
  return `${work.evidence} · ${new URL(urls[0]).host}${urls.length > 1 ? ` (+${urls.length - 1} more)` : ''}`;
}

function fetchedText(row) {
  if (!row) return 'Not in the register';
  if (row.status === 'corpus') return "In the app's own corpus";
  if (!row.sources?.length) return 'Nothing acquired';
  const total = row.sources.reduce((sum, s) => sum + (s.bytes ?? 0), 0);
  return `${plural(row.sources.length, 'file')}, ${sizeText(total)}`;
}

function rightsText(row) {
  const evidence = Array.isArray(row?.rightsEvidence) ? row.rightsEvidence.length : 0;
  if (!row?.rights) return 'Nothing recorded';
  return evidence ? `${row.rights} · ${plural(evidence, 'evidence link')}` : row.rights;
}

function heldText(holds, catalogueId) {
  if (holds.read === 'missing') return 'No hold list';
  if (holds.read !== 'ok') return 'Hold list unreadable';
  const own = (holds.value.holds ?? []).filter((h) => h.catalogueId === catalogueId);
  const whole = own.find((h) => h.repositoryPath === null);
  if (whole) return `Held: ${whole.reason}`;
  return own.length ? `${plural(own.length, 'file')} held` : 'No';
}

function behindRepository(contentStatus, row, hasDatabase, lastFetch) {
  const suggest = (reason, value) => ({ message: `${reason} Set to "${value}"?`, field: 'contentStatus', value });
  const untouched = contentStatus === 'Not prepared';
  if ((untouched || contentStatus === 'Source acquired') && hasDatabase) return suggest('A database exists.', 'Preparing');
  if (untouched && (row?.status === 'corpus' || row?.sources?.length)) return suggest('The repository has the files.', 'Source acquired');
  if (untouched && lastFetch?.outcome === 'fetched') return suggest('A text was fetched in the Studio.', 'Source acquired');
  return null;
}

const isRecent = (stamp) => Date.now() - Date.parse(stamp) < WORKING_STALE_MS;

function workingNow({ pipeline, studio }) {
  if (pipeline.claim && isRecent(pipeline.claim.beat)) {
    const { phase, host, since } = pipeline.claim;
    return { phase, host, since, done: pipeline.progress?.done ?? null, total: pipeline.progress?.total ?? null };
  }
  if (studio.working && isRecent(studio.working.beat)) {
    const { host, since, done, total } = studio.working;
    return { phase: 'studio stage', host, since, done, total };
  }
  return null;
}

function liveFacts(work, row, state, edition, holds) {
  const counts = state?.package?.counts;
  const reviewed = Boolean(edition?.fullTextReviewedSha256) && edition.fullTextReviewedSha256 === edition.sha256;
  const embeddings = counts?.embeddings ?? 0;
  let store = 'Not in the store';
  if (edition) {
    store = `${edition.access === 'free' ? 'Free' : 'Paid'} edition ${edition.editionId}`;
    if (!reviewed) store += ', selling not possible: full text not reviewed';
  }
  return {
    source: sourceText(work),
    fetched: fetchedText(row),
    rightsOnRecord: rightsText(row),
    rightsEvidence: Array.isArray(row?.rightsEvidence) ? row.rightsEvidence : [],
    held: heldText(holds, work.catalogueId),
    reviewed: !edition ? 'No edition' : reviewed ? 'Full text reviewed' : 'Excerpt, not reviewed',
    database: counts ? `${counts.text_blocks} passages · built ${state.package.updatedAt.slice(0, 10)}` : 'None',
    embeddings: !counts ? 'None'
      : embeddings > 0 && embeddings === counts.embedding_inputs ? `All ${embeddings}`
        : `${embeddings} of ${counts.embedding_inputs}`,
    store,
  };
}

function workbookSourceRows(book) {
  const byWork = new Map();
  if (!book) return byWork;
  for (const { scope, row, catalogueId, sourceNumber, cells } of workbookRows(book)) {
    if (scope !== 'sources') continue;
    const [description, url, role] = ['E', 'F', 'G'].map((column) => cellValue(cells, column + row));
    if (!byWork.has(catalogueId)) byWork.set(catalogueId, []);
    byWork.get(catalogueId).push({ number: sourceNumber, description, url, role });
  }
  return byWork;
}

/** active: the works this Studio is running or has queued. */
export function loadTracker(repoRoot, active = new Set()) {
  const acquisition = resolve(repoRoot, ACQUISITION_DIR);
  const register = readJsonRecord(resolve(acquisition, 'triple-source-register.json'));
  const holds = readJsonRecord(resolve(acquisition, 'source-holds.json'));
  const rows = new Map((register.value?.works ?? []).map((r) => [r.catalogueId, r]));
  const editions = loadStoreEditions(repoRoot);
  const ingestion = loadIngestionState(repoRoot);
  const bytes = readRepositoryWorkbook(repoRoot);
  const sourceRows = workbookSourceRows(bytes && readWorkbook(bytes));
  const operators = [];
  const stagedShas = stagedSourceShas(repoRoot);
  const works = loadSeedWorks(repoRoot).map((work) => {
    const id = work.catalogueId;
    const record = readTrackerRecord(repoRoot, id);
    const stored = storedValues(record.operator);
    const row = rows.get(id);
    const state = ingestion.byCatalogueId[id];
    const edition = editions.get(id);
    operators.push(stored);
    const action = nextAction(stored);
    const run = currentRun(record.studio.run, active.has(id));
    record.studio.run = run;
    return {
      catalogueId: id,
      catalogue: {
        title: work.title, author: work.author, category: work.category, workId: work.id,
        sourceUrls: work.sourceUrls ?? [], sourceNotes: work.sourceNotes, evidence: work.evidence,
        editionId: edition?.editionId ?? null,
      },
      record,
      live: liveFacts(work, row, state, edition, holds),
      behind: behindRepository(stored.contentStatus, row, Boolean(state?.package), record.studio.lastFetch),
      nextAction: action,
      steps: workSteps({ repoRoot, catalogueId: id, row, state, record, run, stagedShas, action }),
      sourceRows: sourceRows.get(id)
        ?? (work.sourceUrls ?? []).map((url, i) => ({ number: i + 1, description: '', url, role: '' })),
      working: workingNow(record),
      studio: { lastFetch: record.studio.lastFetch, lastStage: record.studio.lastStage },
    };
  });
  return {
    generatedAt: utcNow(),
    workbook: { present: Boolean(bytes), sha256: bytes ? sha256Hex(bytes) : null, bytes: bytes?.length ?? null },
    holdsRead: holds.read,
    registerRead: register.read,
    works,
    counters: trackerCounters(operators),
  };
}

// ---------------------------------------------------------------------------
// One click takes a book through every step (ARCHITECTURE L.53.10).
// ---------------------------------------------------------------------------

const RUN_STEPS = ['fetched', 'built', 'embedded', 'staged'];
const RUN_BEAT_MS = 60_000;

const stampOf = (path) => {
  try {
    const { mtimeMs, size } = statSync(path);
    return `${mtimeMs}:${size}`;
  } catch {
    return null;
  }
};

const acquiredCache = new Map();
/** listAcquiredSources, and the checksum loadAcquiredText would give for all eligible files; kept until a file changes. */
function acquiredState(repoRoot, catalogueId, row) {
  const acquisition = resolve(repoRoot, ACQUISITION_DIR);
  const stamp = [
    stampOf(resolve(acquisition, 'triple-source-register.json')), stampOf(resolve(acquisition, 'source-holds.json')),
    ...(row?.sources ?? []).map((s) => (typeof s.repositoryPath === 'string' ? stampOf(resolve(repoRoot, s.repositoryPath)) : null)),
  ].join('|');
  const key = `${acquisition}\n${catalogueId}`;
  const cached = acquiredCache.get(key);
  if (cached?.stamp === stamp) return cached;
  const listing = acquiredRows(repoRoot, catalogueId, true);
  const eligible = listing.files.filter((f) => f.eligible);
  const textBytes = eligible.reduce((sum, f) => sum + f.fileBytes.byteLength, 0) + 2 * Math.max(0, eligible.length - 1);
  const hash = createHash('sha256');
  eligible.forEach((f, i) => hash.update(i ? '\n\n' : '').update(f.fileBytes));
  const state = {
    stamp, workHold: listing.workHold, holdsRead: listing.holdsRead, textBytes, textSha256: hash.digest('hex'),
    files: listing.files.map(({ eligible: isEligible, sha256 }) => ({ eligible: isEligible, sha256 })),
  };
  acquiredCache.set(key, state);
  return state;
}

const stagedCache = new Map();
/** The source checksum of a complete staged package, or null while any of its three files is missing or differs. */
function stagedSource(dir, packageSha256) {
  const [reviewPath, sourcePath, packagePath] = ['review.json', 'source.txt', 'edition.json'].map((name) => resolve(dir, name));
  const stamp = [reviewPath, sourcePath, packagePath].map(stampOf).join('|');
  const cached = stagedCache.get(dir);
  if (cached?.stamp === stamp) return cached.sha256;
  const review = readJsonRecord(reviewPath);
  const claimed = review.read === 'ok' ? review.value?.sourceSha256 : null;
  const complete = claimed && existsSync(sourcePath) && existsSync(packagePath)
    && sha256Hex(readFileSync(sourcePath)) === claimed && sha256Hex(readFileSync(packagePath)) === packageSha256;
  const sha256 = complete ? claimed : null;
  stagedCache.set(dir, { stamp, sha256 });
  return sha256;
}

function stagedSourceShas(repoRoot) {
  const outbox = resolve(repoRoot, ACQUISITION_DIR, 'outbox');
  const shas = new Set();
  for (const edition of listDirectories(outbox)) {
    for (const dir of listDirectories(resolve(outbox, edition))) {
      const sha256 = stagedSource(resolve(outbox, edition, dir), dir);
      if (sha256) shas.add(sha256);
    }
  }
  return shas;
}

/** A stored run, as it reads now: one that no Studio is carrying on any more has stopped. */
function currentRun(run, active) {
  if (!run || run.state === 'stopped') return run ?? null;
  const carried = run.host === hostname() ? active : isRecent(run.beat);
  if (carried) return run;
  return run.state === 'queued' ? null : { ...run, state: 'stopped', reason: 'Studio was closed', detail: null };
}

function workSteps({ repoRoot, catalogueId, row, state, record, run, stagedShas, action }) {
  const acquired = acquiredState(repoRoot, catalogueId, row);
  const eligible = new Set(acquired.files.filter((f) => f.eligible).map((f) => f.sha256));
  const corpus = row?.status === 'corpus';
  const fits = (shas) => corpus || (shas.length > 0 && eligible.size > 0
    && shas.length === new Set(shas).size && shas.length === eligible.size && shas.every((sha) => eligible.has(sha)));
  // A build that was stopped before its first snapshot has only the working manifest.
  const working = readJsonRecord(resolve(repoRoot, ACQUISITION_DIR, 'processed', catalogueId, 'manifest.json'));
  const workingShas = working.read === 'ok' ? (working.value.sources ?? []).map((s) => s.sha256) : null;
  const saved = state?.package && fits(state.package.sourceSha256s) ? state.package : null;
  const built = !acquired.workHold && Boolean(saved || (workingShas && fits(workingShas)));
  const { embeddings = 0, embedding_inputs: inputs = 0 } = saved?.counts ?? {};
  const latin = (row?.sources ?? []).some((s) => s.language === 'la');
  const place = NEXT_ACTIONS.indexOf(action);
  const is = (done) => (done ? 'done' : 'to do');
  const states = {
    row: 'done',
    fetched: is(!acquired.workHold && (corpus || eligible.size > 0)),
    built: is(built),
    embedded: is(built && embeddings > 0 && embeddings === inputs),
    staged: corpus || latin || acquired.textBytes > MAX_STAGE_BYTES ? 'not needed'
      : is(eligible.size > 0 && stagedShas.has(acquired.textSha256)),
    yours: is(place === NEXT_ACTIONS.length - 1),
  };
  return Object.entries(states).map(([step, at]) => {
    const mark = { step, state: at, done: null, total: null, reason: null };
    if (step === 'yours') return { ...mark, done: place, total: NEXT_ACTIONS.length - 1 };
    if (run?.step !== step) return mark;
    if (run.state === 'running') {
      const progress = record.pipeline.claim ? record.pipeline.progress : null;
      return { ...mark, state: 'running', done: progress?.done ?? null, total: progress?.total ?? null };
    }
    return run.state === 'stopped' && at === 'to do' ? { ...mark, state: 'stopped', reason: run.reason } : mark;
  });
}

class RunStopped extends Error {
  constructor(reason, detail = null) {
    super(detail ? `${reason}: ${detail}` : reason);
    this.reason = reason;
    this.detail = detail;
  }
}

/** Start one program and wait for it. A stop ends this program and no other. */
function runProgram(repoRoot, command, args, { signal, start = spawn } = {}) {
  return new Promise((done, fail) => {
    if (signal?.aborted) {
      fail(new RunStopped('Stopped by you'));
      return;
    }
    const child = start(command, args, {
      cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
    });
    let output = '';
    let force = null;
    const stop = () => {
      child.kill('SIGTERM');
      force = setTimeout(() => child.kill('SIGKILL'), 10_000);
    };
    signal?.addEventListener('abort', stop, { once: true });
    const settle = () => {
      clearTimeout(force);
      signal?.removeEventListener('abort', stop);
    };
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8');
      stream.on('data', (chunk) => { output = (output + chunk).slice(-200_000); });
    }
    child.once('error', (err) => {
      settle();
      fail(new RunStopped('Failed', `${command}: ${err.message}`));
    });
    child.once('close', (code) => {
      settle();
      if (signal?.aborted) fail(new RunStopped('Stopped by you'));
      else done({ code, output });
    });
  });
}

const lastLine = (output, pattern = /\S/) => output.trim().split('\n').filter((l) => pattern.test(l)).at(-1)?.trim().slice(0, 500) ?? null;

const PIPELINE_ANSWERS = [
  [/ is being worked on by /, 'Busy on another computer'],
  [/^zstd not found/, 'zstd not installed'],
  [/^C\d+ held: /, 'Held'],
  [/ no verified source /, 'No usable source'],
];

async function runPhase(repoRoot, catalogueId, phase, extra, options) {
  const { code, output } = await runProgram(repoRoot, 'python3', [
    'scripts/library/triple_ingest.py', '--manifest', `${ACQUISITION_DIR}/triple-source-register.json`, '--root', '.',
    '--processed', `${ACQUISITION_DIR}/processed`, '--corpus', 'assets/missal.db', '--ids', catalogueId, '--phase', phase, ...extra,
  ], options);
  for (const [pattern, reason] of PIPELINE_ANSWERS) {
    const line = output.split('\n').find((l) => pattern.test(l));
    if (line) throw new RunStopped(reason, line);
  }
  if (code !== 0) throw new RunStopped('Failed', lastLine(output, / ERROR |Error/) ?? lastLine(output) ?? `${phase} ended with ${code}`);
}

const freePort = () => new Promise((done, fail) => {
  const probe = createNetServer();
  probe.once('error', fail);
  probe.listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => done(port));
  });
});

const UNFINISHED_PATHS = `
import json, sys
sys.path.insert(0, "scripts/library")
import os, cpu_embedder as e
from pathlib import Path
home = Path.home() / ".local/share/mba.robin"
model = e.model_store_path(Path(os.environ.get("SHARED_MODEL_ROOT", home)).expanduser().resolve())
runtime = home / "runtime/llama.cpp" / e.LLAMA_CPU_TAG
print(json.dumps([str(p) for p in (f"{model}.part", runtime / f"{e.LLAMA_CPU_ARCHIVE}.part", runtime / f"llama-{e.LLAMA_CPU_TAG}")]))
`;

/**
 * Download the model and its runtime. The installer refuses to go on from an
 * unfinished file, so what this call itself left unfinished is removed again;
 * an unfinished file that was there before is somebody else's and stays.
 */
async function prepareModel(repoRoot, options) {
  const listed = await runProgram(repoRoot, 'python3', ['-c', UNFINISHED_PATHS], options);
  if (listed.code !== 0) throw new RunStopped('Model not available', lastLine(listed.output));
  const own = JSON.parse(listed.output).filter((path) => !existsSync(path));
  let finished = false;
  try {
    const prepared = await runProgram(repoRoot, 'python3', ['scripts/library/cpu_embedder.py', 'prepare'], options);
    if (prepared.code !== 0) throw new RunStopped('Model not available', lastLine(prepared.output));
    finished = true;
    return prepared;
  } finally {
    if (!finished) for (const path of own) rmSync(path, { recursive: true, force: true });
  }
}

/**
 * The embedding server for a queue: one that is already answering with a valid
 * receipt is used as it is; otherwise one is started, and only that one is closed.
 */
export function createEmbedder(repoRoot, { start = spawn, receiptPath } = {}) {
  const receipt = receiptPath ?? resolve(homedir(), '.local/share/mba.robin/runtime/pd-studio-receipt.json');
  let server = null;
  const answering = async (signal) => {
    const { read, value } = readJsonRecord(receipt);
    if (read !== 'ok' || typeof value.server !== 'string') return null;
    const healthy = await fetch(`${value.server}/health`, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);
    if (!healthy) return null;
    const { code } = await runProgram(repoRoot, 'python3', ['-c',
      'import sys; sys.path.insert(0, "scripts/library"); from pathlib import Path; import triple_ingest; triple_ingest.verify_runtime(Path(sys.argv[1]))',
      receipt], { signal, start });
    return code === 0 ? { endpoint: `${value.server}/v1/embeddings`, receipt } : null;
  };
  const close = async () => {
    const child = server;
    server = null;
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const closed = new Promise((done) => { child.once('close', done); });
    child.kill('SIGTERM');
    await closed;
  };
  return {
    close,
    async ready(signal) {
      const found = await answering(signal);
      if (found) return found;
      await close();
      const prepared = await prepareModel(repoRoot, { signal, start });
      const { runtime_binary: binary, model_path: model } = JSON.parse(prepared.output.slice(prepared.output.indexOf('{')));
      const port = await freePort();
      const child = start('python3', ['scripts/library/cpu_embedder.py', 'serve', '--binary', binary, '--model', model,
        '--port', String(port), '--receipt', receipt], { cwd: repoRoot, stdio: 'ignore' });
      server = child;
      let ended = false;
      child.once('error', () => { ended = true; });
      child.once('close', () => { ended = true; });
      for (;;) {
        if (signal?.aborted) throw new RunStopped('Stopped by you');
        if (ended) throw new RunStopped('Model not available', 'The embedding server did not start');
        const { read, value } = readJsonRecord(receipt);
        if (read === 'ok' && value.server === `http://127.0.0.1:${port}`) return { endpoint: `${value.server}/v1/embeddings`, receipt };
        await new Promise((next) => { setTimeout(next, 250); });
      }
    },
  };
}

async function fetchMissingFiles(repoRoot, catalogueId, row, { fetchImpl = fetch, signal }) {
  const listing = listAcquiredSources(repoRoot, catalogueId);
  if (listing.workHold) throw new RunStopped('Held', listing.workHold);
  if (listing.holdsRead !== 'ok') throw new RunStopped('Failed', 'source-holds.json missing or unreadable');
  if (row?.status === 'corpus') return;
  const acquisition = `${resolve(repoRoot, ACQUISITION_DIR)}/`;
  for (const file of listing.files.filter((f) => f.reason === 'missing-file')) {
    const path = resolve(repoRoot, file.repositoryPath ?? '');
    let url;
    try { url = assertSafePublicDomainUrl(file.retrievedUrl); } catch { continue; }
    if (!path.startsWith(acquisition) || existsSync(path)) continue;
    let got;
    try {
      got = await fetchTextResponse(url, fetchImpl, signal);
    } catch (err) {
      if (!signal?.aborted) throw new RunStopped('No usable source', `${url}: ${err.message}`);
    }
    if (signal?.aborted) throw new RunStopped('Stopped by you');
    if (typeof got.text !== 'string') throw new RunStopped('No usable source', `${url}: HTTP ${got.status}`);
    if (got.sha256 !== file.sha256) throw new RunStopped('Checksum differs', url);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, Buffer.from(got.text, 'utf8'), { flag: 'wx' });
  }
  const { files } = listAcquiredSources(repoRoot, catalogueId);
  if (files.some((f) => f.eligible)) return;
  const differs = files.find((f) => f.reason === 'hash-mismatch');
  if (differs) throw new RunStopped('Checksum differs', differs.repositoryPath);
  throw new RunStopped('No usable source');
}

function stageAcquired(repoRoot, catalogueId, row) {
  const work = loadAdminCatalogue(repoRoot).find((w) => w.catalogueId === catalogueId);
  const eligible = listAcquiredSources(repoRoot, catalogueId).files.filter((f) => f.eligible);
  const acquired = loadAcquiredText(repoRoot, catalogueId, eligible.map((f) => f.repositoryPath));
  const addresses = [...new Set(eligible.map((f) => f.sourceUrl).filter(Boolean))];
  const pkg = transformTextToEdition(work, acquired.text, {
    provenance: [row.rights, ...addresses].filter(Boolean).join(' '), rightsSummary: row.rights,
    language: 'en', cleanedText: acquired.cleanedText,
  });
  const words = stagedWords(pkg.content);
  if (words !== acquired.words) throw new RunStopped('Word count differs', `${words} staged, ${acquired.words} in the source`);
  writeIngestedPackage(repoRoot, pkg, null, {
    sha256: acquired.sha256, rawText: acquired.text, sourceUrl: null, acquiredFiles: acquired.files, stagedWords: words,
    oneClick: { foreignMaterial: findForeignMaterial(acquired.parts).map((m) => m.kind) },
  });
  return {
    outcome: 'staged', editionId: pkg.editionId, sourceSha256: acquired.sha256, packageSha256: pkg.sha256, bytes: pkg.byteLength,
    sections: pkg.content.sections.length, blocks: pkg.content.sections.reduce((sum, s) => sum + s.blocks.length, 0),
    embeddings: 0, error: null,
  };
}

/**
 * Take one book from its first unfinished step through Staged. Each step starts
 * from what is on disk, so the same call carries on after a stop. It writes the
 * record's studio part only; the operator's columns, holds and rights are never touched.
 */
export async function runWork(repoRoot, catalogueId, options = {}) {
  if (!loadSeedWorks(repoRoot).some((w) => w.catalogueId === catalogueId)) throw trackerError(400, `Unknown work ${catalogueId}`);
  const row = loadRegister(repoRoot).works.find((w) => w.catalogueId === catalogueId);
  const { signal, start } = options;
  const programs = { signal, start };
  const embedder = options.embedder ?? createEmbedder(repoRoot, { start });
  const since = utcNow();
  let step = RUN_STEPS[0];
  const write = (change) => {
    try {
      withTrackerRecord(repoRoot, catalogueId, ({ studio }) => { change(studio); }, 'studio');
    } catch (err) {
      console.error(`${catalogueId} tracker not updated: ${err.message}`);
    }
  };
  const mark = (state, reason = null, detail = null) => write((studio) => {
    studio.run = { state, step, reason, detail, host: hostname(), since, beat: utcNow() };
  });
  const phase = (name, ...extra) => runPhase(repoRoot, catalogueId, name, extra, programs);
  let builtNow = false;
  const actions = {
    fetched: () => fetchMissingFiles(repoRoot, catalogueId, row, options),
    async built() {
      if (!existsSync(resolve(repoRoot, 'assets/missal.db'))) {
        const { code, output } = await runProgram(repoRoot, process.execPath, ['scripts/sync-db.mjs'], programs);
        if (code !== 0) throw new RunStopped('Failed', lastLine(output, /Error/) ?? lastLine(output));
      }
      await phase('restore');
      await phase('stage');
      builtNow = true;
    },
    async embedded() {
      // The snapshot may be newer than this computer's working database: `stage` keeps a current one, rebuilds an old one.
      if (!builtNow) await actions.built();
      const { endpoint, receipt } = await embedder.ready(signal);
      await phase('embed', '--runtime', receipt, '--endpoint', endpoint);
      await phase('snapshot');
    },
    async staged() {
      const lastStage = stageAcquired(repoRoot, catalogueId, row);
      write((studio) => { studio.lastStage = { at: utcNow(), ...lastStage }; });
    },
  };
  const beat = setInterval(() => mark('running'), RUN_BEAT_MS);
  try {
    for (step of RUN_STEPS) {
      const { steps } = loadTracker(repoRoot).works.find((w) => w.catalogueId === catalogueId);
      const before = steps.find((s) => s.step === step).state;
      // Fetched is always looked at: one volume of several may be missing.
      if (step !== 'fetched' && (before === 'done' || before === 'not needed')) continue;
      if (signal?.aborted) throw new RunStopped('Stopped by you');
      mark('running');
      await actions[step]();
    }
    write((studio) => { studio.run = null; });
    return { state: 'done' };
  } catch (err) {
    const stopped = err instanceof RunStopped ? err : new RunStopped('Failed', err.message);
    if (!options.closing?.()) mark('stopped', stopped.reason, stopped.detail);
    return { state: 'stopped', step, reason: stopped.reason, detail: stopped.detail };
  } finally {
    clearInterval(beat);
    if (!options.embedder) await embedder.close();
  }
}

/** One queue per Studio: books run one at a time, in the order they were pressed. */
export function createRunQueue(repoRoot, options = {}) {
  const embedder = options.embedder ?? createEmbedder(repoRoot, options);
  const waiting = [];
  let current = null;
  let closing = false;
  let idle = Promise.resolve();
  const known = (catalogueId) => {
    if (!loadSeedWorks(repoRoot).some((w) => w.catalogueId === catalogueId)) throw trackerError(400, `Unknown work ${catalogueId}`);
  };
  const setRun = (catalogueId, run) => withTrackerRecord(repoRoot, catalogueId, ({ studio }) => { studio.run = run; }, 'studio');
  const work = async () => {
    while (waiting.length && !closing) {
      const catalogueId = waiting.shift();
      const controller = new AbortController();
      const running = runWork(repoRoot, catalogueId, { ...options, embedder, signal: controller.signal, closing: () => closing });
      current = { catalogueId, controller, running };
      await running;
      current = null;
    }
    await embedder.close();
  };
  return {
    active: () => new Set([...waiting, ...(current ? [current.catalogueId] : [])]),
    add(catalogueId) {
      known(catalogueId);
      if (current?.catalogueId === catalogueId || waiting.includes(catalogueId)) return;
      const at = utcNow();
      setRun(catalogueId, { state: 'queued', step: null, reason: null, detail: null, host: hostname(), since: at, beat: at });
      waiting.push(catalogueId);
      if (waiting.length === 1 && !current) idle = idle.then(work);
    },
    async stop(catalogueId) {
      known(catalogueId);
      if (current?.catalogueId === catalogueId) {
        const { controller, running } = current;
        controller.abort();
        await running;
      } else if (waiting.includes(catalogueId)) {
        waiting.splice(waiting.indexOf(catalogueId), 1);
        setRun(catalogueId, null);
      }
    },
    /** The Studio is closing: end what it started. The book then reads "Studio was closed". */
    async close() {
      closing = true;
      waiting.length = 0;
      current?.controller.abort();
      await idle;
    },
  };
}
