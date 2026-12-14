/**
 * TypeScript declaration for the <diffs-container> custom element.
 * This tells TypeScript that <diffs-container> is a valid JSX element in SolidJS.
 */

declare module "solid-js" {
  namespace JSX {
    interface IntrinsicElements {
      "diffs-container": HTMLAttributes<HTMLElement>
    }
  }
}

export {}
