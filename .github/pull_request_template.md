## What and why

<!-- What does this change, and which issue does it close? e.g. "Closes #12" -->

## How to see it

<!-- Steps to try it, e.g. `pnpm dev:web` then open /?demo. Screenshots or a GIF for anything visual. -->

## Checklist

- [ ] Tests written first, and they cover the new logic
- [ ] `pnpm lint && pnpm typecheck && pnpm test` pass
- [ ] `pnpm coverage` stays at 80% or above and `pnpm build` succeeds
- [ ] Immutable updates, no `console.log`, DOM text via `textContent`
- [ ] Untrusted event data is validated and size-capped
- [ ] New on-screen layers are calm by default (toggle if busy, sound off by default)
- [ ] No personal paths, emails or secrets in code, fixtures or screenshots
- [ ] README or CONTRIBUTING updated if behavior or setup changed
