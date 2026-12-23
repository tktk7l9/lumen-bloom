import { WINDOW, WINDOW_CENTER_Y } from "../../engine/window/opening";
import { NOISE } from "./noise";
import { OUTSIDE } from "./outside";

// The last step of every frame. The accumulated picture of the room is
// still; whatever moves is added here in one cheap pass: the view outside,
// rain and snow, drops running down the glass. Then exposure and film.

const f = (n: number): string => n.toFixed(5);

const PICTURE = /* glsl */ `
uniform sampler2D uSum,uPrevious;
uniform float uSumScale,uBlend,uExposure;
uniform vec3 uEye,uForward,uRight,uUp;
/** Room picture with exposure applied; a = share of the pixel that is not open window. */
vec4 roomPicture(vec2 uv){return mix(texture2D(uPrevious,uv),texture2D(uSum,uv)*vec4(vec3(uSumScale*uExposure),uSumScale),uBlend);}
vec3 viewRay(vec2 uv){vec2 s=uv*2.-1.;return normalize(uForward+uRight*s.x+uUp*s.y);}
`;

const PANE = /* glsl */ `
uniform sampler2D uDrops;
uniform float uRain,uSnow,uFrost,uFlash;
const float PANE_Z=${f(WINDOW.z - 0.004)};
const float TILE=.62;

/** Distance to the nearest frame or glazing bar, in metres. */
float barDistance(vec2 p){
  vec2 q=p-vec2(${f(WINDOW.centerX)},${f(WINDOW_CENTER_Y)})+vec2(${f(WINDOW.halfWidth)},${f(WINDOW.halfHeight)});
  vec2 cell=vec2(${f((2 * WINDOW.halfWidth) / WINDOW.columns)},${f((2 * WINDOW.halfHeight) / WINDOW.rows)});
  vec2 m=mod(q,cell),e=min(m,cell-m);
  return min(e.x,e.y)-${f(WINDOW.barHalf)};
}
/** Drops that have grown too heavy run down in fits and starts and wipe a track clean. */
vec4 runningDrops(vec2 p){
  const float COLUMN=.068;
  vec4 r=vec4(0.); // slope, coverage, how freshly wiped
  float id0=floor(p.x/COLUMN);
  for(int k=-1;k<=1;k++){
    float id=id0+float(k),h=hash11(id*3.1+2.);
    float period=9.+17.*hash11(id*1.7+4.),clock=uTime/period+h*7.;
    float run=floor(clock),t=fract(clock),s=hash21(vec2(id,run));
    if(s>.35+.55*uRain)continue;
    t+=.035*sin(t*31.+s*9.)+.02*sin(t*67.+s*5.);
    float head=1.45-1.75*t*(.75+.25*s);
    float x=(id+.2+.6*hash21(vec2(id,run+9.)))*COLUMN+.006*sin(p.y*22.+id*4.+run)+.0035*sin(p.y*57.+id);
    float width=.0026+.0018*s,dx=(p.x-x)/width,above=p.y-head;
    if(above>0.&&above<.55&&abs(dx)<1.6){
      float age=above/.55;
      r.w=max(r.w,(1.-age)*smoothstep(1.6,1.,abs(dx)));
      if(abs(dx)<.8&&noise2(vec2(id*9.+run,p.y*70.))>.48+.45*age)r.xyz=vec3(dx*1.1,.2*sin(p.y*300.),1.);
    }
    vec2 d=(p-vec2(x,head))/vec2(width*1.7,width*2.5);d.x*=1.+.22*d.y;
    float q=length(d);
    if(q<1.)r.xyz=vec3(d,1.);
  }
  return r;
}
vec3 rainOnGlass(vec3 c,vec3 ray,vec2 p,vec4 drop,vec3 sky){
  // Rain further out is only a faint, fast shimmer.
  float veil=noise2(vec2(ray.x*260.+ray.y*22.,ray.y*16.+uTime*26.))*noise2(vec2(ray.x*110.,ray.y*9.+uTime*17.));
  c+=sky*.09*uRain*(veil-.2);
  c=mix(c,sky*.62,.09*uRain);
  vec4 run=runningDrops(p);
  float cover=drop.b*(1.-run.w)*smoothstep(0.,.35,uRain);
  vec2 slope=(drop.rg*2.-1.)/max(drop.b,.25);
  if(run.z>.5){cover=1.;slope=run.xy;}
  if(cover>.01){
    // A drop is a tiny fisheye lens: it shows the view upside down.
    float q=min(1.,dot(slope,slope));
    vec3 bent=normalize(vec3(ray.xy-slope*vec2(.62,.75)*(.55+.75*q),ray.z));
    vec3 seen=outsideColor(bent,1.5)*(1.18-.85*pow(q,3.2));
    seen+=sky*.5*smoothstep(.30,.0,length(slope-vec2(-.25,.52)));
    c=mix(c,seen,cover);
  }
  return c;
}
vec3 snowfall(vec3 c,vec3 ray,vec3 sky){
  vec2 a=vec2(atan(ray.x,-ray.z),ray.y);
  for(int L=0;L<5;L++){
    float near=float(L)/4.,size=mix(.010,.075,near*near);
    vec2 q=a;
    q.y+=uTime*mix(.018,.075,near);
    q.x+=sin(uTime*.35+float(L)*2.1+q.y*7.)*mix(.004,.018,near)+float(L)*.37;
    vec2 g=q/size,cell=floor(g);
    vec2 h=hash22(cell+float(L)*31.);
    if(h.x>uSnow*mix(.85,.42,near))continue;
    vec2 o=hash22(cell+float(L)*17.+3.);
    float R=mix(.16,.26,o.x);
    float d=length(g-cell-vec2(.3)-.4*o);
    float flake=smoothstep(R,R*mix(.6,.86,near),d);
    c=mix(c,sky*1.02+uGardenSun*.03,flake*mix(.75,.34,near));
  }
  return c;
}
vec3 iceOnGlass(vec3 c,vec3 ray,vec2 p,vec3 sky){
  float grain=fbm(p*26.),reach=uFrost*(.035+.13*fbm(p*7.+3.));
  float ice=smoothstep(reach,reach*.25,barDistance(p)+.05*(grain-.5));
  if(ice<=0.)return c;
  // Feathers: noise stretched along directions that wander over the pane.
  float turn=fbm(p*9.)*9.;mat2 m=mat2(cos(turn),-sin(turn),sin(turn),cos(turn));
  vec2 q=m*p;
  float feather=noise2(q*vec2(900.,90.))*.6+noise2(q*vec2(350.,1300.))*.4;
  vec3 scatter=outsideColor(normalize(ray+vec3((feather-.5)*.35,(grain-.5)*.35,0.)),4.)*.72+sky*.20;
  return mix(c,scatter*(.82+.36*feather),ice*(.55+.45*feather));
}
vec3 snowOnSill(vec3 c,vec2 p){
  float x=p.x*3.1,bottom=${f(WINDOW.bottomY)};
  float bank=bottom+uSnowCover*(.020+.030*fbm(vec2(x,1.))+.05*pow(abs(p.x-${f(WINDOW.centerX)})/${f(WINDOW.halfWidth)},6.));
  float snow=smoothstep(.004,-.004,p.y-bank);
  float depth=(bank-p.y)/.06;
  vec3 light=(uGardenSky*.55+uGardenSun*.16)*vec3(.88,.92,1.);
  return mix(c,light*(.62-.22*clamp(depth,0.,1.)+.06*noise2(p*600.)),snow);
}
vec3 windowView(vec3 ray){
  vec2 p=uEye.xy+ray.xy*((PANE_Z-uEye.z)/ray.z);
  vec4 drop=texture2D(uDrops,p/TILE);
  if(ray.z>-.01)return vec3(0.);
  vec3 sky=mix(uHorizon,uZenith,.25);
  vec3 c=outsideColor(ray,0.);
  c+=uFlash*vec3(.75,.88,1.2)*(.5+.5*smoothstep(-.3,.05,ray.y));
  if(uSnow>0.)c=snowfall(c,ray,sky);
  if(uSnowCover>0.)c=snowOnSill(c,p);
  if(uFrost>0.)c=iceOnGlass(c,ray,p,sky);
  if(uRain>0.)c=rainOnGlass(c,ray,p,drop,sky);
  return c;
}
`;

