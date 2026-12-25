import subprocess,re,html,time,os,json,signal,traceback
PKG='mba.robin.helloword'; API=int(os.environ['API']); FULL=os.environ['STEPS']=='full'; D=os.path.dirname(os.path.abspath(__file__))
ADB=['adb','-s','emulator-5590']; MODEL='8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb'; STEPS=os.environ['STEPS']
def adb(*a,b=False,t=90):
    try: r=subprocess.run(ADB+list(a),capture_output=True,timeout=t)
    except subprocess.TimeoutExpired: return b'' if b else ''
    return r.stdout if b else (r.stdout+r.stderr).decode(errors='replace')
sh=lambda c,**k: adb('shell',c,**k)
T0=time.time()
def log(*a): print('[%5.0f]'%(time.time()-T0),*a)
def shot(n): open(f'out/{n}.png','wb').write(adb('exec-out','screencap','-p',b=True))
def nodes():
    for _ in range(3):
        sh('rm -f /sdcard/u.xml; uiautomator dump /sdcard/u.xml >/dev/null 2>&1'); x=sh('cat /sdcard/u.xml')
        if '<node' in x: break
        time.sleep(1)
    out=[]
    for m in re.finditer(r'<node [^>]*>',x):
        a=dict(re.findall(r'([\w-]+)="([^"]*)"',m[0]))
        out.append((list(map(int,re.findall(r'-?\d+',a['bounds']))),a['class'].split('.')[-1],html.unescape(a.get('text') or a.get('content-desc') or ''),a.get('package','')))
    return out
def texts(ns): return [n[2] for n in ns if n[2]][:60]
def find(p,ns=None): return next((n for n in (ns or nodes()) if re.search(p,n[2],re.I) and n[0][2]-n[0][0]>8),None)
def tapb(b): sh(f'input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}'); time.sleep(1.5)
def tapn(p,t=15):
    e=time.time()+t
    while time.time()<e:
        n=find(p)
        if n: tapb(n[0]); return True
        time.sleep(1)
    return False
def pid(): return sh('pidof '+PKG).strip().split(' ')[0]
def js(e):
    p=pid()
    if not p.isdigit(): return None
    adb('forward','tcp:19222','localabstract:webview_devtools_remote_'+p)
    r=subprocess.run(['node',D+'/ev.mjs',e],capture_output=True,text=True,timeout=40).stdout.strip()
    try: return json.loads(r)
    except Exception: return None
def waitjs(e,t=120,every=1.5):
    end=time.time()+t
    while time.time()<end:
        v=js(e)
        if v: return v
        time.sleep(every)
    return None
WV=None
def webview():
    global WV
    WV=next((n[0] for n in nodes() if n[1]=='WebView'),WV); return WV
def point(sel):
    r=js("(()=>{const e=%s;if(!e)return null;e.scrollIntoView({block:'center'});const r=(e.getClientRects()[0]||e.getBoundingClientRect());return [r.left+r.width/2,r.top+r.height/2,innerWidth]})()"%sel)
    if not r: return None
    w=webview(); k=(w[2]-w[0])/r[2]; return int(w[0]+r[0]*k),int(w[1]+r[1]*k)
def tapjs(sel,hold=0):
    p=point(sel)
    if not p: log('  not found:',sel); return False
    time.sleep(.5); p=point(sel) or p
    sh(f'input swipe {p[0]} {p[1]} {p[0]} {p[1]} {hold}' if hold else f'input tap {p[0]} {p[1]}'); time.sleep(1.5); return True
btn=lambda s:"[...document.querySelectorAll('button')].find(b=>b.offsetParent&&%s.test((b.getAttribute('aria-label')||'')+' '+b.textContent.trim()))"%s
READY="document.querySelector('nav')&&"+btn('/More$/')+"?1:0"
def calm():
    # Android's own "System UI isn't responding" box would take every tap meant for the app.
    for _ in range(4):
        n=next((x for x in nodes() if re.search("isn.t responding",x[2])),None)
        if not n: return
        log('  Android message closed:',n[2]); shot('android-message'); tapn('^Wait$',3); time.sleep(2)
def start(label=''):
    t=time.time(); sh(f'am start -n {PKG}/.MainActivity'); ok=waitjs(READY,150); log('start',label,'ready' if ok else 'NOT READY','after %.0f s'%(time.time()-t)); calm(); return ok
