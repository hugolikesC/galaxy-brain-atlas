'use strict';

// All landmarks are guide coordinates in a left lateral view. Only actual
// vault records receive a sampled position. None of these curves are drawn.
const width=1200, height=860;
const perimeter=[
  [72,418],[77,355],[106,262],[160,186],[200,153],[272,112],[339,90],[421,67],
  [503,62],[577,55],[668,63],[760,75],[848,98],[927,137],[997,176],[1064,235],
  [1111,298],[1130,369],[1122,434],[1091,491],[1053,522],
  [1082,549],[1090,594],[1074,638],[1038,682],[973,714],[910,731],[855,731],[779,705],
  [802,753],[838,796],[842,815],[820,825],[785,826],[755,818],[711,782],[677,743],
  [656,713],[625,686],[617,651],[554,667],[479,676],[412,678],[365,666],[334,651],
  [303,623],[291,592],[298,555],[318,530],[266,531],[219,529],[162,521],[108,489],[82,455]
];
const cerebellarBorder=[[1053,522],[1012,535],[960,546],[914,546],[861,559],[812,584],[767,604],[719,622]];
const stemBorder=[[714,625],[729,654],[749,680],[779,705]];

// The lateral and central sulci and shorter regional grooves make the upper
// hemisphere legible. The folia in the posterior lobe are finer, flatter arcs.
const corticalFolds=[
  [[305,546],[343,504],[384,477],[430,466],[462,452],[495,420],[537,411],[580,383],[638,375],[683,349],[722,333],[764,308]],
  [[589,70],[571,117],[592,151],[581,181],[555,205],[554,236],[529,263],[537,289],[514,315],[528,345],[514,380]],
  [[239,145],[258,157],[291,151],[306,135],[338,127],[359,135],[379,124],[410,112]],
  [[156,233],[196,227],[222,207],[253,195],[277,204],[304,198],[326,178],[350,190],[383,174],[401,150]],
  [[112,318],[139,318],[166,292],[193,290],[211,302],[231,290],[221,272],[237,253],[257,252],[260,269],[281,271],[298,249],[303,230],[330,217],[352,234],[376,231],[389,216]],
  [[91,386],[128,377],[150,352],[176,342],[195,348],[219,333],[248,335],[264,315],[300,309],[327,324],[354,307]],
  [[113,455],[143,447],[152,422],[164,405],[186,403],[204,419],[203,434],[225,438],[250,410],[245,392],[256,370],[279,362],[296,372],[313,368]],
  [[192,501],[228,479],[257,480],[282,461],[300,431],[330,436],[356,412],[368,375],[405,358]],
  [[414,105],[423,142],[401,167],[410,194],[391,219],[410,243],[406,269],[426,280],[416,315],[430,338]],
  [[486,84],[468,114],[474,151],[457,174],[464,206],[444,229],[449,255],[473,276],[461,306],[469,333],[447,365]],
  [[652,81],[631,114],[645,144],[631,174],[602,188],[610,215],[586,242],[597,265],[577,296],[590,319],[572,349]],
  [[705,97],[688,111],[682,137],[701,153],[710,176],[695,189],[680,185],[659,199],[663,219],[682,226],[674,243],[653,249],[645,266],[622,277]],
  [[794,107],[764,142],[770,169],[746,192],[753,215],[731,241],[706,246],[690,270],[654,288],[641,322]],
  [[875,150],[845,166],[834,195],[810,212],[813,242],[784,260],[767,285]],
  [[991,203],[973,229],[947,237],[925,223],[908,239],[916,260],[895,269],[876,257],[854,259],[845,279],[861,294],[850,309],[824,302],[800,322]],
  [[1044,278],[1017,281],[993,311],[970,316],[950,298],[933,310],[938,328],[958,342],[947,361],[928,357],[906,335],[888,349],[898,370],[877,383],[852,377]],
  [[1095,359],[1060,350],[1032,374],[996,362],[975,386],[948,392],[923,417],[892,423]],
  [[1081,435],[1054,423],[1033,436],[1020,453],[998,449],[985,434],[963,444],[961,470],[942,485],[921,473],[900,475],[890,494],[867,500],[843,485]],
  [[325,587],[353,556],[389,540],[410,515],[455,512],[485,483],[517,480],[541,455],[579,448],[607,421],[648,412],[681,383]],
  [[349,634],[383,609],[419,606],[453,585],[491,578],[521,556],[557,558],[582,532],[617,525],[648,505],[688,505],[719,477],[752,478],[790,453]],
  [[425,651],[458,626],[491,634],[530,612],[567,611],[608,584],[646,581],[673,560],[710,562],[745,534],[779,528],[812,511]],
  [[667,433],[693,430],[710,411],[716,392],[735,381],[752,394],[750,413],[769,421],[789,403],[783,385],[789,365],[806,358],[820,368],[841,348]]
];
const folia=[
  [[751,634],[792,640],[838,636],[905,611],[968,587],[1042,548]],
  [[749,655],[804,663],[863,652],[924,634],[996,602],[1067,563]],
  [[774,680],[829,688],[893,672],[957,651],[1028,616],[1072,588]],
  [[808,702],[863,710],[920,691],[992,666],[1044,639]]
];
const stemFold=[[648,652],[651,677],[674,704],[694,739],[728,777],[770,810]];
const sparseLandmarks=[
  [83,421],[171,184],[370,86],[565,55],[811,87],[1006,186],[1123,363],[1053,522],
  [1054,666],[858,732],[779,705],[827,817],[755,812],[620,651],[406,674],[302,607],[318,529],[164,518],
  [488,429],[765,312],[589,192],[895,615],[754,580],[234,320],[961,409],[438,269],
  [694,741],[698,128],[393,506],[587,553],[840,240],[759,428]
];

