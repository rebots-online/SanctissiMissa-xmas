#!/usr/bin/env python3
"""Internal book-by-book source/graph/vector packages (SM-TRIPLE-68).

Two phases let the source/graph work complete independently of the model.
The embedding phase is resumable, pins the official Qwen3-Embedding-0.6B Q8_0
identity, and never compares this index to the legacy hash-vector index.
"""
from __future__ import annotations

import argparse
import bisect
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import signal
import sqlite3
import struct
import subprocess
import sys
import time
from urllib.parse import urlparse
from typing import Iterable

from tracker_record import WorkClaim

MODEL = "Qwen/Qwen3-Embedding-0.6B-GGUF"
REVISION = "370f27d7550e0def9b39c1f16d3fbaa13aa67728"
MODEL_SHA = "06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439"
MODEL_POLICY = "qwen3-embedding-0.6b-q8_0:last:plain:prefix512:l2:f32le:v1"
DIM = 512
SCHEMA = """
PRAGMA foreign_keys=ON;
CREATE TABLE corpus_meta (key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE sources (id INTEGER PRIMARY KEY, source_identity TEXT UNIQUE NOT NULL,
    sha256 TEXT NOT NULL, byte_length INTEGER NOT NULL, source_url TEXT, provenance TEXT NOT NULL, raw_bytes BLOB);
CREATE TABLE nodes (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, key TEXT NOT NULL UNIQUE,
    title TEXT, category TEXT, rank_class TEXT, rank_num REAL, color TEXT, meta TEXT);
CREATE TABLE edges (id INTEGER PRIMARY KEY,src INTEGER NOT NULL REFERENCES nodes,
    dst INTEGER NOT NULL REFERENCES nodes,rel TEXT NOT NULL,weight REAL NOT NULL DEFAULT 1,
    meta TEXT, UNIQUE(src,dst,rel));
CREATE TABLE text_blocks (node_id INTEGER PRIMARY KEY REFERENCES nodes,
    section TEXT NOT NULL,latin TEXT,english TEXT);
CREATE TABLE reader_order (ordinal INTEGER PRIMARY KEY,node_id INTEGER NOT NULL UNIQUE REFERENCES nodes,
    source_id INTEGER REFERENCES sources,source_char_start INTEGER,source_char_end INTEGER);
CREATE VIRTUAL TABLE search USING fts5(key,section,content);
CREATE TABLE embedding_inputs (id TEXT PRIMARY KEY,node_id INTEGER NOT NULL REFERENCES nodes,
    ordinal INTEGER NOT NULL,input_text TEXT NOT NULL,input_sha256 TEXT NOT NULL, UNIQUE(node_id,ordinal));
CREATE TABLE embeddings (input_id TEXT PRIMARY KEY REFERENCES embedding_inputs,
    node_id INTEGER NOT NULL REFERENCES nodes,dim INTEGER NOT NULL CHECK(dim=512),
    vec BLOB NOT NULL CHECK(length(vec)=2048),model_policy TEXT NOT NULL,input_sha256 TEXT NOT NULL);
CREATE TABLE embedding_receipts (id INTEGER PRIMARY KEY,finished_at TEXT NOT NULL,rows INTEGER NOT NULL,
    tokens INTEGER,seconds REAL NOT NULL,model_policy TEXT NOT NULL);
CREATE INDEX edges_src ON edges(src); CREATE INDEX edges_dst ON edges(dst);
CREATE INDEX embedding_node ON embeddings(node_id);
"""
SCRIPT_VERSION = "1.1.0"
# L.52.5: a package carries the register's own rights sentence, not a fixed label.
NO_RIGHTS_SENTENCE = "No rights sentence is recorded in the register."

def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()

def digest_file(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()

def j(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True)

def timestamp() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime())

def write_json(path: Path,obj) -> None:
    path.parent.mkdir(parents=True,exist_ok=True)
    staged=path.with_suffix(path.suffix+".writing")
    if staged.exists(): staged=path.with_suffix(path.suffix+"."+str(os.getpid())+".writing")
    staged.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    os.replace(staged,path)

def meta(c,key,value) -> None:
    c.execute("INSERT OR REPLACE INTO corpus_meta VALUES (?,?)",(key,j(value)))

def getmeta(c,key):
    row=c.execute("SELECT value FROM corpus_meta WHERE key=?",(key,)).fetchone()
    return json.loads(row[0]) if row else None

def add_node(c,kind,key,title,details=None) -> int:
    c.execute("INSERT OR IGNORE INTO nodes(kind,key,title,meta) VALUES(?,?,?,?)",
        (kind,key,title,j(details) if details is not None else None))
    row=c.execute("SELECT id FROM nodes WHERE key=?",(key,)).fetchone()
    return int(row[0])

def add_edge(c,src,dst,rel,details=None,weight=1.0):
    c.execute("INSERT OR IGNORE INTO edges(src,dst,rel,weight,meta) VALUES(?,?,?,?,?)",
        (src,dst,rel,weight,j(details) if details is not None else None))

