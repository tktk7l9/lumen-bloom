// No two petals are alike. Flower builders place many copies of one petal
// geometry; this vertex code gives every copy its own curl, twist and wavy
// edge. It is seeded by the instance index and the head's position, so a
// petal keeps its shape while it opens, and its shadow (a separate depth
// program) gets exactly the same one.

export const PETAL_SHAPE = /* glsl */ `
attribute vec2 span; // half the width at this point, and the length
vec4 petalSeed(){
  vec3 o=fract(modelMatrix[3].xyz*vec3(413.7,277.3,351.1));
  float id=o.x+o.y+o.z;
  #ifdef USE_INSTANCING
    id+=float(gl_InstanceID)*7.31;
  #endif
  return fract(sin(vec4(id,id+11.3,id+27.9,id+43.1))*vec4(43.7585,22.5784,19.6423,31.4159)*7.);
}
float petalLift(vec2 st,vec4 r){
  float v=st.x*2.-1.,t=st.y;
  float curl=(r.x-.5)*.30*t*t;
  float turn=(r.y-.5)*.80*t*v;
  float edge=(.10+.12*r.z)*smoothstep(.05,.45,t)*v*v*sin(t*(6.+6.*r.w)+v*1.3+r.z*40.);
  return RUFFLE*(span.y*curl+span.x*(turn+edge));
}
void shapePetal(inout vec3 p,inout vec3 n){
  if(span.y<=0.)return;
  vec4 r=petalSeed();
  float h=petalLift(uv,r);
  float hs=(petalLift(uv+vec2(.02,0.),r)-h)/(.04*max(span.x,.02*span.y));
  float ht=(petalLift(uv+vec2(0.,.02),r)-h)/(.02*span.y);
  p.z+=h;
  p.x+=RUFFLE*(r.w-.5)*.16*span.y*uv.y*uv.y;
  n=normalize(n-vec3(hs,ht,0.)*n.z);
}
`;
