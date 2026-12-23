import * as THREE from '../vendor/three/three.module.js';
import { distant } from './people_look.js';

// _ZONE is constant across a triangle. Bind coordinates keep prints stitched to moving cloth.
const pigment = `
varying vec3 cut;
varying vec2 panel;
uniform vec3 dye, denim, roots, complexion;
uniform vec3 style;
uniform vec3 mood;
float stripe(float x, float width) {
  float aa = min(.48, fwidth(x) * .55 + .001);
  return 1. - smoothstep(width - aa, width + aa, abs(fract(x + .5) - .5));
}
vec3 printCloth(vec3 c) {
  vec3 p = cut * style.y;
  float y = p.y - 1.32;
  float ax = abs(p.x);
  float amount = 0.;
  if (style.x < 1.5) amount = .36 * stripe(y * 14., .15);
  else if (style.x < 2.5) amount = .63 * smoothstep(.005, .02, y - ax * .35);
  else if (style.x < 3.5) amount = .7 * (1. - smoothstep(.045, .05, abs(y)));
  else if (style.x < 4.5) {
    float line = stripe((p.x + p.z) * 12., .08) + stripe(y * 12., .08);
    amount = min(.36, line * .23);
  } else amount = .68 * smoothstep(.047, .054, abs(p.x - .078));
  return mix(c, c * .34 + vec3(.21, .175, .118), amount);
}
`;

const colour = `
  float part = floor(panel.x + .5);
  bool skin = part == 1. && !(style.z == 1. && abs(cut.x) > .62);
  bool eye = part == 2.;
  bool strands = part == 8.;
  vec3 cloth = diffuseColor.rgb;
  if (skin) cloth *= complexion;
  if (part == 3.) {
    if (style.x > 0.) cloth = printCloth(cloth * dye);
    else if (panel.y != 12.) cloth *= dye;
  }
  if (part == 4.) cloth *= denim;
  if (style.z == 2. && (part == 5. || part == 11.)) cloth *= denim;
  if (strands && style.x > 0.) {
    float l = dot(cloth, vec3(.3, .6, .1));
    cloth = roots * clamp(.48 + 1.9 * sqrt(l), .5, 1.8);
  }
  if (part == 9.) cloth = vec3(.014, .008, .006);
  // Hall light picks out the same weave. Leave enough local colour to recognise a friend.
  float grey = dot(cloth, vec3(.26, .62, .12));
  cloth = mix(cloth, vec3(grey) * vec3(.85, .98, 1.), mood.x * (skin ? .37 : .62));
  if (skin) cloth += vec3(.051, .046, .041) * mood.x;
  else cloth *= 1. - .21 * mood.x;
  cloth *= vec3(1. + mood.y * .13, 1., 1. - mood.y * .13);
  diffuseColor.rgb = cloth;
  roughnessFactor = min(.98, roughnessFactor + .105 * mood.x);
`;

const bounce = `
  float edge = 1. - saturate(dot(normal, geometryViewDir));
  float rim = edge * edge;
  if (skin) {
    float wrap = .55 + .45 * normal.y;
    vec3 peach = vec3(1., .57, .38);
    outgoingLight += mood.z * (cloth * (.12 + .24 * wrap) + sqrt(cloth) * peach * (.038 + .16 * rim));
  } else if (eye) {
    // Broad window reflection over the iris. Widen the glint when the eye is only a few pixels.
    vec3 windowDir = normalize(geometryViewDir + vec3(-.24, .26, 0.));
    float spot = max(0., dot(normal, windowDir));
    float small = smoothstep(1., 3., length(vViewPosition));
    outgoingLight += mood.z * (cloth * .55 + vec3(.012, .016, .019)
      + vec3(1., .975, .91) * pow(spot, mix(330., 32., small)) * mix(1.7, .28, small));
  } else if (strands) {
    #if NUM_DIR_LIGHTS > 0
      vec3 halfDir = normalize(directionalLights[0].direction + geometryViewDir);
      vec3 along = dFdy(vViewPosition) * dFdx(vMapUv.x) - dFdx(vViewPosition) * dFdy(vMapUv.x);
      float tilt = dot(along, halfDir) * inversesqrt(max(dot(along, along), 1.e-18));
      float shine = pow(saturate(1. - tilt * tilt), 14.);
      outgoingLight += mood.z * (sqrt(cloth) + .06) * (.105 * shine + .12 * rim);
    #endif
  } else if (part == 12.) {
    outgoingLight += vec3(.07, .085, .095) * (.5 + rim);
  } else {
    outgoingLight += cloth * (.045 + .055 * rim) * mood.z;
  }
`;

