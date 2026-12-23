/** Draws one lit, turning globe (with optional ring) onto a rectangle, in pixels. */
export const VERTEX = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const NOISE = `
float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

export const FRAGMENT = `#version 300 es
precision highp float;
out vec4 fragColour;

uniform sampler2D uMap;   // top half: colour. bottom half: height, clouds, city lights
uniform vec2  uCenter;    // px, y up
uniform float uRadius;    // px
uniform vec3  uAxisX;     // the globe's own axes, seen from the screen
uniform vec3  uAxisY;
uniform vec3  uAxisZ;
uniform vec3  uLight;
uniform vec3  uAir;
uniform float uGlow;
uniform float uSpin;      // turns
uniform float uCloudSpin;
uniform float uTime;
uniform float uBump;
uniform float uClouds;
uniform float uGrain;     // detail added up close, where the map runs out of pixels
uniform float uFlow;      // gas giants: bands slide past each other
uniform float uRing;
uniform float uAirless;   // the Moon: sharp shadows, and as bright at the edge as in the middle
uniform float uEarthshine; // sunlight the Earth throws back onto the dark side
uniform vec4  uShadow;    // the Earth's shadow: centre, then inner and outer radius, in globe radii
uniform float uCorona;    // the Sun's air around the Moon in a solar eclipse
uniform float uTexel;     // one map pixel, in turns
uniform float uLod;       // coarser copies of the map for small globes, or they shimmer

const float TAU = 6.2831853;

${NOISE}

vec3 colourAt(vec2 uv) { return textureLod(uMap, vec2(uv.x, clamp(uv.y, 0.003, 0.997) * 0.5), uLod).rgb; }
vec3 moreAt(vec2 uv) { return textureLod(uMap, vec2(uv.x, 0.5 + clamp(uv.y, 0.003, 0.997) * 0.5), uLod).rgb; }

/** How solid the ring is at a distance from the globe's centre. */
float ringAt(float r) {
  float edge = smoothstep(1.32, 1.4, r) * (1.0 - smoothstep(1.92, 1.98, r));
  float gap = smoothstep(0.012, 0.03, abs(r - 1.7));
  float fine = 0.55 + 0.3 * noise(vec3(r * 26.0, 0.5, 0.5)) + 0.25 * noise(vec3(r * 90.0, 3.5, 0.5));
  return edge * gap * fine;
}

