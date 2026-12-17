# @kravc/dos

**DOS** (Document Operation Service) — convention-based, opinionated library for building API-driven serverless services. Inspired by Ruby on Rails.

## Installation

```bash
npm install @kravc/dos @kravc/schema
```

Requires Node.js 22 or later.

## Quick Start

1. **Define a Schema** — describe attributes in TypeScript with `Schema` from `@kravc/schema`, and derive their type with `Infer`:

   See [`ProfileSchema.ts`](example/documents/Profile/ProfileSchema.ts)

2. **Define a Document** — extend `MemoryDocument`, an in-memory store. The schema is matched to the document by name, e.g. `Profile`:

   See [`Profile.ts`](example/documents/Profile/Profile.ts)

3. **Define Operations** — use `Create`, `Read`, `Update`, `Delete`, `Index`, `List`, or extend `Operation`:

   See [`example/operations/`](example/operations/) — full CRUD example and a `Health` operation

4. **Authorize Operations** — wrap operations with `userAuthorization` (JWT) or `systemAuthorization`:

   See [`example/security/index.ts`](example/security/index.ts)

5. **Compose a Service** — pass schemas, documents and operations along with options, and handle requests with `service.process(request)`:

   See [`example/index.ts`](example/index.ts)

## Run the Example

The example runs from a clone of this repository, with [Bun](https://bun.sh) used to install dependencies:

```bash
git clone https://github.com/alexkravets/dos.git
cd dos
bun install
npm start
```

Then open `http://localhost:3000` (Swagger UI) or `http://localhost:3000/Spec` (OpenAPI 2.0 JSON). Both are served in the development environment only.

## Print the Specification

The `spec` command prints the OpenAPI specification of a compiled service, a module that exports `service`:

```bash
npx spec ./dist/index.js
```

## API Overview

| Concept | Purpose |
|---------|---------|
| **Component** | Base class for data models: attributes validated by a schema |
| **Document** | Component with default attributes (`id`, `createdAt`, `createdBy`, `updatedAt`, `updatedBy`), storage methods and lifecycle hooks |
| **Operation** | API endpoint: `Create`, `Read`, `Update`, `Delete`, `Index`, `List` + security, validation, errors |
| **Service** | Orchestrates operations, generates OpenAPI spec, handles HTTP/serverless requests |
| **Context** | Request state available to operations and documents: identity, logger, parameters |

`withActivity` extends `Create`, `Update` and `Delete` to record an activity after each mutation, see [`example/lib/`](example/lib/).

Helpers for testing services are exported as well: `execute`, `createAccessToken`, `findItem`, `firstItemGet`, `ensureItem`, `ensureNoItem`, `wait` and `MockedContext`.

## Learn More

- **Example service** — [`example/`](example/) — Profile CRUD with JWT authorization, Health endpoint
- **Tests** — [`src/`](src/) — behavior and API surface, in `__tests__` next to each module:
  - [`Document`](src/Document/__tests__/) — document CRUD
  - [`Operation`](src/Operation/operations/__tests__/) — Create, Read, Update, Delete, Index, List
  - [`Authorization`](src/Operation/security/__tests__/) — JWT, Lambda
  - [`Service`](src/Service/__tests__/) — request processing, validation, spec, errors

## License

ISC

---

Revision: December 17, 2026<br/>
By: Alex Kravets (@alexkravets)