// Sample cubic interpolating splines by arc length, including the closing
// section of the exterior line. Uniform intervals keep the contour readable.
function sampleRail(points, closed=false, wave=0) {
  const samples=[], distances=[];
  const at=i=>closed?points[(i+points.length)%points.length]:points[Math.min(points.length-1,Math.max(0,i))];
  let length=0;
  for(let i=0;i<(closed?points.length:points.length-1);i++){
    const a=at(i-1),b=at(i),c=at(i+1),d=at(i+2);
    const steps=Math.max(4,Math.ceil(Math.hypot(c[0]-b[0],c[1]-b[1])/4));
    for(let j=0;j<steps;j++) {
      const t=j/steps, t2=t*t, t3=t2*t;
      const p=b.map((v,k)=>.5*((2*v)+(-a[k]+c[k])*t+(2*a[k]-5*v+4*c[k]-d[k])*t2+(-a[k]+3*v-3*c[k]+d[k])*t3));
      if(samples.length)length+=Math.hypot(p[0]-samples[samples.length-1][0],p[1]-samples[samples.length-1][1]);
      samples.push(p);distances.push(length);
    }
  }
  const end=closed?points[0]:points[points.length-1], last=samples[samples.length-1];
  length+=Math.hypot(last[0]-end[0],last[1]-end[1]); samples.push(end);distances.push(length);
  return {length,point(t){
    const target=Math.min(1,Math.max(0,t))*length;
    let lo=0,hi=distances.length-1;
    while(lo+1<hi){const mid=(lo+hi)>>1;if(distances[mid]<target)lo=mid;else hi=mid;}
    const dx=samples[hi][0]-samples[lo][0], dy=samples[hi][1]-samples[lo][1], lengthStep=distances[hi]-distances[lo]||1;
    const f=(target-distances[lo])/lengthStep;
    const bend=wave*Math.sin(Math.PI*t)*Math.sin(target/19 + .8*Math.sin(target/45+wave));
    return [samples[lo][0]+f*dx-bend*dy/lengthStep,samples[lo][1]+f*dy+bend*dx/lengthStep];
  }};
}
const outlines=[sampleRail(perimeter,true),sampleRail(cerebellarBorder),sampleRail(stemBorder)];
const gyri=corticalFolds.map((p,i)=>sampleRail(p,false,i<2?3:6+(i%5))), lower=folia.map(p=>sampleRail(p)), stem=sampleRail(stemFold);

