/**
 * 균일 격자 공간 해시. 매 프레임 clear → insert 후 반경 질의.
 * 키는 정수 좌표를 하나의 숫자로 합쳐 Map 할당을 줄인다.
 */
export interface HashItem {
  position: { x: number; z: number };
}

export class SpatialHash<T extends HashItem> {
  private cells = new Map<number, T[]>();
  private pool: T[][] = [];

  constructor(readonly cellSize = 4) {}

  private key(ix: number, iz: number) {
    return (ix + 4096) * 8192 + (iz + 4096);
  }

  clear() {
    for (const arr of this.cells.values()) {
      arr.length = 0;
      this.pool.push(arr);
    }
    this.cells.clear();
  }

  insert(item: T) {
    const k = this.key(Math.floor(item.position.x / this.cellSize), Math.floor(item.position.z / this.cellSize));
    let arr = this.cells.get(k);
    if (!arr) {
      arr = this.pool.pop() ?? [];
      this.cells.set(k, arr);
    }
    arr.push(item);
  }

  /** (x,z) 반경 r 내 항목들을 콜백으로 순회. 콜백이 true를 반환하면 중단 */
  query(x: number, z: number, r: number, cb: (item: T) => boolean | void) {
    const cs = this.cellSize;
    const x0 = Math.floor((x - r) / cs);
    const x1 = Math.floor((x + r) / cs);
    const z0 = Math.floor((z - r) / cs);
    const z1 = Math.floor((z + r) / cs);
    const r2 = r * r;
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const arr = this.cells.get(this.key(ix, iz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const it = arr[i];
          const dx = it.position.x - x;
          const dz = it.position.z - z;
          if (dx * dx + dz * dz <= r2 && cb(it) === true) return;
        }
      }
    }
  }

  /** 조건을 만족하는 가장 가까운 항목 */
  nearest(x: number, z: number, r: number, filter: (item: T) => boolean): T | null {
    let best: T | null = null;
    let bestD = Infinity;
    this.query(x, z, r, (it) => {
      if (!filter(it)) return;
      const dx = it.position.x - x;
      const dz = it.position.z - z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = it;
      }
    });
    return best;
  }
}
