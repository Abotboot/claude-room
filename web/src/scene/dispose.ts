/**
 * How the scene throws things away. Destroying a Pixi container with its children keeps the
 * drawing (GraphicsContext) of every Graphics inside, and the renderer keeps its GPU copy, so
 * each character, bubble or courier that left the office leaked a few of them. `context: true`
 * frees those too. Safe here: no Graphics in the scene shares its context with another one.
 */
export const DESTROY_DEEP = { children: true, context: true } as const;
