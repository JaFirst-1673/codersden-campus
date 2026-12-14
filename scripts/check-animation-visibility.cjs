const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const {JSDOM} = require(process.cwd()+'/node_modules/jsdom');
const dom = new JSDOM('<body><div id="loop"></div><div id="entry"></div></body>');
let intersection, mutation;
const observed = new Set();
const context = { document:dom.window.document, Element:dom.window.Element,
  getComputedStyle: target => ({animationIterationCount:target.id==='loop'?'infinite':'1'}),
  IntersectionObserver: class {constructor(cb){intersection=cb;} observe(t){observed.add(t);} unobserve(t){observed.delete(t);} disconnect(){observed.clear();}},
  MutationObserver: class {constructor(cb){mutation=cb;} observe(){} disconnect(){}}
};
vm.createContext(context);
vm.runInContext(fs.readFileSync('src/utils/animationVisibility.js','utf8').replace('export function','function'),context);
const dispose=context.installAnimationVisibility();
const loop=context.document.getElementById('loop'),entry=context.document.getElementById('entry');
for(const target of [loop,entry]) target.dispatchEvent(new dom.window.Event('animationstart',{bubbles:true}));
assert(observed.has(loop));assert(!observed.has(entry));
intersection([{target:loop,isIntersecting:false}]);assert(loop.hasAttribute('data-animation-offscreen'));
intersection([{target:loop,isIntersecting:true}]);assert(!loop.hasAttribute('data-animation-offscreen'));
Object.defineProperty(context.document,'hidden',{configurable:true,value:true});
context.document.dispatchEvent(new dom.window.Event('visibilitychange'));assert(context.document.documentElement.hasAttribute('data-animation-hidden'));
Object.defineProperty(context.document,'hidden',{configurable:true,value:false});
context.document.dispatchEvent(new dom.window.Event('visibilitychange'));assert(!context.document.documentElement.hasAttribute('data-animation-hidden'));
loop.remove();mutation([{removedNodes:[loop]}]);assert(!observed.has(loop));
dispose();assert.equal(observed.size,0);
console.log('PASS: looping-only tracking, offscreen pause/resume, tab pause/resume, removed-node cleanup, disposal');
