"""Cuts the left forearm and hand out of Google's GNM Body (v4, Apache 2.0) for src/mimei/body/hand.ts.

python hand.py gnm_body.npz ../../public/mimei/body/hand.bin

The frame of the result is the wrist: x towards the little finger, y out of the
back of the hand, z along the fingers, in metres of the visitor.
"""
import gzip
import json
import struct
import sys

import numpy as np

SCALE = 0.93
z = np.load(sys.argv[1], allow_pickle=False)
names = [str(n) for n in z['joint_names']]
J = z['template_joint_positions'].astype(float)
V = z['template_vertex_positions'].astype(float)
R = z['bone_aligned_template_joint_orientations'].astype(float)
groups = dict(zip([str(n) for n in z['vertex_group_names']], z['vertex_groups'] > 0))
at = lambda n: J[names.index('left_' + n)]

wrist = at('hand')
f = at('hand_middle_1') - wrist
f /= np.linalg.norm(f)
palm = np.cross(f, at('hand_index_1') - at('hand_pinky_1'))
palm /= np.linalg.norm(palm)
H = np.stack([-np.cross(palm, f), -palm, f], 1)

used = groups['left_hand'] | groups['left_forearm']
tri = z['triangles'].astype(int)
normal = np.zeros_like(V)
face = np.cross(V[tri[:, 1]] - V[tri[:, 0]], V[tri[:, 2]] - V[tri[:, 0]])
for k in range(3):
    np.add.at(normal, tri[:, k], face)
normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-12)
# How hollow the skin is here: creases and the space between two fingers lie in the shade.
edges = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
hollow = np.zeros(len(V))
count = np.zeros(len(V))
d = V[edges[:, 1]] - V[edges[:, 0]]
np.add.at(hollow, edges[:, 0], (d * normal[edges[:, 0]]).sum(1) / np.linalg.norm(d, axis=1))
np.add.at(count, edges[:, 0], 1)
hollow /= np.maximum(count, 1)

ids = np.where(used)[0]
tri = tri[used[tri].all(1)]
new = np.full(len(V), -1)
new[ids] = np.arange(len(ids))
tri = new[tri]

FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky']
bones = ['elbow', 'elbow_twist_1', 'elbow_twist_2', 'elbow_twist_3', 'hand'] + [f'hand_{n}_{i}' for n in FINGERS for i in (1, 2, 3)]
rig = [str(n) for n in z['deformation_rig/joint_names']]
W = z['deformation_rig/skinning_weights'][:, ids].T
own = np.stack([W[:, rig.index('left_' + b)] + (W[:, rig.index('left_' + b[:-1] + '4')] if b[-2:] == '_3' and 'hand' in b else 0) for b in bones], 1)
own[:, 0] += np.maximum(0, 1 - own.sum(1))
order = np.argsort(-own, 1)[:, :4]
share = np.take_along_axis(own, order, 1)
share = np.round(share / share.sum(1, keepdims=True) * 255).astype(int)
share[:, 0] += 255 - share.sum(1)

P = (V[ids] - wrist) @ H * SCALE
N = normal[ids] @ H
# Out of the back of the finger, across it, and along it to the tip; GNM counts the last two the other way.
turn = lambda b: H.T @ R[names.index('left_' + b)] * [1, -1, -1]
joint = lambda b: ((at(b) - wrist) @ H * SCALE)
nail = np.zeros(len(ids))
for n in FINGERS:
    a, b = joint(f'hand_{n}_3'), joint(f'hand_{n}_4')
    r = turn(f'hand_{n}_3')
    long = np.linalg.norm(b - a)
    tip = own[:, bones.index(f'hand_{n}_3')] > 0.5
    q = (P - a) @ r
    up = N @ r[:, 0]
    far = q[tip][:, 2].max()
    s = q[:, 2] / far
    nail = np.maximum(nail, tip * np.clip((s - 0.42) / 0.12, 0, 1) * np.clip((np.abs(up) * np.sign(up) - 0.55) / 0.2, 0, 1))
    print(n, 'last bone', long.round(4), 'to the tip', far.round(4), 'nail', int((nail > 0.5).sum()))

meta = dict(
    bones=bones[4:],
    joints=[joint(b).round(5).tolist() for b in bones[4:]],
    turns=[turn(b).round(5).reshape(-1).tolist() for b in bones[4:]],
    elbow=joint('elbow').round(5).tolist(),
)


def pack(meta, arrays):
    head, body = [], []
    for name, a, typ, mul in arrays:
        a = np.asarray(a).astype(np.int64).reshape(len(a), -1)
        n, k = a.shape
        d = a.copy()
        d[1:] = a[1:] - a[:-1]
        q = np.where(d < 0, -2 * d - 1, 2 * d).T.reshape(-1)
        w = 1 + int(q.max() > 255) + int(q.max() > 65535)
        head.append([name, typ, n, k, 1, n, mul, w])
        body += [((q >> (8 * i)) & 255).astype(np.uint8).tobytes() for i in range(w)]
    h = json.dumps(dict(meta=meta, arrays=head), separators=(',', ':')).encode()
    return gzip.compress(struct.pack('<I', len(h)) + h + b''.join(body), 9, mtime=0)


tone = np.stack([np.clip(np.round(255 * np.clip(1 - 2.2 * np.maximum(0, hollow[ids]), 0, 1)), 0, 255), np.round(nail * 255)], 1)
out = pack(meta, [
    ('at', np.round(P * 5e4), 'f4', 2e-5), ('normal', np.round(N * 127), 'i1', 1), ('bone', order, 'u1', 1),
    ('share', share, 'u1', 1), ('tone', tone, 'u1', 1), ('tri', tri, 'u4', 1),
])
open(sys.argv[2], 'wb').write(out)
print(len(ids), 'points', len(tri), 'triangles', len(out), 'bytes', 'forearm', meta['elbow'])
