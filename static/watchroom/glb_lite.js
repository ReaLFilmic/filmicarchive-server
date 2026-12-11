// glb_lite.js — Zero-dependency glTF 2.0 binary (.glb) loader using bundled Three.js (v424)
import * as THREE from "/watchroom/vendor/three/build/three.module.js";

const COMP_ARRAYS = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
};
const TYPE_COUNTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const WRAP_MAP = {
  10497: THREE.RepeatWrapping,
  33071: THREE.ClampToEdgeWrapping,
  33648: THREE.MirroredRepeatWrapping,
};

function readAccessor(gltf, binBuf, binByteOffset, accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const Ctor = COMP_ARRAYS[acc.componentType];
  const itemSize = TYPE_COUNTS[acc.type];
  if (!Ctor || !itemSize) throw new Error("Unsupported glTF accessor type");
  const count = acc.count;
  const start = binByteOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const elemBytes = Ctor.BYTES_PER_ELEMENT;
  const tightStride = elemBytes * itemSize;
  const stride = bv.byteStride || 0;
  let array;
  if (stride && stride !== tightStride) {
    const src = new Uint8Array(binBuf, start, stride * count);
    const packed = new Uint8Array(tightStride * count);
    for (let i = 0; i < count; i++) {
      packed.set(src.subarray(i * stride, i * stride + tightStride), i * tightStride);
    }
    array = new Ctor(packed.buffer);
  } else if (start % elemBytes !== 0) {
    const copy = binBuf.slice(start, start + tightStride * count);
    array = new Ctor(copy);
  } else {
    array = new Ctor(binBuf, start, count * itemSize).slice();
  }
  return { array, itemSize, normalized: !!acc.normalized };
}

function decodeEmbeddedTexture(gltf, binBuf, binByteOffset, texIdx, isColor, aniso) {
  const tDef = (gltf.textures || [])[texIdx];
  if (!tDef) return null;
  const iDef = (gltf.images || [])[tDef.source];
  if (!iDef || iDef.bufferView == null) return null;
  const bv = gltf.bufferViews[iDef.bufferView];
  const start = binByteOffset + (bv.byteOffset || 0);
  const bytes = new Uint8Array(binBuf, start, bv.byteLength);
  const blob = new Blob([bytes], { type: iDef.mimeType || "image/jpeg" });
  const url = URL.createObjectURL(blob);
  const tex = new THREE.Texture();
  tex.flipY = false; // glTF 2.0 UV origin is upper-left
  const smp = (gltf.samplers || [])[tDef.sampler || 0] || {};
  tex.wrapS = WRAP_MAP[smp.wrapS] ?? THREE.RepeatWrapping;
  tex.wrapT = WRAP_MAP[smp.wrapT] ?? THREE.RepeatWrapping;
  if (aniso > 1) tex.anisotropy = aniso;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  const img = new Image();
  img.decoding = "async";
  img.onload = () => {
    tex.image = img;
    tex.needsUpdate = true;
    URL.revokeObjectURL(url);
  };
  img.onerror = () => { URL.revokeObjectURL(url); };
  img.src = url;
  return tex;
}

