import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Blob } from 'buffer';

// GLTFExporter в Node ожидает браузерный FileReader
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReader {
    result = null;
    onloadend = null;
    onerror = null;
    readAsArrayBuffer(blob) {
      Promise.resolve(blob.arrayBuffer())
        .then((buf) => {
          this.result = buf;
          this.onloadend?.({ target: this });
        })
        .catch((err) => this.onerror?.(err));
    }
    readAsDataURL(blob) {
      Promise.resolve(blob.arrayBuffer())
        .then((buf) => {
          this.result = `data:application/octet-stream;base64,${Buffer.from(buf).toString('base64')}`;
          this.onloadend?.({ target: this });
        })
        .catch((err) => this.onerror?.(err));
    }
  };
}
if (typeof globalThis.Blob === 'undefined') {
  globalThis.Blob = Blob;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function createRoundedBoxGeometry(width, height, depth, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + width - r, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + r);
  shape.lineTo(x + width, y + height - r);
  shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  shape.lineTo(x + r, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 12 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

const geo = createRoundedBoxGeometry(1, 1, 1, 0.12);
const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0 });
const mesh = new THREE.Mesh(geo, mat);
mesh.name = 'domino';
const scene = new THREE.Scene();
scene.add(mesh);

const outDir = path.resolve(
  __dirname,
  '../../application/domain/game/front/components/assets/models'
);
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'domino.glb');

const exporter = new GLTFExporter();
const glb = await exporter.parseAsync(scene, { binary: true });
fs.writeFileSync(outFile, Buffer.from(glb));
console.log('written', outFile, fs.statSync(outFile).size, 'bytes');