void main() {
  vec2 q = (gl_FragCoord.xy - uCenter) / uRadius;
  float d = length(q);
  float px = 1.5 / uRadius;
  vec4 outc = vec4(0.0);

  if (d < 1.0 + px) {
    float dd = min(d, 0.9999);
    vec3 N = vec3(q * (dd / max(d, 1e-5)), sqrt(1.0 - dd * dd));
    vec3 P = vec3(dot(N, uAxisX), dot(N, uAxisY), dot(N, uAxisZ));
    float lat = acos(clamp(P.y, -1.0, 1.0)) / 3.14159265;
    float lon = atan(P.x, P.z) / TAU - uSpin;
    if (uFlow > 0.0) lon += uFlow * (sin(lat * 41.0 + uTime * 0.05) + 0.6 * sin(lat * 97.0 - uTime * 0.08));
    vec2 uv = vec2(lon, lat);

    vec3 base = colourAt(uv);
    vec3 more = moreAt(uv);

    // Where on the ground this is, so the added detail turns with it.
    float ring = sqrt(max(0.0, 1.0 - P.y * P.y));
    vec3 ground = vec3(sin(lon * TAU) * ring, P.y, cos(lon * TAU) * ring);
    float grain = 0.0;
    if (uGrain > 0.0) grain = (noise(ground * 60.0) - 0.5) * 0.6 + (noise(ground * 140.0) - 0.5) * 0.4;

    // Relief: tip the normal away from rising ground.
    vec3 east = normalize(cross(uAxisY, N) + 1e-5);
    vec3 north = cross(N, east);
    float e = uTexel * 1.5;
    float hx = moreAt(uv + vec2(e, 0.0)).r - moreAt(uv - vec2(e, 0.0)).r;
    float hy = moreAt(uv - vec2(0.0, e * 2.0)).r - moreAt(uv + vec2(0.0, e * 2.0)).r;
    vec3 B = normalize(N - uBump * (hx * east + hy * north));

    float facing = dot(N, uLight);
    float day = smoothstep(-0.04, 0.72, dot(B, uLight)) * smoothstep(-0.12, 0.12, facing);
    if (uAirless > 0.0) day = smoothstep(-0.02, 0.3, dot(B, uLight)) * smoothstep(-0.04, 0.05, facing);
    vec3 surface = base * (1.0 + grain * uGrain);
    vec3 light = vec3(day * 1.08);

    // Eclipse: first the edge of the shadow, then sunlight bent red through the Earth's air.
    float sd = length(q - uShadow.xy);
    light *= mix(0.2, 1.0, smoothstep(uShadow.z, uShadow.w, sd));
    vec3 blood = mix(vec3(0.3, 0.075, 0.03), vec3(0.75, 0.34, 0.2), pow(clamp(sd / uShadow.z, 0.0, 1.0), 4.0));
    light = mix(light, blood * day, 1.0 - smoothstep(uShadow.z - 0.12, uShadow.z + 0.05, sd));
    light += vec3(0.045, 0.055, 0.075) * uEarthshine;

    if (uClouds > 0.0) {
      vec2 cuv = uv - vec2(uCloudSpin, 0.0);
      float cloud = moreAt(cuv).g;
      cloud = smoothstep(0.12, 0.85, cloud + grain * 0.35 * smoothstep(0.02, 0.3, cloud));
      vec2 away = vec2(-dot(uLight, east), dot(uLight, north)) * 0.006;
      float shade = moreAt(cuv - away).g;
      surface *= 1.0 - 0.45 * shade * (1.0 - cloud);
      // Sun on open water.
      float water = 1.0 - smoothstep(0.01, 0.06, more.r);
      vec3 H = normalize(uLight + vec3(0.0, 0.0, 1.0));
      surface += vec3(1.0, 0.93, 0.8) * pow(max(dot(N, H), 0.0), 38.0) * water * 0.5 * (1.0 - cloud);
      surface = mix(surface, vec3(0.97, 0.98, 1.0), cloud * 0.92);
      // Lights come on where it is dark.
      float night = 1.0 - smoothstep(-0.12, 0.12, facing);
      outc.rgb += vec3(1.0, 0.74, 0.4) * more.b * night * (1.0 - cloud * 0.8) * 1.3;
    }

    if (uRing > 0.0) {
      // Follow the light back through the ring plane.
      float high = dot(uLight, uAxisY);
      float t = abs(high) > 0.001 ? -dot(N, uAxisY) / high : -1.0;
      if (t > 0.0) light *= 1.0 - 0.75 * ringAt(length(N + t * uLight));
    }

    // Air: a haze that thickens towards the edge, and a warm line where the sun sets.
    float rim = pow(1.0 - N.z, 2.6);
    float sunny = smoothstep(-0.25, 0.55, facing);
    vec3 col = surface * light + base * 0.012;
    col = mix(col, uAir * sunny, rim * 0.75 * uGlow);
    col += vec3(1.0, 0.42, 0.18) * uGlow * 0.16 * exp(-facing * facing * 90.0) * (0.35 + rim);
    float cover = 1.0 - smoothstep(1.0 - px, 1.0 + px * 0.2, d);
    outc.rgb = (outc.rgb + col) * cover;
    outc.a = cover;
  }

  if (uGlow > 0.0 && d > 1.0 - px) {
    vec2 dir = q / d;
    float side = smoothstep(-0.35, 0.85, dot(dir, normalize(uLight.xy)));
    float h = max(d - 1.0, 0.0);
    float a = (exp(-h * 60.0) * 0.75 + exp(-h * 16.0) * 0.28) * side * uGlow * (1.0 - outc.a);
    a *= smoothstep(0.0, 0.03, 0.16 - h);
    outc += vec4(uAir * a, a * 0.6);
  }

  if (uCorona > 0.0 && d > 1.0 - px) {
    vec2 dir = q / d;
    float h = max(d - 1.0, 0.0);
    float streams = 0.45 + 0.9 * noise(vec3(dir * 2.6, 1.0)) * (0.6 + 0.6 * noise(vec3(dir * 11.0, 4.0)));
    float a = (exp(-h * 26.0) * 0.95 + exp(-h * 5.5) * 0.6 * streams) * (1.0 - smoothstep(0.2, 0.58, h)) * uCorona * (1.0 - outc.a);
    outc += vec4(vec3(0.93, 0.96, 1.0) * a, a * 0.7);
  }

  if (uRing > 0.0) {
    vec3 X = vec3(q, -dot(q, uAxisY.xy) / uAxisY.z);
    float r = length(X);
    float k = ringAt(r) * 0.85;
    if (k > 0.0 && (X.z > 0.0 || d > 1.0)) {
      float along = dot(X, uLight);
      float miss = sqrt(max(r * r - along * along, 0.0));
      float shade = along < 0.0 ? mix(0.06, 1.0, smoothstep(0.96, 1.04, miss)) : 1.0;
      vec3 tone = mix(vec3(0.43, 0.35, 0.47), vec3(0.87, 0.74, 0.62), smoothstep(1.35, 1.62, r));
      tone = mix(tone, vec3(0.56, 0.5, 0.66), smoothstep(1.7, 1.98, r));
      // Lumps of ice catching the light as they go round.
      float a = atan(dot(X, uAxisX), dot(X, uAxisZ));
      float turn = a * 60.0 - uTime * 0.9 / r;
      float spark = pow(noise(vec3(turn, r * 130.0, 7.0)), 9.0) * 1.6;
      vec3 c = tone * shade * (0.9 + spark);
      outc = vec4(c * k, k) + outc * (1.0 - k);
    }
  }

  fragColour = outc;
}
`;

/** One tumbling asteroid: a lumpy, pitted rock found by marching rays into it. */
export const ROCK_FRAGMENT = `#version 300 es
precision highp float;
out vec4 fragColour;

