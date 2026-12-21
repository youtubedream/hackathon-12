# Contributing

## Pull Requests

- Branch from `main`
- Branch name: `feat/description`, `fix/description`, `docs/description`, etc.
- Keep PRs focused — one feature or fix per PR
- Ensure `pnpm build` passes before submitting
- Direct pushes to `main` are blocked; all changes go through PRs

## Commit Messages

```text
prefix(scope): content
```

### Prefix

- `feat` — New feature
- `fix` — Bug fix
- `refactor` — Code restructuring without behavior change
- `docs` — Documentation
- `chore` — Build, config, and other maintenance

### Scope

The area of the codebase the change touches, e.g. `ui`, `map`, `simulation`, `api`.

Can be omitted when changes span multiple areas.

### Examples

```text
feat(map): add connections between nodes
fix(simulation): correct packet routing
refactor(ui): extract stage controls into a separate component
docs: add CONTRIBUTING.md
```