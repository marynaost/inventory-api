# Feature-based folder structure without barrel files

Code is grouped by domain area, not by technical role: each feature lives in `src/features/<feature>/` with its routes, schema, logic and tests. `src/shared/` holds only infrastructure (config, database client, HTTP error handling) and no business logic. We chose this so that one domain change touches one folder.

## Rules

- File names follow `<feature>.<role>.ts`, where role is `routes`, `schema`, `service`, `repository` or `test`. A file exists only when the feature needs it.
- No `index.ts` or other re-export (barrel) files anywhere, including `src/shared/`. Barrels hide import cycles.
- A feature may import from `src/shared/`. From another feature it may import only that feature's `<feature>.service.ts`, never its `routes`, `schema` or `repository`.
- Each feature exports an Express router. `src/app.ts` mounts every router explicitly; there is no automatic discovery.
- Tests sit next to the code they test (`<feature>.test.ts`).
- The health check lives in `src/features/health/` like any other feature, so all endpoints are mounted the same way.

## Consequences

- There is no aggregated schema. The Drizzle client is created without the `schema` option, and queries pass tables directly (`db.select().from(table)`). The relational API `db.query.<table>` is not available; adopting it needs a new ADR, because an aggregated schema file would import every feature and create cycles through `src/shared/db/client.ts`.
- `drizzle.config.ts` finds schemas with the glob `src/features/**/*.schema.ts`.
- The import rules are not enforced by a linter yet; reviewers check them.