const FILM = /* glsl */ `
vec3 agxCurve(vec3 x){vec3 x2=x*x,x4=x2*x2;return 15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;}
/** AgX tone mapping (Troy Sobotka's curve, Benjamin Wrensch's fit) with a little more contrast and color. */
vec3 film(vec3 c){
  const mat3 toLog=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
  const mat3 fromLog=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
  vec3 v=toLog*c;
  v=agxCurve((clamp(log2(max(v,1e-10)),-12.47393,4.026069)+12.47393)/16.5);
  float l=dot(v,vec3(.2126,.7152,.0722));
  v=pow(max(v,0.),vec3(1.3));
  return clamp(fromLog*(l+1.2*(v-l)),0.,1.);
}
`;

/** Full-resolution frame. */
export const PRESENT = /* glsl */ `
uniform sampler2D uGlare;
${NOISE}${OUTSIDE}${PICTURE}${PANE}${FILM}
void main(){
  vec4 room=roomPicture(vUv);
  vec3 c=room.rgb*(1.+uFlash*vec3(.35,.42,.6));
  float open=1.-clamp(room.a,0.,1.);
  if(open>.002)c+=open*windowView(viewRay(vUv))*uExposure;
  c=mix(c,texture2D(uGlare,vUv).rgb,.06);
  vec2 q=vUv-.5;
  c*=1.-.18*smoothstep(.15,.75,dot(q,q)*1.6);
  c=film(c);
  c+=(hash21(gl_FragCoord.xy)+hash21(gl_FragCoord.yx+17.)-1.)*.012;
  gl_FragColor=vec4(c,1.);
}
`;

