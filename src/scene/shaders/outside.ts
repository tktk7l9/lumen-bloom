// The view through the window. It is far behind the plane of focus, so the
// garden is a pair of small blurred textures (baked in garden.ts) in front
// of a sky gradient, looked up by direction only. The same function paints
// the picture, the reflections and what the vase refracts.

/** Angular size of the baked garden, in radians: 90° × 45° around straight ahead. */
export const GARDEN_AZIMUTH = Math.PI / 2;
export const GARDEN_ELEVATION = Math.PI / 4;

export const OUTSIDE = /* glsl */ `
uniform sampler2D uGarden,uBokeh;
uniform vec3 uZenith,uHorizon,uGlow,uGlowDirection,uGardenSky,uGardenSun;
uniform float uLights,uHaze,uSnowCover,uTime;
vec2 gardenUv(vec3 d){
  return vec2(atan(d.x,-d.z)/${GARDEN_AZIMUTH.toFixed(6)}+.5,atan(d.y,length(d.xz))/${GARDEN_ELEVATION.toFixed(6)}+.5);
}
vec3 skyColor(vec3 d){
  vec3 c=mix(uHorizon,uZenith,1.-exp(-max(d.y,0.)*4.5));
  float g=max(dot(d,uGlowDirection),0.);
  return c+uGlow*(.10*pow(g,5.)+.45*pow(g,40.)+3.*pow(g,1200.));
}
vec3 outsideColor(vec3 d,float lod){
  vec2 uv=clamp(gardenUv(d),vec2(.004),vec2(.996));
  // Branches move as a whole, a few millimetres at this distance.
  float wind=sin(uTime*.55+uv.x*9.)+.6*sin(uTime*1.31+uv.x*23.+1.7);
  vec2 sway=vec2(.0011,.0004)*wind*smoothstep(.35,.7,uv.y);
  vec4 g=textureLod(uGarden,uv+sway,lod);
  vec4 b=textureLod(uBokeh,uv+sway*1.6,lod);
  vec3 sky=skyColor(d);
  vec3 albedo=mix(g.rgb,vec3(.80,.83,.88)*g.a,uSnowCover*smoothstep(.62,.30,uv.y+.25*(g.g-g.r)));
  vec3 garden=albedo*(uGardenSky+uGardenSun*.42)*.36;
  // Leaves that catch the sun, and the lamps of the street at night, drift
  // in and out behind the moving branches.
  float flicker=1.+.35*sin(uTime*.8+uv.x*47.+3.*sin(uv.y*31.));
  vec3 c=sky*(1.-g.a)+garden;
  c=mix(c,mix(uHorizon,uZenith,.25)*.92,uHaze*(.55+.45*g.a));
  c+=(uGardenSun*.075+uGardenSky*.16)*vec3(1.,1.,.88)*b.r*flicker*(1.-.8*uHaze);
  c+=uLights*(1.-.5*uHaze)*(vec3(1.,.60,.27)*b.g+vec3(.62,.80,1.)*b.b);
  return c;
}
`;
