'use strict';

const {brainLayout, brainClipSections} = require('./brain');
const {drawBlackHole3D, blackHoleCoreRadius} = require('./black-hole');

// One texture set per window works in the main workspace and Obsidian pop-outs.
const textureSets = new WeakMap();

function convexHull(points) {
  const sorted=points.sort((a,b)=>a.px-b.px || a.py-b.py);
  function append(chain,p){
    while(chain.length>1){
      const a=chain[chain.length-2],b=chain[chain.length-1];
      if((b.px-a.px)*(p.py-a.py)-(b.py-a.py)*(p.px-a.px)>0)break;
      chain.pop();
    }
    chain.push(p);
  }
  const lower=[],upper=[];
  for(let i=0;i<sorted.length;i++){
    append(lower,sorted[i]);append(upper,sorted[sorted.length-1-i]);
  }
  lower.pop();upper.pop();return lower.concat(upper);
}

function pathFor(node) {
  if (!node) return '';
  if (typeof node.path === 'string') return node.path;
  try { return decodeURIComponent(node.file || ''); }
  catch { return node.file || ''; }
}

// Paint one face-on galaxy once. The orbital renderer projects this transparent
// texture and draws the interactive note stars separately.
function makeGalaxyTexture(document, seed, color) {
  const canvas = document.createElement('canvas');
  const size = 384;
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  const image = context.createImageData(size, size);
  const pixels = image.data;
  const extent = size * 0.482;
  const center = size / 2;
  const tau = Math.PI * 2;
  let state = 2166136261;
  for (const unit of String(seed)) state = Math.imul(state ^ unit.charCodeAt(0), 16777619);
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const hue = Number.parseInt(String(color).replace('#', ''), 16);
  const rTint = ((hue >> 16) & 255) / 255;
  const gTint = ((hue >> 8) & 255) / 255;
  const bTint = (hue & 255) / 255;
  const phase = random() * tau;
  const twist = 1.65 + random() * 1.35;
  const scale = 3.6 + random() * 1.8;
  const sense = random() < 0.5 ? -1 : 1;
  const count = random() < 0.7 ? 2 : 3;
  const branchPhase = random() * tau;
  const bulgeWidth = 0.098 + 0.058 * random();
  const grain = new Float32Array(64 * 64);
  for (let i = 0; i < grain.length; i++) grain[i] = random();
  function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx *= fx * (3 - 2 * fx);
    fy *= fy * (3 - 2 * fy);
    const top = (iy & 63) * 64, bottom = ((iy + 1) & 63) * 64;
    const left = ix & 63, right = (ix + 1) & 63;
    return (grain[top + left] * (1 - fx) + grain[top + right] * fx) * (1 - fy)
         + (grain[bottom + left] * (1 - fx) + grain[bottom + right] * fx) * fy;
  }
  function armAngle(radius) {
    return phase + sense * twist * Math.log1p(scale * radius);
  }
  const armRed = 0.38 + 0.46 * rTint;
  const armGreen = 0.40 + 0.41 * gTint;
  const armBlue = 0.66 + 0.30 * bTint;
  // Store light as unpremultiplied RGB + matching alpha, with a feathered
  // footprint. Drawing the texture on black reproduces the intended luminosity.
  function write(i, red, green, blue) {
    const a = Math.min(1, Math.max(red, green, blue));
    if (a < 1 / 512) return;
    pixels[i] = 255 * red / a;
    pixels[i + 1] = 255 * green / a;
    pixels[i + 2] = 255 * blue / a;
    pixels[i + 3] = 255 * a;
  }
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5 - center) / extent;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5 - center) / extent;
      const radius = Math.sqrt(u * u + v * v);
      if (radius >= 1) continue;
      const angle = Math.atan2(v, u);
      const broad = noise(u * 6 + 3, v * 6 + 7);
      const medium = noise(u * 19 - 6, v * 19 + 11);
      const detail = noise(u * 49 + 24, v * 49 - 13);
      const grit = grain[((y & 63) << 6) | (x & 63)];
      const uneven = (broad - 0.5) * 0.90 + (medium - 0.5) * 0.24;
      const phi = count * (angle - armAngle(radius)) + uneven;
      const taper = Math.min(1, (1 - radius) * 5.7);
      const disk = Math.exp(-2.5 * radius) * taper * taper;
      const brightArm = Math.exp(-4.0 * (1 - Math.cos(phi)));
      const dust = Math.exp(-14 * (1 - Math.cos(phi + sense * 0.54)));
      const spur = Math.exp(-7.2 * (1 - Math.cos(phi + 1.05 + 0.40 * Math.sin(5 * radius + branchPhase))));
      const gas = 0.25 + broad * 0.38 + medium * 0.93 + detail * 0.40;
      const armLight = disk * (0.13 + 1.33 * brightArm + spur * (0.10 + 0.21 * broad)) * gas;
      const transmission = 1 - dust * (0.35 + 0.40 * medium) * Math.min(1, radius * 9);
      const warmth = Math.exp(-5.5 * radius) * (0.24 + 0.12 * broad);
      const bulge = Math.exp(-radius * radius / (bulgeWidth * bulgeWidth)) * 0.84;
      const nucleus = Math.exp(-radius * radius / 0.00074) * 0.87;
      const hII = Math.max(0, medium * 0.69 + detail * 0.31 - 0.60) * 2.4 * brightArm * disk;
      const speckle = 0.91 + 0.18 * grit;
      const light = armLight * transmission * speckle;
      write((y * size + x) * 4,
        light * armRed + warmth * transmission + bulge + nucleus + hII * 0.60,
        light * armGreen + warmth * 0.66 * transmission + bulge * 0.74 + nucleus + hII * 0.10,
        light * armBlue + warmth * 0.54 * transmission + bulge * 0.66 + nucleus * 0.99 + hII * 0.32);
    }
  }
  // Compact associations of young blue and rose-coloured stars are brighter
  // than the older, more diffusely distributed population in the disk.
  function star(x, y, width, strength, red, green, blue) {
    const reach = Math.ceil(width * 2.4);
    for (let iy = Math.max(0, Math.floor(y) - reach); iy <= Math.min(size - 1, Math.ceil(y) + reach); iy++) {
      for (let ix = Math.max(0, Math.floor(x) - reach); ix <= Math.min(size - 1, Math.ceil(x) + reach); ix++) {
        const d2 = (ix - x) ** 2 + (iy - y) ** 2;
        const light = Math.exp(-d2 / (width * width)) * strength;
        if (light < 0.005) continue;
        const i = (iy * size + ix) * 4, old = pixels[i + 3] / 65025;
        write(i, pixels[i] * old + light * red, pixels[i + 1] * old + light * green,
          pixels[i + 2] * old + light * blue);
      }
    }
  }
  for (let k = 0; k < 1950; k++) {
    const radius = 0.03 + Math.pow(random(), 0.68) * 0.89;
    const belongsToArm = random() < 0.80;
    const angle = belongsToArm
      ? armAngle(radius) + Math.floor(random() * count) * tau / count + (random() + random() - 1) * 0.58
      : random() * tau;
    const x = center + extent * radius * Math.cos(angle);
    const y = center + extent * radius * Math.sin(angle);
    const width = 0.36 + 1.03 * random() ** 2;
    const strength = (0.10 + random() ** 2 * 0.85) * (1 - 0.51 * radius);
    const isPink = random() < 0.18;
    star(x, y, width, strength, isPink ? 1 : 0.82, isPink ? 0.56 : 0.90, isPink ? 0.85 : 1);
  }
  for (let k = 0; k < 44; k++) {
    const radius = 0.20 + random() * 0.61;
    const angle = armAngle(radius) + Math.floor(random() * count) * tau / count + (random() - 0.5) * 0.3;
    const x = center + extent * radius * Math.cos(angle), y = center + extent * radius * Math.sin(angle);
    const blue = random() < 0.75;
    star(x, y, 1.8 + random() * 1.8, 0.15 + random() * 0.17, blue ? 0.57 : 1, blue ? 0.73 : 0.36, 0.97);
    for (let j = 0; j < 7; j++) {
      star(x + (random() - 0.5) * 7, y + (random() - 0.5) * 7, 0.7, 0.45, 0.90, 0.84, 1);
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function mountAtlas(container, model, callbacks) {
  const document = container.ownerDocument;
  const win = document.defaultView;
  const mediaReduce = win.matchMedia('(prefers-reduced-motion: reduce)');
  const scope = document.createElement('section');
  scope.className = 'galaxy-brain';
  scope.setAttribute('aria-label', 'Neural Atlas');
  scope.tabIndex = -1;
  container.replaceChildren(scope);
  const fieldIds = new Map();

  function element(tag, label, cls) {
    const item = document.createElement(tag);
    if (label !== undefined) item.textContent = label;
    if (cls) item.className = cls;
    if (tag === 'button') item.type = 'button';
    return item;
  }

  function region(parent, tag, cls, key, label) {
    const item = element(tag, undefined, cls);
    if (key) {
      fieldIds.set(key, item);
      item.dataset.atlas = key;
    }
    if (label) item.setAttribute('aria-label', label);
    parent.append(item);
    return item;
  }
  function el(selector) {
    return selector.startsWith('#') ? fieldIds.get(selector.slice(1)) : scope.querySelector(selector);
  }

  const header = region(scope, 'header', 'atlas-header');
  const brand = region(header, 'div', 'brand');
  const railToggle = region(brand, 'button', 'rail-toggle', 'rail-toggle', 'Toggle galaxy sidebar');
  railToggle.title = 'Toggle galaxy sidebar';
  railToggle.setAttribute('aria-expanded', 'true');
  railToggle.textContent = '☰';
  const mark = region(brand, 'span', 'brandmark');
  mark.setAttribute('aria-hidden', 'true');
  const title = region(brand, 'div', 'brand-title');
  title.append(element('small', 'Galaxy Brain Atlas'), element('h1', 'Neural Atlas'));
  const viewSwitch = region(header, 'div', 'view-switch', '', 'Map layout');
  viewSwitch.setAttribute('role','group');
  const galaxyButton = region(viewSwitch, 'button', '', 'view-galaxy', 'Galaxy view');
  const brainButton = region(viewSwitch, 'button', '', 'view-brain', 'Brain view');
  galaxyButton.textContent='Galaxy';brainButton.textContent='Brain';
  const searchBox = region(header, 'label', 'search-box');
  region(searchBox, 'span', 'glass').setAttribute('aria-hidden', 'true');
  const search = region(searchBox, 'input', '', 'search', 'Find a note');
  search.type = 'text';
  search.autocomplete = 'off';
  search.spellcheck = false;
  search.placeholder = 'Find a note…';
  const keycap = region(searchBox, 'span', 'keycap');
  keycap.setAttribute('aria-hidden', 'true');
  keycap.textContent = '/';

  const layout = region(scope, 'main', 'atlas-main');
  const rail = region(layout, 'nav', 'rail', 'rail', 'Galaxies');
  const railHead = region(rail, 'div', 'rail-title');
  const railHeading=region(railHead,'span','');
  region(railHead, 'span', '', 'galaxy-count');
  const legend = region(rail, 'div', 'galaxy-list', 'legend');
  const field = region(layout, 'section', 'field', '', 'Orbital atlas');
  const cv = region(field, 'canvas', '', 'cv', 'Orbital map');
  cv.tabIndex = 0;
  const ctx = cv.getContext('2d', {alpha: false});
  const tip = region(field, 'div', 'view-tip');
  tip.textContent = 'Drag to pan  ·  Scroll to zoom';
  const toolbar = region(field, 'div', 'toolbar', '', 'Map controls');
  toolbar.setAttribute('role', 'group');
  const motion = region(toolbar, 'button', 'control', 'motion');
  region(motion, 'span', 'motion-icon').setAttribute('aria-hidden', 'true');
  region(motion, 'span', '', 'motion-text');
  const strands = region(toolbar, 'button', 'control', 'strands', 'Show connections');
  strands.textContent = 'Connections';
  strands.title = 'Show galaxy threads and links from the selected or hovered note';
  const zoomCluster = region(toolbar, 'div', 'zoom-cluster');
  region(zoomCluster, 'button', 'control', 'zoom-out', 'Zoom out').textContent = '−';
  region(zoomCluster, 'button', 'control', 'zoom-in', 'Zoom in').textContent = '+';
  region(toolbar, 'button', 'control', 'reset', 'Fit map').textContent = 'Fit';
  const panel = region(field, 'aside', 'panel', 'panel', 'Note inspector');
  panel.hidden = true;
  panel.inert = true;
  region(panel, 'button', 'close', 'close', 'Close inspector').textContent = '×';
  const detail = region(panel, 'div', '', 'detail');
  const footer = region(scope, 'footer', 'atlas-footer');
  region(footer, 'span', 'counts', 'count');
  const status = region(footer, 'span', 'orbit-status');
  region(status, 'i', 'status-bullet');
  region(status, 'span', '', 'orbit-state');

  const tau = Math.PI * 2;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const variation = seed => {
    const value = Math.sin(seed * 179.17 + 77.7) * 37651.13;
    return value - Math.floor(value);
  };
  let moving = !mediaReduce.matches;
  try { if (win.localStorage.getItem('galaxy-brain-orbits') === 'paused') moving = false; } catch {}
  let w=0, h=0, dpr=1, baseZoom=1, zoom=1, ox=0, oy=0, rx=0, ry=0, mobile=false;
  let selected=null, hovered=null, tracking=null, clock=0, lastFrame=null, frame=0, dirty=true;
  let cameraTween=null, layoutTween=null, orientationTween=null;
  let mode=callbacks.initialMode==='brain'?'brain':'galaxy';
  let blend=mode==='brain'?1:0, brainHalfW=0, brainHalfH=0;
  let sky=null, labelHits=[], galaxyHits=[], noteHits=[];
  let destroyed=false, visible=true, inspectorMode=null;
  const connections={galaxy:true,brain:true};
  const sections=brainClipSections();
  const homes={galaxy:{yaw:.18,pitch:-.15},brain:{yaw:-.27,pitch:.13}};
  const poses={galaxy:{...homes.galaxy,manual:false,origin:0},brain:{...homes.brain,manual:false,origin:0}};
  const orbitPlanes=[
    {radius:.52,axis:-.70,tilt:.28},{radius:.55,axis:1.10,tilt:-.38},
    {radius:.87,axis:-.38,tilt:.29},{radius:.89,axis:1.07,tilt:-.39},{radius:.89,axis:2.49,tilt:.48}
  ].map(p=>({...p,ax:Math.cos(p.axis),ay:Math.sin(p.axis),ci:Math.cos(p.tilt),si:Math.sin(p.tilt)}));
  let spaceUnit=1,gYaw=0,gPitch=0,gCY=1,gSY=0,gCP=1,gSP=0;
  let castYaw=NaN,castPitch=NaN,cosYaw=1,sinYaw=0,cosPitch=1,sinPitch=0;
  let projectedSections=null,volumeOrder=[];
  let compactState=null, sidebarOpen=true;
  let nodes=[], byId=new Map(), root=null, branchByHub=new Map(), neighbors=new Map();
  let edgeCount=0, brainFibers=[], pulseEdges=[], brainIncident=new Map();
  let innerCount=0, branches=[], screen=new Map();
  const format = number => number.toLocaleString('en-AU');
  const colors = ['#bfadff','#a8d8ff','#be98f0','#91b9fc','#dbb4ed','#9ea8fb','#b6a9e8','#c6a6ff','#a4d9f2','#cf9dff','#8cc7ff','#bab9ff','#c8a7f4'];
  const textures = textureSets.get(document) || new Map();
  textureSets.set(document, textures);
  function getArtwork(key, make) {
    if (!textures.has(key)) textures.set(key, make());
    return textures.get(key);
  }
  function updateModeUI(){
    const neural=mode==='brain',plural=neural?'regions':'galaxies';
    scope.dataset.mode=mode;
    galaxyButton.setAttribute('aria-pressed',String(!neural));
    brainButton.setAttribute('aria-pressed',String(neural));
    railHeading.textContent=neural?'Regions':'Galaxies';
    rail.setAttribute('aria-label',railHeading.textContent);
    railToggle.title='Toggle '+(neural?'region':'galaxy')+' sidebar';
    railToggle.setAttribute('aria-label',railToggle.title);
    field.setAttribute('aria-label',neural?'Three-dimensional neural atlas':'Three-dimensional orbital atlas');
    tip.textContent='Drag to rotate  ·  Shift-drag to pan  ·  Scroll to zoom';
    strands.title=neural?'Show linked notes as neural fibers':'Show galaxy threads and links from the selected or hovered note';
    strands.setAttribute('aria-pressed',String(connections[mode]));
    if(root){
      cv.setAttribute('aria-label',(neural?'3D brain':'3D galaxy')+' map around '+root.title+'. Use the sidebar or search to select a note. Drag or use arrow keys to rotate. Hold Shift to pan. Plus and minus zoom. Home restores the overview.');
      el('#count').textContent=format(branches.length)+' '+plural+' · '+format(nodes.length)+' notes · '+format(edgeCount)+' vault links';
    }
    if(inspectorMode==='list') detail.querySelector('.eyebrow').textContent=neural?'Region':'Galaxy';
    updateMotion();
  }
  function setMode(next,options={}){
    if(destroyed || (next!=='galaxy'&&next!=='brain'))return;
    const instant=options.animate===false||mediaReduce.matches;
    const changed=mode!==next;
    if(!changed && !(instant && layoutTween))return;
    if(changed && orientationTween)holdOrientation();
    mode=next;
    if(changed && !poses[mode].manual)poses[mode].origin=clock;
    const target=mode==='brain'?1:0;
    if(instant){
      blend=target;layoutTween=null;
    }else{
      layoutTween={from:blend,to:target,elapsed:0,duration:Math.max(175,480*Math.abs(target-blend))};
    }
    if(!frame)lastFrame=null;
    hovered=null;
    updateModeUI();
    if(selected!==null && byId.get(selected)?.group>=0 && inspectorMode==='note' && tracking===null){
      tracking=byId.get(selected).group;
      const scale=baseZoom*(mobile?3.7:3.05);
      if(instant){zoom=scale;cameraTween=null}
      else moveCamera(focusCamera(scale),'focus',360);
    }
    if(instant && cameraTween)cameraTween.elapsed=cameraTween.duration;
    if(instant)paintNow();
    invalidate();
    if(changed) callbacks.onModeChange?.(mode);
  }
  galaxyButton.onclick=()=>setMode('galaxy');
  brainButton.onclick=()=>setMode('brain');

  function setDrawer(open) {
    sidebarOpen = open;
    scope.classList.toggle('rail-collapsed', !open);
    rail.classList.toggle('open', open);
    railToggle.setAttribute('aria-expanded', String(open));
  }
  function closeCompactDrawer() {
    if (mobile) setDrawer(false);
  }
  railToggle.onclick = () => setDrawer(!sidebarOpen);
  strands.onclick = () => {
    connections[mode]=!connections[mode];
    strands.setAttribute('aria-pressed', String(connections[mode]));
    invalidate();
  };
  function updateCompactState() {
    const width = scope.getBoundingClientRect().width;
    if (!width) return;
    const next = width <= 760;
    scope.classList.toggle('compact', next);
    scope.classList.toggle('narrow', width <= 420);
    if (compactState !== next) {
      compactState = next;
      mobile = next;
      setDrawer(!next);
    }
  }
  function textureFor(i, color) {
    return getArtwork('galaxy/' + i + '/' + color, () => makeGalaxyTexture(document, i+45, color));
  }
  function updateModel(data) {
    if (destroyed) return;
    if (!data || !Array.isArray(data.nodes) || !data.nodes.length) {
      throw new Error('The atlas has no notes to display.');
    }
    const prior = pathFor(byId.get(selected));
    const modeBefore = inspectorMode;
    const query = search.value;
    nodes = data.nodes;
    byId = new Map(nodes.map(n => [n.id, n]));
    root = nodes.find(n => n.group < 0) || nodes[0];
    branchByHub = new Map(data.hubs.map((id, index) => [id, index]));
    neighbors = new Map(nodes.map(n => [n.id, new Set()]));
    brainFibers=Array.from({length:9},()=>[]);
    brainIncident=new Map(nodes.map(n=>[n.id,[]]));
    edgeCount=data.edges.length;
    for (const [a,b] of data.edges) {
      if (!neighbors.has(a) || !neighbors.has(b) || a===b || neighbors.get(a).has(b)) continue;
      neighbors.get(a).add(b);
      neighbors.get(b).add(a);
      const isHub=a===root.id||b===root.id||branchByHub.has(a)||branchByHub.has(b);
      const layer=isHub?2:byId.get(a).group===byId.get(b).group?0:1;
      const seed=(Math.min(a,b)+1)*941+(Math.max(a,b)+1)*37;
      const weight=variation(seed),grade=weight<.32?0:weight<.78?1:2;
      const direction=variation(seed+121)<.5?-1:1;
      const bend=direction*(.025+.20*variation(seed+573));
      brainFibers[layer*3+grade].push([a,b,bend]);
      brainIncident.get(a).push([b,bend]);
      brainIncident.get(b).push([a,-bend]);
    }
    const realEdges=brainFibers.flat();
    const count=Math.min(6,realEdges.length);
    pulseEdges=Array.from({length:count},(_,i)=>realEdges[Math.floor((i+.42)*realEdges.length/count)]);
    screen = new Map(nodes.map(n => [n.id, {x:0,y:0,wx:0,wy:0,depth:0,lens:1}]));
    volumeOrder=nodes.map(node=>({node}));
    innerCount = data.groups.length < 6 ? 0 : Math.round(data.groups.length * .38);
    el('#galaxy-count').textContent = String(data.groups.length);
    const memberships=data.groups.map(()=>[]);
    for(const node of nodes){
      if(node.id!==root.id && memberships[node.group])memberships[node.group].push(node);
    }
    const regions=brainLayout(memberships.map(members=>members.length));
    legend.replaceChildren();
    branches = data.groups.map((group, i) => {
      const inner = i < innerCount, index = inner ? i : i-innerCount;
      const slots = inner ? innerCount : data.groups.length-innerCount;
      const members = memberships[i];
      const others = members.filter(node => node.id !== data.hubs[i]);
      const off = new Map();
      const first=others.length===members.length?0:1;
      if(first){
        const p=screen.get(data.hubs[i]);
        p.source=regions[i].points[0];p.rim=Boolean(p.source.rim);
      }
      others.forEach((node,k) => {
        const r = Math.sqrt((k+.6)/Math.max(1, others.length))*.43;
        const arm = (k%3)*tau/3;
        const phi = arm+3.8*Math.log1p(4*r)+(.9*variation(node.id+3)-.45)+i*.7;
        off.set(node.id,[r*Math.cos(phi),r*Math.sin(phi),(variation(node.id+71)-.5)*.040]);
        const point=regions[i].points[first+k];
        const p=screen.get(node.id);p.source=point;p.rim=Boolean(point.rim);
      });
      const color = colors[i] || group.color || '#b7bdff';
      const branch = {name:group.name,color,hub:data.hubs[i],members,off,region:regions[i],inner,
        phase:-Math.PI/2+(inner ? .42 : .17)+index*tau/Math.max(1,slots),
        size:141+29*variation(i+101)+Math.min(20,Math.sqrt(members.length)*1.1),
        tilt:.47+.42*variation(i+19),angle:(variation(i+37)-.5)*1.23,wx:0,wy:0,sx:0,sy:0,
        texture:textureFor(i,color),button:element('button')};
      branch.index=i;branch.plane=orbitPlanes[inner ? index%2 : 2+index%3];
      branch.ca=Math.cos(branch.angle);branch.sa=Math.sin(branch.angle);
      branch.tiltZ=Math.sqrt(1-branch.tilt*branch.tilt)*(i%2?1:-1);
      volumeOrder.push({branch});
      const button=branch.button;
      button.setAttribute('aria-label', branch.name+', '+format(members.length)+' notes');
      const bead=element('span', undefined, 'bead');
      bead.style.setProperty('--c',color);
      button.append(bead,element('span',branch.name),element('span',String(members.length),'n-count'));
      button.onclick=()=>focusNode(branch.hub);
      button.onpointerenter=()=>{hovered=branch.hub;invalidate()};
      button.onpointerleave=()=>{hovered=null;invalidate()};
      legend.append(button);
      return branch;
    });
    updateModeUI();
    hovered = null;
    const replacement = prior && nodes.find(n => pathFor(n) === prior);
    if (replacement) {
      if(tracking!==null) tracking=replacement.group<0 ? null : replacement.group;
      focusNode(replacement.id, true);
      if (modeBefore === 'list' && branchByHub.has(replacement.id)) branchList(replacement.group);
    } else if (selected !== null) {
      home();
    }
    if (query) { search.value = query; find(); }
    paintNow();
    invalidate();
  }

  function updateSelection() {
    const group=selected===null?null:byId.get(selected)?.group;
    branches.forEach((branch,i)=>{if(i===group)branch.button.setAttribute('aria-current','true');else branch.button.removeAttribute('aria-current')});
  }
  function updateMotion() {
    const noun=mode==='brain'?'flow':'orbits';
    el('#motion-text').textContent=mediaReduce.matches?'Reduced motion':(moving?'Pause ':'Resume ')+noun;
    el('.motion-icon').textContent=moving?'Ⅱ':'▶';
    el('#orbit-state').textContent=(mode==='brain'?'Neural flow':'Orbits')+(moving?' moving':' paused');
    el('#motion').disabled=mediaReduce.matches;
    el('#motion').setAttribute('aria-label',mediaReduce.matches?'System reduced motion is enabled':(moving?'Pause ':'Resume ')+(mode==='brain'?'neural flow':'galaxy orbits'));
  }
  function toggleMotion(){
    if(mediaReduce.matches) return;
    moving=!moving;lastFrame=null;updateMotion();invalidate();
    try {win.localStorage.setItem('galaxy-brain-orbits',moving?'moving':'paused')} catch {}
  }
  const motionPreferenceChanged = e => {
    if(e.matches){
      moving=false;
      if(cameraTween) cameraTween.elapsed=cameraTween.duration;
      if(layoutTween){blend=layoutTween.to;layoutTween=null}
      if(orientationTween)advanceOrientation(orientationTween.duration);
    }
    updateMotion();invalidate();
  };
  mediaReduce.addEventListener?.('change', motionPreferenceChanged);
  el('#motion').onclick=toggleMotion;
  updateMotion();

  function starfield(){
    const backing=document.createElement('canvas');backing.width=Math.ceil(w*dpr);backing.height=Math.ceil(h*dpr);
    const c=backing.getContext('2d');c.scale(dpr,dpr);c.fillStyle='#020204';c.fillRect(0,0,w,h);
    const clouds=[[.38,.40,.55,'12,9,23'],[.78,.68,.47,'9,12,23'],[.18,.78,.45,'16,9,21']];
    for(const [x,y,r,tint] of clouds){
      const glow=c.createRadialGradient(w*x,h*y,0,w*x,h*y,Math.max(w,h)*r);
      glow.addColorStop(0,'rgba('+tint+',.78)');glow.addColorStop(1,'rgba('+tint+',0)');
      c.fillStyle=glow;c.fillRect(0,0,w,h);
    }
    const count=Math.round(w*h/670);
    for(let i=0;i<count;i++){
      const x=w*variation(i*5+1),y=h*variation(i*5+2);
      const size=.36+1.02*variation(i*5+3)**3, shine=.12+.59*variation(i*5+4)**2;
      c.fillStyle='rgba(210,202,234,'+shine+')';
      c.beginPath();c.arc(x,y,size,0,tau);c.fill();
      if(i%91===0){
        c.fillStyle='rgba(197,185,228,.23)';c.fillRect(x-size*3.2,y-.4,size*6.4,.8);
        c.fillRect(x-.4,y-size*3.2,.8,size*6.4);
      }
    }
    return backing;
  }
  function resize(){
    if (destroyed) return;
    updateCompactState();
    const rect=cv.getBoundingClientRect();if(!rect.width||!rect.height)return;
    const ratio=Math.min(2,win.devicePixelRatio||1);
    if(sky && rect.width===w && rect.height===h && ratio===dpr)return;
    const previous=baseZoom, overview=tracking===null&& !cameraTween && Math.abs(zoom-previous)<.001;
    const oldWidth=w,oldHeight=h;
    const dx=w?ox-w/2:0,dy=h?oy-h/2:0;
    w=rect.width;h=rect.height;mobile=compactState;dpr=Math.min(2,win.devicePixelRatio||1);
    cv.width=Math.round(w*dpr); cv.height=Math.round(h*dpr);
    baseZoom=clamp(Math.min(w/1090,h/715),.42,1.52);
    zoom=overview?baseZoom:clamp(zoom*baseZoom/previous,baseZoom*.47,baseZoom*8);
    ox=w/2+dx*baseZoom/previous;oy=h/2+dy*baseZoom/previous-(!sky&&mobile?3:0);
    rx=(w/2-(mobile?31:49)-48*baseZoom)/baseZoom;
    ry=(h/2-(mobile?49:37)-44*baseZoom)/baseZoom;
    rx=Math.max(rx,126);ry=Math.max(ry,109);
    // Keep the orbital volume in front of the near plane in unusually tall
    // or wide split panes, including when their longest axis turns end-on.
    spaceUnit=Math.max(1,.40*Math.max(rx,ry),Math.min(rx,1.40*ry));
    const availableWidth=Math.max(80,w-(mobile?14:42));
    const availableHeight=Math.max(70,h-(mobile?78:62));
    brainHalfW=Math.min(availableWidth,availableHeight*1200/860)/(2*baseZoom);
    brainHalfH=brainHalfW*860/1200;
    if(cameraTween){
      const ratio=baseZoom/previous;
      for(const pose of [cameraTween.from,cameraTween.to]){
        pose.x=w/2+(pose.x-oldWidth/2)*ratio;
        pose.y=h/2+(pose.y-oldHeight/2)*ratio;
        pose.scale*=ratio;
      }
    }
    sky=starfield();paintNow();invalidate();
  }
  function paintNow(){
    if(!sky || !root || destroyed)return;
    try {draw();dirty=false;}
    catch(error){dirty=true;el('#orbit-state').textContent='Map drawing error: '+String(error.message||error);}
  }
  function invalidate(){
    if(destroyed) return;
    dirty=true;
    if (!moving && visible) paintNow();
    if(!frame && visible && !document.hidden && (moving || cameraTween || layoutTween || orientationTween || dirty))frame=win.requestAnimationFrame(tick);
  }
  function currentCamera(){return {x:ox,y:oy,scale:zoom}}
  function focusCamera(scale){
    const point=screen.get(selected) || branches[tracking];
    const x=mobile?w*.5:(w-Math.min(354,w*.38))/2;
    const y=mobile?h*.27:h*.49;
    return {x:x-point.wx*scale,y:y-point.wy*scale,scale};
  }
  function moveCamera(to,kind,duration){
    if(!frame) lastFrame=null;
    cameraTween={from:currentCamera(),to,kind,duration,elapsed:mediaReduce.matches?duration:0};
    const target=tracking===null?to:focusCamera(to.scale);
    if(Math.abs(zoom-target.scale)<.0001 && Math.abs(ox-target.x)+Math.abs(oy-target.y)<.15){
      cameraTween.elapsed=duration;
    }
    invalidate();
  }
  function placeCamera(){
    if(!cameraTween){
      if(tracking!==null){const next=focusCamera(zoom);ox=next.x;oy=next.y}
      return;
    }
    const {from,to,kind,elapsed,duration}=cameraTween;
    const target=tracking===null?to:focusCamera(to.scale);
    const progress=Math.min(1,elapsed/duration);
    if(progress===1){
      zoom=target.scale;ox=target.x;oy=target.y;cameraTween=null;return;
    }
    // Continuous wheels and repeated keys use a fast ease-out. Discrete
    // flights blend into and out of motion, with a logarithmic zoom.
    const t=kind==='zoom'||kind==='pan'?1-(1-progress)**3:progress*progress*(3-2*progress);
    zoom=from.scale*(target.scale/from.scale)**t;
    const scaleDelta=target.scale-from.scale;
    const pan=Math.abs(scaleDelta)>.0001?(zoom-from.scale)/scaleDelta:t;
    ox=from.x+(target.x-from.x)*pan;oy=from.y+(target.y-from.y)*pan;
  }
  function stopCamera(){cameraTween=null;tracking=null}
  function orientation(layout=mode){
    const pose=poses[layout],phase=layout==='brain'&&!pose.manual?clock-pose.origin:0;
    return {yaw:pose.yaw+.045*Math.sin(phase*.16),pitch:pose.pitch+.022*Math.sin(phase*.12)};
  }
  function holdOrientation(){
    const current=orientation(),pose=poses[mode];
    pose.yaw=current.yaw;pose.pitch=current.pitch;pose.manual=true;orientationTween=null;
  }
  function advanceOrientation(elapsed){
    if(!orientationTween)return;
    const turn=orientationTween;
    turn.elapsed=Math.min(turn.duration,turn.elapsed+elapsed);
    const p=turn.elapsed/turn.duration,t=p*p*(3-2*p);
    const pose=poses[turn.layout];
    pose.yaw=turn.fromYaw+(turn.toYaw-turn.fromYaw)*t;
    pose.pitch=turn.fromPitch+(turn.toPitch-turn.fromPitch)*t;
    if(p===1){
      orientationTween=null;
      if(turn.home){Object.assign(pose,homes[turn.layout],{manual:false,origin:clock})}
    }
  }
  function turnTo(targetYaw,targetPitch,home=false){
    holdOrientation();
    const {yaw,pitch}=poses[mode];
    const delta=Math.atan2(Math.sin(targetYaw-yaw),Math.cos(targetYaw-yaw));
    const goal=clamp(targetPitch,-1.43,1.43),duration=home?300:160;
    orientationTween={layout:mode,fromYaw:yaw,fromPitch:pitch,toYaw:yaw+delta,toPitch:goal,elapsed:0,duration,home};
    if(mediaReduce.matches || Math.abs(delta)+Math.abs(goal-pitch)<.00001)advanceOrientation(duration);
    if(!frame)lastFrame=null;
    invalidate();
  }
  function updateProjection(){
    const view=orientation('brain');
    if(castYaw===view.yaw && castPitch===view.pitch)return;
    castYaw=view.yaw;castPitch=view.pitch;
    cosYaw=Math.cos(castYaw);sinYaw=Math.sin(castYaw);
    cosPitch=Math.cos(castPitch);sinPitch=Math.sin(castPitch);
    projectedSections=null;
  }
  function project(point,out){
    const y=point.y*860/1200,z=point.z||0;
    const u=point.x*cosYaw+z*sinYaw,forward=-point.x*sinYaw+z*cosYaw;
    const v=y*cosPitch-forward*sinPitch;
    out.depth=y*sinPitch+forward*cosPitch;
    out.lens=3.4/(3.4-out.depth);
    out.px=.94*u*out.lens;out.py=.94*v*out.lens;
    return out;
  }
  function spaceProject(x,y,z,out){
    const u=x*gCY+z*gSY,forward=-x*gSY+z*gCY;
    const v=y*gCP-forward*gSP;
    out.gDepth=y*gSP+forward*gCP;
    out.gLens=4.4/(4.4-out.gDepth);
    out.gx=u*out.gLens*spaceUnit;out.gy=v*out.gLens*spaceUnit;
    return out;
  }
  function orbitLocation(plane,angle,out){
    const x=Math.cos(angle)*rx*plane.radius/spaceUnit;
    const y=Math.sin(angle)*ry*plane.radius/spaceUnit;
    const along=x*plane.ax+y*plane.ay;
    out.X=x*plane.ci+along*plane.ax*(1-plane.ci);
    out.Y=y*plane.ci+along*plane.ay*(1-plane.ci);
    out.Z=(plane.ax*y-plane.ay*x)*plane.si;
    return spaceProject(out.X,out.Y,out.Z,out);
  }
  function diskProjection(b){
    // Project two local axes through the same lens as the notes. A small
    // apparent thickness keeps an edge-on spiral visible.
    const step=.025,unit=step*spaceUnit;
    const u=spaceProject(b.X+step*b.ca,b.Y+step*b.sa,b.Z,{});
    const v=spaceProject(b.X-step*b.sa*b.tilt,b.Y+step*b.ca*b.tilt,b.Z+step*b.tiltZ,{});
    let ux=(u.gx-b.gx)/unit,uy=(u.gy-b.gy)/unit;
    let vx=(v.gx-b.gx)/unit,vy=(v.gy-b.gy)/unit;
    const minor=Math.hypot(vx,vy),major=Math.hypot(ux,uy);
    if(major<.18*minor){ux=vy*.18;uy=-vx*.18}
    const len=Math.max(.001,Math.hypot(ux,uy)),nx=-uy/len,ny=ux/len;
    const signed=vx*nx+vy*ny,limit=.21*len;
    if(Math.abs(signed)<limit){
      const bump=(signed<0?-limit:limit)-signed;
      vx+=nx*bump;vy+=ny*bump;
    }
    b.matrix=[ux,uy,vx,vy];
  }
  function updatePositions(){
    const galaxy=1-blend,twist=clock*.024,cs=Math.cos(twist),sn=Math.sin(twist);
    if(blend>0)updateProjection();
    if(galaxy>0){
      const pose=orientation('galaxy');
      gYaw=pose.yaw;gPitch=pose.pitch;gCY=Math.cos(gYaw);gSY=Math.sin(gYaw);
      gCP=Math.cos(gPitch);gSP=Math.sin(gPitch);
    }
    for(const b of branches){
      if(galaxy>0){
        orbitLocation(b.plane,b.phase+clock*(b.inner ? .016 : .010),b);
        diskProjection(b);
      }
      if(blend>0)project(b.region,b);
      b.wx=(galaxy?galaxy*b.gx:0)+(blend?blend*b.px*brainHalfW:0);
      b.wy=(galaxy?galaxy*b.gy:0)+(blend?blend*b.py*brainHalfW:0);
      b.layerDepth=(galaxy?galaxy*b.gDepth:0)+(blend?blend*b.depth:0);
      for(const n of b.members){
        const point=screen.get(n.id);
        if(blend>0)project(point.source,point);
        const brainDepth=blend?point.depth:0,brainLens=blend?point.lens:1;
        if(galaxy>0){
          if(n.id===b.hub){
            point.gx=b.gx;point.gy=b.gy;point.gDepth=b.gDepth;point.gLens=b.gLens;
          }else{
            const [lx,ly,thickness]=b.off.get(n.id);
            const size=b.size/spaceUnit;
            const x=(lx*cs-ly*sn)*size,y=(lx*sn+ly*cs)*size,z=thickness*size;
            spaceProject(b.X+x*b.ca-y*b.sa*b.tilt+z*b.sa*b.tiltZ,
              b.Y+x*b.sa+y*b.ca*b.tilt-z*b.ca*b.tiltZ,
              b.Z+y*b.tiltZ+z*b.tilt,point);
          }
        }
        point.wx=(galaxy?galaxy*point.gx:0)+(blend?blend*point.px*brainHalfW:0);
        point.wy=(galaxy?galaxy*point.gy:0)+(blend?blend*point.py*brainHalfW:0);
        point.depth=(galaxy?galaxy*point.gDepth:0)+blend*brainDepth;
        point.lens=(galaxy?galaxy*point.gLens:0)+blend*brainLens;
      }
    }
    placeCamera();
    for(const point of screen.values()){point.x=ox+point.wx*zoom;point.y=oy+point.wy*zoom}
    for(const b of branches){b.sx=ox+b.wx*zoom;b.sy=oy+b.wy*zoom}
  }
  function orbitPaths(){
    ctx.save();ctx.globalAlpha=1-blend;ctx.lineWidth=.72;ctx.setLineDash([2,6]);
    ctx.strokeStyle='rgba(174,150,212,.27)';
    const visiblePlanes=new Set(branches.map(b=>b.plane)),p={};
    for(const plane of visiblePlanes){
      ctx.beginPath();
      for(let i=0;i<=72;i++){
        orbitLocation(plane,tau*i/72,p);
        const x=ox+p.gx*zoom,y=oy+p.gy*zoom;
        if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  function filaments(active,neural=false){
    if(active===null || active===undefined)return;
    const start=screen.get(active), node=byId.get(active);if(!start||!node)return;
    const c=node.group>=0?branches[node.group].color:'#cfb4ed';
    ctx.lineWidth=neural?1.62:.85;ctx.strokeStyle=c;
    ctx.globalAlpha=neural ? .94*blend : .38*(1-blend);ctx.beginPath();
    if(neural){
      for(const [id,bend] of brainIncident.get(active)){
        const q=screen.get(id);
        ctx.moveTo(start.x,start.y);
        ctx.quadraticCurveTo((start.x+q.x)/2+(start.y-q.y)*bend,(start.y+q.y)/2+(q.x-start.x)*bend,q.x,q.y);
      }
    }else{
      for(const id of neighbors.get(active)){
        const q=screen.get(id);
        ctx.moveTo(start.x,start.y);
        ctx.quadraticCurveTo((start.x+q.x)/2+(start.y-q.y)*.059,(start.y+q.y)/2+(q.x-start.x)*.059,q.x,q.y);
      }
    }
    ctx.stroke();ctx.globalAlpha=1;
  }
  function faintStrands(){
    // Spokes from the center follow real links from the vault's root note.
    ctx.lineWidth=.7;ctx.strokeStyle='#b49bc824';ctx.globalAlpha=1-blend;ctx.beginPath();
    const origin=screen.get(root.id);
    for(const b of branches){
      if(!neighbors.get(b.hub)?.has(root.id))continue;
      ctx.moveTo(origin.x,origin.y);
      ctx.quadraticCurveTo((origin.x+b.sx)/2+(origin.y-b.sy)*.22,(origin.y+b.sy)/2+(b.sx-origin.x)*.22,b.sx,b.sy);
    }
    ctx.stroke();ctx.globalAlpha=1;
  }
  function galaxyThreads(activeGroup) {
    // Draw each unordered pair once. The repeating curve variations keep long
    // crossings from piling up along a single straight chord.
    const hasFocus = Number.isInteger(activeGroup) && activeGroup >= 0;
    const passes = hasFocus ? [false, true] : [false];
    for (const highlight of passes) {
      ctx.beginPath();
      ctx.strokeStyle = highlight ? '#9fdbff' : '#b8a7e6';
      ctx.lineWidth = highlight ? 1.2 : .85;
      ctx.globalAlpha = (highlight ? .58 : hasFocus ? .115 : .235)*(1-blend);
      for (let i = 0; i < branches.length; i++) {
        const start = branches[i];
        for (let j = i + 1; j < branches.length; j++) {
          if (highlight !== (hasFocus && (i === activeGroup || j === activeGroup))) continue;
          const end = branches[j];
          const bend = (((i + j) % 2 === 0) ? 1 : -1) * (.023 + .011 * ((i + 3 * j) % 5));
          const midX = (start.sx + end.sx) / 2 - (end.sy - start.sy) * bend;
          const midY = (start.sy + end.sy) / 2 + (end.sx - start.sx) * bend;
          ctx.moveTo(start.sx, start.sy);
          ctx.quadraticCurveTo(midX, midY, end.sx, end.sy);
        }
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  function clipBrainFibers(){
    if(!projectedSections){
      projectedSections=sections.map(section=>convexHull(section.map(p=>project(p,{}))));
    }
    const unit=brainHalfW*zoom;
    ctx.beginPath();
    for(const polygon of projectedSections){
      polygon.forEach((p,i)=>{
        const x=ox+p.px*unit,y=oy+p.py*unit;
        if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      });
      ctx.closePath();
    }
    ctx.clip();
  }
  function drawBrainFibers(focused){
    const colors=['#83d7f4','#a9a0f3','#c4bcff'];
    const alphas=[.56,.39,.52],widths=[.94,.99,1.06];
    const gradeAlpha=[.69,1,1.30],gradeWidth=[.79,1,1.16];
    const density=clamp(Math.sqrt(2300/Math.max(1,edgeCount)),.83,1);
    const focusContrast=focused ? .59 : 1;
    const planes=Array.from({length:27},()=>[]);
    for(let i=0;i<brainFibers.length;i++){
      for(const edge of brainFibers[i]){
        const depth=(screen.get(edge[0]).depth+screen.get(edge[1]).depth)/2;
        const plane=depth<-.17?0:depth>.17?2:1;
        planes[plane*9+i].push(edge);
      }
    }
    const planeLight=[.87,1,1.18],planeWidth=[.92,1,1.10];
    for(let i=0;i<planes.length;i++){
      const layer=Math.floor((i%9)/3),grade=i%3,plane=Math.floor(i/9);
      ctx.strokeStyle=colors[layer];
      ctx.globalAlpha=blend*alphas[layer]*gradeAlpha[grade]*density*focusContrast*planeLight[plane];
      ctx.lineWidth=widths[layer]*gradeWidth[grade]*planeWidth[plane];ctx.beginPath();
      for(const [from,to,bend] of planes[i]){
        const a=screen.get(from),b=screen.get(to);
        const x=(a.x+b.x)/2+(a.y-b.y)*bend;
        const y=(a.y+b.y)/2+(b.x-a.x)*bend;
        ctx.moveTo(a.x,a.y);ctx.quadraticCurveTo(x,y,b.x,b.y);
      }
      ctx.stroke();
    }
    // A few real links briefly brighten. The endpoints of every visible
    // fiber, as well as every filled point, belong to actual vault notes.
    ctx.strokeStyle='#b5ddff';ctx.lineWidth=1.08;
    for(let i=0;i<pulseEdges.length;i++){
      const [from,to,bend]=pulseEdges[i],a=screen.get(from),b=screen.get(to);
      const dx=b.x-a.x,dy=b.y-a.y;
      if(dx*dx+dy*dy<48*48)continue;
      const midX=(a.x+b.x)/2-dy*bend,midY=(a.y+b.y)/2+dx*bend;
      const t=(clock*(.055+i*.002)+i*.317)%1;
      if(t>.38)continue;
      ctx.globalAlpha=.42*blend*Math.sin(Math.PI*t/.38)**2;
      ctx.beginPath();ctx.moveTo(a.x,a.y);
      ctx.quadraticCurveTo(midX,midY,b.x,b.y);ctx.stroke();
    }
    ctx.globalAlpha=1;
  }
  function drawSpiral(b,activeGroup){
    if(blend===1)return;
    const scale=b.size*zoom;
    const muted=Number.isInteger(activeGroup)&&activeGroup>=0&&activeGroup!==b.index;
    const light=clamp(.78+.20*b.gDepth,.58,.97);
    const [ux,uy,vx,vy]=b.matrix;
    ctx.save();ctx.transform(ux,uy,vx,vy,b.sx,b.sy);ctx.rotate(clock*.024);
    ctx.globalAlpha=(muted ? .68 : 1)*light*(1-blend);
    ctx.drawImage(b.texture,-scale/2,-scale/2,scale,scale);ctx.restore();
  }
  function drawObjects(activeGroup,centerWidth){
    const base=clamp(1.34+zoom*.73,mobile?1.55:1.7,3.25);
    const lit=[];
    for(const item of volumeOrder){
      item.z=item.branch?item.branch.layerDepth-.012:screen.get(item.node.id).depth;
    }
    volumeOrder.sort((a,b)=>a.z-b.z);
    for(const item of volumeOrder){
      if(item.branch){
        const b=item.branch;
        drawSpiral(b,activeGroup);
        const catchment=(1-blend)*b.size*zoom*(b.gLens||1)*.32+blend*8;
        galaxyHits.push({id:b.hub,x:b.sx,y:b.sy,depth:b.layerDepth,radius:Math.max(8,catchment)});
        continue;
      }
      const n=item.node,p=screen.get(n.id),core=n.id===root.id;
      if(core && blend<1){
        drawBlackHole3D(ctx,{document,x:ox,y:oy,width:centerWidth,yaw:gYaw,pitch:gPitch,clock,alpha:1-blend});
        if(blend===0)continue;
      }
      if(p.x<-7||p.y<-7||p.x>w+7||p.y>h+7)continue;
      const hot=n.id===hovered||n.id===selected;
      const muted=Number.isInteger(activeGroup)&&activeGroup>=0&&activeGroup!==n.group;
      const light=clamp((p.depth+.80)/1.6,0,1);
      const degree=Math.min(1.12,.21*Math.log1p(neighbors.get(n.id).size));
      const hub=branchByHub.has(n.id)?1.45:0;
      const neighbor=selected!==null && neighbors.get(selected)?.has(n.id) ? .3 : 0;
      const nominal=base+hub+(hot?1:neighbor)+blend*(.20+degree+(p.rim ? .28 : 0));
      const radius=core?4.6:Math.max(1.4,nominal*p.lens**1.35);
      if(!core)noteHits.push({id:n.id,x:p.x,y:p.y,radius,depth:p.depth});
      ctx.beginPath();ctx.arc(p.x,p.y,radius,0,tau);
      ctx.strokeStyle=core?'#393049':'#101320';ctx.lineWidth=core?1.2:1.7+.35*blend;
      ctx.globalAlpha=core?blend:.94;ctx.stroke();
      const color=core?'#e8dcff':branches[n.group].color;
      ctx.fillStyle=hot?'#f3f4ff':color;
      const brainSignal=(.60+.40*light)*(muted ? .82 : 1);
      const spaceSignal=(.65+.33*light)*(muted ? .77 : 1);
      ctx.globalAlpha=core?blend:hot?1:(1-blend)*spaceSignal+blend*brainSignal;
      ctx.fill();
      if((core||hot) && !inShadow(p,centerWidth))lit.push({p,core,radius});
    }
    for(const {p,core,radius} of lit){
      ctx.globalAlpha=core?blend:1;
      ctx.beginPath();ctx.arc(p.x,p.y,core?8:radius+2.6,0,tau);
      ctx.strokeStyle=core?'#cabaf4':'#e9dcff';ctx.lineWidth=.85;ctx.stroke();
    }
    ctx.globalAlpha=1;
  }
  function inShadow(p,width){
    return blend<.5 && p.depth<0 && (p.x-ox)**2+(p.y-oy)**2<blackHoleCoreRadius(width)**2;
  }
  function labelBox(name,x,y,color,hero,priority,owner){
    const small=mobile&&zoom/baseZoom<1.4;
    const size=hero?(small?14:18):small?10:12;
    ctx.font=(hero?'550 ':'500 ')+size+'px "Helvetica Neue",Arial,sans-serif';
    const width=ctx.measureText(name).width+14,height=size+10;
    if(x+width/2<0||x-width/2>w||y+height<0||y>h)return;
    const box={x:clamp(x-width/2,3,Math.max(3,w-width-3)),y:y,w:width,h:height,id:owner};
    if(!hero){
      const overlaps=b=>box.x<b.x+b.w+3&&box.x+box.w+3>b.x&&box.y<b.y+b.h+1&&box.y+box.h+1>b.y;
      if(labelHits.some(overlaps)){box.y-=height+4;if(labelHits.some(overlaps)&&!priority)return}
      ctx.fillStyle='rgba(7,5,11,.80)';ctx.beginPath();ctx.roundRect(box.x,box.y,box.w,box.h,5);ctx.fill();
    }
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;
    ctx.shadowColor='#07060a';ctx.shadowBlur=hero?6:2;
    ctx.fillText(name,box.x+width/2,box.y+(hero?10:height/2)+.6);
    ctx.shadowBlur=0;labelHits.push(box);
  }
  function draw(){
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.globalAlpha=1;
    if(blend>0){ctx.fillStyle='#060815';ctx.fillRect(0,0,w,h)}
    if(blend<1){ctx.globalAlpha=1-blend;ctx.drawImage(sky,0,0,w,h);ctx.globalAlpha=1}
    updatePositions();labelHits=[];galaxyHits=[];noteHits=[];
    const active=hovered!==null?hovered:selected;
    const activeBranch=active===null?null:byId.get(active)?.group;
    if(blend>0 && connections.brain){
      ctx.save();clipBrainFibers();drawBrainFibers(active!==null);filaments(active,true);ctx.restore();
    }
    if(blend<1){
      orbitPaths();
      if(connections.galaxy){galaxyThreads(activeBranch);faintStrands();filaments(active)}
    }
    const centerWidth=(mobile?207:250)*zoom;
    drawObjects(activeBranch,centerWidth);
    const titleOffset=centerWidth*.178*(1-blend)+(-brainHalfH*zoom*.94-17)*blend;
    labelBox(root.title,ox,oy+titleOffset,'#fff3e9',true,true,root.id);
    const order=branches.map((b,i)=>i).sort((a,b)=>Number(b===activeBranch)-Number(a===activeBranch));
    for(const i of order){
      const labelOpacity=i===activeBranch?1:1-blend;
      if(labelOpacity<.20)continue;
      const b=branches[i],r=b.size*zoom;
      const projectedHeight=b.matrix?r*.46*Math.hypot(b.matrix[1],b.matrix[3]):0;
      const orbitLift=zoom/baseZoom>2.5 && activeBranch===i?Math.min(75,projectedHeight*.8):projectedHeight+2;
      const lift=orbitLift*(1-blend)+blend*10;
      // Leave room for the lower map controls, even in a short pane.
      const labelY=clamp(b.sy+lift,4,Math.max(4,h-65));
      if(b.sx<-40||b.sx>w+40||b.sy<-35||b.sy>h+35||inShadow({x:b.sx,y:b.sy,depth:b.layerDepth},centerWidth))continue;
      ctx.globalAlpha=labelOpacity;
      labelBox(b.name,b.sx,labelY,i===activeBranch?'#fff6ff':'#decee7',false,i===activeBranch,b.hub);
      ctx.globalAlpha=1;
    }
    if(active!==null && active!==root.id && !branchByHub.has(active)){
      const n=byId.get(active),p=screen.get(active);
      const name=n.title.length>46?n.title.slice(0,44)+'…':n.title;
      labelBox(name,p.x,p.y+8,'#fff',false,true,n.id);
    }
  }
  function tick(stamp){
    frame=0;if(destroyed||document.hidden||!visible||!sky||!root)return;
    const elapsed=lastFrame===null?0:Math.max(0,stamp-lastFrame);
    if(lastFrame===null||dirty||cameraTween||layoutTween||orientationTween||elapsed>=31){
      if(moving)clock+=Math.min(elapsed,90)/1000;
      if(cameraTween)cameraTween.elapsed=Math.min(cameraTween.duration,cameraTween.elapsed+elapsed);
      advanceOrientation(elapsed);
      if(layoutTween){
        layoutTween.elapsed=Math.min(layoutTween.duration,layoutTween.elapsed+elapsed);
        const t=layoutTween.elapsed/layoutTween.duration;
        blend=layoutTween.from+(layoutTween.to-layoutTween.from)*t*t*(3-2*t);
        if(t===1){blend=layoutTween.to;layoutTween=null}
      }
      lastFrame=stamp;paintNow();
    }
    if(moving||cameraTween||layoutTween||orientationTween)frame=win.requestAnimationFrame(tick);
    else lastFrame=null;
  }

  function showPanel(visible){
    panel.inert=!visible;
    panel.hidden=!visible;
  }
  function home(){
    tracking=null;selected=null;hovered=null;inspectorMode=null;
    showPanel(false);search.value='';closeCompactDrawer();updateSelection();
    turnTo(homes[mode].yaw,homes[mode].pitch,true);
    moveCamera({x:w/2,y:h/2,scale:baseZoom},'fit',320);
  }
  function closePanel(){
    if(tracking!==null){home();return}
    inspectorMode=null;showPanel(false);selected=null;hovered=null;search.value='';updateSelection();invalidate();
  }
  el('#reset').onclick=home;
  el('#close').onclick=()=>{closePanel();cv.focus({preventScroll:true})};
  function appendList(list,holder,limit=14){
    let at=0;
    const more=element('button','Show more','more');
    function fill(){
      more.remove();
      const end=Math.min(list.length,at+limit);
      for(;at<end;at++){
        const n=list[at],b=element('button',n.title,'item');
        b.onclick=()=>focusNode(n.id);holder.append(b);
      }
      if(at<list.length){more.textContent='Show more ('+format(list.length-at)+' remaining)';holder.append(more)}
    }
    more.onclick=fill;fill();
  }
  function branchList(index){
    inspectorMode='list';
    const b=branches[index];detail.replaceChildren();
    detail.append(element('div',mode==='brain'?'Region':'Galaxy','eyebrow'),element('h2',b.name),element('div',format(b.members.length)+' notes','section-label'));
    const list=element('div',undefined,'items');
    appendList([...b.members].sort((a,b)=>a.title.localeCompare(b.title)),list);
    detail.append(list);panel.scrollTop=0;
  }
  function focusNode(id, preserveCamera=false){
    const n=byId.get(id);if(!n)return;
    inspectorMode='note';
    const sameBranch=tracking!==null&&tracking===n.group;
    const previousSelection=selected;
    selected=id;hovered=null;search.value='';closeCompactDrawer();
    if(!preserveCamera){
      if(n.group>=0){
        tracking=n.group;
        if(!sameBranch||previousSelection!==id){
          const scale=sameBranch?(cameraTween?.to.scale||zoom):baseZoom*(mobile?3.7:3.05);
          moveCamera(focusCamera(scale),'focus',sameBranch?240:380);
        }
      }else{
        tracking=null;
        moveCamera({x:w/2,y:h/2,scale:baseZoom},'fit',320);
      }
    }
    updateSelection();
    showPanel(true);panel.scrollTop=0;detail.replaceChildren();
    if(id!==root.id) detail.append(element('div',branches[n.group].name,'eyebrow'));
    detail.append(element('h2',n.title));
    const location=pathFor(n).split('/').slice(0,-1).join(' / ');
    if(location) detail.append(element('div',location,'note-path'));
    if(n.summary) detail.append(element('p',n.summary,'summary'));
    const actions=element('div',undefined,'note-actions');
    const path=pathFor(n);
    function openLocal(pane) {
      Promise.resolve().then(() => callbacks.openNote(path, pane)).catch(error => {
        const feedback=element('p','Could not open this note. '+String(error.message || error),'summary');
        feedback.setAttribute('role','alert');
        actions.append(feedback);
        callbacks.onError?.(error);
      });
    }
    const primary=element('button','Open note','primary');
    primary.onclick=()=>openLocal(true);
    const beside=element('button','Open beside atlas','secondary');
    beside.onclick=()=>openLocal('split');
    actions.append(primary,beside);
    if(branchByHub.has(id)){
      const index=branchByHub.get(id),b=branches[index];
      const members=element('button','Browse all '+format(b.members.length)+' notes');
      members.onclick=()=>branchList(index);actions.append(members);
    }
    detail.append(actions);
    const list=[...neighbors.get(id)].map(key=>byId.get(key)).sort((a,b)=>Number(branchByHub.has(b.id))-Number(branchByHub.has(a.id))||a.title.localeCompare(b.title));
    detail.append(element('div',format(list.length)+' connected notes','section-label'));
    const holder=element('div',undefined,'items');appendList(list,holder);detail.append(holder);
    invalidate();
  }
  function find(){
    const query=search.value.trim().toLocaleLowerCase();
    if(!query){closePanel();return}
    closeCompactDrawer();
    inspectorMode='search';
    const hits=nodes.filter(n=>n.title.toLocaleLowerCase().includes(query))
      .sort((a,b)=>Number(b.title.toLocaleLowerCase().startsWith(query))-Number(a.title.toLocaleLowerCase().startsWith(query))||a.title.localeCompare(b.title));
    showPanel(true);panel.scrollTop=0;detail.replaceChildren(element('div','Search','eyebrow'),element('h2',format(hits.length)+(hits.length===1?' matching note':' matching notes')));
    if(hits.length){const holder=element('div',undefined,'items');appendList(hits,holder,24);detail.append(holder)}
    else detail.append(element('p','Try another note title or CVE number.','summary'));
  }
  search.addEventListener('input',find);
  search.addEventListener('keydown',e=>{
    if(e.key==='Enter'){e.preventDefault();e.stopPropagation();detail.querySelector('.item')?.click()}
    if(e.key==='ArrowDown'){e.preventDefault();detail.querySelector('.item')?.focus()}
  });
  function manualTarget(){
    return cameraTween && (cameraTween.kind==='zoom'||cameraTween.kind==='pan') ? cameraTween.to : currentCamera();
  }
  function zoomedPose(pose,factor,x,y){
    const scale=clamp(pose.scale*factor,baseZoom*.46,baseZoom*10);
    const ratio=scale/pose.scale;
    return {x:x+(pose.x-x)*ratio,y:y+(pose.y-y)*ratio,scale};
  }
  function zoomAt(factor,x,y){
    const target=zoomedPose(manualTarget(),factor,x,y);
    tracking=null;moveCamera(target,'zoom',175);
  }
  el('#zoom-in').onclick=()=>zoomAt(1.3,w/2,h/2);
  el('#zoom-out').onclick=()=>zoomAt(1/1.3,w/2,h/2);
  scope.addEventListener('keydown',e=>{
    const inInput=document.activeElement?.matches('input,textarea');
    if((e.key==='k'&&(e.metaKey||e.ctrlKey))||(e.key==='/'&&!inInput)){
      e.preventDefault();e.stopPropagation();search.focus();search.select();return;
    }
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closePanel();closeCompactDrawer();cv.focus({preventScroll:true});return}
    if(inInput||document.activeElement!==cv)return;
    if(e.key==='Home'){e.preventDefault();home();return}
    if(e.key===' '){e.preventDefault();toggleMotion();return}
    if(e.key==='+'||e.key==='='||e.key==='-'){e.preventDefault();zoomAt(e.key==='-'?1/1.25:1.25,w/2,h/2);return}
    const steps={ArrowLeft:[42,0],ArrowRight:[-42,0],ArrowUp:[0,42],ArrowDown:[0,-42]};
    if(steps[e.key]){
      e.preventDefault();
      if(!e.shiftKey){
        const nextYaw=orientationTween?.toYaw??orientation().yaw;
        const nextPitch=orientationTween?.toPitch??orientation().pitch;
        const dx=e.key==='ArrowLeft' ? -.16 : e.key==='ArrowRight' ? .16 : 0;
        const dy=e.key==='ArrowUp' ? .13 : e.key==='ArrowDown' ? -.13 : 0;
        turnTo(nextYaw+dx,nextPitch+dy);return;
      }
      const target=manualTarget(),[dx,dy]=steps[e.key];
      tracking=null;moveCamera({x:target.x+dx,y:target.y+dy,scale:target.scale},'pan',155);
    }
  });
  function mousePosition(e){const rect=cv.getBoundingClientRect();return [e.clientX-rect.left,e.clientY-rect.top]}
  function hit(x,y){
    const label=labelHits.find(box=>x>=box.x&&x<=box.x+box.w&&y>=box.y&&y<=box.y+box.h);
    const coreRadius=(1-blend)*blackHoleCoreRadius((mobile?207:250)*zoom)+blend*7;
    const coreDistance=(x-ox)**2+(y-oy)**2;
    const insideHorizon=blend<.5 && coreDistance<coreRadius**2;
    let nearest=coreDistance<coreRadius**2 ? root.id : null;
    let closest=nearest===null || insideHorizon ? Infinity : coreDistance;
    let nearDepth=nearest===null ? -Infinity : 0;
    const margin=mobile?5:zoom/baseZoom>1.5?4:2.6;
    for(const star of noteHits){
      const dx=star.x-x,dy=star.y-y,squared=dx*dx+dy*dy;
      if(insideHorizon && (star.depth<=0 || squared>star.radius**2))continue;
      const closer=squared<closest || (Math.abs(squared-closest)<.00001 && star.depth>nearDepth);
      if(closer && squared<=(star.radius+margin)**2){
        closest=squared;nearest=star.id;nearDepth=star.depth??0;
      }
    }
    if(nearest!==null)return nearest;
    if(label)return label.id;
    let best=null,min=1;
    for(const g of galaxyHits){const d=Math.hypot(x-g.x,y-g.y)/g.radius;if(d<min){min=d;best=g.id}}
    return best;
  }
  const pointers=new Map();
  let dragged=0;
  function pair(){
    const [a,b]=[...pointers.values()];
    return {x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,span:Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))};
  }
  cv.addEventListener('wheel',e=>{
    e.preventDefault();const [x,y]=mousePosition(e),unit=e.deltaMode===1?16:e.deltaMode===2?h:1;
    zoomAt(Math.exp(-clamp(e.deltaY*unit,-230,230)*.0016),x,y);
  },{passive:false});
  cv.onpointerdown=e=>{
    if(cameraTween) stopCamera();
    if(orientationTween)holdOrientation();
    cv.setPointerCapture(e.pointerId);pointers.set(e.pointerId,mousePosition(e));
    if(pointers.size===1)dragged=0;else dragged=20;
  };
  cv.onpointermove=e=>{
    const now=mousePosition(e),old=pointers.get(e.pointerId);
    if(!old){
      const id=hit(...now);if(id!==hovered){hovered=id;invalidate()}
      cv.style.cursor=id===null?'grab':'pointer';return;
    }
    const oldPair=pointers.size===2?pair():null;
    pointers.set(e.pointerId,now);
    if(oldPair){
      stopCamera();
      const next=pair(),pose=zoomedPose(currentCamera(),next.span/oldPair.span,oldPair.x,oldPair.y);
      zoom=pose.scale;ox=pose.x+next.x-oldPair.x;oy=pose.y+next.y-oldPair.y;dragged=20;
    }else{
      const dx=now[0]-old[0],dy=now[1]-old[1];
      dragged+=Math.hypot(dx,dy);
      if(dragged>3){
        if(!e.shiftKey){
          holdOrientation();
          poses[mode].yaw+=dx*.006;poses[mode].pitch=clamp(poses[mode].pitch-dy*.006,-1.43,1.43);
        }else{
          stopCamera();ox+=dx;oy+=dy;
        }
      }
    }
    hovered=null;paintNow();
  };
  cv.onpointerup=e=>{
    pointers.delete(e.pointerId);
    if(dragged<5){const target=hit(...mousePosition(e));if(target===null)closePanel();else focusNode(target)}
  };
  cv.onpointercancel=e=>{pointers.delete(e.pointerId);dragged=20};
  cv.onpointerleave=()=>{if(!pointers.size){hovered=null;invalidate()}};

  const visibilityChanged=()=>{
    lastFrame=null;
    if(document.hidden){win.cancelAnimationFrame(frame);frame=0}
    else {paintNow();invalidate()}
  };
  document.addEventListener('visibilitychange',visibilityChanged);
  const tracker=new win.ResizeObserver(resize);
  tracker.observe(scope);
  tracker.observe(cv);
  let intersection=null;
  if (win.IntersectionObserver) {
    intersection=new win.IntersectionObserver(records=>{
      visible=records.some(item=>item.isIntersecting);
      if (!visible) {win.cancelAnimationFrame(frame);frame=0}
      else {lastFrame=null;resize();paintNow();invalidate()}
    });
    intersection.observe(scope);
  }
  function destroy(){
    if(destroyed)return;
    destroyed=true;
    cameraTween=null;layoutTween=null;orientationTween=null;
    win.cancelAnimationFrame(frame);
    frame=0;
    tracker.disconnect();
    intersection?.disconnect();
    mediaReduce.removeEventListener?.('change',motionPreferenceChanged);
    document.removeEventListener('visibilitychange',visibilityChanged);
    scope.remove();
  }
  try {
    updateModel(model);
    resize();
    paintNow();
    invalidate();
  } catch(error) {
    destroy();
    throw error;
  }
  return {
    update: updateModel,
    fit: home,
    getMode(){return mode},
    setMode,
    focusSearch() { search.focus(); search.select(); },
    destroy
  };
}

module.exports = {mountAtlas};
