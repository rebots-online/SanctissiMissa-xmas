import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { HttpError } from './errors.ts';
import type { PublishedEditionRecord } from './types.ts';

export interface ByteRange {
  start: number;
  end: number;
  total: number;
}

export function resolvePackagePath(contentRoot: string, packageFile: string): string {
  const root = resolve(contentRoot);
  const target = resolve(root, packageFile);
  const rel = relative(root, target);
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new HttpError(400, 'INVALID_PACKAGE_PATH', 'Edition package escapes content root');
  }
  if (!existsSync(target) || !statSync(target).isFile()) {
    throw new HttpError(404, 'PACKAGE_NOT_FOUND', 'Edition package file not found');
  }
  return target;
}

export function parseRangeHeader(rangeHeader: string | undefined, total: number): ByteRange | null {
  if (!rangeHeader) return null;
  const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!m) {
    throw new HttpError(416, 'RANGE_NOT_SATISFIABLE', 'Malformed Range header');
  }
  const [, rawStart, rawEnd] = m;
  let start: number;
  let end: number;
  if (rawStart === '' && rawEnd === '') {
    throw new HttpError(416, 'RANGE_NOT_SATISFIABLE', 'Empty byte range');
  }
  if (rawStart === '') {
    const suffix = Number(rawEnd);
    if (!Number.isInteger(suffix) || suffix <= 0) {
      throw new HttpError(416, 'RANGE_NOT_SATISFIABLE', 'Invalid suffix range');
    }
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd === '' ? total - 1 : Math.min(Number(rawEnd), total - 1);
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || start >= total) {
    throw new HttpError(416, 'RANGE_NOT_SATISFIABLE', 'Byte range outside package bounds');
  }
  return { start, end, total };
}

export function readVerifiedPackage(
  contentRoot: string,
  edition: PublishedEditionRecord,
  rangeHeader?: string,
): { bytes: Buffer; range: ByteRange | null; total: number } {
  const filePath = resolvePackagePath(contentRoot, edition.packageFile);
  const buf = readFileSync(filePath);
  const actualHash = createHash('sha256').update(buf).digest('hex');
  if (actualHash !== edition.sha256 || buf.byteLength !== edition.byteLength) {
    throw new HttpError(500, 'PACKAGE_INTEGRITY_MISMATCH', 'Stored package failed integrity verification');
  }
  const range = parseRangeHeader(rangeHeader, buf.byteLength);
  if (!range) {
    return { bytes: buf, range: null, total: buf.byteLength };
  }
  return {
    bytes: buf.subarray(range.start, range.end + 1),
    range,
    total: buf.byteLength,
  };
}
