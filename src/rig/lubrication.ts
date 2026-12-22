import * as T from "three";
import { transition, type Pose } from "./framing";
import { bagStroke, bagTiming, remaining, sealLubricant, sealTiming, type Cue } from "./guide";
import { flatSeal } from "./unit/canister";
import { bagPort, type Connection } from "./unit/counterlungPorts";
import { Layer } from "./worn/geometry";
import { hand } from "./worn/hand";

const closeUp = new T.Vector3(-1, .14, .66).normalize();

// Plain lettering on the curved bottle, using the same ink and stock as the stage bands.
function lettering() {
  if (typeof document === "undefined") return;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const [name, grade] = sealLubricant.split(" ");
  ctx.fillStyle = "#e9e2d2";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = ctx.strokeStyle = "#14120f";
  ctx.textAlign = "center";
  ctx.font = "bold 114px 'IBM Plex Sans', sans-serif";
  ctx.lineWidth = 3;
  ctx.strokeText(name, 256, 135, 472);
  ctx.fillText(name, 256, 135, 472);
  ctx.font = "bold 224px 'IBM Plex Sans', sans-serif";
  ctx.fillText(grade, 256, 338);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const radius = .0192, arc = 2.4;
  const wrap = new T.CylinderGeometry(radius, radius, .041, 32, 1, true, -arc / 2, arc);
  // Space the letters evenly across the front, including near the curved edges.
  const { uv, position } = wrap.attributes;
  const width = 2 * radius * Math.sin(arc / 2);
  for (let i = 0; i < uv.count; i++) uv.setX(i, .5 + position.getX(i) / width);
  const print = new T.Mesh(wrap, new T.MeshStandardMaterial({ map, roughness: .7 }));
  print.position.y = -.018;
  return print;
}

function bottle() {
  const body = new Layer();
  function turn(finish: "label" | "seal", profile: [number, number][]) {
    body.add(finish, new T.LatheGeometry(profile.map(([y, r]) => new T.Vector2(r, y)), 40));
  }
  turn("label", [[-52, 0], [-52, 15], [-51, 18], [-48, 19], [-44, 19], [-43, 18], [-41, 18], [-40, 19],
    [4, 19], [5, 18], [7, 18], [8, 19], [12, 19], [16, 18], [20, 15],
    [24, 10], [27, 10], [27, 0]]);
  turn("seal", [[26, 0], [26, 12], [38, 12], [39, 11], [39, 6], [41, 5], [60, 2], [61, 2], [61, 0]]);
  for (let i = 0; i < 32; i++) {
    const a = i * Math.PI / 16, x = 12 * Math.cos(a), z = 12 * Math.sin(a);
    body.rod("seal", [x, 27, z], [x, 38, z], .6, .6, 6);
  }
  const container = body.finish("Bottle");
  const print = lettering();
  if (print) container.add(print);
  return container;
}

// Use the index pad itself as the origin so the contact follows the hand mesh.
function applicator() {
  const layer = new Layer();
  hand(layer, -1, "point");
  layer.loft("seal", [[0, 10, 0, 27, 30], [0, -5, 0, 28, 31], [0, -24, 0, 30, 33], [0, -145, 0, 43, 45]]);
  const palm = layer.finish("Hand");
  const along = new T.Vector3(.28, -.79, -.56).normalize();
  const pad = new T.Vector3(1, 0, 0).projectOnPlane(along).normalize();
  palm.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(pad, along, pad.clone().cross(along)));
  const skin = palm.getObjectByName("Hand · skin") as T.Mesh;
  const vertices = skin.geometry.attributes.position;
  const contact = new T.Vector3(), point = new T.Vector3();
  for (let i = 0; i < vertices.count; i++) {
    point.fromBufferAttribute(vertices, i);
    if (point.y < .15 || point.z > -.02) continue;
    point.applyQuaternion(palm.quaternion);
    if (point.x > contact.x) contact.copy(point);
  }
  palm.position.copy(contact).negate();
  const finger = new T.Group();
  finger.add(palm);
  return finger;
}

// Local +X goes into the seal face. A short arc illustrates contact without
// specifying an amount, a number of passes or a result. All poses are seekable.
function wipe(radius: number, surface: "bag" | "head" | "lid") {
  const finger = applicator(), container = bottle();
  const bag = surface === "bag";
  const start = bag ? -1.08 : -.39, arc = bag ? 1.98 : 1.34, segments = 80;
  const width = bag ? .0015 : .002;
  const film = new T.Mesh(
    new T.RingGeometry(radius - width, radius + width, segments, 1, start, arc).rotateY(-Math.PI / 2),
    new T.MeshStandardMaterial({ color: 0xe9e2d2, roughness: .16, transparent: true,
      side: T.DoubleSide, depthWrite: false }),
  );
  film.position.x = -.00025;
  const tools = new T.Group(), pad = new T.Group();
  pad.add(finger, film);
  tools.add(container, pad);
  const { contact, lift, clear } = sealTiming;
  return {
    tools, pad, finger, film, container,
    sample(t: number) {
      tools.visible = t < clear;
      const stroke = 1 - remaining(t, [contact, lift]);
      const away = 1 - remaining(t, [lift, clear]);
      const gap = remaining(t, [0, contact]) + away;
      const angle = start + arc * stroke;
      finger.position.set(-.028 * gap, radius * Math.sin(angle) + .026 * gap, radius * Math.cos(angle) + .034 * gap);
      film.geometry.setDrawRange(0, Math.round(segments * stroke) * 6);
      film.material.opacity = (bag ? .72 : .48) * (1 - away);
      return away;
    },
  };
}

