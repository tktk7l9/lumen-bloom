// Procedural surfaces, evaluated once per texel on the GPU (see bake.ts).
// Each body receives `vec2 uv` and returns a vec4; what the channels mean
// is noted per surface. No image files are involved.

/** Tone and relief of a petal: R tone, G relief. uv.x across, uv.y from base to tip. */
export const PETAL = /* glsl */ `
  float v=uv.x*2.-1.,t=uv.y;
  float wob=(noise2(vec2(v*3.,t*4.))-.5)*.10;
  // Veins leave the base in a fan and run almost parallel to the tip.
  float fan=(v+wob*.5)*mix(3.2,5.5,t);
  float ridge=pow(abs(fract(fan)-.5)*2.,1.4);
  float fine=noise2(vec2(v*42.+wob*8.,t*5.));
  float cell=noise2(vec2(v*150.,t*70.));
  float mottle=fbm(vec2(v*2.5+4.,t*5.));
  float tone=1.-.10*(1.-ridge)*(1.-.5*t)-.07*(fine-.5)+.05*(cell-.5)+.12*(mottle-.5);
  tone*=.93+.07*smoothstep(0.,.3,t);
  return vec4(tone*.8,.36*ridge+.20*fine+.05*cell,0.,1.);`;

/** A net-veined leaf: R tone, G veins, B relief. */
export const LEAF = /* glsl */ `
  float v=uv.x*2.-1.,t=uv.y,av=abs(v);
  float midrib=smoothstep(.055*(1.-.75*t),.0,av);
  float w=noise2(vec2(v*4.+9.,t*6.))-.5;
  float s=(t-.62*pow(av,.85)*.55+w*.03)*7.5;
  float fs=abs(fract(s)-.5);
  float side=smoothstep(.085,.0,fs)*smoothstep(1.02,.75,av)*step(.02,t);
  vec3 cells=voronoi(vec2(v*14.,t*20.)+w*2.);float net=smoothstep(.10,.0,cells.y-cells.x);
  vec3 small=voronoi(vec2(v*46.,t*66.));float net2=smoothstep(.14,.0,small.y-small.x);
  float mottle=fbm(vec2(v*3.,t*5.));
  float vein=clamp(max(midrib,.75*side)+.30*net+.12*net2,0.,1.);
  float relief=.5+.12*cells.z+.10*small.z-.18*net-.10*net2-.35*side-.45*midrib+.18*smoothstep(.0,.5,fs);
  return vec4((.72+.5*mottle)*(.94+.10*small.z)*.7,vein,relief,1.);`;

/** Brushed white paint on wood: R tone, G relief. */
export const PAINT = /* glsl */ `
  vec2 p=uv*3.;
  float a=fbm(p*3.),b=fbm(p*vec2(9.,5.)+a*2.5);
  float brush=noise2(vec2(p.x*6.,p.y*420.))*.6+noise2(vec2(p.x*14.,p.y*1100.))*.4;
  float fleck=smoothstep(.80,.95,noise2(p*95.))*smoothstep(.45,.7,b);
  return vec4((.95+.07*(a-.5)+.05*(b-.5)-.03*(brush-.5)-.05*fleck)*.9,.35*b+.35*brush+.2*noise2(uv*900.)-.3*fleck,0.,1.);`;

/** Side lengths in metres of the piece of oak that is baked. */
export const OAK_SIZE = [1.5, 1.2] as const;

