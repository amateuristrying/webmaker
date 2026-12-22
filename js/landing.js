import * as THREE from 'three';
import { AsciiEffect } from 'three/addons/effects/AsciiEffect.js';

const host = document.getElementById('ascii');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);

const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
camera.position.z = 8.5;

scene.add(new THREE.AmbientLight(0xffffff, 0.25));
const key = new THREE.DirectionalLight(0xffffff, 3);
key.position.set(3, 4, 6);
scene.add(key);
const fill = new THREE.DirectionalLight(0xffffff, 0.8);
fill.position.set(-5, -3, 2);
scene.add(fill);

// The </> mark, built from three flat polygons and extruded.
function shape(points) {
  const s = new THREE.Shape();
  s.moveTo(...points[0]);
  points.slice(1).forEach((p) => s.lineTo(...p));
  s.closePath();
  return s;
}
const left = [[-1.0, 1.3], [-2.6, 0], [-1.0, -1.3], [-1.0, -0.66], [-1.81, 0], [-1.0, 0.66]];
const right = left.map(([x, y]) => [-x, y]).reverse();
const slash = [[-0.5, -1.3], [0.0, -1.3], [0.5, 1.3], [0.0, 1.3]];

const geometry = new THREE.ExtrudeGeometry([shape(left), shape(slash), shape(right)], {
  depth: 0.5,
  bevelEnabled: true,
  bevelThickness: 0.08,
  bevelSize: 0.06,
  bevelSegments: 2,
});
geometry.center();

const logo = new THREE.Mesh(
  geometry,
  new THREE.MeshPhongMaterial({ color: 0xffffff, flatShading: true, shininess: 40 }),
);
scene.add(logo);

const renderer = new THREE.WebGLRenderer();
const effect = new AsciiEffect(renderer, ' .:-+*=%@#', { invert: true, resolution: 0.2 });
effect.domElement.style.color = 'var(--text)';
effect.domElement.style.backgroundColor = 'transparent';
host.appendChild(effect.domElement);

function resize() {
  const { clientWidth: w, clientHeight: h } = host;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  effect.setSize(w, h);
}
resize();
window.addEventListener('resize', resize);

const pointer = { x: 0, y: 0 };
window.addEventListener('pointermove', (e) => {
  pointer.x = e.clientX / window.innerWidth - 0.5;
  pointer.y = e.clientY / window.innerHeight - 0.5;
});

const clock = new THREE.Clock();
const stillMotion = matchMedia('(prefers-reduced-motion: reduce)');
renderer.setAnimationLoop(() => {
  const t = stillMotion.matches ? 1 : clock.getElapsedTime();
  logo.rotation.y += (Math.sin(t * 0.55) * 0.6 + pointer.x * 0.5 - logo.rotation.y) * 0.08;
  logo.rotation.x += (Math.sin(t * 0.4) * 0.25 + pointer.y * 0.4 - logo.rotation.x) * 0.08;
  logo.position.y = Math.sin(t * 1.1) * 0.12;
  effect.render(scene, camera);
});
