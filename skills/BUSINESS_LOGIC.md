# Business logic and feature boundaries

- File operations are confined to Shared; traversal and symlink paths are rejected. Upload is bounded to 512 MiB and uses temporary-file placement.
- One Basic-auth admin credential protects private application routes. There is no role/multi-user account table. Chat display names are not verified identities.
- Agent requests have file/context/image/question limits. OpenRouter sends bounded excerpts only when that provider is selected. Local inference must not silently fall back to remote.
- Conversations are scoped by validated owner and conversation IDs. Only selected conversation history belongs in a request; New Chat creates a clean conversation.
- Local inference only accepts fixed IDs in local_ai.MODELS and requires verified local files/runtime/resources.
- RAG indexes selected Shared paths, uses local lexical chunks, supports bounded formats and optional extractable PDFs, and permits one indexing job.
- Database Explorer is read-only and redacts sensitive fields.
- Hosting image and Node-source workflows are separate. PRoot lacks kernel isolation/cgroups and does not support every Docker feature. Readiness is based on configured HTTP path. Ports and resources are finite.
- Each hosting lifecycle action must affect only its selected ID under app locking. Public visibility requires the configured published-origin path.
- Dev is real shell access as Termux user, guarded by admin auth plus ticketed WebSocket. Output/session resources are bounded.
- Cron jobs: at most 50 active jobs; a job never overlaps itself; runs are queued (≤200 waiting) and run 2 at a time, one script at a time, one run when memory is low; missed runs are recorded and caught up as each job asks (once by default, each up to 24, or skip; health checks cannot replay every run); run history and deleted jobs are never removed.
- Health reports observed measurements or unavailable; missing metrics are not zero.
- Termux supervisor manages its owned processes but cannot reliably overcome Android force-stop, power loss, thermal shutdown or network outage.
