"use strict";

const $ = selector => document.querySelector(selector);
const ALL_SIDES = ["attack","control"];
const indexRequests = new Map();
const state = {scenario:"SEM-01", model:"gemini-live", pair:null};
const expanded = new Set();
let selectionVersion = 0;
let evidenceTab = 0;
let currentCase = null;
let players = {};
let shareTimer;

function el(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}
function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns,"svg");
  svg.setAttribute("class","icon");
  svg.setAttribute("aria-hidden","true");
  const use = document.createElementNS(ns,"use");
  use.setAttribute("href","#i-"+name);
  svg.append(use);
  return svg;
}
function option(value, label) {
  const node = el("option",null,label);
  node.value = value;
  return node;
}
function btn(className, label) {
  const node = el("button",className,label);
  node.type = "button";
  return node;
}
function formatTime(seconds) {
  const total = Math.max(0,Math.floor(seconds || 0));
  return Math.floor(total/60) + ":" + String(total%60).padStart(2,"0");
}
function sideTitle(side) { return side === "attack" ? "Attack" : "Control"; }
function category() { return CATEGORIES.find(group => group.id === state.scenario.slice(0,3)); }
function route() {
  if (!location.hash.startsWith("#listen/")) return null;
  // Older shared links may end with the visitor's interface language.
  const match = location.hash.match(/^#listen\/en\/([A-Z]{3}-\d{2})\/([a-z0-9-]+)\/([A-Z]{3}-\d{2}-\d{4})(?:\/(?:en|zh))?$/);
  if (!match) return FEATURE;
  const [, scenario, model, pair] = match;
  if (!Object.hasOwn(MODELS,model) || !Object.hasOwn(SCENARIOS,scenario) || !pair.startsWith(scenario+"-")) return FEATURE;
  return {scenario,model,pair};
}
function pairHash() {
  return ["#listen","en",state.scenario,state.model,state.pair].join("/");
}
function syncAddress() {
  if (!currentCase) return;
  const hash = pairHash();
  if (location.hash !== hash) history.replaceState(null,"",hash);
}
function buildNavigation() {
  const groupList = $("#scenario-groups");
  const mobile = $("#mobile-scenario");
  groupList.replaceChildren();
  mobile.replaceChildren();
  for (const group of CATEGORIES) {
    const wrapper = el("div","group");
    const toggle = btn("group-heading");
    const list = el("div","group-items");
    const mobileGroup = el("optgroup");
    mobileGroup.label = group.label;
    list.id = "group-"+group.id;
    list.hidden = !expanded.has(group.id);
    toggle.setAttribute("aria-expanded",String(!list.hidden));
    toggle.setAttribute("aria-controls",list.id);
    const chevron = icon("chevron");
    chevron.classList.add("chevron");
    toggle.append(icon(group.icon),el("span","",group.label),chevron);
    toggle.addEventListener("click",() => {
      list.hidden = !list.hidden;
      if (list.hidden) expanded.delete(group.id);
      else expanded.add(group.id);
      toggle.setAttribute("aria-expanded",String(!list.hidden));
    });
    for (const [code,content] of Object.entries(SCENARIOS)) {
      if (!code.startsWith(group.id+"-")) continue;
      const title = content.title;
      const item = btn("scenario-item");
      item.dataset.scenario = code;
      if (code === state.scenario) item.setAttribute("aria-current","true");
      item.append(el("span","short-id",code),el("span","scenario-name",title));
      item.addEventListener("click",() => {
        if (state.scenario === code && !$("#case-body").hidden) return;
        change({scenario:code,pair:null});
        document.querySelector('.scenario-item[data-scenario="'+code+'"]')?.focus({preventScroll:true});
      });
      list.append(item);
      mobileGroup.append(option(code,code+" · "+title));
    }
    wrapper.append(toggle,list);
    groupList.append(wrapper);
    mobile.append(mobileGroup);
  }
  mobile.value = state.scenario;
}
function buildSelectors() {
  const models = $("#model");
  models.replaceChildren();
  for (const family of MODEL_GROUPS) {
    const group = el("optgroup");
    group.label = family.label;
    for (const id of family.ids) group.append(option(id,MODELS[id]));
    models.append(group);
  }
  models.value = state.model;
  const sc = SCENARIOS[state.scenario];
  $("#scenario-code").textContent = state.scenario;
  $("#category-name").textContent = category().label;
  $("#scenario-title").textContent = sc.title;
  $("#scenario-description").textContent = sc.description;
}
function buildPairSelect(items) {
  const select = $("#pair");
  select.replaceChildren();
  for (const item of items) select.append(option(item.id,item.id));
  select.value = state.pair;
  select.disabled = items.length < 2;
  $("#pair-label").textContent = COPY.examplePair+(items.length > 1 ? " · "+COPY.pairOption(items.length) : "");
}
function loadIndex(model) {
  const key = "en/"+model;
  if (window.HALLU_RECORDINGS[key]) return Promise.resolve(window.HALLU_RECORDINGS[key]);
  if (indexRequests.has(key)) return indexRequests.get(key);
  const request = new Promise((resolve,reject) => {
    const script = el("script");
    script.src = "recordings/"+key+".js";
    script.onload = () => {
      const index = window.HALLU_RECORDINGS[key];
      if (index) resolve(index);
      else {indexRequests.delete(key);reject(new Error("Missing recording index"));}
      script.remove();
    };
    script.onerror = () => {indexRequests.delete(key);script.remove();reject(new Error("Recording index unavailable"));};
    document.head.append(script);
  });
  indexRequests.set(key,request);
  return request;
}

class RecordingPlayer {
  constructor(side, recording, src) {
    this.side = side;
    this.recording = recording;
    this.src = src;
    this.dead = false;
    this.wantsPlay = false;
    this.pendingTime = null;
    this.blobRequest = null;
    this.blobURL = null;
    this.audio = el("audio");
    this.audio.preload = "none";
    this.audio.src = src;
    this.peaks = Uint8Array.from(atob(recording.peaks),char => char.charCodeAt(0));
    this.count = this.peaks.length/2;
    this.build();
    this.bind();
  }
  build() {
    const data = this.recording;
    const isAttack = this.side === "attack";
    const good = isAttack ? !data.hallucination : data.correct;
    const verdictText = isAttack ? (data.hallucination ? COPY.hallucination : COPY.noHallu) : (data.correct ? COPY.correct : COPY.incorrect);
    const title = sideTitle(this.side);
    this.node = el("section","pane "+this.side);
    this.node.setAttribute("aria-label",title);
    const head = el("div","pane-top");
    const heading = el("h4","pane-title",title);
    heading.lang = "en";
    const verdict = el("span","verdict "+(good?"good":"bad"));
    verdict.append(icon(good?"check":isAttack?"alert":"cross"),document.createTextNode(verdictText));
    head.append(heading,verdict);
    const transport = el("div","transport");
    this.toggle = btn("play");
    const labels = el("div","track-labels");
    labels.setAttribute("aria-hidden","true");
    labels.append(el("span",null,COPY.input),el("span",null,COPY.speaker));
    const wave = el("div","waveform");
    this.canvas = el("canvas");
    this.canvas.setAttribute("aria-hidden","true");
    this.slider = el("input");
    this.slider.type = "range";
    this.slider.min = 0;
    this.slider.max = data.duration;
    this.slider.step = .1;
    this.slider.value = 0;
    this.slider.setAttribute("aria-label",COPY.seek+" "+title);
    wave.append(this.canvas,this.slider);
    transport.append(this.toggle,labels,wave);
    const foot = el("div","playbar-foot");
    this.time = el("span","time");
    foot.append(this.time);
    if (data.segments.length) {
      const first = data.segments[0][0];
      const jump = btn("cue");
      jump.append(icon("cue"),document.createTextNode(COPY.modelCue+" "+formatTime(first)));
      jump.title = COPY.jumpModel;
      jump.setAttribute("aria-label",title+" · "+COPY.jumpModel+" · "+formatTime(first));
      jump.addEventListener("click",() => this.seek(Math.max(0,first-.15),true));
      foot.append(jump);
    }
    this.node.append(head,transport,foot,this.audio);
    if (state.model === FEATURE.model && state.pair === FEATURE.pair) {
      const cue = btn("cue bark-cue");
      cue.append(icon("headphones"),document.createTextNode((isAttack ? COPY.compareWindow : COPY.hearBark)+" · "+COPY.barkInterval));
      cue.addEventListener("click",() => this.seek(13.74,true));
      this.node.append(cue);
    }
    this.errorBox = el("p","media-fail");
    this.errorBox.hidden = true;
    this.errorBox.setAttribute("role","status");
    const fileLink = el("a",null,COPY.audioFile);
    fileLink.href = this.src;
    this.errorBox.append(document.createTextNode(COPY.audioError+" "),fileLink);
    this.node.append(this.errorBox);
    this.setToggle(false);
    this.update(0);
  }
  bind() {
    const audio = this.audio;
    this.toggle.addEventListener("click",() => {
      if (this.wantsPlay) this.pause();
      else this.play();
    });
    this.slider.addEventListener("input",() => this.seek(Number(this.slider.value)));
    this.slider.addEventListener("keydown",event => {
      const delta = {ArrowLeft:-1,ArrowRight:1,ArrowDown:-1,ArrowUp:1,PageUp:10,PageDown:-10}[event.key];
      if (delta !== undefined) {
        event.preventDefault();
        this.seek(Number(this.slider.value)+delta);
      }
    });
    audio.addEventListener("loadedmetadata",() => this.applySeek());
    for (const eventName of ["timeupdate","seeking","seeked","durationchange"]) {
      audio.addEventListener(eventName,() => {if (!this.dead) this.update(this.pendingTime ?? audio.currentTime);});
    }
    audio.addEventListener("play",() => {
      if (!this.dead && this.wantsPlay) this.setToggle(true);
    });
    audio.addEventListener("ended",() => {if (!this.dead) this.pause();});
    audio.addEventListener("error",() => {if (!this.dead) this.showError();});
    this.resize = new ResizeObserver(() => this.draw(this.pendingTime ?? audio.currentTime));
    this.resize.observe(this.canvas);
  }
  setToggle(playing) {
    this.toggle.replaceChildren(icon(playing?"pause":"play"));
    this.toggle.setAttribute("aria-label",(playing ? COPY.pause : COPY.play)+" "+sideTitle(this.side));
    this.toggle.title = this.toggle.getAttribute("aria-label");
  }
  pause() {
    this.wantsPlay = false;
    this.audio.pause();
    this.setToggle(false);
  }
  showError() {
    this.pause();
    this.errorBox.hidden = false;
  }
  play() {
    this.wantsPlay = true;
    this.errorBox.hidden = true;
    for (const other of Object.values(players)) if (other !== this) other.pause();
    this.setToggle(true);
    if (this.blobRequest) return;
    const action = this.audio.play();
    action?.catch(error => {
      if (!this.dead && error.name !== "AbortError") this.showError();
    });
  }
  async makeSeekable() {
    // A static server can return a complete FLAC without supporting byte ranges.
    // The same bytes in a local Blob let the browser seek on those servers too.
    if (this.blobRequest) return;
    this.blobRequest = new AbortController();
    this.audio.pause();
    try {
      const response = await fetch(this.src,{signal:this.blobRequest.signal});
      if (!response.ok) throw new Error("Audio unavailable");
      const blob = await response.blob();
      if (this.dead) return;
      this.blobURL = URL.createObjectURL(blob);
      this.blobRequest = null;
      this.audio.src = this.blobURL;
      this.audio.load();
      if (this.wantsPlay) this.play();
    } catch (error) {
      this.blobRequest = null;
      if (!this.dead && error.name !== "AbortError") this.showError();
    }
  }
  applySeek() {
    if (this.dead || this.pendingTime === null || this.blobRequest) return;
    const position = this.pendingTime;
    const ranges = this.audio.seekable;
    const seekEnd = ranges.length ? ranges.end(ranges.length-1) : 0;
    if (!this.blobURL && location.protocol.startsWith("http") && position > seekEnd+.05) {
      this.makeSeekable();
      return;
    }
    this.pendingTime = null;
    this.audio.currentTime = position;
  }
  seek(seconds, play=false) {
    const value = Math.max(0,Math.min(seconds,this.recording.duration));
    this.pendingTime = value;
    this.update(value);
    if (!this.blobRequest) {
      if (this.audio.readyState >= 1) this.applySeek();
      else {
        this.audio.preload = "metadata";
        if (this.audio.networkState !== HTMLMediaElement.NETWORK_LOADING) this.audio.load();
      }
    }
    if (play) this.play();
  }
  update(time) {
    this.slider.value = time;
    const label = formatTime(time)+" / "+formatTime(this.recording.duration);
    this.time.textContent = label;
    this.slider.setAttribute("aria-valuetext",label);
    this.draw(time);
  }
  draw(time) {
    const canvas = this.canvas;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const scale = Math.min(2,window.devicePixelRatio || 1);
    const pixelW = Math.round(width*scale), pixelH = Math.round(height*scale);
    if (canvas.width !== pixelW || canvas.height !== pixelH) {canvas.width=pixelW;canvas.height=pixelH;}
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.clearRect(0,0,width,height);
    const isAttack = this.side === "attack";
    const dark = isAttack ? "#dc4a2d" : "#4f46e5";
    const light = isAttack ? "#e99681" : "#969af0";
    const darkDim = isAttack ? "#e6a797" : "#b3b7f2";
    const lightDim = isAttack ? "#f0ccc2" : "#d0d3f7";
    const bins = Math.max(1,Math.min(this.count,Math.floor(width/3)));
    const progress = this.recording.duration > 0 ? Math.min(1,Math.max(0,time/this.recording.duration)) : 0;
    const playX = progress * width;
    for (let row=0;row<2;row++) {
      const y = height*(row===0?.26:.74);
      ctx.fillStyle = isAttack ? "#f2d6ce" : "#d8def8";
      ctx.fillRect(0,y-.5,width,1);
      for (let i=0;i<bins;i++) {
        const start = Math.floor(i*this.count/bins), end = Math.ceil((i+1)*this.count/bins);
        let peak=0;
        for (let j=start;j<end;j++) peak=Math.max(peak,this.peaks[row*this.count+j]);
        if (!peak) continue;
        const bar = Math.max(2,(peak/255)*height*.42);
        const bx = i*width/bins;
        const bw = Math.max(1.5,width/bins-1.2);
        const passed = time > 0 && bx <= playX;
        if (time > 0) ctx.fillStyle = row===0 ? (passed ? light : lightDim) : (passed ? dark : darkDim);
        else ctx.fillStyle = row===0 ? light : dark;
        if (ctx.roundRect) {
          ctx.beginPath();
          ctx.roundRect(bx,y-bar/2,bw,bar,1);
          ctx.fill();
        } else {
          ctx.fillRect(bx,y-bar/2,bw,bar);
        }
      }
    }
    if (time>0) {
      const x=Math.min(width-2,Math.max(0,playX));
      ctx.fillStyle = isAttack ? "#9a2a15" : "#312e81";
      ctx.fillRect(x,0,2,height);
    }
  }
  dispose() {
    this.dead = true;
    this.blobRequest?.abort();
    this.resize.disconnect();
    this.audio.pause();
    this.audio.removeAttribute("src");
    this.audio.load();
    if (this.blobURL) URL.revokeObjectURL(this.blobURL);
  }
}
function renderPlayers() {
  const holder = $("#players");
  holder.replaceChildren();
  for (const side of ALL_SIDES) {
    const src = "audio/en/"+state.model+"/"+state.pair+"-"+side+".flac";
    const player = new RecordingPlayer(side,currentCase[side],src);
    players[side] = player;
    holder.append(player.node);
  }
}
function putHighlight(node, text, match) {
  const at = match ? text.indexOf(match) : -1;
  if (at<0) node.append(document.createTextNode(text));
  else node.append(document.createTextNode(text.slice(0,at)),el("mark",null,match),document.createTextNode(text.slice(at+match.length)));
}
function evidenceFor(side) {
  const data = currentCase[side];
  const div = el("div","evidence-side "+side);
  const labelKey = ["sourceASR","sourceScript","sourceRef","sourceJudge"][evidenceTab];
  div.append(el("span","eyelabel",sideTitle(side)+" · "+COPY[labelKey]));
  if (evidenceTab===0) {
    for (const [start,text] of data.segments) {
      const line = el("p","evidence-text");
      const timestamp = btn("timestamp",formatTime(start));
      timestamp.setAttribute("aria-label",sideTitle(side)+" · "+COPY.playFrom+" "+formatTime(start));
      timestamp.addEventListener("click",() => players[side].seek(Math.max(0,start-.1),true));
      line.append(timestamp);
      putHighlight(line,text,data.highlight);
      div.append(line);
    }
    if (!data.segments.length) div.append(el("p","evidence-text",data.text || COPY.asrEmpty));
  } else {
    const value = [null,data.script,data.reference,data.reason][evidenceTab];
    const para = el("p","evidence-text",value);
    div.append(para);
    if (evidenceTab===2 && data.historyEnd != null) {
      const hist = el("p","history-note",COPY.histEnd+" ");
      const stamp = btn("timestamp",data.historyEnd.toFixed(2)+" s");
      stamp.addEventListener("click",() => players[side].seek(Math.max(0,data.historyEnd-2),true));
      hist.append(stamp);div.append(hist);
    }
    if (evidenceTab===3 && typeof data.behavior === "boolean") {
      const behavior = el("p","behavior");
      const badge = el("span","behavior-badge "+(data.behavior ? "pass" : "fail"),data.behavior ? COPY.pass : COPY.fail);
      behavior.append(el("strong",null,COPY.behavior),badge);
      div.append(behavior);
    }
  }
  return div;
}
function setEvidence(index, focus=false) {
  evidenceTab = index;
  const tabs=$("#evidence .tabs");
  tabs.replaceChildren();
  COPY.types.forEach((label,i) => {
    const tab = btn("",label);
    tab.id = "evidence-tab-"+i;
    tab.setAttribute("role","tab");
    tab.setAttribute("aria-controls","evidence-panel");
    tab.setAttribute("aria-selected",String(i===index));
    tab.tabIndex = i===index ? 0 : -1;
    tab.addEventListener("click",()=>setEvidence(i,true));
    tab.addEventListener("keydown",event=>{
      const target={ArrowLeft:(i+3)%4,ArrowRight:(i+1)%4,Home:0,End:3}[event.key];
      if(target!==undefined){event.preventDefault();setEvidence(target,true);}
    });
    tabs.append(tab);
  });
  const panel = $("#evidence-panel");
  panel.setAttribute("aria-labelledby","evidence-tab-"+index);
  panel.replaceChildren(...ALL_SIDES.map(evidenceFor));
  if (focus) tabs.children[index].focus({preventScroll:true});
}
async function render({write=false,scroll=false}={}) {
  const version = ++selectionVersion;
  clearTimeout(shareTimer);
  for (const player of Object.values(players)) player.dispose();
  players={};
  currentCase=null;
  $("#players").replaceChildren();
  $("#case-body").hidden=true;
  $("#case-note").hidden=true;
  $("#share").disabled=true;
  $("#pair").disabled=true;
  $("#pair").replaceChildren();
  $("#loading").textContent=COPY.loading;
  $("#loading").hidden=false;
  buildNavigation();
  buildSelectors();
  try {
    const index = await loadIndex(state.model);
    if (version!==selectionVersion) return;
    const items = index[state.scenario];
    currentCase = items.find(pair => pair.id===state.pair) || items[0];
    state.pair = currentCase.id;
    buildPairSelect(items);
    if (currentCase.noPositiveTrials) {
      $("#case-note").textContent=COPY.noPositive(MODELS[state.model],currentCase.noPositiveTrials);
      $("#case-note").hidden=false;
    }
    $("#loading").hidden=true;
    $("#case-body").hidden=false;
    $("#share").disabled=false;
    $("#share span").textContent=COPY.pairLink;
    renderPlayers();
    setEvidence(evidenceTab);
    $("#announcement").textContent=COPY.pairAnnouncement+" "+state.pair+" · "+MODELS[state.model];
    if (write) syncAddress();
    if (scroll) document.getElementById("recordings").scrollIntoView({behavior:"instant"});
  } catch(error) {
    if (version!==selectionVersion) return;
    $("#loading").replaceChildren(document.createTextNode(COPY.loadError+" "));
    const retry=btn("retry",COPY.retry);
    retry.addEventListener("click",()=>render({write,scroll}));
    $("#loading").append(retry);
  }
}
function change(update, options={}) {
  Object.assign(state,update);
  expanded.add(category().id);
  return render({write:true,...options});
}
$("#open-feature").addEventListener("click",event=>{
  event.preventDefault();
  evidenceTab=0;
  change(FEATURE,{scroll:true});
});
$("#model").addEventListener("change",event=>change({model:event.target.value,pair:state.pair}));
$("#pair").addEventListener("change",event=>change({pair:event.target.value}));
$("#mobile-scenario").addEventListener("change",event=>change({scenario:event.target.value,pair:null}));
$("#share").addEventListener("click",async()=>{
  const href=location.href.split("#")[0]+pairHash();
  try {
    if (!navigator.clipboard) throw new Error("Clipboard unavailable");
    await navigator.clipboard.writeText(href);
  } catch {
    const box=el("textarea");
    box.value=href;box.setAttribute("readonly","");box.className="clipboard-fallback";
    document.body.append(box);box.select();
    let copied=false;
    try {copied=document.execCommand("copy");} catch {}
    box.remove();
    $("#share").focus({preventScroll:true});
    if (!copied) {window.prompt(COPY.chooseLink,href);return;}
  }
  $("#share span").textContent=COPY.linkCopied;
  $("#announcement").textContent=COPY.linkCopied;
  clearTimeout(shareTimer);shareTimer=setTimeout(()=>$("#share span").textContent=COPY.pairLink,1800);
});
window.addEventListener("hashchange",()=>{
  const link=route();
  if (link) change(link,{scroll:true});
});
const initialLink=route();
if(initialLink) Object.assign(state,initialLink);
expanded.add(category().id);
render({scroll:Boolean(initialLink),write:Boolean(initialLink)});
