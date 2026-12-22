/** Icons only this app has, in the shared frame. The rest come from barefoot-design. */
import { Icon } from "barefoot-design";
import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

/** Shows the model larger: arrows out to two corners. */
export function EnlargeIcon(props: IconProps) {
  return <Icon {...props}><path d="M14 4h6v6M10 20H4v-6" /><path d="m20 4-6.5 6.5M4 20l6.5-6.5" /></Icon>;
}

/** Shows it small again: the arrows back in. */
export function ShrinkIcon(props: IconProps) {
  return <Icon {...props}><path d="M19.5 10.5h-6v-6M4.5 13.5h6v6" /><path d="m13.5 10.5 6.5-6.5M10.5 13.5 4 20" /></Icon>;
}
