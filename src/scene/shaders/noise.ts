/** Hash and value-noise helpers shared by every procedural surface. */
export const NOISE = /* glsl */ `
float hash11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float hash21(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
vec2 hash22(vec2 p){vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.xx+p3.yz)*p3.zy);}
float hash31(vec3 p3){p3=fract(p3*.1031);p3+=dot(p3,p3.zyx+31.32);return fract((p3.x+p3.y)*p3.z);}
float noise2(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y);
}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
/** Threshold per pixel that covers 0–1 evenly over the passes, so stippling averages out fast. */
float stipple(vec2 pixel,float pass_){
  return fract(52.9829189*fract(dot(floor(pixel),vec2(.06711056,.00583715)))+pass_*.61803399);
}
/** x: distance to the nearest cell point, y: to the second nearest, z: cell id. */
vec3 voronoi(vec2 p){
  vec2 i=floor(p),f=fract(p);float a=9.,b=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 g=vec2(x,y),o=hash22(i+g);float d=length(g+o-f);
    if(d<a){b=a;a=d;id=hash21(i+g+7.);}else if(d<b)b=d;
  }
  return vec3(a,b,id);
}
`;
