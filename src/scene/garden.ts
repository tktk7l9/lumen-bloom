import * as THREE from "three";
import type { GardenSeason } from "../engine/window/season";
import { bakeSurface } from "./bake";
import { GARDEN_AZIMUTH, GARDEN_ELEVATION } from "./shaders/outside";

// The garden is drawn in two steps: a sharp picture of trees, shrubs and
// hills made of noise, then a lens blur over it. Bright dots (sun glints on
// leaves, street lamps at night) are drawn as blur discs right away, because
// their size and crisp rim are what makes a blurred background look like a lens.

const WIDTH = 1024;
const HEIGHT = 512;

const HEAD = /* glsl */ `
uniform vec3 uLeafDark,uLeafLight,uAccent,uGround;
uniform float uAccentShare,uCover;
/** Direction → point in the garden, so the layout does not depend on the texture's shape. */
vec2 gardenPoint(vec2 uv){
  float az=(uv.x-.5)*${GARDEN_AZIMUTH.toFixed(5)},el=(uv.y-.5)*${GARDEN_ELEVATION.toFixed(5)};
  return vec2((tan(az)*8.66-1.34)/4.5+1.,(tan(el)*8.66+2.33)/4.5);
}
float canopy(vec2 p){
  float side=.55*smoothstep(1.18,1.65,p.x)+.30*smoothstep(.42,-.25,p.x);
  return smoothstep(.50,.66,fbm(p*vec2(2.4,2.)+20.)+side-.18*smoothstep(1.,.2,p.x)+.45*(uCover-.75));
}
float shrubs(vec2 p){return smoothstep(.27,.12,p.y+.08*(fbm(p*5.+2.)-.5));}
`;

const LAYOUT = /* glsl */ `
  vec2 p=gardenPoint(uv);
  float n=fbm(p*2.2+11.)*.7+fbm(p*5.+2.)*.3;
  vec4 c=vec4(0.);
  // Hills far away, then a row of trees, then the crowns close to the house.
  float hills=.47+.10*(noise2(vec2(p.x*3.1,3.))-.5)+.05*(noise2(vec2(p.x*8.,8.))-.5);
  vec3 tone=mix(mix(uLeafDark,uLeafLight,.75),vec3(.30,.34,.36),.55);
  c=mix(c,vec4(tone*(.8+.4*n),1.),smoothstep(.06,-.06,p.y-hills)*.85);
  float row=.36+.16*(noise2(vec2(p.x*2.3,13.))-.5)+.08*(noise2(vec2(p.x*6.,18.))-.5);
  tone=mix(uLeafDark,uLeafLight,.35+.75*fbm(p*4.+31.));
  tone=mix(tone,uAccent,smoothstep(1.-uAccentShare,1.2-uAccentShare,.25+fbm(p*vec2(5.,6.)+71.))*.8);
  c=mix(c,vec4(tone,1.),smoothstep(.05,-.05,p.y-row-.05*(n-.5))*.92);
  float tree=canopy(p);
  float leaves=smoothstep(.62-.5*uCover,.85-.35*uCover,.5*fbm(p*17.+3.)+.5*noise2(p*48.));
  tone=mix(uLeafDark,uLeafLight,smoothstep(.25,.75,fbm(p*4.5+61.)+.35*(noise2(p*30.)-.5)));
  tone=mix(tone,uAccent,smoothstep(1.-uAccentShare,1.15-uAccentShare,.22+fbm(p*vec2(3.5,4.)+91.)));
  c=mix(c,vec4(tone,1.),tree*mix(.25,1.,leaves)*.95);
  tone=mix(uGround*.55,uGround*1.15,fbm(p*5.+50.));
  c=mix(c,vec4(tone,1.),shrubs(p)*.88);
  return c;`;

/** Lens blur: a filled disc, a little brighter toward the rim. */
const BLUR = /* glsl */ `
  vec4 sum=vec4(0.);float weight=0.;
  for(int i=0;i<72;i++){
    float r=sqrt((float(i)+.5)/72.),a=float(i)*2.399963;
    float w=.8+.35*r*r;
    sum+=w*texture2D(uSharp,uv+vec2(cos(a),sin(a))*r*vec2(.0085,.017));weight+=w;
  }
  return sum/weight;`;

const BOKEH = /* glsl */ `
  vec2 p=gardenPoint(uv);
  vec4 c=vec4(0.);
  // R: light through and off the leaves.
  for(int L=0;L<2;L++){
    float size=.046+.014*float(L);vec2 q=p/size+float(L)*31.7,cell=floor(q);
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
      vec2 g=cell+vec2(x,y),h=hash22(g+float(L)*7.);
      vec2 at=g+.2+.6*h,spot=(at-float(L)*31.7)*size;
      if(hash21(g+3.3)>.34*max(canopy(spot)*uCover*1.2,shrubs(spot)*.6))continue;
      float R=.40+.42*hash21(g+9.),d=length(q-at);
      c.r+=smoothstep(R,R-.10,d)*(.75+.25*smoothstep(R*.6,R,d))*(.15+.7*h.y*h.y);
    }
  }
  // G and B: windows and lamps of the neighbourhood, warm and cool.
  vec2 q=p/vec2(.085,.075),cell=floor(q);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 g=cell+vec2(x,y),h=hash22(g+77.);
    float height=(g.y+.5)*.075;
    float share=.42*smoothstep(.02,.16,height)*smoothstep(.50,.36,height);
    if(hash21(g+5.7)>share)continue;
    float R=.30+.12*hash21(g+1.9),d=length((q-(g+.25+.5*h))*vec2(1.,.075/.085));
    float disc=smoothstep(R,R-.05,d)*(.72+.28*smoothstep(R*.55,R,d))*(.25+1.1*h.x*h.x);
    if(hash21(g+8.1)<.74)c.g+=disc;else c.b+=disc*.7;
  }
  return c;`;

export interface Garden {
  view: THREE.Texture;
  bokeh: THREE.Texture;
  dispose(): void;
}

/** Paint the blurred garden for one season. */
export function paintGarden(renderer: THREE.WebGLRenderer, season: GardenSeason): Garden {
  const uniforms = {
    uLeafDark: { value: new THREE.Color(...season.leafDark) },
    uLeafLight: { value: new THREE.Color(...season.leafLight) },
    uAccent: { value: new THREE.Color(...season.accent) },
    uGround: { value: new THREE.Color(...season.ground) },
    uAccentShare: { value: season.accentShare },
    uCover: { value: season.cover },
  };
  const size = { width: WIDTH, height: HEIGHT };
  const sharp = bakeSurface(renderer, { ...size, head: HEAD, body: LAYOUT, uniforms });
  const view = bakeSurface(renderer, {
    ...size,
    head: "uniform sampler2D uSharp;",
    body: BLUR,
    uniforms: { uSharp: { value: sharp.texture } },
  });
  sharp.dispose();
  const bokeh = bakeSurface(renderer, { ...size, head: HEAD, body: BOKEH, uniforms, type: THREE.UnsignedByteType });
  return {
    view: view.texture,
    bokeh: bokeh.texture,
    dispose() {
      view.dispose();
      bokeh.dispose();
    },
  };
}
