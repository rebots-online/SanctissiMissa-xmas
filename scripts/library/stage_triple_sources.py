#!/usr/bin/env python3
"""Reproducibly stage internal triple-ingestion inputs from recorded source hashes."""
import argparse
import copy
import hashlib
import json
import pathlib
import sqlite3
import urllib.request
import concurrent.futures
import threading
import os

ROOT = pathlib.Path(__file__).resolve().parents[2]
LOCK = threading.Lock()

def verify(path, source):
    data = path.read_bytes()
    expected = (source['bytes'], source['sha256'])
    observed = (len(data), hashlib.sha256(data).hexdigest())
    if observed != expected:
        raise ValueError(f"{path}: size/digest mismatch; expected {expected}, observed {observed}")
    return data

def relative(path, base):
    p = (base / path).resolve()
    if not p.is_relative_to(base.resolve()):
        raise ValueError("Unsafe source or output path")
    return p

def source_copy(source, output):
    destination = relative(source['path'], output)
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        verify(destination, source)
        return
    repository_path = source.get('repositoryPath')
    if repository_path and relative(repository_path, ROOT).is_file():
        data = verify(relative(repository_path, ROOT), source)
    else:
        url = source['retrievedUrl']
        req = urllib.request.Request(url, headers={'User-Agent': 'SanctissiMissa verified source staging'})
        with urllib.request.urlopen(req, timeout=90) as resp:
            data = resp.read(source['bytes']+1)
        digest = hashlib.sha256(data).hexdigest()
        if (len(data),digest) != (source['bytes'],source['sha256']):
            raise ValueError(f"Remote size or digest changed for {url}; preserve prior receipt")
    # Prevent replacement of an existing artefact; stale partials remain for inspection.
    temp = destination.with_suffix(destination.suffix + '.part')
    if temp.exists():
        verify(temp, source)
    else:
        with temp.open('xb') as f:
            f.write(data)
    temp.rename(destination)
    verify(destination, source)

def verify_corpus(path, identity):
    if not path or not path.is_file():
        return False, 'canonical corpus database missing; use --corpus'
    try:
        conn = sqlite3.connect(path.as_uri()+'?mode=ro', uri=True)
        meta = dict(conn.execute('SELECT * FROM corpus_meta'))
        check = conn.execute('PRAGMA quick_check').fetchone()[0]
        conn.close()
        if check != 'ok' or meta.get('corpus_version') != identity['corpusVersion'] or meta.get('vendored_commit') != identity['vendoredCommit']:
            return False, f"corpus check/version mismatch: {check}, {meta.get('corpus_version')}, {meta.get('vendored_commit')}"
        return True, ''
    except sqlite3.Error as e:
        return False, str(e)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--register',type=pathlib.Path,default=ROOT/'services/bookstore/acquisition/triple-source-register.json')
    p.add_argument('--output',type=pathlib.Path,default=ROOT/'triple-ingest')
    p.add_argument('--corpus',type=pathlib.Path,default=ROOT/'public/missal.db')
    p.add_argument('--workers',type=int,default=8)
    a=p.parse_args()
    reg=json.loads(a.register.read_text())
    assert len(reg['works'])==68 and len({w['catalogueId'] for w in reg['works']})==68
    output=a.output.resolve()
    output.mkdir(parents=True,exist_ok=True)
    manifest=copy.deepcopy(reg)
    original={w['catalogueId']:w for w in reg['works']}
    corpus=a.corpus.resolve()
    corpus_ok,err=verify_corpus(corpus,reg['corpusIdentity'])
    for w in manifest['works']:
        w['sources']=[]
        if w['status']=='corpus':
            if corpus_ok:
                w['corpusPath']=str(corpus)
            else:
                w['status']='missing'
                w['acquisitionErrors']=[{'error':err}]
        elif w['status'] in ('acquired','partial'):
            w['status']='missing'
    def save():
        temp=output/'source-manifest.json.next'
        temp.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
        temp.replace(output/'source-manifest.json')
    save()
    def stage(job):
        w,s=job
        try:
            source_copy(s,output)
            with LOCK:
                w['sources'].append(s)
                order={s['path']:i for i,s in enumerate(original[w['catalogueId']]['sources'])}
                w['sources'].sort(key=lambda s:order[s['path']])
                w['status']='acquired' if len(w['sources'])==len(order) else 'partial'
                save()
            print('VERIFIED',w['catalogueId'],s['path'],s['sha256'],flush=True)
        except Exception as e:
            with LOCK:
                w.setdefault('acquisitionErrors',[]).append({'sourcePath':s['path'],'error':str(e)})
                save()
            print('SOURCE ERROR',w['catalogueId'],s['path'],str(e),flush=True)
    jobs=[(w,s) for w in manifest['works'] for s in original[w['catalogueId']]['sources']]
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1,min(16,a.workers))) as ex:
        list(ex.map(stage,jobs))
    statuses={k:0 for k in ('acquired','partial','corpus','missing')}
    for w in manifest['works']:
        statuses[w['status']]+=1
    print(json.dumps(statuses))
    if any('acquisitionErrors' in w and w['acquisitionErrors'] for w in manifest['works']):
        raise SystemExit(2)
if __name__=='__main__': main()
