// The default wrangler.toml intentionally has no D1 / KV / R2 bindings filled in.
// Deploying it through Cloudflare Workers Builds would replace the live Worker and
// drop its existing bindings. Refuse to continue in that environment; deploy with
// a complete wrangler.deploy.toml (or configure Workers Builds with the bindings).
if (process.env.WORKERS_CI) {
  console.error(
    'Refusing to deploy with the default wrangler.toml from Cloudflare Workers Builds: ' +
    'it has no D1/KV bindings and would break the live Worker. ' +
    'Deploy with a complete wrangler.deploy.toml or update the Workers Builds configuration.'
  );
  process.exit(1);
}
