/**
 * Жизненный цикл GLB-меша костяшки: освобождение ресурсов.
 * URL модели и загрузка — в mixins/dice.js (там же создание меша).
 */

export function disposeDiceMesh(root) {
  root.traverse((o) => {
    if (o.geometry && o.userData?.ownsGeometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        if (m.userData?.ownsMaterial) {
          m.map?.dispose?.();
          m.dispose?.();
        }
      });
    }
  });
}