uniform vec2  uCenter;
uniform float uRadius;
uniform vec3  uAxisX;
uniform vec3  uAxisY;
uniform vec3  uAxisZ;
uniform vec3  uLight;
uniform float uSeed;

${NOISE}

float rock(vec3 p) {
  vec3 q = vec3(dot(p, uAxisX), dot(p, uAxisY), dot(p, uAxisZ)) * vec3(0.86, 1.22, 1.05);
  vec3 n = normalize(q) + uSeed;
  float lumps = (noise(n * 1.7) - 0.5) * 0.42 + (noise(n * 4.1) - 0.5) * 0.17;
  float pits = -0.09 * smoothstep(0.62, 0.8, noise(n * 5.3 + 9.0));
  return (length(q) - 0.84 - lumps - pits - (noise(n * 11.0) - 0.5) * 0.05) * 0.62;
}

void main() {
  vec2 q = (gl_FragCoord.xy - uCenter) / uRadius;
  if (dot(q, q) > 1.7) discard;
  vec3 p = vec3(q, 1.35);
  float d = 0.0, near = 1.0;
  for (int i = 0; i < 30; i++) {
    d = rock(p);
    near = min(near, d);
    if (d < 0.004 || p.z < -1.3) break;
    p.z -= d;
  }
  float cover = 1.0 - smoothstep(0.0, 1.6 / uRadius, near);
  if (cover <= 0.0) discard;
  vec2 e = vec2(0.02, 0.0);
  vec3 N = normalize(vec3(rock(p + e.xyy) - rock(p - e.xyy), rock(p + e.yxy) - rock(p - e.yxy), rock(p + e.yyx) - rock(p - e.yyx)));
  vec3 g = vec3(dot(p, uAxisX), dot(p, uAxisY), dot(p, uAxisZ)) + uSeed;
  vec3 stone = mix(vec3(0.33, 0.29, 0.27), vec3(0.62, 0.55, 0.49), noise(g * 3.2) * 0.7 + noise(g * 15.0) * 0.3);
  float sun = smoothstep(-0.05, 0.9, dot(N, uLight));
  float back = pow(1.0 - max(N.z, 0.0), 3.0) * 0.16;
  fragColour = vec4((stone * (sun * 1.15 + 0.025) + vec3(0.4, 0.5, 0.8) * back) * cover, cover);
}
`;
