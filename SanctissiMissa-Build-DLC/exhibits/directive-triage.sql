-- Run with sqlite3 -readonly assets/missal.db < /absolute/path/to/directive-triage.sql
-- Repeat for public/missal.db and for a copy of the packaged database.
-- Candidate list only. Legitimate rubrics and headings must be classified.
PRAGMA query_only=ON;
PRAGMA integrity_check;
SELECT key,value FROM corpus_meta ORDER BY key;
WITH bilingual AS (
  SELECT n.key AS node_key,t.section AS section,'Latin' AS lang,t.latin AS body
  FROM text_blocks AS t JOIN nodes AS n ON n.id=t.node_id
  UNION ALL
  SELECT n.key,t.section,'English',t.english
  FROM text_blocks AS t JOIN nodes AS n ON n.id=t.node_id
), lines(node_key,section,lang,num,txt,tail) AS (
  SELECT node_key,section,lang,0,'',replace(body,char(13),'')||char(10)
  FROM bilingual WHERE body IS NOT NULL AND (
    instr(body,'&')>0 OR instr(body,'$')>0 OR instr(body,'@')>0
    OR instr(body,'!')>0 OR lower(body) LIKE '%gloria%'
    OR (lang='Latin' AND lower(body) LIKE '%glory be to the father%'))
  UNION ALL
  SELECT node_key,section,lang,num+1,
    trim(substr(tail,1,instr(tail,char(10))-1),char(9)||' '),
    substr(tail,instr(tail,char(10))+1)
  FROM lines WHERE tail<>''
)
SELECT node_key,section,lang,num AS line_number,txt
FROM lines WHERE num>0 AND (
    substr(txt,1,1) IN ('&','$','@') OR substr(txt,1,2) IN ('![','!&','!*')
    OR lower(trim(txt,'! []'))='gloria'
    OR lower(txt) LIKE '%&gloria%' OR lower(txt) LIKE '%$gloria%'
    OR (lang='Latin' AND lower(txt) LIKE '%glory be to the father%'))
ORDER BY node_key,section,lang,num;