// Keep the pad on the face of the bag fitting. Local +Z points across the
// screen so the hand approaches from the right even on opposite elbows.
function portView(connection: Connection, first: boolean, side: number) {
  const { center, normal, radius } = bagPort(connection, first, side);
  const direction = normal.clone().add(new T.Vector3(0, 0, .66)).normalize();
  const right = new T.Vector3(0, 1, 0).cross(direction).normalize();
  const up = direction.clone().cross(right);
  const inward = normal.negate();
  const across = right.clone().projectOnPlane(inward).normalize();
  const basis = new T.Matrix4().makeBasis(inward, across.clone().cross(inward), across);
  return {
    center: center.multiplyScalar(.001), direction, right, up, radius: radius / 1000,
    rotation: new T.Quaternion().setFromRotationMatrix(basis),
    facing: new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(right, up, direction)),
  };
}

export function bagSealReplay(connection: Connection, first: boolean, bag: T.Group) {
  const exhale = portView(connection, first, -1), inhale = portView(connection, first, 1);
  const props = new T.Group();
  bag.add(props);
  const application = wipe(exhale.radius, "bag");
  const { tools, pad, container } = application;
  // The bottle faces the viewer independently of the sloping or side-facing socket.
  container.scale.setScalar(.86);
  props.add(tools);
  const meshes = new Set<T.Mesh>();
  props.traverse(o => { if (o instanceof T.Mesh) meshes.add(o); });
  let progress = 0;
  return {
    props, meshes, application,
    get atEnd() { return progress === 1; },
    sample(t: number) {
      progress = t;
      const stroke = bagStroke(t);
      const port = stroke.side < 0 ? exhale : inhale;
      const lift = application.sample(stroke.progress);
      tools.position.copy(port.center);
      pad.quaternion.copy(port.rotation);
      container.quaternion.copy(port.facing);
      container.position.copy(port.right).multiplyScalar(-.069)
        .addScaledVector(port.up, .008 + .12 * lift).addScaledVector(port.direction, .09);
    },
    frame(wide: Pose, seated: Pose, aspect: number) {
      const close = (port: typeof exhale): Pose => ({
        target: port.center.clone().addScaledVector(port.right, -.012),
        direction: port.direction, zoom: Math.min(2 / .141, 2 * aspect / .19),
      });
      const left = close(exhale), right = close(inhale);
      const { wipe, second, pullBack, travel } = bagTiming;
      return () => {
        if (progress <= wipe) return left;
        if (progress < second) {
          // Pull back across the bag so both sockets stay in context as the view turns.
          const t = (progress - wipe) / (second - wipe);
          const between = transition(left, right, t);
          const span = exhale.center.distanceTo(inhale.center) + .12;
          between.zoom = T.MathUtils.lerp(left.zoom, Math.min(left.zoom, 2 * aspect / span), Math.sin(t * Math.PI) ** 2);
          return between;
        }
        if (progress <= pullBack) return right;
        if (progress < travel) return transition(right, wide, (progress - pullBack) / (travel - pullBack));
        return transition(wide, seated, (progress - travel) / (1 - travel));
      };
    },
  };
}

/** A clip owns these temporary props. None is an equipment detail or tray item. */
export function sealReplay(seal: NonNullable<Cue["seal"]>, end: T.Group, accent: T.Color) {
  const head = seal.end === "head", sign = head ? 1 : -1;
  const props = new T.Group();
  const y = end.children[0].userData.motion.pivot[1] / 1000;
  props.position.set(sign * flatSeal.face / 1000, y, 0);
  props.scale.x = sign;
  end.add(props);
  const application = wipe((flatSeal.outer - 3) / 1000, seal.end);
  // Undo the lid's reflection for the bottle so the lettering stays readable.
  application.container.scale.set(1.32 * sign, 1, 1.32);
  application.container.rotation.y = Math.atan2(closeUp.x, closeUp.z);
  // Call out the tube ring or the water trap separately, after the hand leaves.
  const detail = new T.Mesh(new T.TorusGeometry(head ? .006 : .021, head ? .0016 : .002, 12, 48)
    .rotateY(Math.PI / 2), new T.MeshBasicMaterial());
  detail.material.color = accent;
  detail.position.x = (head ? .1033 : .1195) - flatSeal.face / 1000;
  props.add(application.tools, detail);
  const meshes = new Set<T.Mesh>();
  props.traverse(o => { if (o instanceof T.Mesh) meshes.add(o); });
  const close = props.position.clone();
  close.x += seal.travel;
  let progress = 0;
  return {
    props, meshes, application, detail,
    get atEnd() { return progress === 1; },
    sample(t: number) {
      progress = t;
      const lift = application.sample(t);
      application.container.position.set(-.25, .078 + .16 * lift, .032);
      detail.visible = t >= sealTiming.clear && t < sealTiming.pullBack;
    },
    frame(wide: Pose, seated: Pose, aspect: number) {
      const front = {
        target: close, direction: closeUp.clone().setX(sign * closeUp.x),
        zoom: Math.min(2 / .222, 2 * aspect / .31),
      };
      return () => {
        if (progress <= sealTiming.pullBack) return front;
        if (progress >= sealTiming.lock) return seated;
        if (progress < sealTiming.travel) return transition(front, wide, (progress - sealTiming.pullBack) / (sealTiming.travel - sealTiming.pullBack));
        // Interpolate the visible span with the part's travel. Both ends stay in shot.
        const away = remaining(progress, [sealTiming.travel, sealTiming.lock]);
        return {
          direction: wide.direction, target: seated.target.clone().lerp(wide.target, away),
          zoom: 1 / ((1 - away) / seated.zoom + away / wide.zoom),
        };
      };
    },
  };
}
