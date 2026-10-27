# Redis for pawmap-redis (fly/redis.toml). Same major version as docker/compose.yml.
FROM redis:7.4-alpine

# Through the image's entrypoint, which chowns /data and drops to the redis user.
# - requirepass: the private network is shared by every app in the org.
# - AOF + noeviction: BullMQ must never lose or evict jobs (PLAN §3.3).
# - maxmemory well under the 256 MB VM, so a full Redis refuses writes instead of being OOM-killed.
# - bind both stacks: Fly's private network (6PN) is IPv6.
# The shell runs as root in the Fly VM, so it can enable overcommit, which Redis needs to fork
# for AOF rewrites; plain Docker has a read-only /proc/sys, hence `|| true`.
CMD ["sh", "-c", "sysctl -q vm.overcommit_memory=1 || true; exec docker-entrypoint.sh redis-server --requirepass \"${REDIS_PASSWORD:?REDIS_PASSWORD is required}\" --dir /data --appendonly yes --maxmemory 160mb --maxmemory-policy noeviction --bind '* -::*' --protected-mode no"]