def stop(): sh('am force-stop '+PKG); time.sleep(1)
def card(): return js("[...document.querySelectorAll('.voice-gate-card,.voice-gate-banner,.tts-mini-meta')].map(e=>e.innerText.replace(/\\s+/g,' ')).concat(document.querySelector('[data-tts-status]')?.dataset.ttsStatus||'no player')")
def listen():
    waitjs(btn('/Missal$/')+"?1:0",30); tapjs(btn('/Missal$/')); waitjs(btn('/Listen to/')+"?1:0",60)
    name=js(btn('/Listen to Introit/')+"?.getAttribute('aria-label')"); r='/Listen to Introit/' if name else '/Listen to/'
    log('pressing',name or js(btn(r)+".getAttribute('aria-label')")); tapjs(btn(r)); time.sleep(4); c=card(); log('card:',c); return c
def rms(f):
    r=subprocess.run(['ffmpeg','-hide_banner','-i',f,'-af','silencedetect=n=-45dB:d=0.6,volumedetect','-f','null','-'],capture_output=True,text=True).stderr
    log('  sound file',os.path.basename(f),re.findall(r'(?:mean|max)_volume: \S+ dB',r),'silences',re.findall(r'silence_(?:start|end): [\d.]+(?: \| silence_duration: [\d.]+)?',r)[:24])
def play(name,secs=420):
    """Records what the device plays, from now until the reading ends."""
    f=f'out/{name}.wav'; rec=subprocess.Popen(['parec','-d','rec.monitor','--file-format=wav',f]); t=time.time(); last=None; first=None; status=None
    while time.time()-t<secs:
        s=js("(()=>{const p=document.querySelector('[data-tts-status]');return [p?.dataset.ttsStatus,[...document.querySelectorAll('.voice-gate-banner,.voice-gate-card strong')].map(e=>e.innerText).join(' | '),document.querySelector('.tts-mini-player')?.innerText.replace(/\\s+/g,' ').slice(0,160)]})()")
        if s and s[:2]!=last: log('  %5.1f s'%(time.time()-t),s); last=s[:2]
        status=s and s[0]
        if status=='playing' and first is None: first=time.time()-t; shot(name+'-playing'); log('  audio tracks:',re.findall(r'.*%s.*'%PKG,sh('dumpsys audio | grep -i "state:started"'))[:3] or sh('dumpsys audio | grep -i "state:started"')[:300])
        if first and status in('paused','idle','ended','stopped',None): break
        if s and re.search('error|could not|failed',s[1] or '',re.I) and not first: break
        if not pid().isdigit(): log('  APPLICATION GONE'); break
        time.sleep(1)
    rec.send_signal(signal.SIGINT); rec.wait(); log(f'  RESULT {name}: first playing after',first and round(first,1),'s; last status',status,'; watched %.0f s'%(time.time()-t)); shot(name+'-end'); rms(f); return first
def pick(name,tag,create=True):
    time.sleep(4); ns=nodes(); shot(tag+'-picker'); log('  picker opened at:',texts(ns)); log('  shared folder on disk:',sh('ls -d /sdcard/Documents/*').strip())
    crumb=[n[2] for n in ns if n[2]==name and n[0][1]<330]
    if not crumb:
        if not find('^Documents$|Files in Documents',ns) and not find('^%s$'%re.escape(name),ns):
            tapn('Show roots',5); shot(tag+'-roots'); log('  roots:',texts(nodes()))
            if not find('sdk|Android SDK|Internal|emulator'): tapb([0,0,1,1]); sh('input keyevent 4'); tapn('More options',4); tapn('Show (internal|SD)|Show device',4); tapn('Show roots',4)
            tapn('sdk_|Android SDK|Internal storage|AOSP',5); tapn('^Documents$',6)
        elif find('^Documents$',ns) and not find('^%s$'%re.escape(name),ns) and not find('Files in Documents',ns): tapn('^Documents$',3)
        time.sleep(1.5)
        if find('^%s$'%re.escape(name)): tapn('^%s$'%re.escape(name))
        elif create:
            log('  making the folder'); tapn('More options|New folder',5); tapn('New folder',4); time.sleep(1); sh('input text '+name); time.sleep(1); tapn('^OK$|^Create$',5); time.sleep(2)
            if not find('Files in %s'%re.escape(name)): tapn('^%s$'%re.escape(name),4)
    shot(tag+'-folder'); ok=tapn('^(USE THIS FOLDER|Use this folder|SELECT|Allow access to.*)$',10); ok2=tapn('^(ALLOW|Allow)$',8); log('  use this folder:',ok,' allow:',ok2,' tree:',texts(nodes())[:8] if not ok else ''); time.sleep(3)