def chunks(text: str, limit:int=1800) -> Iterable[str]:
    """Keep exact substrings (no text generation), break at whitespace when possible."""
    start=0
    while start<len(text):
        end=min(start+limit,len(text))
        if end<len(text):
            p=max(text.rfind("\n",start+limit//2,end),text.rfind(" ",start+limit//2,end))
            if p>start: end=p+1
        segment=text[start:end]
        if segment.strip(): yield segment
        start=end

def add_block(c,node_id,key,section,english,latin,ordinal,source_id=None,start=None,end=None):
    english=english or ""
    latin=latin or ""
    if not (english.strip() or latin.strip()): return ordinal
    c.execute("INSERT INTO text_blocks VALUES (?,?,?,?)",(node_id,section,latin or None,english or None))
    c.execute("INSERT INTO reader_order VALUES(?,?,?,?,?)",(ordinal,node_id,source_id,start,end))
    text="\n\n".join(x for x in (latin,english) if x.strip())
    c.execute("INSERT INTO search(key,section,content) VALUES(?,?,?)",(key,section,text))
    for i,part in enumerate(chunks(text)):
        c.execute("INSERT INTO embedding_inputs VALUES(?,?,?,?,?)",
            (key+"#emb:"+str(i),node_id,i,part,digest(part.encode("utf-8"))))
    return ordinal+1

class ScriptureRefs:
    """Conservative explicit citation parsing against actual known canonical verse keys."""
    def __init__(self,base:Path):
        self.c=sqlite3.connect(f"file:{base.resolve()}?mode=ro",uri=True)
        self.lookup={}
        for key,title in self.c.execute("SELECT key,title FROM nodes WHERE kind='book'"):
            abbr=key.split(":",1)[1]
            for token in (abbr,title or ""):
                if token and len(token)>=2: self.lookup[token.casefold()]=abbr
        for token,abbr in {'Matt.':'Matt','Mat.':'Matt','Matthew':'Matt','Luke':'Luc','Mk.':'Marc','Mark':'Marc','John':'Joann','Jn.':'Joann','Acts':'Act','Romans':'Rom','Revelation':'Apoc','Psalm':'Ps','Psalms':'Ps','Genesis':'Gen','Exodus':'Ex'}.items():
            if abbr in self.lookup.values(): self.lookup[token.casefold()]=abbr
        p="|".join(re.escape(x) for x in sorted(self.lookup,key=len,reverse=True))
        self.pattern=re.compile(r"(?<![\w])("+p+r")\.?\s+(\d{1,3})\s*:\s*(\d{1,3})(?!\d)",re.I)
        self.cache={}
    def add(self,c,src,text):
        for m in self.pattern.finditer(text):
            stem=self.lookup.get(m.group(1).casefold())
            key=f"verse:{stem}/{int(m.group(2))}/{int(m.group(3))}"
            if key not in self.cache:
                self.cache[key]=self.c.execute("SELECT title FROM nodes WHERE key=? AND kind='verse'",(key,)).fetchone()
            row=self.cache[key]
            if row:
                target=add_node(c,"scripture-reference",key,row[0],{"corpus_reference":True})
                add_edge(c,src,target,"CITES",{"source_literal":m.group(0),"evidence":"explicit chapter:verse matched to canonical corpus"})

REPO_ROOT=None
def source_path(root:Path,s):
    p=Path(s["path"])
    p=p if p.is_absolute() else root/p
    # The register records each file's place in the repository as `repositoryPath`;
    # it is used when `path` (recorded relative to differing bases) does not resolve.
    if not p.is_file() and REPO_ROOT is not None and s.get("repositoryPath") and (REPO_ROOT/s["repositoryPath"]).is_file():
        return REPO_ROOT/s["repositoryPath"]
    return p

def clean_window(text:str):
    # Preserve source bytes entirely; Gutenberg start/end markers delimit reader text only.
    start=re.search(r"(?im)^\s*\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK.*?\*\*\*[^\n]*",text)
    end=re.search(r"(?im)^\s*\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK.*?\*\*\*[^\n]*",text)
    lo=start.end() if start else 0
    hi=end.start() if end and end.start()>lo else len(text)
    # L.48 point 9: reader text starts after a leading front-matter block
    # (first line `---`, closing `---` within the first 60 lines).
    front=0
    lead=re.match(r"\s*",text[lo:hi]).end()
    lines=text[lo+lead:hi].split("\n",60)
    if lines and lines[0].strip()=="---":
        pos=lo+lead+len(lines[0])+1
        for ln in lines[1:60]:
            pos+=len(ln)+1
            if ln.strip()=="---":
                lo=min(pos,hi);front=1
                break
    return lo,hi,front

LINK_LINE=re.compile(r"^\s*(\d+\.\s*)?https?://\S+\s*$")
def link_paragraph(body:str)->bool:
    lines=[ln for ln in body.splitlines() if ln.strip()]
    return bool(lines) and all("file:///" in ln or LINK_LINE.match(ln) for ln in lines)

def load_holds(parent:Path):
    """L.48 point 8: the same hold list the Studio obeys. None = unreadable."""
    try:
        d=json.loads((parent/"source-holds.json").read_text(encoding="utf-8"))
        holds=d["holds"]
        if not isinstance(holds,list): return None
        work={h["catalogueId"]:h for h in holds if h.get("repositoryPath") is None}
        files={h["repositoryPath"]:h for h in holds if h.get("repositoryPath")}
        return {"work":work,"files":files}
    except Exception:
        return None

def decode(raw):
    # The source SHA and source bytes are authoritative; fallback is explicit.
    try: return raw.decode("utf-8-sig"),"utf-8-sig"
    except UnicodeDecodeError: return raw.decode("latin-1"),"latin-1"

# ---------------------------------------------------------------------------
# L.52 — scan cleaning. Four rules (R1-R4) for every text source, two named
# file fixes (R5, R6). The acquired file is never changed: every removed or
# inserted line goes to the ledger, and three checks fail the build.
# ---------------------------------------------------------------------------
RACCOLTA_FILE="theraccoltaorcol00unknuoft_djvu.txt"
ASCENT_WORK="C037"; ASCENT_FILE="selected.txt"
R6_OPENING="The dark night, through which the soul passes, on its"
R6_ARGUMENT='Argument\n\nThe following stanzas are a summary of the doctrine contained in this book of the Ascent of Mount Carmel. They also describe how we are to ascend to the summit of it, that is, to the high state of perfection, called here union of the soul with God. I place all the stanzas together, because that which I have to say is founded upon them. Thus the whole substance of my book may be comprehended at once. I shall also transcribe each stanza again, and each line separately, as the nature of my work requires.\n\nStanzas\n\nI\nIn a dark night,\nWith anxious love inflamed,\nO, happy lot!\nForth unobserved I went,\nMy house being now at rest.\n\nII\nIn darkness and in safety,\nBy the secret ladder, disguised,\nO, happy lot!\nIn darkness and concealment,\nMy house being now at rest.\n\nIII\nIn that happy night,\nIn secret, seen of none,\nSeeing nought myself,\nWithout other light or guide\nSave that which in my heart was burning.\n\nIV\nThat light guided me\nMore surely than the noonday sun\nTo the place where He was waiting for me,\nWhom I knew well,\nAnd where none appeared.\n\nV\nO, guiding night;\nO, night more lovely than the dawn;\nO, night that hast united\nThe lover with His beloved,\nAnd changed her into her love.\n\nVI\nOn my flowery bosom,\nKept whole for Him alone,\nThere He reposed and slept;\nAnd I caressed Him, and the waving\nOf the cedars fanned Him.\n\nVII\nAs His hair floated in the breeze\nThat blew from the turret,\nHe struck me on the neck\nWith His gentle hand,\nAnd all sensation left me.\n\nVIII\nI continued in oblivion lost,\nMy head was resting on my love;\nLost to all things and myself,\nAnd, amid the lilies forgotten,\nThrew all my cares away.'
RULES=("R1","R2","R3","R4","R5","R6")

def _lev(a,b):
    if abs(len(a)-len(b))>2: return 9
    p=list(range(len(b)+1))
    for i,x in enumerate(a,1):
        c=[i]
        for k,y in enumerate(b,1): c.append(min(p[k]+1,c[k-1]+1,p[k-1]+(x!=y)))
        p=c
    return p[-1]

def _letters(s): return re.sub(r"[^A-Za-z]","",s)

def _notice_line(s):
    if len(s.split())>4: return False
    a=_letters(s).upper()
    if re.match(r"^.{0,2}GITI[SZ]EDBY",a) and len(a)<=22: return True
    w=[x for x in (_letters(x).upper() for x in s.split()) if x]
    if w and _lev(w[-1],"GOOGLE")<=1 and len(a)<=20: return True
    return 4<=len(a)<=8 and "OO" in a and a[:1] in "GBVCO" and _lev(a[-6:] if a.startswith("BY") else a,"GOOGLE")<=2

def clean_lines(L,cid,filename):
    """L.52.1 on the lines of one file. Returns ({line index: rule}, {line index: [lines put in before it]})."""
    S=[l.strip() for l in L]; n=len(S)
    alone=lambda i: bool(S[i]) and (i==0 or not S[i-1]) and (i+1>=n or not S[i+1])
    rm={}; ins={}
    if filename==RACCOLTA_FILE:  # R5
        first=[i for i in range(n) if S[i]=="THE RACCOLTA"]
        last=[i for i in range(n) if S[i]=="Letchworth: At the Arden Press"]
        if not first or len(last)!=1 or last[0]<first[0]: raise ValueError("R5: the Raccolta's title or printer's line was not found")
        for i in range(n):
            if S[i] and (i<first[0] or i>last[0]): rm[i]="R5"
    for i in range(min(n,120)):  # R1
        if "This is a digital copy of a book" in re.sub(r"\s+"," ",S[i]):
            for k in range(i,min(n,i+80)):
                if re.search(r"https?:/+books\.[a-z]{6}\.com",S[k].replace(" ",""),re.I):
                    for x in range(i,k+1):
                        if S[x] and x not in rm: rm[x]="R1"
                    break
            break
    for i in range(n):  # R2
        if i not in rm and alone(i) and _notice_line(S[i]): rm[i]="R2"
    nums=[(i,int(S[i])) for i in range(n) if i not in rm and alone(i) and re.fullmatch(r"[0-9]{1,4}",S[i])]  # R3
    nb=[0]*(n+1)
    for i in range(n): nb[i+1]=nb[i]+(1 if S[i] else 0)
    for a,(i,v) in enumerate(nums):
        for b in (a-1,a+1,a-2,a+2):
            if 0<=b<len(nums):
                k,u=nums[b]; d=nb[max(i,k)]-nb[min(i,k)]
                if 15<=d<=400 and 1<=(u-v if k>i else v-u)<=2: rm[i]="R3"
    acc=[(i,v) for i,v in nums if rm.get(i)=="R3"]; at=[i for i,_ in acc]
    for i,v in nums:
        if i in rm: continue
        k=bisect.bisect(at,i)
        if 0<k<len(acc) and acc[k-1][1]<v<acc[k][1] and acc[k][1]-acc[k-1][1]<=40: rm[i]="R3"
    recent=[]  # R4
    for i in range(n):
        if i in rm or not alone(i) or len(S[i].split())>8: continue
        a=_letters(S[i])
        if len(a)<4: continue
        caps=sum(ch.isupper() for ch in a)>=0.9*len(a)
        ws=[x for x in (_letters(x) for x in S[i].split()) if x]
        title=len(ws)>=2 and ws[0][0].isupper() and all(x[0].isupper() for x in ws if len(x)>=4) and S[i][-1] not in ",;:"
        if not (caps or title): continue
        k=i-1
        while k>=0 and not S[k]: k-=1
        if k<0 or rm.get(k) not in ("R2","R3"): continue
        h=a.upper()
        if any(h==x or (min(len(h),len(x))>=6 and _lev(h,x)<=2) for x in recent): rm[i]="R4"
        recent=(recent+[h])[-4:]
    if cid==ASCENT_WORK and filename==ASCENT_FILE:  # R6
        p=next((i for i in range(n) if S[i]=="Prologue"),None)
        q=None if p is None else next((i for i in range(p+1,n) if S[i]),None)
        if q is None or not S[q].startswith("way to the divine light"): raise ValueError("R6: the Prologue's opening was not found")
        ins[p]=R6_ARGUMENT.split("\n")+[""]; ins[q]=[R6_OPENING]
    return rm,ins

def restore_lines(cleaned,ledger):
    """Check 1 of L.52.2: put the ledger back into the cleaned lines."""
    ins={}; rem={}
    for no,rule,text in ledger: (ins if rule=="R6" else rem).setdefault(no,[]).append(text)
    out=[]; k=0
    total=len(cleaned)-sum(len(v) for v in ins.values())+len(rem)
    for no in range(1,total+1):
        for t in ins.get(no,()):
            if cleaned[k]!=t: raise ValueError("ledger and cleaned text disagree")
            k+=1
        if no in rem: out.append(rem[no][0])
        else: out.append(cleaned[k]); k+=1
    if k!=len(cleaned): raise ValueError("ledger and cleaned text disagree")
    return out

def plan_cleaning(raw,cid,filename):
    """Clean one text file. None when no rule applies; otherwise the plan, already checked (L.52.2)."""
    text,enc=decode(raw)
    L=text.split("\n")
    rm,ins=clean_lines(L,cid,filename)
    if not rm and not ins: return None
    ledger=[]
    for i in sorted(set(rm)|set(ins)):
        for t in ins.get(i,()): ledger.append((i+1,"R6",t))
        if i in rm: ledger.append((i+1,rm[i],L[i]))
    cleaned=[]
    for i,l in enumerate(L):
        cleaned.extend(ins.get(i,()))
        if i not in rm: cleaned.append(l)
    back="\n".join(restore_lines(cleaned,ledger))
    data=back.encode("utf-8" if enc=="utf-8-sig" else enc)
    if enc=="utf-8-sig" and raw.startswith(b"\xef\xbb\xbf"): data=b"\xef\xbb\xbf"+data
    if digest(data)!=digest(raw): raise ValueError(f"cleaning check 1 failed: {filename} is not restored byte for byte")
    words=lambda s: len(s.split())
    total=words(text); kept=words("\n".join(l for i,l in enumerate(L) if i not in rm))
    rules={}
    for no,rule,t in ledger:
        r=rules.setdefault(rule,{"lines":0,"words":0}); r["lines"]+=1; r["words"]+=words(t)
    removed=sum(v["words"] for k,v in rules.items() if k!="R6")
    if kept+removed!=total: raise ValueError(f"cleaning check 2 failed: {filename} kept {kept} + removed {removed} is not {total}")
    if any(rule in ("R2","R3","R4") and words(t)>8 for _,rule,t in ledger): raise ValueError(f"cleaning check 3 failed: {filename} a removed line is longer than 8 words")
    if sum(rules.get(k,{"words":0})["words"] for k in ("R2","R3","R4"))*100>total*3: raise ValueError(f"cleaning check 3 failed: {filename} more than 3 percent removed")
    headings={}
    for _,rule,t in ledger:
        if rule=="R4": headings[t.strip()]=headings.get(t.strip(),0)+1
    return {"removed":rm,"inserted":ins,"ledger":ledger,"rules":rules,"words":total,"headings":headings}

def reading_text(text,plan):
    """The text the reader is built from, and a map from its offsets to offsets in the decoded source.
    A removed line keeps its length as spaces; an inserted line maps to the place it was put in."""
    if plan is None: return text,(lambda p: p)
    L=text.split("\n"); rm=plan["removed"]; ins=plan["inserted"]
    parts=[]; splices=[]; at=0; src=0
    for i,l in enumerate(L):
        if i in ins:
            s="\n".join(ins[i])+"\n"
            splices.append((at,len(s),src)); parts.append(s); at+=len(s)
        parts.append(" "*len(l) if i in rm else l); at+=len(l); src+=len(l)
        if i<len(L)-1: parts.append("\n"); at+=1; src+=1
    def to_source(p):
        shift=0
        for start,length,origin in splices:
            if p>=start+length: shift+=length
            elif p>start: return origin
            else: break
        return p-shift
    return "".join(parts),to_source

def cleaning_summary(plans):
    """What the package record says about cleaning (read by the PD Work Studio)."""
    rules={}; headings={}; words=0
    for plan in plans:
        words+=plan["words"]
        for k,v in plan["rules"].items():
            r=rules.setdefault(k,{"lines":0,"words":0}); r["lines"]+=v["lines"]; r["words"]+=v["words"]
        for t,nr in plan["headings"].items(): headings[t]=headings.get(t,0)+nr
    return {"filesCleaned":len(plans),"wordsInCleanedFiles":words,"checks":"passed",
        "rules":{k:rules[k] for k in RULES if k in rules},
        "removedHeadings":[{"text":t,"count":nr} for t,nr in sorted(headings.items(),key=lambda x:(-x[1],x[0]))]}

def text_source(c,work,root,root_node,source,sidx,ordinal,refs,excl,plan=None):
    path=source_path(root,source)
    raw=path.read_bytes()
    sha=digest(raw)
    if source.get("sha256")!=sha: raise ValueError(f"source digest mismatch: {path.name}")
    identity=source.get("source_identity") or f"{work['catalogueId']}:source:{sidx}:{sha}"
    url=source.get("sourceUrl") or source.get("url")
    cur=c.execute("INSERT INTO sources(source_identity,sha256,byte_length,source_url,provenance,raw_bytes) VALUES(?,?,?,?,?,?)",
        (identity,sha,len(raw),url,j({k:v for k,v in source.items() if k!="path"}),raw))
    sid=cur.lastrowid
    prefix="book:"+work["catalogueId"]+"/source/"+str(sidx)
    vol=add_node(c,"section",prefix,path.name,{"source_sha256":sha,"source_ordinal":sidx})
    add_edge(c,root_node,vol,"HAS_SECTION")
    fmt=source.get("format","text")
    text,enc=decode(raw)
    if fmt=="sample-json":
        obj=json.loads(text)
        if isinstance(obj,dict) and "content" in obj: obj=obj["content"]
        if isinstance(obj,dict) and "editions" in obj:
            editions=[e.get("content",e) for e in obj["editions"] if e.get("content",e).get("catalogueId")==work["catalogueId"]]
            if len(editions)!=1: raise ValueError("sample JSON does not isolate catalogue work")
            obj=editions[0]
        for i,sec in enumerate(obj.get("sections",[])):
            key=prefix+"/section/"+str(i)
            n=add_node(c,"section",key,sec.get("title"),{"original_id":sec.get("id")})
            add_edge(c,vol,n,"HAS_SECTION")
            for k,block in enumerate(sec.get("blocks",[])):
                bkey=key+"/block/"+str(k)
                b=add_node(c,"section",bkey,block.get("heading"),{"original_id":block.get("id")})
                add_edge(c,n,b,"HAS_SECTION")
                body=block.get("text","")
                ordinal=add_block(c,b,bkey,sec.get("title") or path.name,body,None,ordinal,sid)
                refs.add(c,b,body)
        return ordinal
    reading,to_source=reading_text(text,plan)
    if plan is not None:
        c.execute("CREATE TABLE IF NOT EXISTS cleaning_ledger (source_id INTEGER NOT NULL REFERENCES sources,line_no INTEGER NOT NULL,rule TEXT NOT NULL,text TEXT NOT NULL)")
        c.executemany("INSERT INTO cleaning_ledger VALUES (?,?,?,?)",[(sid,no,rule,t) for no,rule,t in plan["ledger"]])
    lo,hi,front=clean_window(reading)
    excl["frontMatterBlocks"]+=front
    latin=source.get("language")=="la"
    content=reading[lo:hi]
    current=vol
    # Each nonblank paragraph has exact offsets into decoded source. Entire raw
    # source survives in sources.raw_bytes, including license and whitespace.
    for pidx,m in enumerate(re.finditer(r"\S[\s\S]*?(?=\r?\n[ \t]*\r?\n|\Z)",content)):
        body=m.group(0)
        trimmed=body.strip()
        if not trimmed: continue
        if link_paragraph(body):
            excl["linkParagraphs"]+=1
            continue
        heading=bool(len(trimmed)<120 and re.fullmatch(r"(?is)(?:book|chapter|part|volume|section)\s+(?:[IVXLCDM]+|\d+)[.\s:—-].*",trimmed))
        key=prefix+"/p/"+str(pidx)
        n=add_node(c,"section",key,trimmed[:100] if heading else None,
            {"source_sha256":sha,"source_encoding":enc,"source_char_start":to_source(lo+m.start()),"source_char_end":to_source(lo+m.end())})
        add_edge(c,vol if heading else current,n,"HAS_SECTION")
        if heading: current=n
        ordinal=add_block(c,n,key,work["title"],None if latin else body,body if latin else None,ordinal,sid,to_source(lo+m.start()),to_source(lo+m.end()))
        refs.add(c,n,body)
    return ordinal

def corpus_work(c,work,base,root_node,corpus_sha):
    source=sqlite3.connect(f"file:{base.resolve()}?mode=ro",uri=True)
    source.row_factory=sqlite3.Row
    cid=work["catalogueId"]
    if cid=="C001":
        pred="n.kind IN ('book','chapter','verse')"
        primary="verse"
    elif cid=="C062":
        pred="(n.kind IN ('book','chapter') OR (n.kind='verse' AND length(trim(coalesce(t.latin,'')))>0))"
        primary="verse"
    elif cid=="C002":
        pred="n.kind='commentary' AND n.key LIKE 'commentary:haydock/%'"
        primary="commentary"
    elif cid=="C003":
        pred="n.kind='commentary' AND n.key LIKE 'commentary:catena-aurea/%'"
        primary="commentary"
    else: raise ValueError(cid)
    rows=source.execute("SELECT n.*,t.section,t.latin,t.english FROM nodes n LEFT JOIN text_blocks t ON t.node_id=n.id WHERE "+pred+" ORDER BY n.id").fetchall()
    sid=c.execute("INSERT INTO sources(source_identity,sha256,byte_length,source_url,provenance) VALUES(?,?,?,?,?)",
            ("approved-corpus:"+cid,corpus_sha,base.stat().st_size,None,j({"reference":"approved missal.db","scope":pred}))).lastrowid
    ids={}
    ordinal=0
    for row in rows:
        new_id=add_node(c,row["kind"],row["key"],row["title"],json.loads(row["meta"]) if row["meta"] else None)
        ids[row["id"]]=new_id
        if row["kind"]==primary:
            ordinal=add_block(c,new_id,row["key"],row["section"] or row["title"] or row["key"],None if cid=="C062" else row["english"],row["latin"],ordinal,sid)
        if (cid in ("C001","C062") and row["kind"]=="book") or cid not in ("C001","C062"):
            add_edge(c,root_node,new_id,"HAS_SECTION",{"evidence":"work membership"})
    # Read source edges, preserve their literal relations, weights, metadata,
    # and add actual referenced verse nodes when commentary graph points outside
    # the work. These anchors have no duplicate reader content or embeddings.
    original_ids=set(ids)
    for e in source.execute("SELECT e.*,d.kind AS dst_kind,d.key AS dst_key,d.title AS dst_title FROM edges e JOIN nodes d ON d.id=e.dst"):
        if e["src"] not in original_ids: continue
        if e["dst"] not in ids:
            if e["rel"] not in ("COMMENTS_ON","CITES","CROSS_REF") or e["dst_kind"] not in ("verse","chapter","book"): continue
            ids[e["dst"]]=add_node(c,"scripture-reference",e["dst_key"],e["dst_title"],{"corpus_reference":True})
        add_edge(c,ids[e["src"]],ids[e["dst"]],e["rel"],json.loads(e["meta"]) if e["meta"] else None,e["weight"])
    source.close()
    return ordinal

def graph_counts(c):
    return {k:c.execute("SELECT COUNT(*) FROM "+k).fetchone()[0] for k in
        ("sources","nodes","edges","text_blocks","reader_order","search","embedding_inputs","embeddings")}

def manifest_for(db:Path,work,phase_time=None):
    with sqlite3.connect(db) as c:
        c.execute("PRAGMA foreign_keys=ON")
        counts=graph_counts(c)
        status="embedded" if counts["embedding_inputs"]>0 and counts["embedding_inputs"]==counts["embeddings"] else (
            "embedding-partial" if counts["embeddings"] else "graph-and-reader-ready")
        checked=c.execute("PRAGMA quick_check").fetchone()[0]
        fk=c.execute("PRAGMA foreign_key_check").fetchone()
        if checked!="ok" or fk: raise RuntimeError("SQLite invariant failure")
        if counts["text_blocks"]!=counts["reader_order"] or counts["search"]!=counts["text_blocks"]:
            raise RuntimeError("reader / FTS counts differ")
        inconsistent=c.execute("SELECT count(*) FROM embeddings e JOIN embedding_inputs i ON i.id=e.input_id WHERE e.model_policy<>? OR e.input_sha256<>i.input_sha256 OR e.node_id<>i.node_id OR e.dim<>512 OR length(e.vec)<>2048",(MODEL_POLICY,)).fetchone()[0]
        if inconsistent: raise RuntimeError("embedding inconsistency")
        rec=c.execute("SELECT count(*),coalesce(sum(rows),0),coalesce(sum(tokens),0),coalesce(sum(seconds),0) FROM embedding_receipts").fetchone()
        runtime_data=[]
        if c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='embedding_batch_runtimes'").fetchone():
            runtime_data=[json.loads(row[0]) for row in c.execute("SELECT DISTINCT runtime_json FROM embedding_batch_runtimes")]
        coverage=getmeta(c,"source_work")
        exclusions=getmeta(c,"reader_exclusions")
        cleaning=getmeta(c,"cleaning")
        source_rows=[dict(zip(("source_identity","sha256","byte_length","source_url"),row)) for row in c.execute("SELECT source_identity,sha256,byte_length,source_url FROM sources ORDER BY id")]
        edge_types={x:y for x,y in c.execute("SELECT rel,count(*) FROM edges GROUP BY rel")}
    receipt={"schemaVersion":1,"scriptVersion":SCRIPT_VERSION,"catalogueId":work["catalogueId"],
      "title":work["title"],"sourceStatus":work.get("status"),"publication":work.get("rights") or NO_RIGHTS_SENTENCE,
      "sourceAssessment":coverage,"sources":source_rows,"processing":status,"counts":counts,
      "edgeTypes":edge_types,"embedding":{"model":MODEL,"revision":REVISION,"sha256":MODEL_SHA,"policy":MODEL_POLICY,
        "dimension":DIM,"dtype":"float32-le","actualRows":counts["embeddings"],"expectedRows":counts["embedding_inputs"],
        "batches":rec[0],"batchRows":rec[1],"tokens":rec[2],"wallApiSeconds":round(rec[3],3),"tokenFeesUsd":0,"runtimeReceipts":runtime_data},
      "sqlite":{"filename":db.name,"bytes":db.stat().st_size,"sha256":digest_file(db),"quickCheck":checked,"foreignKeyCheck":"ok"},
      "updatedAt":timestamp()}
    if exclusions is not None: receipt["readerExclusions"]=exclusions
    if cleaning is not None: receipt["cleaning"]=cleaning
    if phase_time is not None: receipt["phaseSeconds"]=round(phase_time,3)
    elif (db.parent/"manifest.json").exists():
        previous=json.loads((db.parent/"manifest.json").read_text())
        if "phaseSeconds" in previous: receipt["phaseSeconds"]=previous["phaseSeconds"]
    write_json(db.parent/"manifest.json",receipt)
    return receipt

def refresh_work_record(db:Path,cid:str,record)->bool:
    """L.52.5: a package that is not rebuilt still carries the register's current sentences."""
    with sqlite3.connect(db) as c:
        if getmeta(c,"source_work")==record: return False
        meta(c,"source_work",record)
        c.execute("UPDATE nodes SET meta=? WHERE key=?",(j(record),"work:"+cid))
    return True

def stage(work,root,processed,base,corpus_sha,refs,holds,beat=lambda:None):
    cid=work["catalogueId"]
    if not re.fullmatch(r"C\d{3}",cid): raise ValueError("bad catalogue ID")
    status=work.get("status")
    all_sources=work.get("sources",[])
    verified=[]
    if cid in holds["work"]: return "held"
    if status!="corpus":
        for s in all_sources:
            if not s.get("path") or not s.get("sha256"): continue
            if s.get("repositoryPath") in holds["files"]: continue
            fmt=s.get("format")
            if fmt is not None and fmt not in ("text","sample-json"):
                print(f"{cid} {Path(s['path']).name}: format {fmt} is not read by this pipeline",flush=True)
                continue
            path=source_path(root,s)
            if path.is_file() and s.get("verified",True) is not False and digest_file(path)==s["sha256"]:
                verified.append(s)
        if not verified: return None
    target=processed/cid/"book.sqlite"
    work_record={k:v for k,v in work.items() if k!="sources"}
    plans={}
    if status=="corpus":
        identity=digest(j({"catalogueId":cid,"corpus_sha256":corpus_sha,"schema":SCRIPT_VERSION}).encode())
    else:
        for i,s in enumerate(verified):
            if s.get("format","text")!="text": continue
            path=source_path(root,s)
            plan=plan_cleaning(path.read_bytes(),cid,path.name)
            if plan is not None: plans[i]=plan
        ident={"catalogueId":cid,"sources":[s["sha256"] for s in verified],"schema":SCRIPT_VERSION}
        # L.52: only a work whose text is cleaned gets a new identity, so every other package stays as built.
        if plans: ident["cleaning"]=digest(j([[i,[list(x) for x in plans[i]["ledger"]]] for i in sorted(plans)]).encode())
        identity=digest(j(ident).encode())
    if target.exists():
        with sqlite3.connect(target) as c:
            old=getmeta(c,"source_identity")
        if old==identity:
            refresh_work_record(target,cid,work_record)
            return manifest_for(target,work)
        # Never erase existing internal package: retain previous exact package.
        oldname=target.with_name("book."+str(old)[:12]+".sqlite")
        if oldname.exists(): raise RuntimeError("previous source revision already archived; inspect before proceeding")
        os.replace(target,oldname)
        oldm=target.parent/"manifest.json"
        if oldm.exists(): os.replace(oldm,oldname.with_suffix(".manifest.json"))
    target.parent.mkdir(parents=True,exist_ok=True)
    db=target.with_name("book."+str(os.getpid())+".building.sqlite")
    if db.exists(): raise RuntimeError(f"unfinished staging file {db}")
    t0=time.monotonic()
    with sqlite3.connect(db) as c:
        c.executescript(SCHEMA)
        meta(c,"source_identity",identity); meta(c,"source_work",work_record)
        meta(c,"model_policy",MODEL_POLICY);meta(c,"schema_version",1)
        workroot=add_node(c,"book","work:"+cid,work["title"],work_record)
        if status=="corpus": count=corpus_work(c,work,base,workroot,corpus_sha)
        else:
            count=0
            excl={"frontMatterBlocks":0,"linkParagraphs":0}
            for i,s in enumerate(verified):
                count=text_source(c,work,root,workroot,s,i,count,refs,excl,plans.get(i));beat()
            meta(c,"reader_exclusions",excl)
            if plans: meta(c,"cleaning",cleaning_summary([plans[i] for i in sorted(plans)]))
        if count==0: raise RuntimeError("no real reader blocks")
        c.commit()
    os.replace(db,target)
    return manifest_for(target,work,time.monotonic()-t0)

def embed_batch(texts, endpoint):
    # The adapter verifies loopback, exact model alias, native dimensions,
    # output order, finiteness and L2-normalization before returning.
    from cpu_embedder import embed_batch as cpu_batch
    u=urlparse(endpoint)
    if u.path!="/v1/embeddings" or u.params or u.query or u.fragment:
        raise ValueError("endpoint must be loopback /v1/embeddings")
    vectors,metrics=cpu_batch(texts,server=f"{u.scheme}://{u.netloc}",timeout=240)
    return [struct.pack("<512f",*v) for v in vectors],metrics.get("usage",{}).get("prompt_tokens")

def verify_runtime(path:Path):
    d=json.loads(path.read_text())
    model=d.get("identity",{})
    required={"model_repo":MODEL,"model_revision":REVISION,"model_sha256":MODEL_SHA,
        "quantization":"Q8_0","pooling":"last","native_dimensions":1024,
        "dimensions":DIM,"normalization":"prefix_512_then_l2","input_format":"plain_text"}
    if any(model.get(k)!=v for k,v in required.items()):
        raise RuntimeError("runtime metadata does not match pinned embedding identity/policy")
    if type(d.get("gpu_layers")) is not int or d["gpu_layers"] < 0:
        raise RuntimeError("Runtime must record nonnegative requested GPU layers")
    if d["gpu_layers"] > 0 and ("startup_smoke" not in d or not d.get("runtime_binary_sha256")):
        raise RuntimeError("GPU runtime needs a measured local startup receipt from cpu_embedder.py serve --receipt")
    if "startup_smoke" in d and (d.get("sample_dimensions")!=512 or not math.isclose(d.get("sample_norm",0),1.0,abs_tol=1e-7)):
        raise RuntimeError("Measured runtime did not verify 512-dimensional normalized output")
    return d

def embed_work(work,db,endpoint,runtime,max_rows=8,max_chars=6000,budget=0,beat=lambda done,total,force=False:None):
    start=time.monotonic()
    c=sqlite3.connect(db);c.execute("PRAGMA foreign_keys=ON")
    total=0
    try:
        stored,inputs=c.execute("SELECT (SELECT count(*) FROM embeddings),(SELECT count(*) FROM embedding_inputs)").fetchone()
        beat(stored,inputs,True)
        while True:
            batch=[]
            chars=0
            for row in c.execute("SELECT i.id,i.node_id,i.input_text,i.input_sha256 FROM embedding_inputs i LEFT JOIN embeddings e ON e.input_id=i.id WHERE e.input_id IS NULL ORDER BY i.node_id,i.ordinal LIMIT ?",(max_rows,)):
                if batch and chars+len(row[2])>max_chars: break
                batch.append(row);chars+=len(row[2])
            if not batch or budget and total>=budget: break
            if budget: batch=batch[:max(0,budget-total)]
            if not batch: break
            t0=time.monotonic()
            vectors,tokens=embed_batch([x[2] for x in batch],endpoint)
            elapsed=time.monotonic()-t0
            with c:
                for row,vec in zip(batch,vectors):
                    if digest(row[2].encode("utf-8"))!=row[3]: raise RuntimeError("embedding input digest mismatch")
                    c.execute("INSERT INTO embeddings VALUES (?,?,?,?,?,?)",(row[0],row[1],DIM,vec,MODEL_POLICY,row[3]))
                cur=c.execute("INSERT INTO embedding_receipts(finished_at,rows,tokens,seconds,model_policy) VALUES (?,?,?,?,?)",
                    (timestamp(),len(batch),tokens,elapsed,MODEL_POLICY))
                c.execute("CREATE TABLE IF NOT EXISTS embedding_batch_runtimes (batch_id INTEGER PRIMARY KEY REFERENCES embedding_receipts(id),runtime_json TEXT NOT NULL)")
                c.execute("INSERT INTO embedding_batch_runtimes VALUES (?,?)",(cur.lastrowid,j(runtime)))
            total+=len(batch)
            beat(stored+total,inputs)
            print(f"{work['catalogueId']} {work['title']} embedded +{len(batch)} ({total} this run) {elapsed:.2f}s; tokens {tokens}; USD $0",flush=True)
    finally:
        c.close()
        manifest_for(db,work,time.monotonic()-start)
    return total

RECONSTRUCTION="Concatenate ordered parts byte-for-byte, verify compressed SHA256, then zstd decompress; verify raw SQLite SHA256 and byte length."
PART_BYTES=3_000_000

def newest_snapshot(processed:Path,cid:str):
    """Newest valid snapshot (same validity rule as L.42): (directory, manifest) or None."""
    best=None
    snaps=processed/cid/"snapshots"
    if not snaps.is_dir(): return None
    for d in sorted(snaps.iterdir()):
        try: m=json.loads((d/"manifest.json").read_text(encoding="utf-8"))
        except Exception: continue
        if not isinstance(m,dict) or m.get("catalogueId")!=cid or not isinstance(m.get("updatedAt"),str): continue
        if (m.get("sqlite") or {}).get("sha256")!=d.name or (m.get("archive") or {}).get("rawSha256")!=d.name: continue
        if best is None or m["updatedAt"]>best[1]["updatedAt"]: best=(d,m)
    return best

def snapshot_work(processed:Path,cid:str,repo_root:Path):
    db=processed/cid/"book.sqlite"; mf=processed/cid/"manifest.json"
    if not db.exists() or not mf.exists(): return None
    raw_sha=digest_file(db); raw_len=db.stat().st_size
    out=processed/cid/"snapshots"/raw_sha
    if (out/"manifest.json").exists(): return "exists"
    manifest=json.loads(mf.read_text(encoding="utf-8"))
    if manifest["sqlite"]["sha256"]!=raw_sha: raise RuntimeError("manifest does not describe book.sqlite; run stage or embed first")
    out.mkdir(parents=True,exist_ok=True)
    tmp=out/("book.sqlite.zst."+str(os.getpid())+".writing")
    with tmp.open("wb") as f: subprocess.run(["zstd","-19","-q","-c",str(db)],stdout=f,check=True)
    h=hashlib.sha256(); n=0
    with subprocess.Popen(["zstd","-d","-q","-c",str(tmp)],stdout=subprocess.PIPE) as proc:
        for block in iter(lambda: proc.stdout.read(1<<20),b""): h.update(block); n+=len(block)
    if proc.returncode!=0 or h.hexdigest()!=raw_sha or n!=raw_len:
        tmp.unlink(); raise RuntimeError("compressed snapshot does not decompress to the database")
    size=tmp.stat().st_size
    archive={"format":"zstd","bytes":size,"sha256":digest_file(tmp),"rawSha256":raw_sha}
    if size<=PART_BYTES:
        final=out/"book.sqlite.zst"; os.replace(tmp,final)
        try: archive["repositoryPath"]=final.resolve().relative_to(repo_root.resolve()).as_posix()
        except ValueError: archive["repositoryPath"]=final.as_posix()
    else:
        parts=[]
        with tmp.open("rb") as f:
            i=0
            while True:
                block=f.read(PART_BYTES)
                if not block: break
                name=f"book.sqlite.zst.part{i:03d}"
                (out/name).write_bytes(block)
                parts.append({"filename":name,"bytes":len(block),"sha256":digest(block)}); i+=1
        tmp.unlink()
        archive["parts"]=parts; archive["reconstruction"]=RECONSTRUCTION
    manifest["archive"]=archive
    write_json(out/"manifest.json",manifest)
    return "written"

def restore_work(processed:Path,cid:str,repo_root:Path):
    db=processed/cid/"book.sqlite"
    if db.exists(): return "exists"
    found=newest_snapshot(processed,cid)
    if not found: return None
    d,m=found; a=m["archive"]
    if a.get("parts"): files=[d/p["filename"] for p in a["parts"]]
    else:
        files=[d/"book.sqlite.zst"]
        if not files[0].exists() and a.get("repositoryPath"): files=[repo_root/a["repositoryPath"]]
    db.parent.mkdir(parents=True,exist_ok=True)
    zst=db.with_name("book.sqlite.zst."+str(os.getpid())+".restoring")
    h=hashlib.sha256()
    with zst.open("wb") as f:
        for part in files:
            data=part.read_bytes(); h.update(data); f.write(data)
    try:
        if h.hexdigest()!=a["sha256"]: raise RuntimeError("compressed SHA-256 differs from the snapshot manifest")
        tmp=db.with_name("book."+str(os.getpid())+".restoring.sqlite")
        with tmp.open("wb") as f: subprocess.run(["zstd","-d","-q","-c",str(zst)],stdout=f,check=True)
        if digest_file(tmp)!=a["rawSha256"] or (m["sqlite"].get("bytes") is not None and tmp.stat().st_size!=m["sqlite"]["bytes"]):
            tmp.unlink(); raise RuntimeError("restored database differs from the snapshot manifest")
    finally:
        zst.unlink()
    os.replace(tmp,db)
    write_json(db.parent/"manifest.json",{k:v for k,v in m.items() if k!="archive"})
    return "restored"

def rewrite_receipt(path:Path,works,processed:Path):
    try: doc=json.loads(path.read_text(encoding="utf-8"))
    except Exception: doc={"schemaVersion":1}
    rows=[]; manifests=[]
    for w in works:
        found=newest_snapshot(processed,w["catalogueId"])
        if not found: continue
        m=found[1]
        # A held work, or one whose only stored package predates this script version (its
        # source was withdrawn, so it was not rebuilt), has no current package (point 8).
        if (processed/w["catalogueId"]/"HELD.json").exists() or m.get("scriptVersion")!=SCRIPT_VERSION: continue
        manifests.append(m)
        rows.append({"catalogueId":w["catalogueId"],"title":w["title"],"sourceStatus":m.get("sourceStatus"),
            "processing":m.get("processing"),"counts":m.get("counts"),"embedding":m.get("embedding"),
            "sqlite":m.get("sqlite"),"archive":m.get("archive")})
    doc["updatedAt"]=timestamp(); doc["works"]=rows
    # The existing top-level keys are kept; the ones that summarise the works are recomputed
    # from the same manifests, so the receipt never contradicts its own rows.
    if "totals" in doc:
        doc["totals"]={"catalogue":len(works),"actualPackages":len(rows),"missingPackages":len(works)-len(rows),
            **{k:sum(int((r["counts"] or {}).get(k) or 0) for r in rows)
               for k in ("text_blocks","nodes","edges","embedding_inputs","embeddings")}}
    if "corpusSha256" in doc:
        shas={x["sha256"] for m in manifests for x in (m.get("sources") or [])
              if str(x.get("source_identity","")).startswith("approved-corpus:")}
        if len(shas)==1: doc["corpusSha256"]=shas.pop()
    write_json(path,doc)

def inventory(path):
    data=json.loads(path.read_text())
    works=data["works"]
    if len({w["catalogueId"] for w in works})!=len(works): raise ValueError("duplicate catalogue ID")
    return works

def finish_claim(claim,processed,outcome=None,error=None):
    """Write how a work ended (L.53.6). Without an outcome the manifest tells built from embedded."""
    try: m=json.loads((processed/claim.catalogue_id/"manifest.json").read_text(encoding="utf-8"))
    except Exception: m={}
    counts=m.get("counts") or {}
    if outcome is None: outcome="embedded" if 0<counts.get("embedding_inputs",0)==counts.get("embeddings") else "built"
    claim.finish(outcome,counts or None,(m.get("sqlite") or {}).get("sha256"),error)

class claimed:
    """Hold a work's claim while its block runs: an error is written as failed, a stop gives the claim back."""
    def __init__(self,a,cid):
        self.claim=WorkClaim(a.tracker,cid,a.phase,a.take_over); self.processed=a.processed
    def __enter__(self): return self.claim
    def __exit__(self,kind,error,tb):
        if kind is None: return
        if issubclass(kind,Exception): finish_claim(self.claim,self.processed,"failed",str(error))
        else: self.claim.release()

def main():
    signal.signal(signal.SIGTERM,lambda signum,frame:sys.exit(143))
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--manifest",type=Path,required=True)
    ap.add_argument("--root",type=Path,help="Base directory for relative source manifest paths; defaults to manifest parent")
    ap.add_argument("--processed","--output",dest="processed",type=Path,required=True)
    ap.add_argument("--corpus",type=Path,help="Approved missal.db; required for the stage phase")
    ap.add_argument("--phase",choices=("stage","embed","snapshot","restore"),required=True)
    ap.add_argument("--runtime",type=Path)
    ap.add_argument("--endpoint",default="http://127.0.0.1:39119/v1/embeddings")
    ap.add_argument("--ids",nargs="*")
    ap.add_argument("--max-rows",type=int,default=8)
    ap.add_argument("--max-chars",type=int,default=6000)
    ap.add_argument("--budget",type=int,default=0,help="Maximum new vectors globally; 0 = no budget")
    ap.add_argument("--tracker",type=Path,help="Books register records (L.53); defaults to tracker beside --processed")
    ap.add_argument("--take-over",action="store_true",help="Work on a book even when another run has claimed it")
    a=ap.parse_args()
    a.tracker=a.tracker or a.processed.parent/"tracker"
    holds=load_holds(a.manifest.parent)
    if holds is None:
        print("source-holds.json missing or unreadable; refusing to run",flush=True)
        raise SystemExit(2)
    if a.phase in ("snapshot","restore") and not shutil.which("zstd"):
        print(f"zstd not found; refusing to {a.phase}",flush=True)
        raise SystemExit(2)
    if a.phase=="stage" and not a.corpus: ap.error("--corpus is required for the stage phase")
    global REPO_ROOT
    if len(a.manifest.resolve().parents)>3: REPO_ROOT=a.manifest.resolve().parents[3]
    works=inventory(a.manifest)
    selected=[w for w in works if not a.ids or w["catalogueId"] in a.ids]
    errs=[];processed=0
    if a.phase=="stage":
        refs=ScriptureRefs(a.corpus)
        sha=digest_file(a.corpus)
        for w in selected:
            try:
                with claimed(a,w["catalogueId"]) as claim:
                    if not claim.start(): continue
                    out=stage(w,a.root or a.manifest.parent,a.processed,a.corpus,sha,refs,holds,claim.beat)
                    finish_claim(claim,a.processed,"held" if out=="held" else "built" if out else "no-verified-source")
                if out=="held": print(w["catalogueId"],"held:",holds["work"][w["catalogueId"]]["reason"],"(not staged)",flush=True)
                elif out: print(json.dumps({k:out[k] for k in ("catalogueId","sourceStatus","processing","counts")}),flush=True);processed+=1
                else: print(w["catalogueId"],"no verified source (not staged)",flush=True)
            except Exception as e:
                errs.append((w["catalogueId"],str(e)));print(w["catalogueId"],"STAGE ERROR",str(e),flush=True)
    elif a.phase in ("snapshot","restore"):
        repo_root=a.manifest.resolve().parents[3]
        for w in selected:
            cid=w["catalogueId"]
            if cid in holds["work"]: continue
            try:
                with claimed(a,cid) as claim:
                    if not claim.start(): continue
                    out=(snapshot_work if a.phase=="snapshot" else restore_work)(a.processed,cid,repo_root)
                    if out in ("written","restored"): finish_claim(claim,a.processed)
                    else: claim.release()
                if out in ("written","restored"): processed+=1
                if out: print(cid,a.phase,out,flush=True)
            except Exception as e:
                errs.append((cid,str(e)));print(cid,a.phase.upper(),"ERROR",str(e),flush=True)
        if a.phase=="snapshot": rewrite_receipt(a.manifest.parent/"triple-ingest-receipt.json",works,a.processed)
    else:
        if not a.runtime: raise ValueError("--runtime is required for embedding")
        runtime=verify_runtime(a.runtime)
        if runtime.get("server") and a.endpoint != runtime["server"]+"/v1/embeddings":
            raise ValueError("Embedding endpoint does not match measured receipt")
        # Incomplete source works before corpus, and small first to close actual per-work jobs.
        def priority(w):
            p=a.processed/w["catalogueId"]/"manifest.json"
            if not p.exists(): return (2,0)
            d=json.loads(p.read_text());return (1 if w.get("status")=="corpus" else 0,d["counts"]["embedding_inputs"])
        selected.sort(key=priority)
        for w in selected:
            db=a.processed/w["catalogueId"]/"book.sqlite"
            if w["catalogueId"] in holds["work"] or not db.exists(): continue
            try:
                with claimed(a,w["catalogueId"]) as claim:
                    if not claim.start(): continue
                    new=embed_work(w,db,a.endpoint,runtime,a.max_rows,a.max_chars,max(0,a.budget-processed) if a.budget else 0,claim.beat)
                    m=json.loads((db.parent/"manifest.json").read_text())["counts"]
                    finish_claim(claim,a.processed,"embedded" if m["embeddings"]==m["embedding_inputs"] else "budget-reached")
                processed+=new
                if a.budget and processed>=a.budget:break
            except Exception as e:
                errs.append((w["catalogueId"],str(e)));print(w["catalogueId"],"EMBED ERROR",str(e),flush=True)
                # Stop on runtime failures; preserve prior batches, no retry flood.
                break
    report=[]
    for w in works:
        p=a.processed/w["catalogueId"]/"manifest.json"
        item={"catalogueId":w["catalogueId"],"title":w["title"],"sourceStatus":w.get("status"),"publication":w.get("rights") or NO_RIGHTS_SENTENCE}
        held=holds["work"].get(w["catalogueId"])
        marker=a.processed/w["catalogueId"]/"HELD.json"
        if held:
            item["holdReason"]=held["reason"]
            write_json(marker,{"catalogueId":w["catalogueId"],"reason":held["reason"],"recordedAt":held.get("recordedAt")})
        elif marker.exists(): marker.unlink()
        if p.exists():
            d=json.loads(p.read_text())
            item.update({"processing":d["processing"],"counts":d["counts"],"embedding":d["embedding"],"sqlite":d["sqlite"]})
        else:
            item["processing"]="no-verified-package"
        report.append(item)
    write_json(a.processed/"inventory.json",{"schemaVersion":1,"updatedAt":timestamp(),"works":report,"errors":errs})
    print(json.dumps({"phase":a.phase,"processed":processed,"errors":errs}),flush=True)
    if errs: raise SystemExit(1)
if __name__=="__main__": main()
