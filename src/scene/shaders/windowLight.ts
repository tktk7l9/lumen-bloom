import { WINDOW, WINDOW_CENTER_Y } from "../../engine/window/opening";

const f = (n: number): string => n.toFixed(5);

/** The sheer curtain on the left: where it hangs and how far it is drawn. */
export const CURTAIN = { z: WINDOW.z + 0.085, edgeX: -0.36, foldDepth: 0.02 } as const;

/**
 * Share of the direct sun- or moonlight that reaches a point through the
 * window: the panes let it pass, bars and wall stop it, the curtain softens
 * it. Evaluated per pixel instead of from a shadow map, so the edges of the
 * window's own shadow stay clean at any distance.
 */
export const WINDOW_LIGHT = /* glsl */ `
float throughWindow(vec3 p,vec3 toLight){
  if(p.z<${f(WINDOW.z)})return 1.;
  if(toLight.z>-.02)return 0.;
  vec2 h=p.xy+toLight.xy*((${f(WINDOW.z)}-p.z)/toLight.z)-vec2(${f(WINDOW.centerX)},${f(WINDOW_CENTER_Y)});
  vec2 halfSize=vec2(${f(WINDOW.halfWidth)},${f(WINDOW.halfHeight)}),a=abs(h);
  if(a.x>halfSize.x||a.y>halfSize.y)return 0.;
  vec2 cell=2.*halfSize/vec2(${f(WINDOW.columns)},${f(WINDOW.rows)});
  vec2 m=mod(h+halfSize,cell),bar=min(m,cell-m),frame=halfSize-a;
  if(bar.x<${f(WINDOW.barHalf)}&&frame.x>${f(WINDOW.barHalf)})return 0.;
  if(bar.y<${f(WINDOW.barHalf)}&&frame.y>${f(WINDOW.barHalf)})return 0.;
  float through=1.;
  if(p.z>${f(CURTAIN.z + 0.03)}){
    float x=p.x+toLight.x*((${f(CURTAIN.z)}-p.z)/toLight.z);
    float cloth=smoothstep(${f(CURTAIN.edgeX + 0.004)},${f(CURTAIN.edgeX - 0.004)},x);
    through=mix(1.,.36+.16*sin(x*68.),cloth);
  }
  return through;
}
`;