// Largest-remainder apportionment gives each note one position, even when
// the vault has few notes, disproportionate branches or empty branches.
function allocate(total,weights) {
  const sum=weights.reduce((a,b)=>a+b,0);
  const exact=weights.map(w=>sum?total*w/sum:0), result=exact.map(Math.floor);
  const order=exact.map((v,i)=>[v-result[i],i]).sort((a,b)=>b[0]-a[0]||a[1]-b[1]);
  const remainder=total-result.reduce((a,b)=>a+b,0);
  for(let i=0;i<remainder;i++)result[order[i][1]]++;
  return result;
}
const boundary=Array.from({length:240},(_,i)=>outlines[0].point(i/240));
function inside(x,y) {
  let hit=false;
  for(let i=0,j=boundary.length-1;i<boundary.length;j=i++) {
    const a=boundary[i], b=boundary[j];
    if((a[1]>y)!==(b[1]>y) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])hit=!hit;
  }
  return hit;
}
function randomSequence() {
  let seed=0x64859f2e;
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}

// Each seed represents a neighbourhood rather than an extra visible node.
// Unequal local populations and a mix of compact and spread-out clusters
// leave dark gaps through an otherwise dense, tangled network.
const neighbourhoods=[
  [156,403,53,29],[209,300,76,35],[274,188,57,30],[287,417,61,42],[347,300,64,31],
  [403,133,60,28],[454,218,46,32],[454,356,63,35],[537,145,62,30],
  [580,267,80,40],[641,374,50,37],[691,193,62,29],[755,111,56,24],
  [795,267,67,39],[854,197,67,35],[928,321,64,42],[1000,263,70,34],
  [1042,405,62,35],[930,461,79,34],[826,435,62,43],[682,486,68,35],
  [555,511,64,30],[370,553,64,33],[484,613,54,35],[646,578,67,26],
  [858,632,62,31],[999,604,54,25],[714,710,33,19]
];
const nerveBranches=[
  stem,
  sampleRail([[650,657],[665,683],[691,700],[709,723],[727,757],[755,779]]),
  sampleRail([[689,711],[713,726],[735,751],[771,771],[805,800]]),
  sampleRail([[731,750],[736,772],[752,792],[780,812]])
].map((rail,i)=>({rail,weight:i===0?2.1:1}));
function railPoint(rail,t,offset) {
  const center=rail.point(t),a=rail.point(t-.001),b=rail.point(t+.001);
  const dx=b[0]-a[0],dy=b[1]-a[1],distance=Math.hypot(dx,dy)||1;
  return [center[0]-dy*offset/distance,center[1]+dx*offset/distance];
}
function cloud(total) {
  if(total<=sparseLandmarks.length){
    if(total>=18)return sparseLandmarks.slice(0,total).map((p,i)=>[...p,i<18]);
    return Array.from({length:total},(_,i)=>[...sparseLandmarks[Math.floor(i*18/total)],true]);
  }
  const random=randomSequence(), result=[], buckets=new Map();
  const cell=12*Math.sqrt(593/Math.max(120,total));
  const key=(x,y)=>x+'/'+y;
  function separation(p) {
    const x=Math.floor(p[0]/cell),y=Math.floor(p[1]/cell);
    let nearest=Math.hypot(p[0]-width/2,p[1]-height/2);
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++) {
      for(const q of buckets.get(key(x+dx,y+dy))||[])nearest=Math.min(nearest,Math.hypot(q[0]-p[0],q[1]-p[1]));
    }
    return nearest;
  }
  function put(generate,fallback,rim=false) {
    let best, distance=0;
    for(let attempt=0;attempt<20;attempt++) {
      const p=generate();
      if(!inside(p[0],p[1]))continue;
      const score=separation(p);
      if(score>distance){best=p;distance=score;}
      if(score>=cell*.73)break;
    }
    if(!best)best=fallback();
    const k=key(Math.floor(best[0]/cell),Math.floor(best[1]/cell));
    if(!buckets.has(k))buckets.set(k,[]);
    buckets.get(k).push(best);result.push([best[0],best[1],rim]);
  }
  const rimShare=.205+.43*Math.max(0,1-total/180);
  const [rim,border,foldBudget,foliaBudget,nerveBudget,clusterBudget]=allocate(total,
    [rimShare,.043,.215,.056,.027,1-rimShare-.043-.215-.056-.027]);
  function sprinkle(rail,count,scatter,rim=false) {
    for(let i=0;i<count;i++) {
      const nominal=(i+.5)/count;
      put(()=>{
        const t=nominal+(random()-.5)*.85/count;
        const offset=rim?1.2+3.6*random():(random()-.5)*2*scatter;
        return railPoint(rail,t,offset);
      },()=>rail.point(nominal),rim);
    }
  }
  sprinkle(outlines[0],rim,0,true);
  const borders=allocate(border,[outlines[1].length,outlines[2].length]);
  sprinkle(outlines[1],borders[0],7);sprinkle(outlines[2],borders[1],4);
  const foldCounts=allocate(foldBudget,gyri.map((r,i)=>r.length*(i<2?1.8:.55+.8*random())));
  gyri.forEach((rail,i)=>sprinkle(rail,foldCounts[i],i<2?6:11));
  const foliaCounts=allocate(foliaBudget,lower.map(r=>r.length*(.7+.5*random())));
  lower.forEach((rail,i)=>sprinkle(rail,foliaCounts[i],6));
  const nerveCounts=allocate(nerveBudget,nerveBranches.map(item=>item.weight));
  nerveBranches.forEach(({rail},i)=>sprinkle(rail,nerveCounts[i],3.8));
  const portions=allocate(clusterBudget,neighbourhoods.map((p,i)=>
    (.53+random()*1.3)*(i>=25?.67:1)*Math.sqrt(p[2]*p[3])));
  neighbourhoods.forEach(([cx,cy,major,minor],i)=>{
    const theta=(random()-.5)*Math.PI,cos=Math.cos(theta),sin=Math.sin(theta);
    for(let j=0;j<portions[i];j++){
      put(()=>{
        const angle=random()*Math.PI*2;
        const radius=(.18+1.1*random()**.85)*(random()<.19?1.4:1);
        const a=radius*Math.cos(angle)*major,b=radius*Math.sin(angle)*minor;
        return [cx+a*cos-b*sin,cy+a*sin+b*cos];
      },()=>[cx,cy]);
    }
  });
  return result;
}

