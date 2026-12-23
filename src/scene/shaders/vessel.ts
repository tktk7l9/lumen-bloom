import { CAUSTICS_HALF_M } from "../shared";
import { NOISE } from "./noise";
import { OUTSIDE } from "./outside";
import { WINDOW_LIGHT } from "./windowLight";

// The glass vase is not drawn as triangles with a transparent material: rays
// are followed through a mathematical model of it (wall, thick base, rounded
// rim, water with a meniscus, stems under water). View rays do that per
// pixel; for the light patterns on the table, photons do it per vertex.
// Coordinates are metres with the vase standing on y = 0 around the y axis.

/** Most stem pieces the shaders test against; further ones are left out. */
export const MAX_STEM_PIECES = 32;
export const PROFILE_KNOTS = 5;

const VESSEL = /* glsl */ `
const float WALL=.0028,BASE=.0085;
uniform vec2 uKnots[${PROFILE_KNOTS}]; // height fraction, radius
uniform float uHeight,uWaterY;
uniform vec3 uGlassTint,uWaterTint;
uniform vec4 uStemA[${MAX_STEM_PIECES}];
uniform vec3 uStemB[${MAX_STEM_PIECES}];
uniform int uStemCount;
/** Outer radius at the height y, and how it changes with y. */
vec2 silhouette(float y){
  float t=clamp(y/uHeight,0.,1.);vec2 r=vec2(uKnots[${PROFILE_KNOTS - 1}].y,0.);
  for(int i=0;i<${PROFILE_KNOTS - 1};i++)if(t<=uKnots[i+1].x){
    float span=uKnots[i+1].x-uKnots[i].x,change=uKnots[i+1].y-uKnots[i].y,u=3.14159265*(t-uKnots[i].x)/span;
    r=vec2(uKnots[i].y+change*(.5-.5*cos(u)),change*1.5707963*sin(u)/(span*uHeight));break;
  }
  return r;
}
// Radii that every step needs, looked up once per ray by prepare().
float rimRadius,floorRadius;
void prepare(){rimRadius=silhouette(uHeight-WALL*.5).x;floorRadius=max(.01,silhouette(BASE).x);}
/** x: distance to the glass, y: to the inner wall (negative inside), z: height of the inner bottom, w: outer radius. */
vec4 glassDistance(float r,float y){
  vec2 s=silhouette(y);
  float outer=(r-s.x)/sqrt(1.+s.y*s.y),inner=outer+WALL;
  float half_=WALL*.5,top=uHeight-half_;
  float wall=max(max(outer,-inner),max(y-top,-y));
  wall=min(wall,length(vec2(r-(rimRadius-half_),y-top))-half_);
  float q=r/floorRadius;q*=q;
  float bottom=BASE+.005*q*q;
  float f=r/(uKnots[0].y*.72);
  float hollow=.003*max(0.,1.-f*f);
  return vec4(min(wall,max(outer,max(y-bottom,hollow-y))),inner,bottom,s.x);
}
float glassAt(vec3 p){return glassDistance(length(p.xz),p.y).x;}
/** x: 0 air, 1 glass, 2 water. y: distance that is safe to advance. */
vec2 mediumAt(vec3 p){
  if(p.y>uHeight+.002)return vec2(0.,max(p.y-uHeight,.0005));
  float r=length(p.xz);
  vec4 g=glassDistance(r,p.y);
  float level=uWaterY+.0022*exp(-(g.w-WALL-r)/.0022);
  bool inside=g.y<0.&&p.y>g.z;
  if(g.x<0.)return vec2(1.,-g.x);
  if(inside&&p.y<level)return vec2(2.,min(g.x,level-p.y));
  return vec2(0.,min(g.x,inside?p.y-level:1.));
}
vec3 boundaryNormal(vec3 p){
  const vec2 e=vec2(.00015,0.);
  if(abs(glassAt(p))<.0007)return normalize(vec3(
    glassAt(p+e.xyy)-glassAt(p-e.xyy),glassAt(p+e.yxy)-glassAt(p-e.yxy),glassAt(p+e.yyx)-glassAt(p-e.yyx)));
  float r=length(p.xz),rise=exp(-(silhouette(p.y).x-WALL-r)/.0022);
  vec2 d=p.xz/max(r,1e-4);
  return normalize(vec3(-d.x*rise,1.,-d.y*rise));
}
float refractiveIndex(float medium){return medium<.5?1.:medium<1.5?1.5:1.333;}
float stemDistance(vec3 p,out vec3 normal){
  float best=1.;normal=vec3(0.,1.,0.);
  for(int i=0;i<uStemCount;i++){
    vec3 a=uStemA[i].xyz,ab=uStemB[i]-a,ap=p-a;
    vec3 q=ap-ab*clamp(dot(ap,ab)/dot(ab,ab),0.,1.);
    float d=length(q)-uStemA[i].w;
    if(d<best){best=d;normal=normalize(q);}
  }
  return best;
}
/** Share of light left after going on by distance_; inGlass adds up the way through glass. */
vec3 absorbed(float medium,float distance_,inout float inGlass){
  if(medium<.5)return vec3(1.);
  if(medium>1.5)return pow(uWaterTint,vec3(distance_/.03));
  // Along the base a ray stays in the glass for centimetres. Real vases do not
  // turn that dark there, because light comes in from all around.
  float before=exp(-inGlass/.016);
  inGlass+=distance_;
  return pow(uGlassTint,vec3(3.5*(before-exp(-inGlass/.016))));
}
`;