/** Oak planks for the table: RGB display-encoded color, A relief. uv.x runs along the grain. */
export const OAK = /* glsl */ `
  vec2 p=uv*vec2(${OAK_SIZE[0].toFixed(2)},${OAK_SIZE[1].toFixed(2)})+vec2(.55,.62);float bw=.30;float bi=floor(p.y/bw),by=fract(p.y/bw);
  float r1=hash11(bi+3.7),r4=hash11(bi*7.1+2.3),r5=hash11(bi*3.3+9.1);
  float jx=p.x+r1*9.;
  float ac=(by-.5+(r4-.5)*1.1)*bw;
  float dep=.018+.05*r5+.020*(fbm(vec2(jx*.9,bi*3.))-.5)*2.;
  ac+=.010*(noise2(vec2(jx*1.7,bi))-.5)*2.+.0025*(noise2(vec2(jx*9.,by*4.))-.5);
  // Growth rings of a trunk, cut lengthwise.
  float d=sqrt(ac*ac+dep*dep*1.4);
  float ring=d/(.0034+.0022*noise2(vec2(d*160.,bi*3.)))+1.3*noise2(vec2(jx*2.2,ac*45.))+.35*noise2(vec2(jx*11.,ac*160.));
  float rf=fract(ring),rid=floor(ring);
  float late=smoothstep(.25,.93,rf)*(1.-smoothstep(.955,1.,rf))*(.55+.45*hash11(rid+bi*13.));
  float fib=noise2(vec2(jx*14.,p.y*1500.)),fib2=noise2(vec2(jx*40.+5.,p.y*3600.)),fib3=noise2(vec2(jx*3.5,p.y*420.));
  float pore=smoothstep(.70,.86,noise2(vec2(jx*70.,p.y*1900.)))*(1.-smoothstep(.1,.55,rf));
  vec3 base=mix(vec3(.700,.560,.410),vec3(.610,.465,.325),r4);
  vec3 c=mix(base,base*vec3(.68,.59,.50),late*.48);
  c*=(.92+.16*fib3)*(.95+.10*fib)*(.98+.05*fib2)*(1.-.42*pore);
  c*=.92+.16*fbm(vec2(jx*2.,p.y*14.));
  float gap=smoothstep(.0,.0005/bw,by)*smoothstep(1.,1.-.0005/bw,by);
  float bevel=smoothstep(.0,.0016/bw,by)*smoothstep(1.,1.-.0016/bw,by);
  c*=mix(.22,1.,gap)*mix(.86,1.,bevel);
  float h=.62*bevel*gap+.12*(1.-late)+.10*fib+.04*fib2-.22*pore+.06*noise2(vec2(jx*3.,p.y*20.));
  return vec4(c,h);`;

/** Plain-woven linen: R tone, G relief. */
export const LINEN = /* glsl */ `
  vec2 q=uv*vec2(520.,1000.);
  float warp=pow(abs(sin(q.x*3.14159)),.6)*(.75+.4*noise2(vec2(floor(q.x)*3.1,q.y*.05)));
  float weft=pow(abs(sin(q.y*3.14159)),.6)*(.75+.4*noise2(vec2(q.x*.05,floor(q.y)*3.7)));
  float over=mod(floor(q.x)+floor(q.y),2.);
  float w=mix(max(warp,weft*.8),max(weft,warp*.8),over);
  float slub=noise2(vec2(q.x*.12,q.y*.02))*noise2(vec2(q.x*.02,q.y*.12));
  return vec4((.80+.20*w)*(.95+.16*slub)*.9,w,0.,1.);`;

/**
 * Raindrops that sit still on the glass: RG slope of the water surface
 * (0.5 = flat), B coverage. One tile is 0.62 m square and repeats.
 */
export const DROPS = /* glsl */ `
  vec3 o=vec3(0.);
  for(int L=0;L<3;L++){
    float n=L==0?36.:L==1?74.:156.;
    float dens=L==0?.34:L==1?.46:.50;
    float hang=L==0?1.:L==1?.6:.2;
    vec2 g=uv*n;vec2 ig=floor(g);
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
      vec2 c=mod(ig+vec2(x,y),n);float sd=float(L)*20.+1.;
      if(hash21(c+sd)>dens||o.z>.5)continue;
      vec2 j=hash22(c+sd*1.7);
      float R=.15+.42*hash21(c+sd+5.)*hash21(c+sd+8.);
      vec2 d=g-(ig+vec2(x,y)+.15+.7*j);
      // Heavy drops hang: wide at the bottom, drawn out at the top.
      d.y*=mix(1.,.74,hang);d.x*=1.+.18*d.y/R*hang;
      float wobble=1.+.16*(noise2(vec2(atan(d.x,d.y)*1.6+3.,hash21(c+3.)*90.))-.5)*2.;
      float q=length(d)/(R*wobble);
      if(q<1.)o=vec3(d/(R*wobble),1.);
    }
  }
  return vec4(o.xy*.5+.5,o.z,1.);`;
