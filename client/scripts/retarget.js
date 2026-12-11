// Moves a Mixamo clip onto the avatars' skeleton (the Universal Animation
// Library's), for import-assets.js. Node only (three.js, no browser).
//
// Both skeletons rest in a T-pose, facing the same way, but their bones point
// along different local axes, so local rotations can't be copied. Instead,
// each frame, every bone's turn away from its rest *in world space* is
// copied onto the matching bone, starting from a rest pose nudged so each
// bone points exactly where its Mixamo twin does (the two T-poses differ a
// little: thumbs, shoulders). The hips' movement is scaled from Mixamo's
// height (cm) to ours (m).

import * as THREE from 'three';

/** Mixamo bone (after `mixamorig`) → ours. */
export const BONE_MAP = {
  Hips: 'pelvis', Spine: 'spine_01', Spine1: 'spine_02', Spine2: 'spine_03', Neck: 'neck_01', Head: 'Head',
  ...side('Left', 'l'), ...side('Right', 'r'),
};

function side(m, u) {
  const map = {
    [`${m}Shoulder`]: `clavicle_${u}`, [`${m}Arm`]: `upperarm_${u}`, [`${m}ForeArm`]: `lowerarm_${u}`, [`${m}Hand`]: `hand_${u}`,
    [`${m}UpLeg`]: `thigh_${u}`, [`${m}Leg`]: `calf_${u}`, [`${m}Foot`]: `foot_${u}`, [`${m}ToeBase`]: `ball_${u}`, [`${m}Toe_End`]: `ball_leaf_${u}`,
  };
  for (const [finger, ours] of [['Thumb', 'thumb'], ['Index', 'index'], ['Middle', 'middle'], ['Ring', 'ring'], ['Pinky', 'pinky']]) {
    for (let i = 1; i <= 4; i++) map[`${m}Hand${finger}${i}`] = i < 4 ? `${ours}_0${i}_${u}` : `${ours}_04_leaf_${u}`;
  }
  return map;
}

/** The bone each one points at (the direction lined up with Mixamo's): the middle finger for a hand. */
const AIM = { pelvis: 'spine_01', spine_03: 'neck_01', hand_l: 'middle_01_l', hand_r: 'middle_01_r' };

const byName = (root, name) => root.getObjectByName(name);
const worldQuat = o => o.getWorldQuaternion(new THREE.Quaternion());
const worldPos = o => o.getWorldPosition(new THREE.Vector3());

/**
 * Sets `target`'s bones to their rest turned so each points along its
 * Mixamo twin (in `source`, at rest). Returns each bone's world rotation then.
 */
function alignRest(source, target, reverse, aim) {
  target.updateMatrixWorld(true);
  source.updateMatrixWorld(true);
  const aligned = new Map();
  target.traverse((bone) => {
    const twin = reverse.get(bone.name);
    if (twin) {
      const childName = aim[bone.name] ?? bone.children.find(c => reverse.has(c.name))?.name;
      const child = childName && byName(target, childName);
      const twinChild = child && reverse.get(child.name);
      if (child && twinChild) {
        bone.updateMatrixWorld(true);
        const have = worldPos(child).sub(worldPos(bone)).normalize();
        const want = worldPos(twinChild).sub(worldPos(twin)).normalize();
        if (have.lengthSq() > 0 && want.lengthSq() > 0) {
          const turn = new THREE.Quaternion().setFromUnitVectors(have, want);
          const world = turn.multiply(worldQuat(bone));
          const parent = worldQuat(bone.parent);
          bone.quaternion.copy(parent.invert().multiply(world));
          bone.updateMatrixWorld(true);
        }
      }
    }
    aligned.set(bone.name, worldQuat(bone));
  });
  return aligned;
}

/**
 * `clip` (on `source`, a Mixamo skeleton loaded by FBXLoader) as a clip for
 * `target` (our skeleton, at rest), sampled `fps` times a second. Tracks:
 * every mapped bone's rotation and the hips' position. Another skeleton (a
 * monster's) names its own bones: `map` (Mixamo's → its), `aim` (as AIM) and
 * `hips`. `inPlace`: the hips keep their height but not their steps.
 */
export function retarget({ source, clip, target, name, fps = 30, map = BONE_MAP, aim = AIM, hips: hipsName = 'pelvis', inPlace = false }) {
  const reverse = new Map();
  for (const [mixamo, ours] of Object.entries(map)) {
    const twin = byName(source, `mixamorig${mixamo}`);
    if (twin && byName(target, ours)) reverse.set(ours, twin);
  }
  const rig = target.clone(true);
  const sourceRest = new Map([...reverse].map(([ours, twin]) => [ours, (source.updateMatrixWorld(true), worldQuat(twin))]));
  const hips = reverse.get(hipsName);
  const hipsRest = worldPos(hips);
  const aligned = alignRest(source, rig, new Map([...reverse].map(([ours, twin]) => [ours, twin])), aim);
  const pelvis = byName(rig, hipsName);
  const pelvisRest = worldPos(pelvis);
  const scale = pelvisRest.y / hipsRest.y;

  const mixer = new THREE.AnimationMixer(source);
  mixer.clipAction(clip).play();
  const frames = Math.max(2, Math.round(clip.duration * fps) + 1);
  const times = [];
  const rotations = new Map([...reverse.keys()].map(b => [b, []]));
  const positions = [];
  const world = new Map();
  const local = new THREE.Quaternion();
  for (let f = 0; f < frames; f++) {
    const t = Math.min(clip.duration, f / fps);
    times.push(t);
    mixer.setTime(t);
    source.updateMatrixWorld(true);
    world.clear();
    rig.traverse((bone) => {
      const twin = reverse.get(bone.name);
      const parent = world.get(bone.parent?.name) ?? worldQuat(bone.parent ?? bone);
      let w;
      if (twin) {
        // Its turn from rest, in the world, laid on our (aligned) rest.
        w = worldQuat(twin).multiply(sourceRest.get(bone.name).clone().invert()).multiply(aligned.get(bone.name));
        local.copy(parent).invert().multiply(w);
        rotations.get(bone.name).push(...local.toArray());
      } else {
        w = parent.clone().multiply(bone.quaternion);
      }
      world.set(bone.name, w);
    });
    // The hips' movement, scaled to our height, in the pelvis's parent's space.
    const moved = worldPos(hips).sub(hipsRest).multiplyScalar(scale).add(pelvisRest);
    if (inPlace) moved.set(pelvisRest.x, moved.y, pelvisRest.z);
    positions.push(...pelvis.parent.worldToLocal(moved).toArray());
  }
  const tracks = [...rotations].map(([bone, values]) => new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, values));
  tracks.push(new THREE.VectorKeyframeTrack(`${hipsName}.position`, times, positions));
  return new THREE.AnimationClip(name, clip.duration, tracks);
}