// Vertical sections of three anatomical outlines retain the established
// side silhouette. Each cerebral or cerebellar section has two rounded lobes.
// The lower brainstem crosses the midline and narrows towards its termination.
const cerebrumOutline=[
  ...perimeter.slice(0,21),...cerebellarBorder.slice(1),[669,640],[617,651],
  ...perimeter.slice(40)
];
const rearOutline=[...perimeter.slice(20,29),...stemBorder.slice(0,-1).reverse(),...cerebellarBorder.slice(1).reverse()];
const lowerOutline=[[617,651],[657,644],...stemBorder,...perimeter.slice(29,39)];

function volumeProfile(contour,type) {
  const rail=sampleRail(contour,true), vertices=Array.from({length:250},(_,i)=>rail.point(i/250));
  const min=Math.min(...vertices.map(p=>p[0]))+.12,max=Math.max(...vertices.map(p=>p[0]))-.12;
  const slices=Array.from({length:Math.ceil((max-min)/5)+1},(_,i)=>{
    const x=min+(max-min)*i/Math.ceil((max-min)/5);
    let top=Infinity,bottom=-Infinity;
    for(let a=0,b=vertices.length-1;a<vertices.length;b=a++) {
      const p=vertices[a],q=vertices[b];
      if((p[0]<=x)===(q[0]<=x))continue;
      const y=p[1]+(q[1]-p[1])*(x-p[0])/(q[0]-p[0]);
      top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    return {top,bottom};
  });
  function sample(x) {
    const f=Math.min(1,Math.max(0,(x-min)/(max-min)));
    const grid=f*(slices.length-1), i=Math.min(slices.length-2,Math.floor(grid)), t=grid-i;
    const top=slices[i].top*(1-t)+slices[i+1].top*t, bottom=slices[i].bottom*(1-t)+slices[i+1].bottom*t;
    const dome=Math.pow(4*f*(1-f),type==='stem'?.43:.55);
    const widthZ=(type==='cortex'?.605:type==='cerebellum'?.37:.115)*dome;
    const offset=type==='stem' ? .023*Math.sin(3.3*f)-.013*f : dome*(.013*Math.sin(5*f+.35)+.005*Math.sin(12*f));
    return {top,bottom,widthZ,offset};
  }
  function error(x,y,section) {
    return Math.hypot(Math.max(min-x,0,x-max),Math.max(section.top-y,0,y-section.bottom));
  }
  return {type,min,max,sample,error};
}
const volumes=[volumeProfile(cerebrumOutline,'cortex'),volumeProfile(rearOutline,'cerebellum'),volumeProfile(lowerOutline,'stem')];
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
function lobeSection(volume,section) {
  if(volume.type==='stem')return {center:section.offset,radius:section.widthZ,power:2,medialPower:2};
  const gap=Math.min(section.widthZ*.25,volume.type==='cortex'?.021:.011);
  return {center:(section.widthZ+gap)*.5,radius:(section.widthZ-gap)*.5,
    power:volume.type==='cortex'?2.6:2.2,medialPower:volume.type==='cortex'?7.3:4.9};
}
function spatialVariation(x,y,stream) {
  const v=Math.sin(x*12.9898+y*78.233+stream*37.719)*43758.5453;
  return v-Math.floor(v);
}
function noteDepth(p) {
  const [x,y]=p;
  let nearest=Infinity,part,section;
  for(const volume of volumes) {
    const slice=volume.sample(x),error=volume.error(x,y,slice);
    if(error<nearest){nearest=error;part=volume;section=slice;}
    if(error===0)break;
  }
  const yUnit=clamp((2*y-section.top-section.bottom)/Math.max(.1,section.bottom-section.top),-1,1);
  const {center,radius,power,medialPower}=lobeSection(part,section);
  const half=radius*Math.pow(Math.max(0,1-Math.pow(Math.abs(yUnit),power)),1/power);
  const a=spatialVariation(x,y,1), b=spatialVariation(x,y,2);
  const side=spatialVariation(x,y,3)<.5+.065*Math.sin(x/94+y/85)?-1:1;
  if(part.type==='stem')return center+side*half*(.24+.75*b);
  // Outer surface, medial wall and interior strata all contain real notes.
  // Low-frequency variation leaves shallow grooves along the outer surface.
  const surface=.89+.07*Math.sin(x/49+.8*Math.sin(y/52))*Math.cos(y/43);
  const layer=a<.42 ? surface*(.83+.16*b) : a<.68 ? -.79-.19*b : b*1.7-.82;
  const medial=radius*Math.pow(Math.max(0,1-Math.pow(Math.abs(yUnit),medialPower)),1/medialPower);
  return section.offset+side*(center+(layer<0?medial:half)*layer);
}
function buildClipSections() {
  const sections=[];
  for(const volume of volumes) {
    const bands=volume.type==='cortex'?15:volume.type==='cerebellum'?8:9;
    const sides=volume.type==='stem'?[1]:[-1,1];
    for(const side of sides){
      let previous;
      for(let i=0;i<=bands;i++) {
        // Cosine spacing resolves both rounded ends without excess middle rings.
        const f=(1-Math.cos(Math.PI*i/bands))*.5;
        const x=volume.min+(volume.max-volume.min)*f, section=volume.sample(x);
        const {center,radius,power,medialPower}=lobeSection(volume,section);
        const mid=(section.top+section.bottom)/2, r=(section.bottom-section.top)/2;
        const ring=Array.from({length:16},(_,j)=>{
          const t=j*Math.PI/8, c=Math.cos(t), s=Math.sin(t);
          const exponent=s<0?medialPower:power;
          const y=mid+r*Math.sign(c)*Math.pow(Math.abs(c),2/exponent);
          const z=side*(center+radius*Math.sign(s)*Math.pow(Math.abs(s),2/exponent))+(volume.type==='stem'?0:section.offset);
          return Object.freeze({x:x/(width/2)-1,y:y/(height/2)-1,z});
        });
        if(previous)sections.push(Object.freeze([...previous,...ring]));previous=ring;
      }
    }
  }
  return Object.freeze(sections);
}
const clipSolids=buildClipSections();
function brainClipSections(){return clipSolids;}

// Partition by location with exact branch capacities. Each set is a compact
// spatial region regardless of note count. In a region the point closest to
// its mean hosts the branch hub. The root stays independent at (0, 0).
const preferred=[[220,272],[590,145],[951,278],[813,455],[425,570],[418,169],[827,177],
  [1011,440],[627,303],[399,366],[185,437],[625,591],[826,617]];
function branchAnchor(i) {
  if(i<preferred.length)return preferred[i];
  const angle=(i+.5)*2.399963, radius=.4+.52*Math.sqrt(((i+1)*.61803)%1);
  return [604+437*radius*Math.cos(angle),355+227*radius*Math.sin(angle)];
}
const normalize=p=>({x:p[0]/(width/2)-1,y:p[1]/(height/2)-1,z:noteDepth(p),rim:p[2]===true});
function brainLayout(memberCounts) {
  const counts=Array.from(memberCounts,n=>Number.isFinite(n)?Math.max(0,Math.trunc(n)):0);
  const regions=counts.map((count,i)=>{const p=normalize(branchAnchor(i));return {x:p.x,y:p.y,z:p.z,points:[]};});
  const total=counts.reduce((a,b)=>a+b,0);
  if(!total)return regions;
  function partition(ids,points) {
    if(ids.length===1) {
      const index=ids[0], center=points.reduce((acc,p)=>[acc[0]+p[0]/points.length,acc[1]+p[1]/points.length],[0,0]);
      let closest=0;
      for(let j=1;j<points.length;j++)if(Math.hypot(points[j][0]-center[0],points[j][1]-center[1])<
        Math.hypot(points[closest][0]-center[0],points[closest][1]-center[1]))closest=j;
      const hub=points[closest];
      const mapped=[hub,...points.filter((_,j)=>j!==closest)].map(normalize);
      regions[index]={x:mapped[0].x,y:mapped[0].y,z:mapped[0].z,points:mapped};
      return;
    }
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const p of points){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1]);}
    const axis=x1-x0>=y1-y0?0:1;
    ids.sort((a,b)=>branchAnchor(a)[axis]-branchAnchor(b)[axis]||a-b);
    points.sort((a,b)=>a[axis]-b[axis]||a[1-axis]-b[1-axis]);
    let best=1,leftSize=counts[ids[0]],balance=Math.abs(points.length*.5-leftSize),sum=leftSize;
    for(let i=2;i<ids.length;i++){
      sum+=counts[ids[i-1]];
      if(Math.abs(points.length*.5-sum)<balance){best=i;leftSize=sum;balance=Math.abs(points.length*.5-sum);}
    }
    partition(ids.slice(0,best),points.slice(0,leftSize));partition(ids.slice(best),points.slice(leftSize));
  }
  partition(counts.map((_,i)=>i).filter(i=>counts[i]>0),cloud(total));
  return regions;
}
const clippingPath=Object.freeze(boundary.map(p=>{
  return Object.freeze({x:p[0]/(width/2)-1,y:p[1]/(height/2)-1});
}));
function brainClipOutline(){return clippingPath;}

module.exports={brainLayout,brainClipOutline,brainClipSections};
