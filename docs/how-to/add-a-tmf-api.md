# How to add a TMF API

Use [`src/tmf/document/`](../../src/tmf/document/) as the model. The reasons behind the rules are in
[Architecture](../ARCHITECTURE.md).

## 1. Find what the portal calls

Read the portal's source for that API and list method, path and query. The URLs are built from `environment` constants
and runtime configuration, so follow the constants. Expose nothing else.

## 2. Name the upstream

Add its name to `TMFORUM_APIS` ([`src/config/upstream-names.ts`](../../src/config/upstream-names.ts)) and its standard
path to `config/default.yaml`. The server is `upstreams.tmforum.host` and `port`, or the API's own.

## 3. Write the controller

Write one method per route, pass the ids through `ResourceIdPipe`, then call
`this.proxy.forward(req, res, { upstream, path })`.

- To fix the query a route sends, use `search`.
- To set headers on the answer, use `responseHeaders`, for instance a sandbox policy for HTML that is not ours.
- If the API validates or changes something, call `send`, do it, then `reply`.

End the controller with the route that closes the prefix:

```ts
@All(['', '{*path}'])
closed(): never {
    throw new NotFoundError('Not found');
}
```

Throw `NotFoundError`, not `NotFoundException`. The exception makes a browser that asks for an unknown path receive the
page of the portal.

## 4. Handle the body

A route that takes no body needs nothing. For a route that does:

1. Apply `@UseInterceptors(BodyTextInterceptor)` to the controller (see `search.controller.ts`).
2. Check the body with a pipe such as `JsonBodyPipe`. Use `OptionalJsonBodyPipe` when the body may be absent.
3. Hand it to `forward` explicitly: `{ upstream, path, body }`.
4. If the controller reads or changes a field to decide something, forward `JSON.stringify` of the validated value,
   never the original text.

For a file upload (multipart), pass `upload: true` to `forward` instead. The body goes to the upstream as a stream.

## 5. Say who may call it

A route with no decorator is private. Then choose what applies:

- `@Public()` opens the route.
- `@RequireFeature('quotes')` ties it to a feature, on the controller or on a route. The one on a route wins.
- `OwnPartyGuard` for a route with `:userId` in its path.
- `OwnedResources` for resources that belong to related parties, as in `src/tmf/inventory/`.

## 6. Register and document

1. Register the module in `AppModule`.
2. Document the routes in `docs/openapi.yaml`. The test in `src/docs/openapi.spec.ts` fails until every route and every
   documented answer has a case.

## 7. Test it

Write a controller spec with `FakeUpstream` and `fakeLogin` (see `document.controller.spec.ts`). Cover the happy path,
the 401, a refused id, and every route that must be closed. Send dot-segment ids with `http.request`, because `fetch`
normalises them.
