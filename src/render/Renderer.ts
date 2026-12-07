import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * WebGLRenderer + 씬 + 조명 세팅.
 * 그림자는 카메라 주시점을 따라다니는 방향광 하나로 처리한다
 * (넓은 맵 전체를 덮으면 해상도가 부족하므로).
 */
export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly sun: THREE.DirectionalLight;
  private sunOffset = new THREE.Vector3(60, 90, 40);
  private shadowRange = 70;

  /** 터치 기기(모바일) 여부 → 그림자 해상도 등 품질을 낮춤 */
  readonly mobile = matchMedia('(pointer: coarse)').matches;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: !this.mobile, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    const sky = new THREE.Color(0x9fd3f5);
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(0xb8dcf2, 180, 520);

    // 금속 무기/매끈한 몸체 반사용 환경맵 (약하게)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;
    pmrem.dispose();

    // 하늘/지면 반사광
    const hemi = new THREE.HemisphereLight(0xe6f3ff, 0x8a8f6a, 1.45);
    this.scene.add(hemi);

    // 태양 (그림자)
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.1);
    this.sun.castShadow = true;
    const sm = this.mobile ? 1024 : 2048;
    this.sun.shadow.mapSize.set(sm, sm);
    const sc = this.sun.shadow.camera;
    sc.left = -this.shadowRange;
    sc.right = this.shadowRange;
    sc.top = this.shadowRange;
    sc.bottom = -this.shadowRange;
    sc.near = 10;
    sc.far = 300;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 4;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
  }

  get domElement() {
    return this.renderer.domElement;
  }

  /** 그림자 영역을 주시점 근처로 이동. 텍셀 단위로 스냅해 그림자 떨림 방지. */
  updateShadowFocus(focus: THREE.Vector3, viewDistance: number) {
    // 멀리서 볼 땐 그림자 범위를 넓힌다
    const range = THREE.MathUtils.clamp(viewDistance * 1.1, 40, 160);
    if (Math.abs(range - this.shadowRange) > 1) {
      this.shadowRange = range;
      const sc = this.sun.shadow.camera;
      sc.left = -range;
      sc.right = range;
      sc.top = range;
      sc.bottom = -range;
      sc.updateProjectionMatrix();
    }
    const texel = (this.shadowRange * 2) / this.sun.shadow.mapSize.x;
    const fx = Math.round(focus.x / texel) * texel;
    const fz = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx + this.sunOffset.x, focus.y + this.sunOffset.y, fz + this.sunOffset.z);
  }

  /** 품질 적용: 렌더 해상도 배율, 그림자 맵 크기 (0 = 그림자 끔) */
  setQuality(pixelRatio: number, shadowSize: number) {
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    const on = shadowSize > 0;
    if (this.renderer.shadowMap.enabled !== on) {
      this.renderer.shadowMap.enabled = on;
      this.sun.castShadow = on;
      // 그림자 on/off 시 재질 셰이더 재컴파일 필요
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true));
      });
    }
    if (on && this.sun.shadow.mapSize.x !== shadowSize) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
  }

  resize() {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  render(camera: THREE.Camera) {
    this.renderer.render(this.scene, camera);
  }
}