def files(): log('files:\n'+sh('cd /sdcard/Documents && ls -lR mba.robin 2>&1 | head -90'))
def hf(): return js("performance.getEntriesByType('resource').filter(e=>/huggingface|hf\\.co/.test(e.name)).length")
def step(n,f):
    log('=== '+n)
    try: f()
    except Exception: log('  STEP BROKE:',traceback.format_exc()[-600:])
    shot(re.sub(r'\W+','-',n)[:40]+'-last')
def airplane(on): log('  aeroplane mode',on,sh('cmd connectivity airplane-mode '+('enable' if on else 'disable')).strip(), sh('svc wifi '+('disable' if on else 'enable')+'; svc data '+('disable' if on else 'enable')).strip()); time.sleep(6); log('  network:',sh('ping -c1 -W3 8.8.8.8 | tail -2').strip()[:120])
def clear(): stop(); log('  clear:',sh('pm clear '+PKG).strip())
def download(name):
    if tapjs(btn('/^\\s*Download( now)?$/')): return play(name)
    log('  no Download button'); return None

def control():
    # A known tone from the same page, so that a silent recording can be told apart from a broken recorder.
    start('control'); f='out/control.wav'; rec=subprocess.Popen(['parec','-d','rec.monitor','--file-format=wav',f]); time.sleep(2)
    tapjs(btn('/More$/')); log('  tone:',js("(()=>{const c=new AudioContext();const o=c.createOscillator();o.frequency.value=440;o.connect(c.destination);o.start();o.stop(c.currentTime+4);c.resume();return c.state})()"))
    time.sleep(7); rec.send_signal(signal.SIGINT); rec.wait(); rms(f); log('  streams at the recorder:',subprocess.run('pactl list short sink-inputs; pactl list short clients',shell=True,capture_output=True,text=True).stdout[:600]); sh('input keyevent 4')
def boot():
    adb('wait-for-device',t=300)
    for _ in range(150):
        if sh('getprop sys.boot_completed').strip()=='1': break
        time.sleep(2)
    adb('root'); time.sleep(4); adb('wait-for-device'); sh('setprop dalvik.vm.heapgrowthlimit 192m; setprop dalvik.vm.heapsize 512m; setprop sys.boot_completed 0; stop; start'); time.sleep(8)
    for _ in range(120):
        if sh('getprop sys.boot_completed').strip()=='1': break
        time.sleep(2)
    time.sleep(12); sh('settings put global hide_error_dialogs 1; settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0; wm size 720x1440; wm density 320; input keyevent 82; logcat -G 16M; media volume --stream 3 --set 15')
    calm()
    log('Android',sh('getprop ro.build.version.release').strip(),'heapgrowthlimit',sh('getprop dalvik.vm.heapgrowthlimit').strip(),'WebView',sh('dumpsys webviewupdate | grep -i "current webview"').strip()[:140])
    t=time.time(); log('install:',adb('install','-r','app.apk',t=600).strip()[-160:],'%.0f s'%(time.time()-t))
def first(): 
    ok=start('first'); shot('home'); 
    if not ok: log('page says:',js('document.body.innerText.slice(0,600)'),'| agent',js('navigator.userAgent'))
def A():
    clear(); start(); listen(); shot('A-card'); 
    if tapjs(btn('/Choose folder/')): pick('mba.robin','A')
    log('card after folder:',card()); shot('A-offer'); download('A-listen'); log('card:',card(),'requests to huggingface seen by the page:',hf())
def C():
    clear(); airplane(True); start(); listen()
    if tapjs(btn('/Choose folder/')): pick('mba.robin','C')
    play('C-listen'); log('card:',card(),'voices:',js("[...document.querySelectorAll('select option')].map(o=>o.textContent).filter(t=>/Kokoro/.test(t))")); airplane(False)
