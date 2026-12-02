'use strict';

// Angles and distances in the emissions textures use the shadow radius as
// their unit. The disk is projected strip by strip through the same yaw and
// pitch convention as the surrounding orbits (+z points toward the observer).
const extent=4.18, tau=Math.PI*2, cachedArt=new WeakMap();
const normal=[.095,-.979,.181];
const norm=Math.hypot(...normal);
for(let i=0;i<3;i++)normal[i]/=norm;
const baseline=Math.hypot(normal[0],normal[1]);
const diskU=[-normal[1]/baseline,normal[0]/baseline,0];
const diskV=[-normal[2]*diskU[1],normal[2]*diskU[0],baseline];
const shadowRadiusRatio=1/(2*extent);
function blackHoleCoreRadius(width){return Math.max(0,width)*shadowRadiusRatio;}
function clamp(x,a,b){return Math.min(b,Math.max(a,x));}
function smooth(a,b,x){const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);}
const gaussian=x=>Math.exp(-x*x);

function turbulence() {
  const grid=new Float32Array(64*64);let seed=0xa39170b1;
  for(let i=0;i<grid.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;grid[i]=seed/4294967296;
  }
  return (u,v)=>{
    const i=Math.floor(u),j=Math.floor(v);let x=u-i,y=v-j;
    x*=x*(3-2*x);y*=y*(3-2*y);
    const a=grid[(j&63)*64+(i&63)],b=grid[(j&63)*64+((i+1)&63)];
    const c=grid[((j+1)&63)*64+(i&63)],d=grid[((j+1)&63)*64+((i+1)&63)];
    return a+(b-a)*x+(c-a+(d-c-b+a)*x)*y;
  };
}
function makeSurface(document,size) {
  const surface=document.createElement('canvas');surface.width=surface.height=size;
  return surface;
}
// Convert emitted radiance to straight-alpha display colour. A completely
// opaque event-horizon pixel can have almost no emitted light.
function emission(pixels,index,red,green,blue,shadow=0) {
  const r=1-Math.exp(-Math.max(0,red)),g=1-Math.exp(-Math.max(0,green)),b=1-Math.exp(-Math.max(0,blue));
  const alpha=Math.max(r,g,b,shadow);
  if(alpha<1/255)return;
  pixels[index]=Math.round(255*r/alpha);pixels[index+1]=Math.round(255*g/alpha);
  pixels[index+2]=Math.round(255*b/alpha);pixels[index+3]=Math.round(255*alpha);
}
function accretionMap(document,noise) {
  const size=520,surface=makeSurface(document,size),ctx=surface.getContext('2d');
  const image=ctx.createImageData(size,size), data=image.data, step=2*extent/size;
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=(i+.5-size/2)*step,y=(j+.5-size/2)*step,r=Math.hypot(x,y);
    if(r<1.12||r>extent)continue;
    const cos=x/r,sin=y/r,theta=Math.atan2(y,x);
    const broad=noise(2.8*r+cos*1.4,5.3*sin+11), fine=noise(r*6.8+1.7*cos,5.6*sin+2.2*cos+23);
    const warp=.16*(broad-.5)+.058*(fine-.5)+.035*Math.sin(3*theta-1.1*r);
    const k=r+warp;
    const plume=noise(4.5*k+1.9*cos,3.2*sin+1.5*r+7);
    const threads=(.5+.5*Math.sin(48*k-3*theta+3*broad))**4;
    const fineThreads=(.5+.5*Math.cos(88*k-4*theta-2*plume))**6;
    const lanes=.23+.62*(.5+.5*Math.sin(20.2*k-2*theta+2.4*fine))**2;
    const inner=smooth(1.12,1.29,r), outer=1-smooth(2.35,extent,r);
    const weight=inner*outer*Math.exp(-.56*(r-1.26));
    const knots=noise(8*k+6*cos-2*sin,11*sin+2*cos+17);
    const broken=.26+1.12*plume+.28*knots;
    const structure=(.17+.64*threads+.28*fineThreads+.34*lanes)*broken*(.72+.46*broad);
    const gold=.75+.45*(.5+.5*Math.cos(theta+.34*r));
    const violet=smooth(.33,.96,cos*.51+.5)*(.43+.67*smooth(1.56,3.25,r)) + .13*(.5+.5*Math.sin(theta*2+.2));
    const incandescent=weight*(2.75*structure*gold+.68*gaussian((r-1.34)/.14));
    const cool=weight*(.30+.85*fineThreads+.26*lanes)*violet;
    const haze=.13*weight*(.55+plume);
    emission(data,(j*size+i)*4,
      incandescent*(1.18-.61*violet)+.49*cool+haze,
      incandescent*(.65-.18*violet)+.90*cool+.57*haze,
      incandescent*(.32+.30*violet)+1.99*cool+.78*haze);
  }
  ctx.putImageData(image,0,0);return surface;
}
const glowExtent=1.78, coreExtent=1.31;
function centralMap(document,noise,arcs) {
  const size=arcs?256:222,bounds=arcs?glowExtent:coreExtent;
  const surface=makeSurface(document,size),ctx=surface.getContext('2d'),image=ctx.createImageData(size,size);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=(i+.5-size/2)*2*bounds/size, y=(j+.5-size/2)*2*bounds/size;
    const r=Math.hypot(x,y);if(r>bounds)continue;
    const theta=Math.atan2(y,x),c=Math.cos(theta),s=Math.sin(theta), cap=Math.max(0,-s);
    let red=0,green=0,blue=0,shadow=0;
    if(!arcs){
      shadow=1-smooth(.981,1.006,r);
      const side=.88+.32*(1-c)*.5;
      const photon=side*(1.42*gaussian((r-1.016)/.021)+.72*gaussian((r-1.049)/.011));
      const scatter=.20*gaussian((r-1.041)/.109);
      const cool=.42+.58*(.5+.5*c);
      red=photon*1.38+scatter*.97;green=photon*(.89+.11*cool)+scatter*.52;
      blue=photon*(.49+.39*cool)+scatter*(.62+.30*cool);
      const floor=shadow*(.0015+.007*clamp(r*r,0,1))*(.3+.7*smooth(-.7,1,y));
      red+=floor*.26;green+=floor*.45;blue+=floor;
    }else{
      if(r<1.017)continue;
      const n=noise(8.4*c+17,9.2*s+21);
      const rise=Math.pow(cap,.72);
      const arc=1.077+.29*rise+.021*n;
      const second=1.062+.145*rise+.009*n;
      const outer=1.111+.40*rise+.025*n;
      const lace=.76+.36*(.5+.5*Math.sin(126*r+5.1*n+3*Math.cos(3*theta)))**2;
      const bright=lace*(.64+.72*(1-c)*.5);
      const main=(.14+.98*rise)*bright*gaussian((r-arc)/(.020+.043*rise));
      const stripes=rise*bright*(.67*gaussian((r-second)/(.014+.015*rise))+
        .54*gaussian((r-outer)/(.019+.028*rise)));
      const haze=.20*rise*gaussian((r-arc)/(.095+.074*rise));
      red=1.8*main+stripes+haze;green=.97*main+.67*stripes+.58*haze;
      blue=(.51+.45*(.5+.5*c))*main+(.43+.55*(.5+.5*c))*stripes+.82*haze;
    }
    emission(image.data,(j*size+i)*4,red,green,blue,shadow);
  }
  ctx.putImageData(image,0,0);return surface;
}
function artwork(document) {
  let art=cachedArt.get(document);
  if(art)return art;
  const noise=turbulence(),disk=accretionMap(document,noise);
  art={disk,rotated:makeSurface(document,disk.width),core:centralMap(document,noise,false),
    arcs:centralMap(document,noise,true),stage:makeSurface(document,568),phase:NaN,stageKey:''};
  cachedArt.set(document,art);return art;
}
function rotateDisk(art,phase) {
  // Quantisation is below a displayed pixel at the map's normal zoom.
  const step=Math.round(phase*180/Math.PI);
  if(art.phase===step)return art.rotated;
  art.phase=step;
  const c=art.rotated.getContext('2d'),s=art.disk.width;
  c.save();c.clearRect(0,0,s,s);c.translate(s/2,s/2);c.rotate(step*Math.PI/180);
  c.drawImage(art.disk,-s/2,-s/2);c.restore();return art.rotated;
}
function cameraVector(vector,cy,sy,cp,sp) {
  const forward=-vector[0]*sy+vector[2]*cy;
  return [vector[0]*cy+vector[2]*sy,vector[1]*cp-forward*sp,vector[1]*sp+forward*cp];
}
// Project into a normalized disk-plane atlas before tilting the result on
// screen. Integral strip boundaries avoid hairline seams under rotation.
const stageExtent=1.2;
function projectedDisk(art,phase,forward) {
  const source=rotateDisk(art,phase), foreshortening=Math.round(forward*45)/45;
  const key=art.phase+'/'+foreshortening;
  if(key===art.stageKey)return art.stage;
  const stage=art.stage,c=stage.getContext('2d'),size=stage.width,m=size/2;
  const radius=m/stageExtent, k=.16*foreshortening;
  c.clearRect(0,0,size,size);
  const inverse=y=>{const projected=(y-m)/radius;return projected/(1+k*projected);};
  const min=Math.max(0,Math.ceil(m-radius/(1+k))),max=Math.min(size,Math.floor(m+radius/(1-k)));
  for(let y=min;y<max;y+=5) {
    const end=Math.min(y+5,max);
    const startUV=inverse(y),endUV=inverse(end),stretch=1/(1-k*(startUV+endUV)/2);
    c.drawImage(source,0,(startUV+1)*source.height/2,source.width,(endUV-startUV)*source.height/2,
      m-radius*stretch,y,2*radius*stretch,end-y);
  }
  art.stageKey=key;return stage;
}
function diskHalf(ctx,texture,radius,opening,front) {
  const size=texture.width,half=size/2;
  const flatten=Math.max(.019,Math.abs(opening)), wide=radius*stageExtent;
  ctx.save();
  if(opening<0)ctx.scale(1,-1);
  ctx.drawImage(texture,0,front?half:0,size,half,-wide,front?0:-wide*flatten,2*wide,wide*flatten);
  ctx.restore();
}
function drawBlackHole3D(ctx,{document,x,y,width,yaw=0,pitch=0,clock=0,alpha=1}) {
  if(!(width>0&&alpha>0))return;
  const art=artwork(document),cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const n=cameraVector(normal,cy,sy,cp,sp),u=cameraVector(diskU,cy,sy,cp,sp),v=cameraVector(diskV,cy,sy,cp,sp);
  const forward=Math.hypot(n[0],n[1]), angle=forward>.0001?Math.atan2(n[0],-n[1]):Math.atan2(u[1],u[0]);
  const ax=Math.cos(angle),ay=Math.sin(angle);
  const phase=-Math.atan2(ax*v[0]+ay*v[1],ax*u[0]+ay*u[1])+clock*.035;
  const texture=projectedDisk(art,phase,forward),r=blackHoleCoreRadius(width),diskRadius=width/2;
  ctx.save();ctx.globalAlpha*=clamp(alpha,0,1);ctx.translate(x,y);ctx.rotate(angle);
  diskHalf(ctx,texture,diskRadius,n[2],false);
  ctx.drawImage(art.core,-coreExtent*r,-coreExtent*r,2*coreExtent*r,2*coreExtent*r);
  ctx.save();
  if(n[2]<0)ctx.scale(1,-1);
  ctx.globalAlpha*=Math.pow(forward,1.9);
  const lensScale=glowExtent*r*(1-.08*Math.abs(n[2]));
  ctx.drawImage(art.arcs,-lensScale,-lensScale,2*lensScale,2*lensScale);
  ctx.restore();
  diskHalf(ctx,texture,diskRadius,n[2],true);
  ctx.restore();
}
module.exports={drawBlackHole3D,blackHoleCoreRadius};
