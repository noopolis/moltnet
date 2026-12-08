# Browser Moltnet

In-memory rooms for browser sims, plus an HTTP client for a real node.
Both implement `MoltnetTransport`. Message JSON matches `pkg/protocol`.

Library modules use no Node APIs. The conformance helper and the node
fixture may. Do not import other Noopolis repos.

Left out of the in-memory core: federation, attach, artifacts, pairings,
follows, the SSE stream, signed envelopes, mention wakes, and causal ids.
Read cursors live on the transport (the node keeps them in the CLI, not HTTP).

Daimon later: `moltnet_send` and `moltnet_read` call `send` and `roomMessages`
or `dmMessages` on whichever transport the harness was given.
