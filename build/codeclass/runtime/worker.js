/* Runs only inside an opaque-origin sandbox. No Firebase SDK or credentials. */
(() => {
let base, language, runtime, binary, output='', diagnostic='', stage='load';
let channel;
const post=self.postMessage.bind(self);
const send=payload=>post({channel,payload});
function bounded(s,fd=1){if(fd===2){diagnostic+=s;if(diagnostic.length>20000)throw Error('Vượt giới hạn thông báo lỗi');}else{output+=s;if(output.length>100000)throw Error('Vượt giới hạn output (100.000 ký tự)');}}
async function buffer(path){const r=await fetch(base+path);if(!r.ok)throw Error('Không tải được runtime: '+path);return r.arrayBuffer();}
function bytes(s){return Array.from(new TextEncoder().encode(s),b=>String.fromCharCode(b)).join('');}
function unicode(s){return new TextDecoder().decode(Uint8Array.from(s,c=>c.charCodeAt(0)));}
self.onmessage=async({data:d})=>{
 try{
  if(d.type==='prepare'){
   channel=d.channel;
   base=d.base;language=d.language;stage='load';
   if(language==='python'){
    importScripts(base+'/codeclass/runtime/python/pyodide.js');
    runtime=await loadPyodide({indexURL:base+'/codeclass/runtime/python/'});
    runtime.globals.set('_source',d.source);
    stage='compile';send({type:'phase',phase:'compile'});
    runtime.runPython("_compiled = compile(_source, 'main.py', 'exec')");
   }else{
    importScripts(base+'/codeclass/runtime/cpp/shared.js');
    runtime=new API({readBuffer:p=>d.binary?Promise.resolve(new ArrayBuffer(0)):buffer('/codeclass/runtime/cpp/'+p),compileStreaming:async p=>WebAssembly.compile(await buffer('/codeclass/runtime/cpp/'+p)),hostWrite:(s,fd)=>bounded(s,fd)});
    runtime.hostLog=()=>{};runtime.hostLogAsync=async(_,p)=>await p;
    await runtime.ready;
    if(d.binary){binary=await WebAssembly.compile(d.binary);}else{
    await Promise.all([runtime.getModule('clang'),runtime.getModule('lld')]);
    // libc++ provides individual standard headers; provide the familiar teaching umbrella.
    runtime.memfs.addDirectory('include/bits');
    runtime.memfs.addFile('include/bits/stdc++.h', '#pragma once\n'+['algorithm','array','bitset','cassert','cmath','cstdio','cstdlib','cstring','deque','functional','iomanip','iostream','iterator','limits','list','map','numeric','queue','set','sstream','stack','string','tuple','unordered_map','unordered_set','utility','vector'].map(x=>'#include <'+x+'>').join('\n'));
    stage='compile';send({type:'phase',phase:'compile'});output='';diagnostic='';
    await runtime.compile({input:'main.cpp',contents:bytes(d.source),obj:'main.o'});
    await runtime.link('main.o','main.wasm');const compiled=runtime.memfs.getFileContents('main.wasm').slice();binary=await WebAssembly.compile(compiled);send({type:'compiled',binary:compiled});
    }
   }
   send({type:'ready'});
  }else if(d.type==='run'){
   stage='run';output='';diagnostic='';const start=performance.now();
   if(language==='python'){
    runtime.globals.set('_input',d.input);
    runtime.globals.set('_emit',s=>bounded(s));
    runtime.runPython(`import sys, io\nclass _Output:\n def write(self, text):\n  _emit(text)\n  return len(text)\n def flush(self): pass\n_oldin, _oldout, _olderr = sys.stdin, sys.stdout, sys.stderr\nsys.stdin = io.TextIOWrapper(io.BytesIO(_input.encode('utf-8')), encoding='utf-8', newline='')\nsys.stdout = _Output()\nsys.stderr = io.StringIO()\ntry:\n try:\n  exec(_compiled, {'__name__':'__main__'})\n except SystemExit as e:\n  if e.code not in (None, 0): raise RuntimeError('Exit code: ' + str(e.code))\nfinally:\n sys.stdin, sys.stdout, sys.stderr = _oldin, _oldout, _olderr`);
   }else{
    runtime.memfs.setStdinStr(bytes(d.input));
    const app=new API.App(binary,runtime.memfs,'main.wasm');await app.run();
   }
   send({type:'result',output:language==='cpp'?unicode(output):output,time:(performance.now()-start)/1000,verdict:'OK'});
  }
 }catch(e){send({type:stage==='run'?'result':'failure',verdict:stage==='compile'?'CE':stage==='run'?'RE':'JE',output:language==='cpp'?unicode(output):output,error:(diagnostic+'\n'+e.message).slice(0,20000)});}
};
})();
