# Registry boundary

The registry — [facts/index.json](facts/index.json) and the provider shard it names — is the sole owner of a provider's IDs, defaults, limits, lifecycle, and channels. Resolve the route alias, read only that shard, and never reconstruct an owned fact from memory; route missing facts to [decompiler-fallback.md](profiles/decompiler-fallback.md) instead of guessing.

A profile bundle adds only its own evergreen advice on top of what the registry returns: which technique or workflow shape applies, and — where genuinely specific to that tool — which extra facts it looks up.