def Dd():
    stop(); log(sh('mv /sdcard/Documents/mba.robin /sdcard/Documents/mba.old; ls /sdcard/Documents')); start(); listen(); shot('D-lost')
    if tapjs(btn('/Choose folder/')): pick('mba.old','D',create=False)
    log('card after a wrong folder:',card()); shot('D-wrong'); stop(); log(sh('mv /sdcard/Documents/mba.old /sdcard/Documents/mba.robin; ls /sdcard/Documents'))
def Ee():
    stop(); sh('mv /sdcard/Documents/mba.robin /sdcard/Documents/kept'); clear(); start(); listen(); tapjs(btn('/Keep it in this app only/')); time.sleep(2); log('card:',card()); download('E-listen'); n=hf(); airplane(True)
    if tapjs(btn('/Use shared folder/')): pick('mba.robin','E')
    for _ in range(80):
        c=card(); log('  card:',c)
        if c and any('in shared folder' in x for x in c): break
        time.sleep(3)
    airplane(False); files(); log('huggingface requests before/after the copy (made with no network):',n,hf())
def Ff():
    clear(); f=f'/sdcard/Documents/mba.robin/models/sha256/{MODEL}/model.onnx'; log(sh(f'truncate -s 1000 {f}; ls -l {f}')); start(); listen()
    if tapjs(btn('/Choose folder/')): pick('mba.robin','F')
    log('card:',card()); shot('F-damaged'); download('F-listen'); log(sh(f'ls -l /sdcard/Documents/mba.robin/models/sha256/{MODEL}*'))
def starts():
    good=0; adb('logcat','-c')
    for i in range(5): stop(); good+=bool(start(str(i+1)))
    log('RESULT cold starts ready:',good,'of 5; OutOfMemory lines:',sh('logcat -d | grep -c OutOfMemoryError').strip(),'fatal:',sh('logcat -d | grep -c "FATAL EXCEPTION"').strip())
def edges():
    for nav in ('gestural','threebutton'):
        sh('cmd overlay enable-exclusive com.android.internal.systemui.navbar.'+nav); time.sleep(4)
        for rot in (0,1):
            sh(f'settings put system accelerometer_rotation 0; settings put system user_rotation {rot}'); time.sleep(5); shot(f'edges-{nav}-{rot}'); log(nav,'rotation',rot,'web page bounds',webview(),'bars',re.findall(r'type=(statusBars|navigationBars)[^\n]*?frame=(\[\S+?\]\[\S+?\])',sh('dumpsys window | grep -E "InsetsSource "'))[:4])
        sh('settings put system user_rotation 0'); time.sleep(3)
def back():
    layers="[...document.querySelectorAll('[data-back-layer]')].filter(e=>e.offsetParent!==null||e.getClientRects().length).map(e=>e.getAttribute('data-back-layer')||e.className)"
    front=lambda: PKG in sh('dumpsys window | grep mCurrentFocus')
    def b(n): sh('input keyevent 4'); time.sleep(2); log(f'  Back after {n}: app in front',front(),'open windows',js(layers),'heading',js("document.querySelector('h1,h2')?.innerText"))
    stop(); start(); tapjs(btn('/More$/')); log('  open windows',js(layers)); shot('back-more'); b('More')
    tapjs(btn('/Missal$/')); waitjs(btn('/Listen to/')+'?1:0',40); tapjs(WORD('en'),hold=900); log('  open windows',js(layers)); b('word menu'); b('Missal')
WORD=lambda l:"[...document.querySelectorAll('.il-%s')].filter(e=>e.textContent.trim().length>30&&e.getClientRects().length)[2]"%l
OLDWORD=lambda l:"(()=>{const s=[...document.querySelectorAll('.bilingual-line,[data-line]')];const c=[...document.querySelectorAll('[lang=\"%s\"]')].filter(e=>e.textContent.trim().length>30&&e.getClientRects().length);return c[1]||c[0]})()"%l
def menu():
    stop(); start(); tapjs(btn('/Missal$/')); waitjs(btn('/Listen to/')+'?1:0',40)
    log('  languages marked in page:',js("[...new Set([...document.querySelectorAll('[lang]')].map(e=>e.lang+':'+e.className))].slice(0,12)"))
    for l in ('la','en'):
        if tapjs(WORD(l),hold=900): shot('menu-'+l); log(l,'long press menu:',js("[...document.querySelectorAll('[data-back-layer],.sel-menu,[role=menu]')].map(e=>e.innerText.slice(0,500))"))
        if l=='en':
            log('  highlight:',tapjs("[...document.querySelectorAll('button')].find(b=>/Highlight in gold/.test(b.getAttribute('aria-label')||''))")); shot('highlight-made')
        else: sh('input keyevent 4'); time.sleep(1.5)
    m="[...document.querySelectorAll('mark,[data-ink]:not(button span),.hl')].map(e=>e.textContent).filter(Boolean).slice(0,6)"
    log('  marks before restart:',js(m)); stop(); start(); tapjs(btn('/Missal$/')); waitjs(btn('/Listen to/')+'?1:0',40); log('  marks after restart:',js(m)); shot('highlight-after-restart')

