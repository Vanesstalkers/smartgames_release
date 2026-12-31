/**
 * Жизненный цикл GLB-меша карты: освобождение ресурсов.
 * URL модели и создание меша — в mixins/card.js (по аналогии с dice).
 */

export function disposeCardMesh(root) {
  if (!root) return;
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
