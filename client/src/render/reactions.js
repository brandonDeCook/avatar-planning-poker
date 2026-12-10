import * as THREE from 'three';
import { TABLE } from './seats.js';

// Bounded, temporary effects: one draw call for confetti and at most twelve
// paper balls. Confetti bursts up from the middle of the table, where
// everyone's looking, and flutters down over it. A paper ball leaves its
// thrower's hand mid-throw, arcs across, bounces off whoever's still
// thinking, drops onto the table and lies there a moment.

/** Confetti: seconds it lasts, how hard it's pulled down, and the air slowing it (so it flutters). */
const CONFETTI = { seconds: 4, gravity: 3, drag: 1.4 };
/** A paper ball: its size (m), seconds across, how high it arcs, seconds falling to the table and lying there. */
const BALL = { radius: 0.06, flight: 1.2, arc: 0.55, fall: 0.45, rest: 1.4, shrink: 0.3 };

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createReactions(scene, { lite = false } = {}) {
  const count = lite ? 60 : 120;
  const confetti = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.06, 0.035),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), count,
  );
  confetti.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  confetti.frustumCulled = false;
  confetti.visible = false;
  const palette = ['#f8ca52', '#62c7ed', '#ef748f', '#87ce83', '#bd93ed'];
  const pieces = Array.from({ length: count }, (_, i) => {
    confetti.setColorAt(i, new THREE.Color(palette[i % palette.length]));
    return { position: new THREE.Vector3(), velocity: new THREE.Vector3(), spin: Math.random() * 6 };
  });
  const dummy = new THREE.Object3D();
  let age = 0;
  const paperGeometry = new THREE.IcosahedronGeometry(BALL.radius, 1);
  // Crumpled: every corner pushed in or out a little.
  const corners = paperGeometry.attributes.position;
  for (let i = 0; i < corners.count; i++) {
    const k = 0.75 + Math.random() * 0.45;
    corners.setXYZ(i, corners.getX(i) * k, corners.getY(i) * k, corners.getZ(i) * k);
  }
  paperGeometry.computeVertexNormals();
  const paperMaterial = new THREE.MeshStandardMaterial({ color: '#fff8e7', roughness: 1, flatShading: true });
  const balls = [];
  scene.add(confetti);

  function clear() {
    confetti.visible = false;
    for (const ball of balls) scene.remove(ball.mesh);
    balls.length = 0;
  }

  return {
    celebrate() {
      if (reduced()) return;
      age = 0;
      confetti.visible = true;
      for (const p of pieces) {
        // From the middle of the table, up and outward like a popper.
        const a = Math.random() * Math.PI * 2;
        const out = 0.6 + Math.random() * 1.6;
        p.position.set((Math.random() - 0.5) * 0.4, TABLE.height + 0.1, (Math.random() - 0.5) * 0.4);
        p.velocity.set(Math.sin(a) * out * 1.4, 3 + Math.random() * 1.6, Math.cos(a) * out);
      }
    },
    /** A ball from wherever `from()` is (the thrower's hand) `delay` seconds from now, to `to`, then down onto the table at `rest`. */
    throwPaper(from, to, rest, delay = 0) {
      if (reduced()) return;
      if (balls.length >= 12) scene.remove(balls.shift().mesh);
      const mesh = new THREE.Mesh(paperGeometry, paperMaterial);
      mesh.castShadow = true;
      mesh.visible = false;
      scene.add(mesh);
      balls.push({ mesh, from, start: null, to: to.clone(), rest: rest.clone(), age: -delay });
    },
    tick(dt) {
      if (confetti.visible) {
        age += dt;
        const slow = Math.exp(-CONFETTI.drag * dt);
        for (let i = 0; i < pieces.length; i++) {
          const p = pieces[i];
          p.velocity.y -= dt * CONFETTI.gravity;
          p.velocity.multiplyScalar(slow);
          p.position.addScaledVector(p.velocity, dt);
          // Fluttering side to side as it falls; it lies on the table once it gets there.
          p.position.x += Math.sin(age * 5 + p.spin) * dt * 0.15;
          p.position.y = Math.max(p.position.y, TABLE.height + 0.005);
          dummy.position.copy(p.position);
          dummy.rotation.set(age * 3 + p.spin, age * 2 + p.spin, p.spin);
          dummy.scale.setScalar(Math.min(1, Math.max(0, CONFETTI.seconds - age) * 2));
          dummy.updateMatrix();
          confetti.setMatrixAt(i, dummy.matrix);
        }
        confetti.instanceMatrix.needsUpdate = true;
        if (age >= CONFETTI.seconds) confetti.visible = false;
      }
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i];
        b.age += dt;
        if (b.age < 0) continue;
        if (!b.start) {
          b.start = b.from().clone();
          b.mesh.visible = true;
        }
        const { mesh } = b;
        if (b.age < BALL.flight) {
          // Across, in an arc.
          const t = b.age / BALL.flight;
          mesh.position.lerpVectors(b.start, b.to, t);
          mesh.position.y += Math.sin(t * Math.PI) * BALL.arc;
        } else if (b.age < BALL.flight + BALL.fall) {
          // Off them and down onto the table, a little bounce at the end.
          const t = (b.age - BALL.flight) / BALL.fall;
          mesh.position.lerpVectors(b.to, b.rest, t);
          mesh.position.y = THREE.MathUtils.lerp(b.to.y, b.rest.y, t * t) + Math.abs(Math.sin(t * Math.PI * 2)) * 0.05 * t;
        } else mesh.position.copy(b.rest);
        const lying = b.age - BALL.flight - BALL.fall;
        if (lying < 0) mesh.rotation.set(b.age * 9, b.age * 7, 0);
        const left = BALL.rest + BALL.shrink - lying;
        mesh.scale.setScalar(Math.min(1, Math.max(0, left / BALL.shrink)));
        if (left <= 0) {
          scene.remove(mesh);
          balls.splice(i, 1);
        }
      }
    },
    clear,
    dispose() {
      clear();
      scene.remove(confetti);
      confetti.dispose();
      confetti.geometry.dispose();
      confetti.material.dispose();
      paperGeometry.dispose();
      paperMaterial.dispose();
    },
  };
}