function tailor(material, look, remy) {
  const town = look.resident || look.name === 'tick';
  const guard = look.model === 'guard';
  const scale = town ? 1.8 : 1;
  const dye = new THREE.Color(look.top).multiplyScalar(scale);
  const denim = new THREE.Color(look.pants).multiplyScalar(town ? 3.1 : 1);
  const roots = new THREE.Color(look.hair);
  const complexion = new THREE.Color(0xffffff);
  if (town) {
    const skin = new THREE.Color(look.skin);
    // Preserve the original undertone, freckles and value range.
    complexion.lerp(skin, .66).multiplyScalar(1.12);
  }
  const style = new THREE.Vector3(look.print, remy ? .47 : 1, guard ? 2 : look.name === 'wren' ? 1 : 0);
  const mood = new THREE.Vector3(+look.hall, look.hall ? 0 : look.state * .5, look.hall ? .38 : 1);
  material.customProgramCacheKey = () => 'people';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { dye: { value: dye }, denim: { value: denim }, roots: { value: roots },
      complexion: { value: complexion }, style: { value: style }, mood: { value: mood } });
    shader.vertexShader = 'attribute vec4 _zone; varying vec2 panel; varying vec3 cut;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n cut = position; panel = _zone.xy;');
    shader.fragmentShader = pigment + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + colour)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        if (skin) material.specularColor *= .78;
        if (strands) material.specularColor *= .42;
        if (part == 3. || part == 4. || part == 10.) material.specularColor *= .58;`)
      .replace('#include <opaque_fragment>', bounce + '\n#include <opaque_fragment>');
  };
}

// The geometry, textures and program are shared. A uniform set belongs to a look, never to a frame.
const dyes = new WeakMap(), flashes = new WeakMap(), farMeshes = new WeakMap();

export function prepareMaterial(o, far) {
  const m = o.material;
  if (far) farMeshes.set(o.geometry, far);
  if (!m.metalness) m.metalnessMap = null;
  if (m.name === 'Strands') {
    m.transparent = false; m.depthWrite = true; m.alphaToCoverage = true;
    m.shadowSide = THREE.DoubleSide;
  }
  if (m.map) m.map.anisotropy = 4;
}

function coloured(m, look, remy) {
  if (!dyes.has(m)) dyes.set(m, new WeakMap());
  const palette = dyes.get(m);
  if (!palette.has(look)) {
    const mat = m.clone();
    tailor(mat, look, remy);
    palette.set(look, mat);
  }
  return palette.get(look);
}

export function flashMaterial(source) {
  if (!flashes.has(source)) {
    const m = source.clone();
    m.emissive.set(0xffffff); m.emissiveIntensity = .9;
    flashes.set(source, m);
  }
  return flashes.get(source);
}

// Model space starts at the soles. The mixer has no keys on this parent.
export function applyProportions(body, look = body.look) {
  if (!look) return;
  body.g.scale.setScalar(look.scale);
  body.model.scale.set(look.build, 1, 1 + .68 * (look.build - 1));
  if (body.head) body.head.scale.copy(body.headRest).multiplyScalar(look.head);
}

export function dressBody(body, look) {
  body.look = look;
  for (const o of body.meshes) {
    const source = o.baseMaterial;
    if (o.userData.extra) o.visible = o.userData.extra === look.extra;
    const mat = o.geometry.attributes._zone ? coloured(source, look, body.name === 'res4') : source;
    o.material = body.mats[o.userData.k] = mat;
  }
  applyProportions(body);
}

// What the quality level allows people (render3d.js sets these): how far away (tiles) a body still throws a shadow,
// and the share of the usual distance at which it changes to its lighter mesh.
export const peopleDetail = { shadow: 24, lod: 1 };
// A body may ask for less (body.thin, the passers-by): a shadow only near the lens, the lighter mesh a little sooner.
export function setDetail(body, distanceSq, wire) {
  const thin = body.thin, far = distant(distanceSq, body.lod, body.name === 'wren', peopleDetail.lod * (thin ? .8 : 1));
  const shadows = distanceSq < Math.min(peopleDetail.shadow, thin ? 12 : 99) ** 2 && !wire;
  if (body.lod === far && body.shadows === shadows) return;
  body.lod = far; body.shadows = shadows;
  for (const mesh of body.meshes) {
    mesh.geometry = far && farMeshes.get(mesh.near) || mesh.near;
    mesh.castShadow = shadows && (!far || mesh.baseMaterial.name !== 'Strands');
  }
}

// One transparent draw for the soft shadow under the body and both soles.
// The scene callback runs after world matrices are current, before culling and shadow passes.
export function groundPeople(scene, actors) {
  const count = 192;
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const fade = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  geometry.setAttribute('fade', fade);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      attribute float fade;
      varying vec2 coord;
      varying float weight;
      void main() {
        coord = uv * 2. - 1.;
        weight = fade;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying float weight;
      void main() {
        float a = max(0., 1. - dot(coord, coord));
        gl_FragColor = vec4(.046, .037, .062, weight * a * a);
      }`,
  });
  const pool = new THREE.InstancedMesh(geometry, material, count);
  pool.frustumCulled = false; pool.renderOrder = 1;
  pool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(pool);
  const matrix = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3();
  function stamp(x, y, z, dx, dz, w, h, opacity) {
    if (opacity <= 0 || pool.count >= count) return;
    matrix.set(dz*w, 0, dx*h, x, 0, 1, 0, y, -dx*w, 0, dz*h, z, 0, 0, 0, 1);
    fade.setX(pool.count, opacity);
    pool.setMatrixAt(pool.count++, matrix);
  }
  scene.onBeforeRender = (_, __, camera) => {
    pool.count = 0;
    for (const actor of actors.values()) {
      const body = actor.body;
      if (!body || !actor.g.visible) continue;
      const p = actor.g.position, distance = p.distanceToSquared(camera.position);
      setDetail(body, distance, actor.wire);
      if (distance > 18 * 18 || actor.wire) continue;
      const s = actor.g.scale.y, y = actor.h + .012;
      const strength = 1 - Math.max(0, p.y - y) * 1.3;
      stamp(p.x, y, p.z, 0, 1, .66*s, .52*s, strength * .32);
      if (body.lod) continue;
      for (let k = 0; k < 4; k += 2) {
        if (!body.soles[k] || !body.soles[k + 1]) continue;
        a.setFromMatrixPosition(body.soles[k].matrixWorld);
        b.setFromMatrixPosition(body.soles[k + 1].matrixWorld);
        const dx = b.x - a.x, dz = b.z - a.z, inv = 1 / Math.max(.01, Math.hypot(dx, dz));
        const lift = Math.max(0, Math.min(a.y, b.y) - y - .025 * s);
        stamp(a.x + dx*.39, y, a.z + dz*.39, dx*inv, dz*inv, .143*s, .31*s, .57 - lift * 4);
      }
    }
    pool.instanceMatrix.needsUpdate = fade.needsUpdate = true;
  };
}
