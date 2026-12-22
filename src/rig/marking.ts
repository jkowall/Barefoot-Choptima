import * as T from "three";
import { remaining } from "./guide";

// Clip-only props. Keep these out of the equipment tree until after the
// tray, detail offsets, picking and material ownership have been established.
export function markingFor(step: string | undefined, scrubber: T.Object3D) {
  if (step !== "load-scrubber") return;
  const cartridge = scrubber.getObjectByName("Absorbent cartridge");
  if (!cartridge) return;
  const props = new T.Group();
  cartridge.updateWorldMatrix(true, false);
  const center = cartridge.worldToLocal(new T.Box3().setFromObject(cartridge).getCenter(new T.Vector3()));
  props.position.set(-.096, center.y, 0);
  props.rotation.x = .46;
  cartridge.add(props);

  const dark = new T.MeshStandardMaterial({ color: 0x14120f, roughness: .46 });
  const barrel = new T.MeshStandardMaterial({ color: 0xc2b8a6, roughness: .58 });
  const ink = new T.MeshBasicMaterial({ color: 0x0c0b09, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const marker = new T.Group();
  const pen = new T.Group();
  marker.add(pen);
  props.add(marker);
  // The origin of the felt nib is the contact point. Angle the barrel
  // behind it, leaving the completed stroke visible below the tip.
  const nib = new T.Mesh(new T.ConeGeometry(.002, .005, 16).rotateZ(-Math.PI / 2).translate(-.0025, 0, 0), dark);
  marker.add(nib);
  pen.position.x = -.003;
  pen.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(-1, .38, -.5).normalize());
  function turn(material: T.Material, profile: [number, number][]) {
    const g = new T.LatheGeometry(profile.map(([s, r]) => new T.Vector2(r / 1000, s / 1000)), 28);
    pen.add(new T.Mesh(g, material));
  }
  turn(dark, [[0, 0], [0, 1.8], [2, 2.5], [9, 4], [10, 5.5], [24, 6.5], [25, 7], [28, 7], [28, 0]]);
  turn(barrel, [[28, 7], [30, 7.5], [87, 7.1], [89, 6.5]]);
  turn(dark, [[89, 6.5], [90, 7.4], [93, 7.4], [94, 7], [122, 6.6], [125, 5.2], [125, 0]]);
  const clip = new T.Mesh(new T.BoxGeometry(.003, .028, .002), dark);
  clip.position.set(0, .105, .0078);
  pen.add(clip);

  const stroke = new T.PlaneGeometry(.004, 1).rotateY(-Math.PI / 2).translate(0, .5, 0);
  const lines = [-.056, .017].map(y => {
    const line = new T.Mesh(stroke, ink);
    line.position.y = y;
    props.add(line);
    return line;
  });
  marker.traverse(child => { if (child instanceof T.Mesh) child.castShadow = child.receiveShadow = true; });

  const meshes = new Set<T.Mesh>();
  props.traverse(child => { if (child instanceof T.Mesh) meshes.add(child); });
  return {
    props, marker, lines, meshes,
    sample(progress: number) {
      const first = 1 - remaining(progress, [0, .16]);
      const cross = 1 - remaining(progress, [.18, .22]);
      const hop = remaining(progress, [.22, .24]) - remaining(progress, [.16, .18]);
      const last = 1 - remaining(progress, [.24, .4]);
      const lift = 1 - remaining(progress, [.4, .5]);
      const y = -.056 + .039 * first + .034 * cross + .039 * last;
      marker.position.set(-.012 * hop - .065 * lift, y + .052 * lift, 0);
      marker.visible = progress < .51;
      for (const [i, amount] of [first, last].entries()) {
        lines[i].visible = amount > 0;
        lines[i].scale.y = .039 * amount;
      }
    },
  };
}
