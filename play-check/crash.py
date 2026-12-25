import sys,subprocess,re,html,time,os,json,signal,traceback
PKG='mba.robin.helloword'; API=int(os.environ['API']); FULL=os.environ['STEPS']=='full'; D=os.path.dirname(os.path.abspath(__file__))
ADB=['adb','-s','emulator-5590']; MODEL='fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478'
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
def start(label=''):
    t=time.time(); sh(f'am start -n {PKG}/.MainActivity'); ok=waitjs(READY,150); log('start',label,'ready' if ok else 'NOT READY','after %.0f s'%(time.time()-t)); return ok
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
    log('Android',sh('getprop ro.build.version.release').strip(),'heapgrowthlimit',sh('getprop dalvik.vm.heapgrowthlimit').strip(),'WebView',sh('dumpsys webviewupdate | grep -i "current webview"').strip()[:140])
    aab=subprocess.check_output("find a -name '*universal-release.aab'",shell=True,text=True).strip()
    for c in (f'java -jar bt.jar build-apks --bundle={aab} --output=device.apks --connected-device --device-id=emulator-5590 --ks=test.jks --ks-pass=pass:android --ks-key-alias=t --key-pass=pass:android','java -jar bt.jar install-apks --apks=device.apks --device-id=emulator-5590'):
        r=subprocess.run(c,shell=True,capture_output=True,text=True); log(c.split()[3],'rc',r.returncode,(r.stdout+r.stderr)[-300:])
        if r.returncode: raise SystemExit('could not install from the AAB')
    log(re.findall(r'(?:versionCode|versionName|splits)=\S.*',sh('dumpsys package '+PKG))[:4])
import threading
boot(); good=0; N=10
for i in range(1,N+1):
    stop(); adb('logcat','-c'); peak=[0]; run=[True]
    def watch():
        while run[0]:
            m=re.search(r'Dalvik Heap\s+(.*)',sh('dumpsys meminfo '+PKG))
            if m:
                n=[int(x) for x in m[1].split() if x.isdigit()]
                if len(n)>1: peak[0]=max(peak[0],n[-2])
            time.sleep(.3)
    t=threading.Thread(target=watch); t.start(); ok=start(str(i)); first=pid(); time.sleep(20); last=pid(); run[0]=False; t.join()
    l=sh('logcat -d'); bad=re.findall(r'.*(?:OutOfMemoryError|FATAL EXCEPTION|Fatal signal).*',l); gc=[int(a) for p,a in re.findall(r'\s(%s)\s.*?(\d+)MB/\d+MB'%(first or 'x'),l)]
    fine=bool(ok) and first==last and first.isdigit() and not bad; good+=fine
    log(f'start {i}:', 'ok' if fine else 'FAIL', 'same process' if first==last else f'process changed {first}->{last}', f'highest Java heap {peak[0]/1024:.1f} MB (sampled), {max(gc,default=0)} MB (after GC)', 'errors', len(bad)); shot(f'start-{i}')
    for b in bad[:4]: log('   ',b[:400])
log(f'RESULT {good} of {N} cold starts good')
sys.exit(0 if good==N else 1)