export async function loadGlbLite(url, aniso = 4) {
  const resp = await fetch(url, { credentials: "same-origin" });
  if (!resp.ok) throw new Error(`GLB HTTP ${resp.status}: ${url}`);
  const ab = await resp.arrayBuffer();
  const dv = new DataView(ab);
  if (dv.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) {
    throw new Error("Invalid GLB magic header");
  }
  const jsonLen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a) throw new Error("Missing GLB JSON chunk");
  const gltf = JSON.parse(new TextDecoder("utf-8").decode(new Uint8Array(ab, 20, jsonLen)));
  const binChunkStart = 20 + jsonLen;
  if (binChunkStart + 8 > ab.byteLength) throw new Error("Missing GLB BIN chunk");
  const binByteOffset = binChunkStart + 8;

  const texCache = new Map();
  const getTex = (texIdx, isColor) => {
    const key = `${texIdx}:${isColor ? 1 : 0}`;
    if (texCache.has(key)) return texCache.get(key);
    const tx = decodeEmbeddedTexture(gltf, ab, binByteOffset, texIdx, isColor, aniso);
    if (tx) texCache.set(key, tx);
    return tx;
  };

  const materials = (gltf.materials || []).map((md, idx) => {
    const pbr = md.pbrMetallicRoughness || {};
    const bf = pbr.baseColorFactor || [1, 1, 1, 1];
    const isBlend = md.alphaMode === "BLEND";
    const opts = {
      name: md.name || `mat_${idx}`,
      color: new THREE.Color().setRGB(bf[0], bf[1], bf[2], THREE.LinearSRGBColorSpace),
      metalness: pbr.metallicFactor != null ? pbr.metallicFactor : 1.0,
      roughness: pbr.roughnessFactor != null ? pbr.roughnessFactor : 1.0,
      side: md.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
      transparent: isBlend,
      opacity: isBlend ? bf[3] : 1.0,
      depthWrite: !isBlend,
    };
    if (md.alphaMode === "MASK") opts.alphaTest = md.alphaCutoff != null ? md.alphaCutoff : 0.5;
    if (pbr.baseColorTexture) opts.map = getTex(pbr.baseColorTexture.index, true);
    if (pbr.metallicRoughnessTexture) {
      const mrTex = getTex(pbr.metallicRoughnessTexture.index, false);
      if (mrTex) {
        opts.metalnessMap = mrTex;
        opts.roughnessMap = mrTex;
      }
    }
    if (md.normalTexture) {
      const nrmTex = getTex(md.normalTexture.index, false);
      if (nrmTex) {
        opts.normalMap = nrmTex;
        const ns = md.normalTexture.scale != null ? md.normalTexture.scale : 1.0;
        opts.normalScale = new THREE.Vector2(ns, ns);
      }
    }
    if (md.emissiveFactor) {
      opts.emissive = new THREE.Color().setRGB(md.emissiveFactor[0], md.emissiveFactor[1], md.emissiveFactor[2], THREE.LinearSRGBColorSpace);
    }
    if (md.emissiveTexture) opts.emissiveMap = getTex(md.emissiveTexture.index, true);
    return new THREE.MeshStandardMaterial(opts);
  });

  const parts = [];
  const meshDefs = gltf.meshes || [];
  const buildNode = (ni) => {
    const nd = (gltf.nodes || [])[ni];
    const obj = new THREE.Group();
    obj.name = nd.name || `node_${ni}`;
    if (nd.matrix && nd.matrix.length === 16) {
      const m = new THREE.Matrix4().fromArray(nd.matrix);
      m.decompose(obj.position, obj.quaternion, obj.scale);
    } else {
      if (nd.translation) obj.position.fromArray(nd.translation);
      if (nd.rotation) obj.quaternion.fromArray(nd.rotation);
      if (nd.scale) obj.scale.fromArray(nd.scale);
    }
    if (nd.mesh != null && meshDefs[nd.mesh]) {
      const mDef = meshDefs[nd.mesh];
      for (const prim of mDef.primitives || []) {
        const geo = new THREE.BufferGeometry();
        const attrs = prim.attributes || {};
        if (attrs.POSITION != null) {
          const a = readAccessor(gltf, ab, binByteOffset, attrs.POSITION);
          geo.setAttribute("position", new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
        }
        if (attrs.NORMAL != null) {
          const a = readAccessor(gltf, ab, binByteOffset, attrs.NORMAL);
          geo.setAttribute("normal", new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
        }
        if (attrs.TEXCOORD_0 != null) {
          const a = readAccessor(gltf, ab, binByteOffset, attrs.TEXCOORD_0);
          geo.setAttribute("uv", new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
        }
        if (prim.indices != null) {
          const a = readAccessor(gltf, ab, binByteOffset, prim.indices);
          geo.setIndex(new THREE.BufferAttribute(a.array, 1));
        }
        if (!geo.attributes.normal) geo.computeVertexNormals();
        geo.computeBoundingSphere();
        const mat = prim.material != null && materials[prim.material]
          ? materials[prim.material]
          : new THREE.MeshStandardMaterial({ color: 0xcccccc });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = mDef.name || obj.name;
        mesh.userData.matRole = mat.name || "";
        obj.add(mesh);
        parts.push({ mesh, geo, mat, role: mat.name || "" });
      }
    }
    if (Array.isArray(nd.children)) {
      for (const ci of nd.children) obj.add(buildNode(ci));
    }
    return obj;
  };

  const sceneDef = (gltf.scenes || [])[gltf.scene || 0] || { nodes: [] };
  const root = new THREE.Group();
  for (const ni of sceneDef.nodes || []) root.add(buildNode(ni));
  return { root, parts, textures: Array.from(texCache.values()) };
}
