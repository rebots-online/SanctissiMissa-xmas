const t=(await (await fetch('http://localhost:19222/json')).json()).find(p=>p.type==='page');const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
ws.onmessage=m=>{const d=JSON.parse(m.data);console.log(JSON.stringify(d.result?.result?.value??d.result?.exceptionDetails?.exception?.description??null));process.exit(0)};
setTimeout(()=>{console.log('null');process.exit(0)},15000);
ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression:process.argv[2],returnByValue:true,awaitPromise:true}}));