def P():
    # Android 13: the first piece of a reading is never made. Which half does not answer, the text worker or the native engine?
    clear(); start()
    log('  hooks:',js("""(()=>{window.__w=[];const t0=performance.now();const at=()=>Math.round(performance.now()-t0);const pm=Worker.prototype.postMessage;const seen=new WeakSet();
Worker.prototype.postMessage=function(m,x){if(!seen.has(this)){seen.add(this);this.addEventListener('message',e=>window.__w.push([at(),'worker answers',e.data.id,e.data.ok,e.data.error||(e.data.ids?e.data.ids.length+' ids':'')]));this.addEventListener('error',e=>window.__w.push([at(),'worker error',e.message]))}window.__w.push([at(),'to worker',m.id,m.kind,(m.text||'').slice(0,60)]);return pm.call(this,m,x)};
const T=window.__TAURI_INTERNALS__;let ok='';try{const inv=T.invoke;T.invoke=function(c,a,o){if(/kokoro/.test(c)){const k=[at(),'native asked',c,a?.request?.op||a?.request?.ids?.length];window.__w.push(k);const r=inv.call(this,c,a,o);r.then(v=>window.__w.push([at(),'native answers',c,v?.byteLength??JSON.stringify(v)]),e=>window.__w.push([at(),'native error',c,String(e)]));return r}return inv.call(this,c,a,o)};ok=T.invoke.toString().includes('native asked')}catch(e){ok=String(e)}return ok})()"""))
    listen()
    if tapjs(btn('/Choose folder/')): pick('mba.robin','P')
    tapjs(btn('/^\\s*Download( now)?$/'))
    for i in range(130):
        c=card()
        if c and any('Preparing the reading' in x or 'Reading' in x for x in c): break
        time.sleep(3)
    for i in range(6):
        time.sleep(20); log('  trace:',js('window.__w.slice(-14)')); log('  busiest threads:',sh('top -H -b -n 1 -m 6 | tail -6'))
    log('  threads of the application:\n'+'\n'.join(l for l in sh('debuggerd -b '+pid(),t=120).splitlines() if re.search('^"|onnx|kokoro|helloword_lib|Java_',l))[:9000]) if True else None
    log('  asking the engine directly:',js("(()=>{window.__d='no answer';const t=performance.now();window.__TAURI_INTERNALS__.invoke('kokoro_native_synthesize',{request:{ids:[0,50,83,54,156,57,135,0],style:Array(256).fill(0.01),speed:1}}).then(v=>window.__d='answered '+(v.byteLength??v.length)+' bytes in '+Math.round(performance.now()-t)+' ms',e=>window.__d='error '+e);return 1})()"))
    for i in range(6): time.sleep(15); log('  direct:',js('window.__d'))
    log('  trace at the end:',js('window.__w'))
if STEPS=='probe':
    boot(); step('P why Android 13 never reads',P); log('crashes:',sh('logcat -d | grep -E "FATAL EXCEPTION|Fatal signal|ai.onnxruntime|KokoroNative" | tail -30')); sys.exit(0)
boot(); step('first start',first); step('sound control',control); step('A shared folder, download, Listen',A)
if STEPS=='rest':
    step('E private then shared',Ee); step('F damaged copy',Ff); step('word menu and highlight',menu)
if FULL:
    step('B files',files); step('C reuse without network',C); step('D lost folder',Dd); step('E private then shared',Ee); step('F damaged copy',Ff)
    step('cold starts at 192 MB',starts); step('screen edges',edges); step('Back button',back); step('word menu and highlight',menu)
log('crashes:',sh('logcat -d | grep -E "FATAL EXCEPTION|OutOfMemoryError|Fatal signal|ai.onnxruntime|NoSuchMethodError|ClassNotFound" | tail -30'))
