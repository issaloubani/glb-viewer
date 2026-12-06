import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();

export async function loadProduct(name: string) {
  const gltf = await loader.loadAsync(`/models/${name}.glb`);
  return gltf.scene;
}