export const VESSEL_VERTEX = /* glsl */ `
varying vec3 vPoint;
void main(){vPoint=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vPoint,1.);}
`;

export const VESSEL_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPoint;
uniform sampler2D uSceneColor;
uniform highp sampler2D uSceneDepth;
uniform samplerCube uRoomCube;
uniform mat4 uViewProjection;
uniform vec2 uResolution,uNearFar;
uniform vec3 uStemColor,uKeyDirection,uKeyIrradiance,uRoomLight;
uniform float uPass;
${NOISE}${WINDOW_LIGHT}${OUTSIDE}${VESSEL}
float draws=0.;
float random(){draws+=1.;return hash31(vec3(gl_FragCoord.xy,draws*3.7+uPass*11.3));}

/** What a ray sees after it leaves the vase: the picture so far where it is on screen, else the room. */
vec3 beyond(vec3 origin,vec3 ray){
  vec3 color=min(textureLod(uRoomCube,ray,0.).rgb,vec3(12.));
  float t=.004;bool open=false;
  for(int i=0;i<26;i++){
    vec4 clip=uViewProjection*vec4(origin+ray*t,1.);
    if(clip.w<=0.)break;
    vec2 uv=clip.xy/clip.w*.5+.5;
    if(uv.x<.002||uv.x>.998||uv.y<.002||uv.y>.998)break;
    float z=texture2D(uSceneDepth,uv).r*2.-1.;
    float depth=2.*uNearFar.x*uNearFar.y/(uNearFar.y+uNearFar.x-z*(uNearFar.y-uNearFar.x));
    vec4 seen=texture2D(uSceneColor,uv);
    open=seen.a<.5;
    float behind=clip.w-depth;
    if(behind>0.){if(behind<.02+t*.22)return seen.rgb;open=false;break;}
    t=t*1.22+.004;
  }
  return open?outsideColor(ray,1.):color;
}
vec3 stemColor(vec3 p,vec3 n,float medium){
  float a=atan(n.x,n.z);
  vec3 c=uStemColor*(.62+.42*noise2(vec2(a*7.+noise2(vec2(p.y*40.,a))*2.,p.y*55.))+.22*noise2(vec2(a*19.,p.y*420.)));
  c=mix(c,c*vec3(1.35,1.12,.75),smoothstep(.05,.0,p.y)*.6);
  if(medium>1.5){ // tiny air bubbles cling to it under water
    vec2 q=vec2(a*4.,p.y*900.);vec2 b=fract(q)-.5;
    if(hash21(floor(q))>.93&&dot(b,b)<.10)c=mix(c,vec3(.75,.80,.78),.55);
  }
  vec3 light=uKeyIrradiance*(max(0.,dot(n,uKeyDirection))*.75+.12)*throughWindow(p,uKeyDirection)*.8+uRoomLight*(.6+.4*n.y);
  return c*light/3.14159;
}
void main(){
  if(gl_FragCoord.z>texture2D(uSceneDepth,gl_FragCoord.xy/uResolution).r+1e-6)discard;
  vec3 ray=normalize(vPoint-cameraPosition),p=vPoint+ray*.00012,light=vec3(0.),through=vec3(1.);
  // clear: how far the ray can go on before it could meet a stem.
  float medium=0.,inGlass=0.,clear=0.;bool first=true,stopped=false;
  prepare();
  for(int step_=0;step_<120;step_++){
    if(length(p.xz)>silhouette(p.y).x+.0012||p.y<-.0001||(p.y>uHeight+.0015&&ray.y>0.))break;
    vec2 next=mediumAt(p);
    if(next.x!=medium){
      vec3 n=boundaryNormal(p);float c=dot(n,ray);
      if(c>0.){n=-n;c=-c;}
      float n1=refractiveIndex(medium),n2=refractiveIndex(next.x),eta=n1/n2;
      float k=1.-eta*eta*(1.-c*c),f0=(n1-n2)/(n1+n2);f0*=f0;
      float fresnel=k<0.?1.:f0+(1.-f0)*pow(1.-(n1>n2?sqrt(max(k,0.)):-c),5.);
      if(first&&medium<.5){
        // The first reflection is always followed, the later ones by chance.
        vec3 mirrored=reflect(ray,n);
        light+=through*fresnel*beyond(p,mirrored);
        float glint=max(0.,dot(mirrored,uKeyDirection));
        light+=through*fresnel*uKeyIrradiance*min(9.,pow(glint,9000.)*2500.)*throughWindow(p,uKeyDirection);
        through*=1.-fresnel;fresnel=0.;
      }
      first=false;
      if(k<0.||random()<fresnel){ray=reflect(ray,n);p+=ray*.0006;clear-=.0006;}
      else{ray=normalize(refract(ray,n,eta));medium=next.x;p+=ray*.0003;clear-=.0003;}
      continue;
    }
    if(clear<.0003){
      vec3 n;clear=stemDistance(p,n);
      if(clear<.00025){light+=through*stemColor(p,n,medium);stopped=true;break;}
    }
    float advance=max(.00022,min(next.y,max(clear,.0002))*.95);
    through*=absorbed(medium,advance,inGlass);
    p+=ray*advance;clear-=advance;
  }
  if(!stopped)light+=through*beyond(p,ray);
  // A pass may meet a very bright glint; capped, it cannot leave a speck in the average.
  gl_FragColor=vec4(min(light,vec3(2.2)),1.);
}
`;

/** Follows one photon per vertex through the vase and lands it on the table. */
export const CAUSTICS_VERTEX = /* glsl */ `
precision highp float;
uniform vec3 uKeyDirection,uKeyIrradiance;
uniform float uPass,uMaxRadius,uPhotonCount,uTexelArea;
varying vec3 vPower;
${WINDOW_LIGHT}${VESSEL}
void main(){
  gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=3.;vPower=vec3(0.);
  // Start on a rectangle that covers the vase as seen from the light.
  vec3 ray=-uKeyDirection;
  vec3 x=normalize(cross(vec3(0.,1.,0.),ray)),y=cross(ray,x);
  vec2 halfSize=vec2(uMaxRadius,uHeight*.5*length(ray.xz)+uMaxRadius*abs(ray.y));
  vec2 s=(fract(position.xy+vec2(.754878,.569840)*uPass)*2.-1.)*halfSize;
  vec3 p=vec3(0.,uHeight*.5,0.)+x*s.x+y*s.y-ray*.5;
  float open=throughWindow(p+ray*.5,uKeyDirection);
  if(open<=0.)return;
  // Skip ahead to the cylinder around the vase.
  float a=dot(ray.xz,ray.xz),b=dot(p.xz,ray.xz),c=dot(p.xz,p.xz)-uMaxRadius*uMaxRadius,d=b*b-a*c;
  if(d<0.)return;
  p+=ray*(-b-sqrt(d))/a;
  float medium=0.,inGlass=0.,clear=0.;vec3 through=vec3(1.);
  prepare();
  for(int step_=0;step_<110;step_++){
    if(length(p.xz)>uMaxRadius*1.02||p.y<0.)break;
    if(p.y>uHeight+.001){float down=max(.0004,p.y-uHeight);p+=ray*down;clear-=down;continue;}
    vec2 next=mediumAt(p);
    if(next.x!=medium){
      vec3 n=boundaryNormal(p);float cosine=dot(n,ray);
      if(cosine>0.){n=-n;cosine=-cosine;}
      float n1=refractiveIndex(medium),n2=refractiveIndex(next.x),eta=n1/n2;
      if(1.-eta*eta*(1.-cosine*cosine)<0.)ray=reflect(ray,n);
      else{
        float f0=(n1-n2)/(n1+n2);f0*=f0;
        through*=1.-(f0+(1.-f0)*pow(1.+cosine,5.));
        ray=normalize(refract(ray,n,eta));medium=next.x;
      }
      p+=ray*.0005;clear-=.0005;
      continue;
    }
    if(clear<.0002){vec3 n;clear=stemDistance(p,n);if(clear<0.)return;}
    float advance=max(.00025,min(next.y,max(clear,.0004))*.92);
    through*=absorbed(medium,advance,inGlass);
    p+=ray*advance;clear-=advance;
  }
  if(ray.y>-.02)return;
  p+=ray*max(0.,-p.y/ray.y);
  gl_Position=vec4(p.xz/${CAUSTICS_HALF_M.toFixed(3)},0.,1.);
  vPower=through*open*uKeyIrradiance*4.*halfSize.x*halfSize.y/(uPhotonCount*uTexelArea);
}
`;

export const CAUSTICS_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPower;
void main(){
  // Spread over 3 x 3 texels; the nine weights add up to one.
  vec2 d=gl_PointCoord*3.-1.5;
  gl_FragColor=vec4(vPower*exp(-dot(d,d)*1.1)*.355,1.);
}
`;