/** Quarter-size copy of the frame without weather, to be blurred into the glare. */
export const GLARE_SOURCE = /* glsl */ `
${NOISE}${OUTSIDE}${PICTURE}
void main(){
  vec4 room=roomPicture(vUv);
  gl_FragColor=vec4(min(room.rgb+(1.-clamp(room.a,0.,1.))*outsideColor(viewRay(vUv),2.)*uExposure,vec3(6.)),1.);
}
`;

export const GLARE_BLUR = /* glsl */ `
uniform sampler2D uImage;
uniform vec2 uStep;
void main(){
  vec3 sum=vec3(0.);float weight=0.;
  for(int i=-24;i<=24;i++){
    float x=float(i),w=exp(-x*x/160.);
    sum+=w*texture2D(uImage,vUv+uStep*x).rgb;weight+=w;
  }
  gl_FragColor=vec4(sum/weight,1.);
}
`;

/** Keep what is on screen now as the picture to fade from. */
export const KEEP = /* glsl */ `
${PICTURE}
void main(){gl_FragColor=roomPicture(vUv);}
`;

/** Add one pass (room, then the vase over it) to the running sum. */
export const ADD_PASS = /* glsl */ `
uniform sampler2D uSum,uRoom,uVessel;
uniform float uFirst;
void main(){
  vec4 room=texture2D(uRoom,vUv),vessel=texture2D(uVessel,vUv);
  vec4 c=vec4(mix(room.rgb,vessel.rgb,vessel.a),max(room.a,vessel.a));
  c.rgb=clamp(c.rgb,vec3(0.),vec3(24.));
  if(!(c.r+c.g+c.b>=0.))c=vec4(0.);
  gl_FragColor=c+(uFirst>.5?vec4(0.):texture2D(uSum,vUv));
}
`;
