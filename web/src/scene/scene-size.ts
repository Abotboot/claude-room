/** A display object as far as counting goes: anything with optional children. */
interface Node {
  readonly children?: readonly unknown[];
}

/** Every display object under `node`, itself included (the soak script watches it for leaks). */
export function countNodes(node: Node): number {
  let n = 1;
  for (const child of node.children ?? []) n += countNodes(child as Node);
  return n;
}
